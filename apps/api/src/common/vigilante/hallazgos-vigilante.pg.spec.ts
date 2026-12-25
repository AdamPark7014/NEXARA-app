/**
 * Los hallazgos del vigilante contra un Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`). Comprueba lo que la base
 * de mentira no puede: que el SQL de verdad abra, sume, cierre y reabra; que `descartado` no se reabra solo; que una
 * regla cortada por su tope no cierre nada; que las horas queden en UTC aunque la sesión de Postgres esté en otra zona;
 * que dos procesos revisando a la vez no se estorben; y que una tabla que no existe no tumbe la revisión.
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:55641/nxbase npx jest --runInBand src/common/vigilante/hallazgos-vigilante.pg
 *
 * La URL apunta a una base YA MIGRADA y desechable (ver `common/piloto/base-desechable.ts`: cada prueba trabaja en una
 * copia que se borra). Las reglas de prueba miran `system_settings` (categoría `prueba`): ahí se rompe y se arregla
 * un «registro» con solo cambiar su `value`.
 */
import { Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { conBaseDesechable } from '../piloto/base-desechable';
import { MUESTRA_VIGILANTE, VigilanteReglasService, type ResultadoRegla } from './vigilante-reglas.service';
import { REGLAS_VIGILANTE, type ReglaVigilante } from './reglas-vigilante';

const CLAVE_REGLAS = 'piloto.vigilante_reglas';
const CLAVE_HALLAZGOS = 'piloto.vigilante_hallazgos';

const reglaDe = (id: string, categoria: string, extra: Partial<ReglaVigilante> = {}): ReglaVigilante => ({
  id,
  area: 'actividades',
  debe: 'Ningún ajuste de prueba está roto.',
  tipo: 'Activity',
  sql: `SELECT id FROM system_settings WHERE category = '${categoria}' AND value = 'roto'`,
  importante: false,
  arregloSeguro: false,
  ...extra,
});
const T1 = reglaDe('T1', 'prueba');
const T5 = reglaDe('T5', 'prueba2');
/** Una regla que falla (la tabla no existe): sale «sin dato». */
const T2 = reglaDe('T2', 'prueba', { sql: 'SELECT id FROM tabla_que_no_existe' });
/** Una regla cuya consulta sí trae la empresa. */
const T4 = reglaDe('T4', 'prueba', { sql: `SELECT id, "companyId" FROM system_settings WHERE category = 'prueba' AND value = 'roto' AND "companyId" IS NOT NULL` });

conBaseDesechable('hallazgos del vigilante contra Postgres real', (base) => {
  let avisos: jest.SpyInstance;
  let n = 0;
  beforeEach(() => {
    reiniciarCachePiloto();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  const servicio = (cliente: PrismaClient = base.prisma) => new VigilanteReglasService(cliente as never);
  const prender = async (hallazgos: string | null, reglas: string | null = 'observar') => {
    reiniciarCachePiloto();
    for (const [key, value] of [[CLAVE_REGLAS, reglas], [CLAVE_HALLAZGOS, hallazgos]] as const) {
      await base.prisma.systemSetting.deleteMany({ where: { key } });
      if (value !== null) await base.prisma.systemSetting.create({ data: { key, value, category: 'piloto' } });
    }
  };
  const ajuste = async (valor = 'roto', categoria = 'prueba', companyId: number | null = null) =>
    (await base.prisma.systemSetting.create({ data: { key: `prueba.${++n}.${categoria}`, value: valor, category: categoria, companyId } })).id;
  const poner = (id: number, value: string) => base.prisma.systemSetting.update({ where: { id }, data: { value } });
  const revisar = async (reglas: ReglaVigilante[] = [T1], svc = servicio()) => (await svc.resumen(Date.now(), true, reglas)).reglas;
  const tabla = () => base.prisma.pilotoHallazgo.findMany({ orderBy: [{ reglaId: 'asc' }, { registroId: 'asc' }] });
  const de = async (reglaId: string, registroId: number) => (await tabla()).find((h) => h.reglaId === reglaId && h.registroId === registroId)!;
  const cerca = (fecha: Date | null, ms = 120_000) => fecha !== null && Math.abs(Date.now() - fecha.getTime()) < ms;

  it('ciclo de vida: nuevo, visto otra vez, resuelto, reabierto y descartado (que no se reabre solo)', async () => {
    await prender('activo');
    const a = await ajuste();
    const b = await ajuste();

    // 1. Nuevo: un renglón por regla y registro, abierto, con su tipo y con la hora en UTC.
    let [r] = await revisar();
    const nuevoA = await de('T1', a);
    expect(await tabla()).toHaveLength(2);
    expect(nuevoA).toMatchObject({ estado: 'abierto', veces: 1, reaperturas: 0, tipo: 'Activity', companyId: null, resueltoAt: null, descartadoAt: null, nota: null });
    // La sesión de este Postgres está en America/Mexico_City (UTC-6): si se guardara la hora local, estaría 6 h corrida.
    expect(cerca(nuevoA.primeraVezAt)).toBe(true);
    expect(cerca(nuevoA.ultimaVezAt)).toBe(true);
    expect(r).toMatchObject({ estado: 'rota', rotos: 2, abiertos: 2 });
    expect(r!.desde).toBe(nuevoA.primeraVezAt.toISOString());

    // 2. Visto otra vez: sube `veces` y `ultimaVezAt`; la primera vez no se mueve.
    await new Promise((x) => setTimeout(x, 30));
    await revisar();
    const dosA = await de('T1', a);
    expect(dosA).toMatchObject({ veces: 2, estado: 'abierto' });
    expect(dosA.primeraVezAt).toEqual(nuevoA.primeraVezAt);
    expect(dosA.ultimaVezAt.getTime()).toBeGreaterThan(nuevoA.ultimaVezAt.getTime());
    expect(await tabla()).toHaveLength(2);

    // 3. Resuelto: A deja de salir roto. B sigue.
    await poner(a, 'ok');
    [r] = await revisar();
    const resueltoA = await de('T1', a);
    expect(resueltoA).toMatchObject({ estado: 'resuelto', veces: 2, reaperturas: 0 });
    expect(cerca(resueltoA.resueltoAt)).toBe(true);
    expect(await de('T1', b)).toMatchObject({ estado: 'abierto', veces: 3 });
    expect(r).toMatchObject({ rotos: 1, abiertos: 1 });
    // Seguir sin salir roto no lo toca (ni el contador ni la hora de resuelto).
    await revisar();
    expect(await de('T1', a)).toEqual(resueltoA);

    // 4. Reabierto: A vuelve a romperse. Sube `reaperturas`, borra `resueltoAt` y conserva su primera vez.
    await poner(a, 'roto');
    [r] = await revisar();
    const reabiertoA = await de('T1', a);
    expect(reabiertoA).toMatchObject({ estado: 'abierto', reaperturas: 1, resueltoAt: null, veces: 3 });
    expect(reabiertoA.primeraVezAt).toEqual(nuevoA.primeraVezAt);
    expect(r).toMatchObject({ abiertos: 2 });

    // 5. Descartado por una persona (falso positivo): ya no se reabre ni se cierra solo; sigue contando veces.
    const hecho = await servicio().hallazgos.descartar((await de('T1', b)).id, 7, 'excepción aceptada por RH');
    expect(hecho.yaDescartado).toBe(false);
    const descartado = await de('T1', b);
    expect(descartado).toMatchObject({ estado: 'descartado', descartadoPorId: 7, nota: 'excepción aceptada por RH' });
    expect(cerca(descartado.descartadoAt)).toBe(true);
    [r] = await revisar();
    expect(await de('T1', b)).toMatchObject({ estado: 'descartado', veces: descartado.veces + 1, reaperturas: 0 });
    expect(r).toMatchObject({ abiertos: 1 });
    await poner(b, 'ok');
    await revisar();
    expect(await de('T1', b)).toMatchObject({ estado: 'descartado', resueltoAt: null });
    await poner(b, 'roto');
    await revisar();
    expect(await de('T1', b)).toMatchObject({ estado: 'descartado', reaperturas: 0, resueltoAt: null });

    // Descartar otra vez no cambia la primera nota ni quién la puso.
    const otra = await servicio().hallazgos.descartar(descartado.id, 9, 'otra nota');
    expect(otra).toMatchObject({ yaDescartado: true, hallazgo: { nota: 'excepción aceptada por RH', descartadoPorId: 7 } });
    expect(avisos.mock.calls).toEqual([]);
  });

  it('un hallazgo ya resuelto también se puede descartar', async () => {
    await prender('activo');
    const a = await ajuste();
    await revisar();
    await poner(a, 'ok');
    await revisar();
    expect((await de('T1', a)).estado).toBe('resuelto');
    await servicio().hallazgos.descartar((await de('T1', a)).id, 3, 'ya no importa');
    await poner(a, 'roto');
    await revisar();
    expect(await de('T1', a)).toMatchObject({ estado: 'descartado', reaperturas: 0 });
  });

  it('una regla cortada por su tope NO cierra nada; una completa de la misma revisión sí; al leerse entera cierra todo', async () => {
    await prender('activo');
    const originales = [await ajuste(), await ajuste(), await ajuste()];
    const cinco = [await ajuste('roto', 'prueba2'), await ajuste('roto', 'prueba2')];
    await revisar([T1, T5]);
    expect((await tabla()).filter((h) => h.estado === 'abierto')).toHaveLength(5);

    // T1 pasa a tener 63 rotos (más que el tope de 50 + 1): la consulta se corta. T5 se arregla del todo.
    const nuevos: number[] = [];
    for (let i = 0; i < 60; i++) nuevos.push(await ajuste());
    for (const id of cinco) await poner(id, 'ok');
    const resultados = await revisar([T1, T5]);
    expect(resultados[0]).toMatchObject({ id: 'T1', estado: 'rota', hayMas: true, rotos: MUESTRA_VIGILANTE });
    const filas = await tabla();
    // Lo que no vino en la muestra de T1 NO está resuelto: ninguna fila de T1 se cerró.
    expect(filas.filter((h) => h.reglaId === 'T1' && h.estado === 'resuelto')).toEqual([]);
    expect(filas.filter((h) => h.reglaId === 'T1').length).toBeGreaterThanOrEqual(MUESTRA_VIGILANTE + 1);
    expect(filas.filter((h) => h.reglaId === 'T1').every((h) => h.estado === 'abierto')).toBe(true);
    // T5 se leyó completa y ya no sale: se cerró.
    expect(filas.filter((h) => h.reglaId === 'T5').map((h) => h.estado)).toEqual(['resuelto', 'resuelto']);

    // Cuando por fin se leen enteras (y ya no sale ninguna), se cierra todo lo abierto de T1.
    for (const id of [...originales, ...nuevos]) await poner(id, 'ok');
    const [t1] = await revisar([T1]);
    expect(t1).toMatchObject({ estado: 'cumple', abiertos: 0, desde: null });
    expect((await tabla()).filter((h) => h.reglaId === 'T1' && h.estado === 'abierto')).toEqual([]);
  });

  it('una regla sin dato (falla) conserva lo que tenía abierto y enseña cuántos hay', async () => {
    await prender('activo');
    await base.prisma.pilotoHallazgo.create({ data: { reglaId: 'T2', registroId: 41, tipo: 'Activity' } });
    const [r] = await revisar([T2]);
    expect(r).toMatchObject({ id: 'T2', estado: 'sin_dato', abiertos: 1 });
    expect(await de('T2', 41)).toMatchObject({ estado: 'abierto', veces: 1, resueltoAt: null });
  });

  it('guarda la empresa cuando la consulta la trae, y una vista posterior sin empresa no la borra', async () => {
    await prender('activo');
    const conEmpresa = await ajuste('roto', 'prueba', 1);
    const sinEmpresa = await ajuste();
    await revisar([T4]);
    expect(await de('T4', conEmpresa)).toMatchObject({ companyId: 1, tipo: 'Activity' });
    expect(await tabla()).toHaveLength(1);
    await revisar([T1]);
    expect(await de('T1', sinEmpresa)).toMatchObject({ companyId: null });
    expect(await de('T1', conEmpresa)).toMatchObject({ companyId: null });
    // La misma regla, otra vez con empresa, la completa donde faltaba; y una vez puesta no se cambia.
    await base.prisma.pilotoHallazgo.update({ where: { reglaId_registroId: { reglaId: 'T1', registroId: conEmpresa } }, data: { companyId: 1 } });
    await revisar([T1]);
    expect(await de('T1', conEmpresa)).toMatchObject({ companyId: 1, veces: 2 });
  });

  it('una regla de verdad del catálogo trae la empresa del registro roto y no tiene tipo cuando habla de otra tabla', async () => {
    await prender('activo');
    const persona = await base.prisma.user.findFirstOrThrow({ select: { id: true } });
    await base.prisma.$executeRawUnsafe(`INSERT INTO "AttendanceDay" ("userId", "date", "isOpen", "companyId") VALUES (${persona.id}, '2026-01-02', true, 1)`);
    const jornadaId = Number((await base.prisma.$queryRawUnsafe<Array<{ id: number }>>('SELECT id FROM "AttendanceDay"'))[0]!.id);
    const reglas = REGLAS_VIGILANTE.filter((r) => ['R11', 'R12'].includes(r.id));
    expect(reglas).toHaveLength(2);
    const r = await revisar([...reglas]);
    expect(r.map((x) => `${x.id}:${x.estado}`)).toEqual(['R11:rota', 'R12:rota']);
    expect(await tabla()).toMatchObject([
      { reglaId: 'R11', registroId: jornadaId, companyId: 1, tipo: null, estado: 'abierto' },
      { reglaId: 'R12', registroId: jornadaId, companyId: 1, tipo: null, estado: 'abierto' },
    ]);
  });

  it('R13 de verdad (mira solo los últimos 60 días): un registro roto que envejece fuera de la ventana NO se da por resuelto', async () => {
    await prender('activo');
    const persona = await base.prisma.user.findFirstOrThrow({ select: { id: true } });
    const r13 = REGLAS_VIGILANTE.find((r) => r.id === 'R13')!;
    expect(r13.ventanaMovil).toBe(true);
    // Una salida ANTERIOR a su entrada, hace 3 días: lo que R13 busca.
    await base.prisma.$executeRawUnsafe(
      `INSERT INTO "Attendance" ("userId", "type", "timestamp", "companyId", "workDate") VALUES
         (${persona.id}, 'entrada', now() - interval '3 days', 1, (now() - interval '3 days')::date),
         (${persona.id}, 'salida',  now() - interval '3 days 2 hours', 1, (now() - interval '3 days')::date)`,
    );
    const salidaId = Number((await base.prisma.$queryRawUnsafe<Array<{ id: number }>>(`SELECT id FROM "Attendance" WHERE type = 'salida' AND "userId" = ${persona.id}`))[0]!.id);

    let [r] = await revisar([r13]);
    expect(r).toMatchObject({ id: 'R13', estado: 'rota', rotos: 1, abiertos: 1 });
    expect(await de('R13', salidaId)).toMatchObject({ estado: 'abierto', companyId: 1, tipo: null, veces: 1 });

    // Nadie lo corrige y pasan los días: el registro cumple 90 días y la consulta ya no lo devuelve. Eso NO es estar arreglado.
    await base.prisma.$executeRawUnsafe(`UPDATE "Attendance" SET "timestamp" = "timestamp" - interval '87 days', "workDate" = "workDate" - 87 WHERE "userId" = ${persona.id}`);
    [r] = await revisar([r13]);
    expect(r).toMatchObject({ id: 'R13', estado: 'cumple', rotos: 0, abiertos: 1 });
    expect(await de('R13', salidaId)).toMatchObject({ estado: 'abierto', resueltoAt: null, veces: 1, reaperturas: 0 });
    // Seguir sin salir tampoco lo cierra, las veces que se revise.
    await revisar([r13]);
    expect(await de('R13', salidaId)).toMatchObject({ estado: 'abierto', resueltoAt: null });

    // Control: con la misma consulta y la misma ausencia, pero SIN la bandera, sí se daría por resuelto. La bandera es lo único que cambia.
    [r] = await revisar([{ ...r13, ventanaMovil: false }]);
    expect(await de('R13', salidaId)).toMatchObject({ estado: 'resuelto' });
    expect(r).toMatchObject({ estado: 'cumple', abiertos: 0 });

    // Y una persona puede cerrar a mano uno que sigue abierto (la salida de R13 cuando de verdad se corrigió el dato).
    await base.prisma.$executeRawUnsafe(`UPDATE piloto_hallazgos SET estado = 'abierto', "resueltoAt" = NULL WHERE "reglaId" = 'R13'`);
    const cerrado = await servicio().hallazgos.descartar((await de('R13', salidaId)).id, 7, 'corregido en la jornada');
    expect(cerrado).toMatchObject({ yaDescartado: false, hallazgo: { estado: 'descartado', nota: 'corregido en la jornada' } });
    expect(avisos.mock.calls).toEqual([]);
  });

  it('apagado y observar no escriben ni una fila; los resultados salen sin los campos nuevos', async () => {
    const a = await ajuste();
    for (const modo of [null, 'apagado', 'observar']) {
      await prender(modo);
      const [r] = await revisar();
      expect(r).toMatchObject({ estado: 'rota', rotos: 1 });
      expect(Object.keys(r!)).toEqual(['id', 'area', 'debe', 'importante', 'arregloSeguro', 'estado', 'rotos', 'hayMas', 'muestra', 'ms', 'pasa']);
      expect(await tabla()).toEqual([]);
    }
    expect(await servicio().hallazgos.listar({})).toMatchObject({ modo: 'observar', tablaDisponible: true, total: 0 });
    await prender('apagado');
    expect(await servicio().hallazgos.listar({})).toMatchObject({ modo: 'apagado', tablaDisponible: null });
    expect(a).toBeGreaterThan(0);
  });

  it('si la tabla no existe: apagado y observar ni se enteran; activo avisa UNA vez y la revisión sale igual que sin tabla', async () => {
    await ajuste();
    await base.prisma.$executeRawUnsafe('DROP TABLE piloto_hallazgos');
    await prender('apagado');
    const [sinTabla] = await revisar();
    await prender('observar');
    await revisar();
    expect(avisos.mock.calls).toEqual([]);

    await prender('activo');
    const svc = servicio();
    const [r] = await revisar([T1], svc);
    expect(Object.keys(r!)).toEqual(Object.keys(sinTabla!));
    expect({ ...r, ms: 0 }).toEqual({ ...sinTabla, ms: 0 });
    await revisar([T1], svc);
    const textos = avisos.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith('hallazgos:'));
    expect(textos).toHaveLength(1);
    expect(textos[0]).toContain('falta la tabla piloto_hallazgos');
    // Las rutas tampoco tumban: lista vacía con la tabla caída; descartar responde 503.
    expect(await svc.hallazgos.listar({})).toMatchObject({ modo: 'activo', tablaDisponible: false, total: 0 });
    await expect(svc.hallazgos.descartar(1, 1, 'x')).rejects.toMatchObject({ status: 503 });
  });

  it('dos procesos revisando a la vez no se estorban: ni errores ni renglones repetidos; cada revisión suma una vez', async () => {
    await prender('activo');
    const ids: number[] = [];
    for (let i = 0; i < 30; i++) ids.push(await ajuste());
    const otro = new PrismaClient({ datasourceUrl: base.url, log: [], errorFormat: 'minimal' });
    try {
      const a = servicio();
      const b = servicio(otro);
      const serie = async (svc: VigilanteReglasService) => {
        for (let i = 0; i < 5; i++) await revisar([T1], svc);
      };
      await Promise.all([serie(a), serie(b)]);
      const filas = await tabla();
      expect(filas).toHaveLength(30);
      expect(filas.every((h) => h.veces === 10 && h.estado === 'abierto')).toBe(true);
      expect(avisos.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith('hallazgos:'))).toEqual([]);
    } finally {
      await otro.$disconnect();
    }
  });

  it('dos procesos que ven cosas DISTINTAS y se cierran lo del otro a la vez no se traban (el candado de transacción los pone en fila)', async () => {
    await prender('activo');
    // 80 en total: cada mitad (<= 50) se lee COMPLETA y por eso cierra lo de la otra.
    for (let i = 0; i < 80; i++) await ajuste();
    const mitad = (resto: number) => reglaDe('T1', 'prueba', { sql: `SELECT id FROM system_settings WHERE category = 'prueba' AND value = 'roto' AND id % 2 = ${resto}` });
    const otro = new PrismaClient({ datasourceUrl: base.url, log: [], errorFormat: 'minimal' });
    try {
      const a = servicio();
      const b = servicio(otro);
      const serie = async (svc: VigilanteReglasService, resto: number) => {
        for (let i = 0; i < 25; i++) await revisar([mitad(resto)], svc);
      };
      await Promise.all([serie(a, 0), serie(b, 1)]);
      expect(avisos.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith('hallazgos:'))).toEqual([]);
      const filas = await tabla();
      expect(filas).toHaveLength(80);
      expect(filas.every((h) => h.veces >= 1)).toBe(true);
    } finally {
      await otro.$disconnect();
    }
  });

  it('las 43 reglas de verdad corren contra el esquema migrado y lo que dicen cuadra con la tabla', async () => {
    await prender('activo');
    const svc = servicio();
    const r = await svc.resumen(Date.now(), true);
    expect(r.reglas).toHaveLength(43);
    expect(r.reglas.filter((x) => x.estado === 'sin_dato').map((x) => x.id)).toEqual([]);
    const filas = await tabla();
    for (const regla of r.reglas as ResultadoRegla[]) {
      const abiertas = filas.filter((h) => h.reglaId === regla.id && h.estado === 'abierto').length;
      expect(`${regla.id}: ${regla.abiertos}`).toBe(`${regla.id}: ${abiertas}`);
      if (!regla.hayMas) expect(`${regla.id}: ${abiertas}`).toBe(`${regla.id}: ${regla.rotos}`);
    }
  });

  it('GET /api/vigilante/hallazgos: filtra por regla y estado, pagina, cuenta y trae la ruta del registro', async () => {
    await prender('activo');
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) ids.push(await ajuste());
    const cuatro = await ajuste('roto', 'prueba2');
    await revisar([T1, T5]);
    await poner(ids[0]!, 'ok');
    await poner(cuatro, 'ok');
    await revisar([T1, T5]);
    const svc = servicio();
    await svc.hallazgos.descartar((await de('T1', ids[1]!)).id, 5, 'falso positivo');

    const todo = await svc.hallazgos.listar({});
    expect(todo).toMatchObject({ modo: 'activo', tablaDisponible: true, total: 6, pagina: 1, limite: 50, conteo: { abierto: 3, resuelto: 2, descartado: 1 } });
    const abiertosT1 = await svc.hallazgos.listar({ regla: 'T1', estado: 'abierto' });
    expect(abiertosT1.total).toBe(3);
    expect(abiertosT1.hallazgos.map((h) => h.registroId).sort()).toEqual(ids.slice(2).sort());
    expect(abiertosT1.hallazgos[0]).toMatchObject({ reglaId: 'T1', tipo: 'Activity', ruta: expect.stringMatching(/^\/erp\/actividades\/\d+$/), estado: 'abierto', veces: 2 });
    expect(abiertosT1.hallazgos[0]!.primeraVezAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    // Una regla que no está en el catálogo real igual sale (con `debe` nulo).
    expect(abiertosT1.hallazgos[0]!.debe).toBeNull();
    const pagina1 = await svc.hallazgos.listar({ limite: 4, pagina: 1 });
    const pagina2 = await svc.hallazgos.listar({ limite: 4, pagina: 2 });
    expect(pagina1.hallazgos).toHaveLength(4);
    expect(pagina2.hallazgos).toHaveLength(2);
    expect(new Set([...pagina1.hallazgos, ...pagina2.hallazgos].map((h) => h.id)).size).toBe(6);
    expect((await svc.hallazgos.listar({ estado: 'descartado' })).hallazgos).toMatchObject([{ nota: 'falso positivo', descartadoPorId: 5 }]);
    await expect(svc.hallazgos.descartar(999_999, 5, 'x')).rejects.toMatchObject({ status: 404 });
    // Un id que no cabe en el entero de 32 bits también es 404 (Prisma de verdad lanza al convertirlo: sin la guarda era 503 y un aviso falso).
    for (const id of [2_147_483_648, 99_999_999_999, 0, -3]) await expect(svc.hallazgos.descartar(id, 5, 'x')).rejects.toMatchObject({ status: 404 });
    await expect(svc.hallazgos.descartar(2_147_483_647, 5, 'x')).rejects.toMatchObject({ status: 404 });
    expect(avisos.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith('hallazgos:'))).toEqual([]);
  });
});
