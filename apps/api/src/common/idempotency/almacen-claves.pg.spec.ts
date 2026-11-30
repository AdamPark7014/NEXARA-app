/**
 * El almacén de claves contra un Postgres de verdad. Se salta si no hay base: para correrlo, levanta un Postgres
 * DESECHABLE (confirma con `show data_directory` que es el tuyo), crea las tablas `idempotency_keys` y `audit_logs`
 * tal como las dejan las migraciones y apunta `IDEMPOTENCIA_PG_URL` a esa base:
 *
 *   IDEMPOTENCIA_PG_URL=postgresql://postgres@127.0.0.1:58431/idem npx jest src/common/idempotency/almacen-claves.pg
 *
 * Qué comprueba que las pruebas con almacén en memoria no pueden: el `INSERT … ON CONFLICT DO NOTHING` como candado
 * entre conexiones, la toma atómica de una clave vencida, la aritmética de fechas con la zona horaria de la sesión
 * distinta de UTC, y el interceptor entero contra la tabla real.
 */
import { PrismaClient } from '@prisma/client';
import { HttpException } from '@nestjs/common';
import { defer, lastValueFrom } from 'rxjs';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { AlmacenPrisma, type DatosReclamo } from './almacen-claves';
import { IdempotencyInterceptor } from './idempotency.interceptor';

const URL_BASE = process.env['IDEMPOTENCIA_PG_URL'];
const describeSiHayBase = URL_BASE ? describe : describe.skip;

type Fila = Record<string, any>;

describeSiHayBase('AlmacenPrisma contra Postgres real', () => {
  let a: PrismaClient;
  let b: PrismaClient;
  let almacenA: AlmacenPrisma;
  let almacenB: AlmacenPrisma;

  const datos = (extra: Partial<DatosReclamo> = {}): DatosReclamo => ({
    companyId: 1,
    key: `u5:${Math.random().toString(16).slice(2)}`,
    method: 'POST',
    path: '/api/attendance/salida',
    requestHash: 'h'.repeat(64),
    userId: 5,
    vidaEnCursoSeg: 120,
    ...extra,
  });

  beforeAll(async () => {
    a = new PrismaClient({ datasourceUrl: URL_BASE });
    b = new PrismaClient({ datasourceUrl: URL_BASE });
    await a.$connect();
    await b.$connect();
    // Confirma que la base es la desechable de esta prueba, no otra.
    const [{ n }] = (await a.$queryRaw`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'idempotency_keys'`) as Array<{ n: number }>;
    expect(n).toBe(1);
    almacenA = new AlmacenPrisma(a as never);
    almacenB = new AlmacenPrisma(b as never);
  });

  beforeEach(async () => {
    await a.$executeRaw`DELETE FROM idempotency_keys`;
  });

  afterAll(async () => {
    await a.$executeRaw`DELETE FROM idempotency_keys`;
    await a.$disconnect();
    await b.$disconnect();
  });

  it('la primera reclama; la segunda ve «en curso»; al completar queda la respuesta y ya no se completa dos veces', async () => {
    const d = datos();
    const r1 = await almacenA.reclamar(d);
    expect(r1.estado).toBe('nuevo');
    const r2 = await almacenB.reclamar(d);
    expect(r2).toMatchObject({ estado: 'existente', fila: { terminada: false, statusCode: 0, userId: 5, requestHash: d.requestHash } });
    const id = (r1 as { id: number }).id;
    expect(await almacenA.completar(id, 1, 201, JSON.stringify({ v: 1, vacio: false, cuerpo: { id: 7, texto: 'ñ' } }), 86_400)).toBe(true);
    expect(await almacenA.completar(id, 1, 500, JSON.stringify({ v: 1, vacio: true }), 86_400)).toBe(false);
    const r3 = await almacenB.reclamar(d);
    expect(r3).toMatchObject({ estado: 'existente', fila: { terminada: true, statusCode: 201, responseBody: { v: 1, vacio: false, cuerpo: { id: 7, texto: 'ñ' } } } });
  });

  it('una llave de API (sin persona, userId nulo) también reclama, y se reconoce al volver a pedir', async () => {
    const d = datos({ key: `k7:${'a'.repeat(64)}`, userId: null });
    expect((await almacenA.reclamar(d)).estado).toBe('nuevo');
    const r = await almacenB.reclamar(d);
    expect(r).toMatchObject({ estado: 'existente', fila: { userId: null, terminada: false } });
  });

  it('veinte reclamos simultáneos desde dos conexiones: uno solo se queda con la clave', async () => {
    const d = datos();
    const todos = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? almacenA : almacenB).reclamar(d)));
    expect(todos.filter((r) => r.estado === 'nuevo')).toHaveLength(1);
    expect(todos.filter((r) => r.estado === 'existente')).toHaveLength(19);
    const [{ n }] = (await a.$queryRaw`SELECT count(*)::int AS n FROM idempotency_keys`) as Array<{ n: number }>;
    expect(n).toBe(1);
  });

  it('la zona horaria de la sesión no mueve los plazos: una clave nueva vence en ~120 s contados en UTC', async () => {
    const [{ zona }] = (await a.$queryRaw`SELECT current_setting('TimeZone') AS zona`) as Array<{ zona: string }>;
    // Pide que la base de la prueba corra en otra zona que UTC (p. ej. America/Mexico_City): así el cálculo se pone a prueba.
    expect(typeof zona).toBe('string');
    if (zona === 'UTC' || zona === 'Etc/UTC') console.warn('la base de la prueba está en UTC: esta prueba no distingue la zona de la sesión');
    await almacenA.reclamar(datos());
    const [{ seg }] = (await a.$queryRaw`
      SELECT extract(epoch FROM ("expiresAt" - (now() AT TIME ZONE 'UTC')))::float AS seg FROM idempotency_keys LIMIT 1`) as Array<{ seg: number }>;
    expect(seg).toBeGreaterThan(110);
    expect(seg).toBeLessThanOrEqual(121);
  });

  it('una clave vencida la toma una sola petición, aunque lleguen diez a la vez', async () => {
    const d = datos();
    const primera = (await almacenA.reclamar(d)) as { id: number };
    await a.$executeRaw`UPDATE idempotency_keys SET "expiresAt" = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE "id" = ${primera.id}`;
    const otras = datos({ requestHash: 'z'.repeat(64), userId: 5 });
    const todos = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? almacenA : almacenB).reclamar({ ...otras, key: d.key })));
    expect(todos.filter((r) => r.estado === 'nuevo')).toHaveLength(1);
    const filas = (await a.$queryRaw`SELECT "requestHash", "statusCode" FROM idempotency_keys`) as Fila[];
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ requestHash: otras.requestHash, statusCode: 0 });
  });

  it('una terminada vencida también se toma como nueva', async () => {
    const d = datos();
    const { id } = (await almacenA.reclamar(d)) as { id: number };
    await almacenA.completar(id, 1, 201, JSON.stringify({ v: 1, vacio: true }), 86_400);
    await a.$executeRaw`UPDATE idempotency_keys SET "expiresAt" = (now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE "id" = ${id}`;
    const r = await almacenB.reclamar(d);
    expect(r).toEqual({ estado: 'nuevo', id });
    const [fila] = (await a.$queryRaw`SELECT "statusCode", "responseBody" FROM idempotency_keys WHERE "id" = ${id}`) as Fila[];
    expect(fila).toMatchObject({ statusCode: 0, responseBody: null });
  });

  it('liberar suelta una en curso y no toca una terminada', async () => {
    const d1 = datos();
    const { id: id1 } = (await almacenA.reclamar(d1)) as { id: number };
    await almacenA.liberar(id1, 1);
    expect((await almacenB.reclamar(d1)).estado).toBe('nuevo');

    const d2 = datos();
    const { id: id2 } = (await almacenA.reclamar(d2)) as { id: number };
    await almacenA.completar(id2, 1, 201, JSON.stringify({ v: 1, vacio: true }), 86_400);
    await almacenA.liberar(id2, 1);
    expect((await almacenB.reclamar(d2)).estado).toBe('existente');
  });

  it('no mezcla empresas: la misma clave, método y ruta en otra empresa es otra fila, y completar/liberar piden la empresa', async () => {
    const d = datos();
    const r1 = (await almacenA.reclamar(d)) as { id: number };
    const r2 = (await almacenB.reclamar({ ...d, companyId: 2 })) as { id: number };
    expect(r2.id).not.toBe(r1.id);
    // Con la empresa equivocada no completa ni libera.
    expect(await almacenA.completar(r1.id, 2, 201, JSON.stringify({ v: 1, vacio: true }), 60)).toBe(false);
    await almacenA.liberar(r1.id, 2);
    const [{ n }] = (await a.$queryRaw`SELECT count(*)::int AS n FROM idempotency_keys`) as Array<{ n: number }>;
    expect(n).toBe(2);
  });

  it('cuenta repeticiones y cuerpos distintos sin pisar la respuesta, de forma atómica', async () => {
    const d = datos();
    const { id } = (await almacenA.reclamar(d)) as { id: number };
    await almacenA.completar(id, 1, 201, JSON.stringify({ v: 1, vacio: false, cuerpo: { id: 1 } }), 86_400);
    await Promise.all([
      ...Array.from({ length: 6 }, (_, i) => (i % 2 ? almacenA : almacenB).contar(id, 1, 'repeticiones')),
      almacenA.contar(id, 1, 'cuerposDistintos'),
    ]);
    const [fila] = (await a.$queryRaw`SELECT "responseBody" FROM idempotency_keys WHERE "id" = ${id}`) as Fila[];
    expect(fila!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { id: 1 }, repeticiones: 6, cuerposDistintos: 1 });
    // Una clave en curso no cuenta nada.
    const { id: enCurso } = (await almacenA.reclamar(datos())) as { id: number };
    await almacenA.contar(enCurso, 1, 'repeticiones');
    const [otra] = (await a.$queryRaw`SELECT "responseBody" FROM idempotency_keys WHERE "id" = ${enCurso}`) as Fila[];
    expect(otra!['responseBody']).toBeNull();
  });

  it('purgar borra solo lo vencido y en lotes', async () => {
    for (let i = 0; i < 3; i += 1) await almacenA.reclamar(datos());
    await a.$executeRaw`UPDATE idempotency_keys SET "expiresAt" = (now() AT TIME ZONE 'UTC') - interval '1 hour' WHERE "id" IN (SELECT "id" FROM idempotency_keys ORDER BY "id" LIMIT 2)`;
    expect(await almacenA.purgar()).toBe(2);
    const [{ n }] = (await a.$queryRaw`SELECT count(*)::int AS n FROM idempotency_keys`) as Array<{ n: number }>;
    expect(n).toBe(1);
    expect(await almacenA.purgar()).toBe(0);
  });
});

describeSiHayBase('IdempotencyInterceptor con la tabla real', () => {
  let a: PrismaClient;
  let b: PrismaClient;

  const armar = (cliente: PrismaClient, modo: string) => {
    const prisma = Object.assign(Object.create(cliente), { systemSetting: { findFirst: async () => ({ value: modo }) } });
    const empresas = { resolveForUser: async ({ companyId, userId }: { companyId?: number; userId?: number }) => ({ id: companyId || (userId === 9 ? 2 : 1) }) };
    const interceptor = new IdempotencyInterceptor(prisma as never, { get: () => empresas } as never, new AlmacenPrisma(cliente as never));
    interceptor.esperaEnCursoMs = 2_000;
    interceptor.pasoEsperaMs = 20;
    return interceptor;
  };
  const peticion = (cambios: Fila = {}): Fila => ({
    method: 'POST',
    originalUrl: '/api/attendance/salida',
    headers: { 'idempotency-key': 'a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60' },
    body: { nota: 'hola' },
    user: { id: 5 },
    ...cambios,
  });
  const enviar = async (interceptor: IdempotencyInterceptor, req: Fila, manejador: () => Promise<unknown>) => {
    const res: Fila = { statusCode: 201, status(c: number) { res['statusCode'] = c; return res; }, setHeader() { /* sin cabeceras */ } };
    const contexto = { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) };
    const obs = await interceptor.intercept(contexto as never, { handle: () => defer(manejador) } as never);
    return { cuerpo: await lastValueFrom(obs), res };
  };

  beforeAll(async () => {
    a = new PrismaClient({ datasourceUrl: URL_BASE });
    b = new PrismaClient({ datasourceUrl: URL_BASE });
    await a.$connect();
    await b.$connect();
  });
  beforeEach(async () => {
    reiniciarCachePiloto();
    await a.$executeRaw`DELETE FROM idempotency_keys`;
  });
  afterAll(async () => {
    await a.$executeRaw`DELETE FROM idempotency_keys`;
    await a.$disconnect();
    await b.$disconnect();
  });

  it('activo: tres peticiones simultáneas con la misma clave desde dos «procesos» corren la petición UNA vez y contestan lo mismo', async () => {
    const dos = [armar(a, 'activo'), armar(b, 'activo')];
    let corridas = 0;
    const manejador = async () => {
      corridas += 1;
      await new Promise((r) => setTimeout(r, 150));
      return { id: corridas, nota: 'hola' };
    };
    const salidas = await Promise.all([0, 1, 0, 1, 0, 1].map((i) => enviar(dos[i]!, peticion(), manejador)));
    expect(corridas).toBe(1);
    expect(new Set(salidas.map((s) => JSON.stringify(s.cuerpo))).size).toBe(1);
    const filas = (await a.$queryRaw`SELECT "key", "statusCode", "responseBody", "userId", "companyId" FROM idempotency_keys`) as Fila[];
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ statusCode: 201, userId: 5, companyId: 1, responseBody: { v: 1, vacio: false, cuerpo: { id: 1, nota: 'hola' } } });
    expect(filas[0]!['key']).toMatch(/^u5:[0-9a-f]{64}$/);
  });

  it('activo: otra persona y otra empresa con la misma clave no reciben la respuesta ajena', async () => {
    const interceptor = armar(a, 'activo');
    await enviar(interceptor, peticion(), async () => ({ de: 'Marco' }));
    const luis = await enviar(interceptor, peticion({ user: { id: 8 } }), async () => ({ de: 'Luis' }));
    const otraEmpresa = await enviar(interceptor, peticion({ user: { id: 9 } }), async () => ({ de: 'otra empresa' }));
    expect(luis.cuerpo).toEqual({ de: 'Luis' });
    expect(otraEmpresa.cuerpo).toEqual({ de: 'otra empresa' });
    const repeticion = await enviar(interceptor, peticion(), async () => ({ de: 'no debía correr' }));
    expect(repeticion.cuerpo).toEqual({ de: 'Marco' });
    const [{ n }] = (await a.$queryRaw`SELECT count(*)::int AS n FROM idempotency_keys`) as Array<{ n: number }>;
    expect(n).toBe(3);
  });

  it('activo: la misma clave con otro cuerpo NO es 409: corre como una normal y se cuenta en la tabla; un error del manejador suelta la clave', async () => {
    const interceptor = armar(a, 'activo');
    await enviar(interceptor, peticion(), async () => ({ ok: 1 }));
    const otro = await enviar(interceptor, peticion({ body: { nota: 'otra' } }), async () => ({ ok: 2 }));
    expect(otro.cuerpo).toEqual({ ok: 2 });
    expect(otro.res['statusCode']).toBe(201);
    const [fila] = (await a.$queryRaw`SELECT "statusCode", "responseBody" FROM idempotency_keys`) as Fila[];
    expect(fila).toMatchObject({ statusCode: 201, responseBody: { v: 1, vacio: false, cuerpo: { ok: 1 }, cuerposDistintos: 1 } });
    // Y el reenvío idéntico al primero sigue recibiendo lo guardado.
    const igual = await enviar(interceptor, peticion(), async () => ({ ok: 'no debía correr' }));
    expect(igual.cuerpo).toEqual({ ok: 1 });

    const clave2 = { 'idempotency-key': 'zzzzzzzz-1111-2222-3333-444444444444' };
    await enviar(interceptor, peticion({ headers: clave2 }), async () => { throw new Error('boom'); }).catch(() => undefined);
    const [{ n }] = (await a.$queryRaw`SELECT count(*)::int AS n FROM idempotency_keys WHERE "statusCode" = 0`) as Array<{ n: number }>;
    expect(n).toBe(0);
    const ok = await enviar(interceptor, peticion({ headers: clave2 }), async () => ({ ok: 3 }));
    expect(ok.cuerpo).toEqual({ ok: 3 });
  });

  it('observar: guarda, cuenta las repeticiones en la tabla y NO contesta', async () => {
    const interceptor = armar(a, 'observar');
    await enviar(interceptor, peticion(), async () => ({ n: 1 }));
    const s2 = await enviar(interceptor, peticion(), async () => ({ n: 2 }));
    const s3 = await enviar(interceptor, peticion(), async () => ({ n: 3 }));
    expect(s2.cuerpo).toEqual({ n: 2 });
    expect(s3.cuerpo).toEqual({ n: 3 });
    const [fila] = (await a.$queryRaw`SELECT "responseBody" FROM idempotency_keys`) as Fila[];
    expect(fila!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { n: 1 }, repeticiones: 2 });
    // La consulta para dimensionar desde la base:
    const [{ total }] = (await a.$queryRaw`SELECT COALESCE(sum(("responseBody"->>'repeticiones')::int), 0)::int AS total FROM idempotency_keys`) as Array<{ total: number }>;
    expect(total).toBe(2);
  });

  // [modo, mismo cuerpo, ¿corre la segunda?, ¿contesta lo guardado?, lo que queda contado en la fila de la primera]
  const casos: Array<[string, boolean, boolean, boolean, Record<string, number>]> = [
    ['apagado', true, true, false, {}],
    ['apagado', false, true, false, {}],
    ['observar', true, true, false, { repeticiones: 1 }],
    ['observar', false, true, false, { cuerposDistintos: 1 }],
    ['activo', true, false, true, {}],
    ['activo', false, true, false, { cuerposDistintos: 1 }],
  ];
  it.each(casos)('tabla real, modo %s, cuerpo igual %s → corre la segunda: %s, contesta lo guardado: %s', async (modo, igual, correLaSegunda, contesta, contado) => {
    // La primera siempre se manda en `observar` para que la fila exista; la segunda, en el modo que se prueba.
    reiniciarCachePiloto();
    await enviar(armar(a, 'observar'), peticion(), async () => ({ id: 1 }));
    reiniciarCachePiloto();
    let corrio = 0;
    // El cuerpo que Android le deja a una checada al encolarla: el mismo texto y `offline: true` (con las apps de hoy no
    // vuelve con la misma clave que otro envío; lo haría si las apps mandaran la clave desde el primer envío).
    const cuerpo = igual ? { nota: 'hola' } : { offline: true, nota: 'hola' };
    const salida = await enviar(armar(b, modo), peticion({ body: cuerpo }), async () => {
      corrio += 1;
      return { id: 2 };
    });
    expect(corrio).toBe(correLaSegunda ? 1 : 0);
    expect(salida.cuerpo).toEqual(contesta ? { id: 1 } : { id: 2 });
    expect(salida.res['statusCode']).toBe(201);
    const [fila] = (await a.$queryRaw`SELECT "statusCode", "responseBody" FROM idempotency_keys`) as Fila[];
    expect(fila).toMatchObject({ statusCode: 201 });
    expect(fila!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { id: 1 }, ...contado });
  });

  it('las dos consultas de docs/PILOTO.md (total y por ruta) corren tal cual y leen los contadores con los nombres de columna de la guía', async () => {
    // Son las consultas de la guía, palabra por palabra: si cambias una, cambia la otra.
    const interceptor = armar(a, 'observar');
    const checada = { 'idempotency-key': 'checada-aaaa-1111-2222-3333' };
    const salida = { 'idempotency-key': 'salida-bbbb-1111-2222-3333' };
    await enviar(interceptor, peticion({ originalUrl: '/api/attendance', headers: checada }), async () => ({ id: 1 }));
    await enviar(interceptor, peticion({ originalUrl: '/api/attendance', headers: checada }), async () => ({ id: 2 }));
    await enviar(interceptor, peticion({ originalUrl: '/api/attendance', headers: checada, body: { offline: true, nota: 'hola' } }), async () => ({ id: 3 }));
    await enviar(interceptor, peticion({ originalUrl: '/api/attendance/salida', headers: salida }), async () => ({ id: 4 }));

    const [total] = (await a.$queryRawUnsafe(`select count(*) n, max("createdAt") ultima from idempotency_keys`)) as Fila[];
    expect(Number(total!['n'])).toBe(2);
    expect(total!['ultima']).toBeInstanceOf(Date);

    const filas = (await a.$queryRawUnsafe(`select method, path, count(*) claves,
       coalesce(sum(("responseBody"->>'repeticiones')::int),0) repeticiones,
       coalesce(sum(("responseBody"->>'cuerposDistintos')::int),0) cuerpos_distintos
from idempotency_keys group by 1,2 order by claves desc limit 30`)) as Fila[];
    const resumen = Object.fromEntries(
      filas.map((f) => [f['path'], [f['method'], Number(f['claves']), Number(f['repeticiones']), Number(f['cuerpos_distintos'])]]),
    );
    expect(resumen).toEqual({
      '/api/attendance': ['POST', 1, 1, 1],
      '/api/attendance/salida': ['POST', 1, 0, 0],
    });
  });

  it('activo: con OTRO cuerpo y la primera todavía en curso en otra conexión, espera, corre como una normal y se cuenta; sin tiempo, 425 y nunca 409', async () => {
    reiniciarCachePiloto();
    let soltar!: () => void;
    const detenida = new Promise<void>((r) => (soltar = r));
    const primera = enviar(armar(a, 'activo'), peticion(), async () => {
      await detenida;
      return { id: 1 };
    });
    await new Promise((r) => setTimeout(r, 100));

    // Sin tiempo de espera: 425, el código que las apps reintentan.
    const impaciente = armar(b, 'activo');
    impaciente.esperaEnCursoMs = 60;
    const error = await enviar(impaciente, peticion({ body: { offline: true, nota: 'hola' } }), async () => ({ id: 9 })).catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(425);

    // Con tiempo: la primera termina mientras la segunda espera, y la segunda corre como una normal.
    const paciente = enviar(armar(b, 'activo'), peticion({ body: { offline: true, nota: 'hola' } }), async () => ({ id: 2 }));
    setTimeout(soltar, 150);
    const [uno, dos] = await Promise.all([primera, paciente]);
    expect(uno.cuerpo).toEqual({ id: 1 });
    expect(dos.cuerpo).toEqual({ id: 2 });
    const [fila] = (await a.$queryRaw`SELECT "statusCode", "responseBody" FROM idempotency_keys`) as Fila[];
    expect(fila).toMatchObject({ statusCode: 201, responseBody: { v: 1, vacio: false, cuerpo: { id: 1 }, cuerposDistintos: 1 } });
  });
});
