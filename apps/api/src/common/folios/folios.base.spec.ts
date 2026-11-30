import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { ActivitiesService } from '../../activities/activities.service';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FolioService } from '../folio/folio.service';
import { conBaseDesechable } from '../piloto/base-desechable';
import { CLAVES_REGLA, REGLAS, type ModoRegla } from '../reglas-nuevas/reglas-nuevas';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service';
import { runWithTenantAsync } from '../tenant/tenant-context';
import { FoliosService } from './folios.service';

/**
 * Folios con contador contra Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`, ver `common/piloto/base-desechable.ts`):
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nxmolde npx jest --runInBand src/common/folios/folios.base
 *
 * La base molde debe tener TODAS las migraciones aplicadas. Lo que se prueba aquí no se puede probar con dobles: la
 * carrera de dos altas a la vez, el `UPDATE … RETURNING` atómico, el `ON CONFLICT` de la siembra, la transacción que se
 * deshace y el regex del máximo (en una plantilla etiquetada `\d` se cuece a `d`: solo una base de verdad lo delata).
 */

const CLAVE_REGLA = 'folios_contador_actividad';
const REGEX_FIN = '\\d+$';

/** El generador de siempre (`activities.service.ts`, `generateNextAnNumber`), copiado tal cual para compararlo. */
async function viejoMasUno(p: Pick<PrismaClient, '$queryRaw'>, companyId: number): Promise<string> {
  const [ultimo] = await p.$queryRaw<Array<{ anNumber: string }>>`
    SELECT "anNumber" FROM "Activity"
    WHERE "companyId" = ${companyId} AND "anNumber" ~ ${REGEX_FIN}::text
    ORDER BY CAST(substring("anNumber" FROM ${'(\\d+)$'}::text) AS INTEGER) DESC
    LIMIT 1
  `;
  if (!ultimo?.anNumber) return 'AN-0001';
  const m = ultimo.anNumber.match(/^(.*?)(\d+)$/);
  if (!m) return 'AN-0001';
  return `${m[1] || 'AN-'}${String(Number(m[2]) + 1).padStart(m[2]!.length || 4, '0')}`;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

conBaseDesechable('folios con contador contra Postgres real', (base) => {
  const abiertos: PrismaService[] = [];
  let urlPrevia: string | undefined;
  let avisos: jest.SpyInstance;
  let n = 0;

  // Mientras la regla no esté en el catálogo (la agrega el integrador), las pruebas de extremo a extremo la simulan.
  const estabaEnCatalogo = (CLAVES_REGLA as string[]).includes(CLAVE_REGLA);
  beforeAll(() => {
    if (!estabaEnCatalogo) {
      (REGLAS as Record<string, unknown>)[CLAVE_REGLA] = { defecto: 'aprendizaje', dias: 7, descripcion: 'prueba' };
      (CLAVES_REGLA as string[]).push(CLAVE_REGLA);
    }
  });
  afterAll(() => {
    if (!estabaEnCatalogo) {
      delete (REGLAS as Record<string, unknown>)[CLAVE_REGLA];
      const i = (CLAVES_REGLA as string[]).indexOf(CLAVE_REGLA);
      if (i >= 0) (CLAVES_REGLA as string[]).splice(i, 1);
    }
  });

  beforeEach(() => {
    urlPrevia = process.env['DATABASE_URL'];
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(async () => {
    while (abiertos.length) await abiertos.pop()!.onModuleDestroy();
    if (urlPrevia === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = urlPrevia;
    jest.restoreAllMocks();
  });

  /** Un `PrismaService` de producción (con el filtro por empresa) contra la copia de esta prueba. */
  const abrirReal = () => {
    process.env['DATABASE_URL'] = base.url;
    const real = new PrismaService({ emit: jest.fn(), emitToCompany: jest.fn() } as never);
    abiertos.push(real);
    return real;
  };

  async function sembrar() {
    n += 1;
    const p = base.prisma;
    const e1 = await p.companyProfile.create({ data: { legalName: `Empresa ${n}`, rfc: `FOL0101${String(n).padStart(2, '0')}AAA` } });
    const e2 = await p.companyProfile.create({ data: { legalName: `Otra ${n}`, rfc: `FOL0202${String(n).padStart(2, '0')}BBB` } });
    const rol = (await p.role.findFirst({ where: { nombre: 'Rol de prueba' } })) ?? (await p.role.create({ data: { nombre: 'Rol de prueba' } }));
    const dep = await p.department.create({ data: { nombre: 'General', companyId: e1.id } });
    const marco = await p.user.create({
      data: { nombre: 'Marco Prueba', email: `marco${n}@prueba-folios.mx`, passwordHash: 'no-es-una-contrasena', roleId: rol.id, roleKey: 'COLABORADOR', departmentId: dep.id },
    });
    await p.userCompany.create({ data: { userId: marco.id, companyId: e1.id } });
    await p.userCompany.create({ data: { userId: marco.id, companyId: e2.id } });
    const actividad = (companyId: number, anNumber: string, extra: Partial<Prisma.ActivityUncheckedCreateInput> = {}) =>
      p.activity.create({ data: { anNumber, titulo: `Actividad ${anNumber}`, creadoPorId: marco.id, responsableId: marco.id, companyId, ...extra } });
    /** Las altas de un jalón: AN-0001 … AN-<cuantas>. */
    const sembrarActividades = async (companyId: number, cuantas: number) => {
      await p.activity.createMany({
        data: Array.from({ length: cuantas }, (_, i) => ({
          anNumber: `AN-${String(i + 1).padStart(4, '0')}`,
          titulo: `Actividad ${i + 1}`,
          creadoPorId: marco.id,
          responsableId: marco.id,
          companyId,
        })),
      });
    };
    return { e1, e2, marco, actividad, sembrarActividades };
  }

  type ModoOReal = ModoRegla;
  /** Un servicio de reglas de mentira: el modo que se le diga, y anota lo que se cuenta. */
  const reglasFalsas = (modo: ModoOReal) => {
    const cuentas: Array<{ clave: string; companyId: number | null | undefined; chocaria: boolean }> = [];
    const svc = {
      modo: jest.fn(async () => modo),
      decidir: jest.fn(async (clave: string, datos: { companyId?: number | null; chocaria: boolean }) => {
        cuentas.push({ clave, companyId: datos.companyId, chocaria: datos.chocaria });
        return { aplicar: modo === 'activa' && datos.chocaria, modo };
      }),
    };
    return { svc, cuentas };
  };
  const nuevoServicio = (modo: ModoOReal, prisma: unknown = base.prisma) => {
    const reglas = reglasFalsas(modo);
    const folios = new FoliosService(prisma as never, reglas.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE_REGLA]);
    return { folios, ...reglas };
  };
  const contadores = (companyId?: number) =>
    base.prisma.folioCounter.findMany({ where: companyId ? { companyId } : {}, orderBy: [{ companyId: 'asc' }, { serie: 'asc' }] });
  const numeros = (filas: Array<{ anNumber: string }>) => filas.map((f) => Number(f.anNumber.replace('AN-', ''))).sort((a, b) => a - b);

  // ───────────────────────── el contador ─────────────────────────

  it('SIEMBRA desde el máximo real, con lo borrado y sin confundirse con folios de otro prefijo', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 30);
    await s.actividad(s.e1.id, 'AN-0031', { deletedAt: new Date(), deletedById: s.marco.id }); // borrada: su folio sigue ocupado
    await s.actividad(s.e1.id, 'SYS-ADMIN-GASTOS'); // sin dígitos al final: no cuenta
    await s.actividad(s.e1.id, 'OT-9000'); // otro prefijo: no cuenta
    const { folios } = nuevoServicio('activa');

    expect(await contadores(s.e1.id)).toHaveLength(0); // nada escrito hasta que alguien lo usa
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0032');
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0033');
    expect((await contadores(s.e1.id)).map((c) => [c.serie, c.valor])).toEqual([['AN-', 33]]);
  });

  it('SIEMBRA SIMULTÁNEA: 20 altas a la vez en una empresa sin contador dan 20 folios distintos y seguidos', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 806);
    const { folios } = nuevoServicio('activa');

    const dados = await Promise.all(Array.from({ length: 20 }, () => folios.siguienteFolio('ACTIVITY', s.e1.id)));
    expect(new Set(dados).size).toBe(20);
    expect([...dados].sort()).toEqual(Array.from({ length: 20 }, (_, i) => `AN-${String(807 + i).padStart(4, '0')}`));
    expect((await contadores(s.e1.id))[0]!.valor).toBe(826);
  });

  it('DOS EMPRESAS: cada una lleva su contador; el de una no mueve el de la otra', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 5);
    const { folios } = nuevoServicio('activa');

    expect(await folios.siguienteFolio('ACTIVITY', s.e2.id)).toBe('AN-0001');
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0006');
    expect(await folios.siguienteFolio('ACTIVITY', s.e2.id)).toBe('AN-0002');
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0007');
    expect((await contadores()).map((c) => [c.companyId === s.e1.id ? 'e1' : 'e2', c.valor])).toEqual([['e1', 7], ['e2', 2]]);
  });

  it('50 ALTAS SIMULTÁNEAS con el contador: ni repetidos ni huecos ni errores; con «máximo + 1» la carrera existe', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 806);
    const crear = (companyId: number) => (anNumber: string) =>
      base.prisma.activity.create({ data: { anNumber, titulo: 'Alta simultánea', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId } });

    // Lo de siempre, para ver la carrera: varias altas piden el mismo folio y las perdedoras mueren contra el índice único.
    const apagado = nuevoServicio('apagada').folios;
    let perdidas = 0;
    for (let ronda = 0; ronda < 5 && perdidas === 0; ronda++) {
      const resultados = await Promise.allSettled(
        Array.from({ length: 50 }, () => apagado.conFolio('ACTIVITY', s.e1.id, { viejo: () => viejoMasUno(base.prisma, s.e1.id) }, crear(s.e1.id))),
      );
      perdidas += resultados.filter((r) => r.status === 'rejected').length;
      for (const r of resultados) if (r.status === 'rejected') expect((r.reason as { code?: string }).code).toBe('P2002');
    }
    expect(perdidas).toBeGreaterThan(0);

    // Con el contador, en una empresa limpia.
    const otra = await sembrar();
    await otra.sembrarActividades(otra.e1.id, 806);
    const activo = nuevoServicio('activa');
    const resultados = await Promise.allSettled(
      Array.from({ length: 50 }, () => activo.folios.conFolio('ACTIVITY', otra.e1.id, { viejo: () => viejoMasUno(base.prisma, otra.e1.id) }, (f) =>
        base.prisma.activity.create({ data: { anNumber: f, titulo: 'Alta simultánea', creadoPorId: otra.marco.id, responsableId: otra.marco.id, companyId: otra.e1.id } }),
      )),
    );
    expect(resultados.filter((r) => r.status === 'rejected')).toHaveLength(0);
    const filas = await base.prisma.activity.findMany({ where: { companyId: otra.e1.id }, select: { anNumber: true } });
    expect(filas).toHaveLength(856);
    expect(new Set(filas.map((f) => f.anNumber)).size).toBe(856); // ningún repetido
    expect(numeros(filas)).toEqual(Array.from({ length: 856 }, (_, i) => i + 1)); // ningún hueco
    expect(activo.cuentas).toHaveLength(50);
    expect(activo.cuentas.every((c) => c.chocaria)).toBe(true); // en activa cada alta cuenta como aplicada
  });

  it('un folio YA OCUPADO a mano más allá del contador se salta y el contador se pone al día', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 5);
    const { folios } = nuevoServicio('activa');
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0006'); // contador en 6
    await s.actividad(s.e1.id, 'AN-0007'); // alguien lo escribió a mano (una importación)
    await s.actividad(s.e1.id, 'AN-0008');
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0009');
    expect(avisos.mock.calls.some((c) => String(c[0]).includes('ya existe'))).toBe(true);
    expect((await contadores(s.e1.id))[0]!.valor).toBe(9);
  });

  // ───────────────────────── alta que falla ─────────────────────────

  it('ALTA QUE FALLA sin transacción: el folio se DEVUELVE si nadie tomó otro después', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    const { folios } = nuevoServicio('activa');

    await expect(folios.conFolio('ACTIVITY', s.e1.id, { viejo: async () => 'AN-0011' }, async () => { throw new Error('el alta falló'); })).rejects.toThrow('el alta falló');
    expect((await contadores(s.e1.id))[0]!.valor).toBe(10); // el 11 volvió
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0011'); // el siguiente alta lo usa: sin hueco
  });

  it('ALTA QUE FALLA y otra tomó un folio después: queda un HUECO (no se reutiliza un número que otra persona ya vio)', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    const { folios } = nuevoServicio('activa');

    let soltar!: () => void;
    const lenta = new Promise<void>((r) => (soltar = r));
    const primera = folios.conFolio('ACTIVITY', s.e1.id, { viejo: async () => 'x' }, async () => { await lenta; throw new Error('falló tarde'); });
    await esperar(150); // la primera ya reservó AN-0011
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0012'); // otra alta toma el siguiente
    soltar();
    await expect(primera).rejects.toThrow('falló tarde');

    expect((await contadores(s.e1.id))[0]!.valor).toBe(12); // no bajó: el 11 queda sin usar
    expect(await folios.siguienteFolio('ACTIVITY', s.e1.id)).toBe('AN-0013');
    expect(avisos.mock.calls.some((c) => String(c[0]).includes('queda un hueco'))).toBe(true);
  });

  it('CON TRANSACCIÓN: si el alta se deshace, el folio vuelve solo; si se confirma, queda', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    const { folios } = nuevoServicio('activa');

    await expect(
      base.prisma.$transaction(async (tx) => {
        const f = await folios.conFolio('ACTIVITY', s.e1.id, { tx, viejo: async () => 'x' }, (folio) =>
          tx.activity.create({ data: { anNumber: folio, titulo: 'se deshace', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
        );
        expect(f.anNumber).toBe('AN-0011');
        throw new Error('se deshace todo el alta');
      }),
    ).rejects.toThrow('se deshace todo el alta');
    expect(await contadores(s.e1.id)).toHaveLength(0); // ni siquiera quedó el contador sembrado: todo volvió
    expect(await base.prisma.activity.count({ where: { companyId: s.e1.id } })).toBe(10);

    const ok = await base.prisma.$transaction((tx) =>
      folios.conFolio('ACTIVITY', s.e1.id, { tx, viejo: async () => 'x' }, (folio) =>
        tx.activity.create({ data: { anNumber: folio, titulo: 'se confirma', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
      ),
    );
    expect(ok.anNumber).toBe('AN-0011');
    expect((await contadores(s.e1.id))[0]!.valor).toBe(11);
  });

  it('un choque contra el índice único (otro camino ganó ese folio) se reintenta con el siguiente, sin devolver nada', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    const { folios } = nuevoServicio('activa');
    let intentos = 0;
    const r = await folios.conFolio('ACTIVITY', s.e1.id, { viejo: async () => 'x' }, async (folio) => {
      intentos += 1;
      if (intentos === 1) {
        // Un servidor con el código viejo escribe ese mismo folio justo antes.
        await s.actividad(s.e1.id, folio);
      }
      return base.prisma.activity.create({ data: { anNumber: folio, titulo: 'reintento', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } });
    });
    expect(intentos).toBe(2);
    expect(r.anNumber).toBe('AN-0012');
  });

  // ───────────────────────── la regla ─────────────────────────

  it('APRENDIZAJE: el folio emitido es IDÉNTICO al de siempre, no escribe en folio_counters y no cuenta diferencias', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 806);
    const { folios, cuentas } = nuevoServicio('aprendizaje');

    const emitidos: string[] = [];
    for (let i = 0; i < 25; i++) {
      const esperado = await viejoMasUno(base.prisma, s.e1.id);
      const a = await folios.conFolio('ACTIVITY', s.e1.id, { viejo: () => viejoMasUno(base.prisma, s.e1.id) }, (f) =>
        base.prisma.activity.create({ data: { anNumber: f, titulo: 'en aprendizaje', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
      );
      expect(a.anNumber).toBe(esperado);
      emitidos.push(a.anNumber);
    }
    expect(emitidos[0]).toBe('AN-0807');
    expect(emitidos[24]).toBe('AN-0831');
    expect(await contadores()).toHaveLength(0); // NADA escrito en folio_counters
    expect(cuentas).toHaveLength(25);
    expect(cuentas.every((c) => c.chocaria === false && c.companyId === s.e1.id)).toBe(true);
  });

  it('APRENDIZAJE: usa el viejo y CUENTA el choque cuando el contador habría dado otro folio', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    await base.prisma.folioCounter.create({ data: { companyId: s.e1.id, serie: 'AN-', valor: 14 } }); // un contador adelantado
    const { folios, cuentas } = nuevoServicio('aprendizaje');

    const a = await folios.conFolio('ACTIVITY', s.e1.id, { viejo: () => viejoMasUno(base.prisma, s.e1.id) }, (f) =>
      base.prisma.activity.create({ data: { anNumber: f, titulo: 'difiere', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
    );
    expect(a.anNumber).toBe('AN-0011'); // se usó el de siempre
    expect(cuentas).toEqual([{ clave: CLAVE_REGLA, companyId: s.e1.id, chocaria: true }]); // el contador habría dado AN-0015
    expect((await contadores(s.e1.id))[0]!.valor).toBe(14); // sin tocar
  });

  it('APRENDIZAJE: una colisión del índice único se cuenta como choque y el error sale IGUAL que hoy', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    const { folios, cuentas } = nuevoServicio('aprendizaje');

    const intento = folios.conFolio('ACTIVITY', s.e1.id, { viejo: async () => 'AN-0005' }, (f) =>
      base.prisma.activity.create({ data: { anNumber: f, titulo: 'choca', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
    );
    await expect(intento).rejects.toMatchObject({ code: 'P2002' });
    expect(cuentas[cuentas.length - 1]).toMatchObject({ chocaria: true });
  });

  it('REGLA FUERA DEL CATÁLOGO (o apagada): solo el generador de siempre, cero consultas al contador', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    const consultas: string[] = [];
    const espia = new Proxy(base.prisma, {
      get(objetivo, propiedad, receptor) {
        if (propiedad === '$queryRaw') {
          return (...args: unknown[]) => {
            consultas.push(String((args[0] as TemplateStringsArray).join('?')));
            return (objetivo.$queryRaw as (...a: unknown[]) => unknown)(...args);
          };
        }
        return Reflect.get(objetivo, propiedad, receptor);
      },
    });

    // 1. La regla no está en el catálogo real: aunque la fila diga «activa», todo queda como hoy.
    const reglas = reglasFalsas('activa');
    const sinCatalogo = new FoliosService(espia as never, reglas.svc as never).usarCatalogoDeReglasParaPruebas(['otra_regla']);
    const a = await sinCatalogo.conFolio('ACTIVITY', s.e1.id, { viejo: () => viejoMasUno(espia, s.e1.id) }, (f) =>
      base.prisma.activity.create({ data: { anNumber: f, titulo: 'sin regla', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
    );
    // 2. En el catálogo pero apagada.
    const b = await nuevoServicio('apagada', espia).folios.conFolio('ACTIVITY', s.e1.id, { viejo: () => viejoMasUno(espia, s.e1.id) }, (f) =>
      base.prisma.activity.create({ data: { anNumber: f, titulo: 'apagada', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
    );
    // 3. Sin servicio de reglas.
    const c = await new FoliosService(espia as never).conFolio('ACTIVITY', s.e1.id, { viejo: () => viejoMasUno(espia, s.e1.id) }, (f) =>
      base.prisma.activity.create({ data: { anNumber: f, titulo: 'sin servicio', creadoPorId: s.marco.id, responsableId: s.marco.id, companyId: s.e1.id } }),
    );

    expect([a.anNumber, b.anNumber, c.anNumber]).toEqual(['AN-0011', 'AN-0012', 'AN-0013']);
    expect(consultas.some((q) => q.includes('folio_counters'))).toBe(false);
    expect(reglas.svc.decidir).not.toHaveBeenCalled();
    expect(await contadores()).toHaveLength(0);
  });

  it('VISTA PREVIA: da el folio que seguiría sin reservarlo ni escribir', async () => {
    const s = await sembrar();
    await s.sembrarActividades(s.e1.id, 10);
    const { folios } = nuevoServicio('activa');
    expect(await folios.vistaPrevia('ACTIVITY', s.e1.id)).toBe('AN-0011');
    expect(await folios.vistaPrevia('ACTIVITY', s.e1.id)).toBe('AN-0011'); // no se mueve
    expect(await contadores()).toHaveLength(0);
    expect(await folios.vistaPreviaSiActiva('ACTIVITY', s.e1.id)).toBe('AN-0011');
    expect(await nuevoServicio('aprendizaje').folios.vistaPreviaSiActiva('ACTIVITY', s.e1.id)).toBeNull();
    expect(await nuevoServicio('apagada').folios.vistaPreviaSiActiva('ACTIVITY', s.e1.id)).toBeNull();
  });

  // ───────────────────────── de punta a punta, por ActivitiesService ─────────────────────────

  describe('de punta a punta: ActivitiesService.create con el PrismaService real y la regla de verdad', () => {
    const servicio = (real: PrismaService, reglas: ReglasNuevasService) =>
      new ActivitiesService(real as never, {} as never, { publishEntityLifecycle: jest.fn() } as never, undefined, undefined, undefined, undefined, undefined, reglas);
    const dto = (s: { marco: { id: number } }, i: number) => ({ titulo: `Alta ${i}`, responsableId: s.marco.id, creadoPorId: s.marco.id });
    const poner = async (modo: string | null) => {
      await base.prisma.systemSetting.deleteMany({ where: { key: `reglas.${CLAVE_REGLA}.modo` } });
      if (modo !== null) await base.prisma.systemSetting.create({ data: { key: `reglas.${CLAVE_REGLA}.modo`, value: modo, category: 'reglas' } });
    };
    const altas = (svc: ActivitiesService, s: { e1: { id: number }; marco: { id: number } }, cuantas: number, desde = 0) =>
      runWithTenantAsync({ companyId: s.e1.id, userId: s.marco.id }, () =>
        Promise.allSettled(Array.from({ length: cuantas }, (_, i) => svc.create(dto(s, desde + i) as never, s.e1.id, { sinAviso: true }))),
      );

    it('APRENDIZAJE (como nace): se porta como hoy; la carrera se cuenta como choque y el error sale igual (409 por P2002)', async () => {
      const s = await sembrar();
      await s.sembrarActividades(s.e1.id, 806);
      await poner(null); // sin fila: la regla nace en aprendizaje
      const real = abrirReal();
      const reglas = new ReglasNuevasService(real as never);
      const svc = servicio(real, reglas);

      let perdidas = 0;
      let hechas = 0;
      for (let ronda = 0; ronda < 5 && perdidas === 0; ronda++) {
        const r = await altas(svc, s, 40, ronda * 40);
        perdidas += r.filter((x) => x.status === 'rejected').length;
        hechas += r.filter((x) => x.status === 'fulfilled').length;
        for (const x of r) if (x.status === 'rejected') expect((x.reason as { code?: string }).code).toBe('P2002');
      }
      expect(perdidas).toBeGreaterThan(0); // la carrera de hoy, a la vista
      const resumen = await reglas.resumen();
      const regla = resumen.reglas.find((x) => (x.clave as string) === CLAVE_REGLA)!;
      expect(regla.modo).toBe('aprendizaje');
      expect(regla.total.evaluadas).toBe(hechas + perdidas);
      expect(regla.total.choques).toBeGreaterThanOrEqual(perdidas); // cada colisión se cuenta
      expect(regla.total.aplicadas).toBe(0); // en aprendizaje no se aplica nada
      expect(await contadores()).toHaveLength(0); // y no se escribió el contador
      // Lo que quedó guardado es de siempre: seguidos, sin repetidos.
      const filas = await base.prisma.activity.findMany({ where: { companyId: s.e1.id }, select: { anNumber: true } });
      expect(new Set(filas.map((f) => f.anNumber)).size).toBe(filas.length);
      expect(numeros(filas)).toEqual(Array.from({ length: filas.length }, (_, i) => i + 1));
    });

    it('ACTIVA: 50 altas simultáneas por el servicio real, ninguna se pierde y los folios quedan seguidos', async () => {
      const s = await sembrar();
      await s.sembrarActividades(s.e1.id, 806);
      await poner('activa');
      const real = abrirReal();
      const reglas = new ReglasNuevasService(real as never);
      const svc = servicio(real, reglas);

      const r = await altas(svc, s, 50);
      expect(r.filter((x) => x.status === 'rejected')).toHaveLength(0);
      // Lo que enseña el resumen en activa: los tres números suben juntos (no hay que leer `choques` como colisiones).
      const regla = (await reglas.resumen()).reglas.find((x) => (x.clave as string) === CLAVE_REGLA)!;
      expect(regla.modo).toBe('activa');
      expect(regla.total).toEqual({ evaluadas: 50, choques: 50, aplicadas: 50 });
      const filas = await base.prisma.activity.findMany({ where: { companyId: s.e1.id }, select: { anNumber: true } });
      expect(filas).toHaveLength(856);
      expect(numeros(filas)).toEqual(Array.from({ length: 856 }, (_, i) => i + 1));
      expect((await contadores(s.e1.id))[0]!.valor).toBe(856);
      // Cada alta quedó con su responsable y su evidencia, como siempre.
      expect(await base.prisma.activityAssignee.count({ where: { companyId: s.e1.id } })).toBe(50);
    });

    it('APAGADA (o botón rojo): idéntico a hoy y sin tocar el contador', async () => {
      const s = await sembrar();
      await s.sembrarActividades(s.e1.id, 5);
      await poner('apagada');
      const real = abrirReal();
      const svc = servicio(real, new ReglasNuevasService(real as never));
      const una = await runWithTenantAsync({ companyId: s.e1.id, userId: s.marco.id }, () => svc.create(dto(s, 1) as never, s.e1.id, { sinAviso: true }));
      expect(una.anNumber).toBe('AN-0006');
      expect(await contadores()).toHaveLength(0);
    });

    it('la vista previa «AN sugerido» (GET /activities/next-an) no gasta números', async () => {
      const s = await sembrar();
      await s.sembrarActividades(s.e1.id, 5);
      await poner('activa');
      const real = abrirReal();
      const svc = servicio(real, new ReglasNuevasService(real as never));
      const vista = () => runWithTenantAsync({ companyId: s.e1.id, userId: s.marco.id }, () => svc.getNextAnNumber(s.e1.id));
      expect(await vista()).toBe('AN-0006');
      expect(await vista()).toBe('AN-0006');
      const una = await runWithTenantAsync({ companyId: s.e1.id, userId: s.marco.id }, () => svc.create(dto(s, 1) as never, s.e1.id, { sinAviso: true }));
      expect(una.anNumber).toBe('AN-0006');
      expect(await vista()).toBe('AN-0007');
    });

    it('un anNumber MANUAL se respeta tal cual y no mueve el contador', async () => {
      const s = await sembrar();
      await s.sembrarActividades(s.e1.id, 5);
      await poner('activa');
      const real = abrirReal();
      const svc = servicio(real, new ReglasNuevasService(real as never));
      const manual = await runWithTenantAsync({ companyId: s.e1.id, userId: s.marco.id }, () =>
        svc.create({ ...dto(s, 1), anNumber: 'AN-9000' } as never, s.e1.id, { sinAviso: true }),
      );
      expect(manual.anNumber).toBe('AN-9000');
      expect(await contadores()).toHaveLength(0);
    });

    it('CON TRANSACCIÓN DEL LLAMADOR: si se deshace, el folio no se quema', async () => {
      const s = await sembrar();
      await s.sembrarActividades(s.e1.id, 5);
      await poner('activa');
      const real = abrirReal();
      const svc = servicio(real, new ReglasNuevasService(real as never));
      await expect(
        runWithTenantAsync({ companyId: s.e1.id, userId: s.marco.id }, () =>
          real.$transaction(async (tx) => {
            const a = await svc.create(dto(s, 1) as never, s.e1.id, { sinAviso: true, tx });
            expect(a.anNumber).toBe('AN-0006');
            throw new Error('el llamador se arrepiente');
          }),
        ),
      ).rejects.toThrow('el llamador se arrepiente');
      const siguiente = await runWithTenantAsync({ companyId: s.e1.id, userId: s.marco.id }, () => svc.create(dto(s, 2) as never, s.e1.id, { sinAviso: true }));
      expect(siguiente.anNumber).toBe('AN-0006'); // el 6 volvió: no hay hueco
    });
  });

  // ───────────────────────── las 12 series que ya tenían contador (FolioService) ─────────────────────────

  describe('FolioService (las 12 series de siempre): la siembra desde lo que ya existe', () => {
    it('con documentos ya guardados y sin contador, el primer folio continúa después del máximo (no vuelve a DOC-000001)', async () => {
      const s = await sembrar();
      for (const num of ['DOC-000001', 'DOC-000002', 'DOC-000007']) {
        await base.prisma.managedDocument.create({ data: { documentNumber: num, title: num, createdById: s.marco.id, companyId: s.e1.id } });
      }
      const servicio = new FolioService(base.prisma as never);
      expect(await servicio.next('MANAGED_DOCUMENT', s.e1.id)).toBe('DOC-000008');
      expect(await servicio.next('MANAGED_DOCUMENT', s.e1.id)).toBe('DOC-000009');
      expect(await servicio.next('MANAGED_DOCUMENT', s.e2.id)).toBe('DOC-000001'); // otra empresa, su propia cuenta
    });
  });
});
