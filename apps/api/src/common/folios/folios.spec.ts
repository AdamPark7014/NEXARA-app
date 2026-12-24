import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ActivitiesService } from '../../activities/activities.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MaintenanceContractsService } from '../../maintenance-contracts/maintenance-contracts.service';
import { FolioService } from '../folio/folio.service';
import { CLAVES_REGLA, REGLAS, type ModoRegla } from '../reglas-nuevas/reglas-nuevas';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service';
import { CLAVES_REGLA_FOLIOS, SERIES_CONTADOR, esColisionDeFolio, folioDeValor, valorDeFolio } from './folios';
import { FoliosService } from './folios.service';

/**
 * Pruebas SIN base de datos. La carrera, el `UPDATE … RETURNING` y la siembra se prueban contra Postgres de verdad en
 * `folios.base.spec.ts` (se salta sin `NEXARA_PRUEBAS_URL`); aquí se prueba lo que no necesita base: el formato, la
 * regla (qué camino se usa en cada posición) y que SIN la regla todo queda exactamente como hoy.
 */

const CLAVE = SERIES_CONTADOR.ACTIVITY.regla;

type Consulta = { sql: string; valores: unknown[] };

/** Un Prisma de mentira: anota cada `$queryRaw` y contesta según lo que parezca la sentencia. */
function prismaFalso(estado: { contador?: number | null; maximo?: number; existentes?: string[] } = {}) {
  const consultas: Consulta[] = [];
  let contador = estado.contador ?? null;
  const prisma = {
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...valores: unknown[]): Promise<unknown[]> => {
      const sql = strings.join('?').replace(/\s+/g, ' ').trim();
      consultas.push({ sql, valores });
      if (sql.startsWith('UPDATE folio_counters SET valor = valor + 1')) {
        if (contador === null) return [];
        contador += 1;
        return [{ valor: contador }];
      }
      if (sql.startsWith('INSERT INTO folio_counters')) {
        contador = contador === null ? Number(valores[2]) : contador + 1;
        return [{ valor: contador }];
      }
      if (sql.startsWith('UPDATE folio_counters SET valor = GREATEST')) {
        contador = Math.max(contador ?? 0, Number(valores[0]));
        return [{ valor: contador }];
      }
      if (sql.startsWith('UPDATE folio_counters SET valor = valor - 1')) {
        if (contador !== null && contador === valores[2]) {
          contador -= 1;
          return [{ valor: contador }];
        }
        return [];
      }
      if (sql.startsWith('SELECT valor FROM folio_counters')) return contador === null ? [] : [{ valor: contador }];
      if (sql.includes('AS max')) return [{ max: estado.maximo ?? 0 }];
      // Los fragmentos `Prisma.raw` (tabla y columna) llegan como valores: el folio es el último.
      if (sql.startsWith('SELECT 1 AS uno')) return (estado.existentes ?? []).includes(String(valores[valores.length - 1])) ? [{ uno: 1 }] : [];
      throw new Error(`consulta inesperada: ${sql}`);
    }),
  };
  return { prisma, consultas, contadorActual: () => contador };
}

function reglasFalsas(modo: ModoRegla | 'falla') {
  const cuentas: Array<{ clave: string; companyId: unknown; chocaria: boolean }> = [];
  const svc = {
    modo: jest.fn(async () => {
      if (modo === 'falla') throw new Error('no se pudo leer');
      return modo;
    }),
    decidir: jest.fn(async (clave: string, datos: { companyId?: number | null; chocaria: boolean }) => {
      cuentas.push({ clave, companyId: datos.companyId, chocaria: datos.chocaria });
      return { aplicar: false, modo: modo === 'falla' ? 'apagada' : modo };
    }),
  };
  return { svc, cuentas };
}

const escrituras = (consultas: Consulta[]) => consultas.filter((c) => /^(UPDATE|INSERT|DELETE)/.test(c.sql));

describe('formato del folio', () => {
  const def = SERIES_CONTADOR.ACTIVITY;

  it('arma AN-0807 y sigue creciendo sin truncar', () => {
    expect(folioDeValor(def, 807)).toBe('AN-0807');
    expect(folioDeValor(def, 1)).toBe('AN-0001');
    expect(folioDeValor(def, 12345)).toBe('AN-12345');
  });

  it('lee el consecutivo solo si es de la serie', () => {
    expect(valorDeFolio(def, 'AN-0807')).toBe(807);
    expect(valorDeFolio(def, 'AN-12345')).toBe(12345);
    expect(valorDeFolio(def, 'OT-0807')).toBeNull();
    expect(valorDeFolio(def, 'SYS-ADMIN-GASTOS')).toBeNull();
    expect(valorDeFolio(def, 'AN-08x7')).toBeNull();
  });

  it('el catálogo declara su regla y los identificadores son seguros para SQL', () => {
    expect(CLAVES_REGLA_FOLIOS).toEqual(['folios_contador_actividad']);
    expect(SERIES_CONTADOR.ACTIVITY).toMatchObject({ tabla: 'Activity', columna: 'anNumber', prefijo: 'AN-' });
    for (const d of Object.values(SERIES_CONTADOR)) {
      expect(d.tabla).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
      expect(d.columna).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
    }
  });

  it('reconoce una colisión SOLO si el índice único nombra la columna del folio', () => {
    expect(esColisionDeFolio({ code: 'P2002', meta: { target: ['companyId', 'anNumber'] } }, 'anNumber')).toBe(true);
    expect(esColisionDeFolio({ code: 'P2002', meta: { target: 'Activity_companyId_anNumber_key' } }, 'anNumber')).toBe(true);
    expect(esColisionDeFolio({ code: 'P2002', meta: { target: ['otro'] } }, 'anNumber')).toBe(false);
    expect(esColisionDeFolio({ code: 'P2002' }, 'anNumber')).toBe(false);
    expect(esColisionDeFolio({ code: 'P2003', meta: { target: ['anNumber'] } }, 'anNumber')).toBe(false);
    expect(esColisionDeFolio(null, 'anNumber')).toBe(false);
  });

  it('si la regla ya está en el catálogo, nace en APRENDIZAJE (nunca activa sola)', () => {
    const entrada = (REGLAS as Record<string, { defecto: string; dias: number } | undefined>)[CLAVE];
    // Mientras el integrador no la agregue, no hay nada que comprobar; cuando la agregue, debe nacer en aprendizaje.
    if (entrada) expect(entrada.defecto).toBe('aprendizaje');
  });
});

describe('FoliosService: qué camino se usa en cada posición de la regla', () => {
  const crear = (folio: string) => Promise.resolve({ anNumber: folio });
  const viejo = () => Promise.resolve('AN-0807');

  it('SIN la regla en el catálogo: solo el generador de siempre; cero consultas y cero cuentas', async () => {
    const { prisma, consultas } = prismaFalso();
    const r = reglasFalsas('activa');
    const folios = new FoliosService(prisma as never, r.svc as never).usarCatalogoDeReglasParaPruebas(['otra_regla']);
    const viejoEspia = jest.fn(viejo);
    expect(await folios.conFolio('ACTIVITY', 1, { viejo: viejoEspia }, crear)).toEqual({ anNumber: 'AN-0807' });
    expect(viejoEspia).toHaveBeenCalledTimes(1);
    expect(consultas).toHaveLength(0);
    expect(r.svc.modo).not.toHaveBeenCalled();
    expect(r.svc.decidir).not.toHaveBeenCalled();
    expect(await folios.vistaPreviaSiActiva('ACTIVITY', 1)).toBeNull();
  });

  it('SIN servicio de reglas: lo de siempre', async () => {
    const { prisma, consultas } = prismaFalso();
    const folios = new FoliosService(prisma as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    expect(await folios.conFolio('ACTIVITY', 1, { viejo }, crear)).toEqual({ anNumber: 'AN-0807' });
    expect(consultas).toHaveLength(0);
  });

  it('si la lectura de la regla FALLA: lo de siempre (nunca activa por accidente)', async () => {
    const { prisma, consultas } = prismaFalso();
    const r = reglasFalsas('falla');
    const folios = new FoliosService(prisma as never, r.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    expect(await folios.conFolio('ACTIVITY', 1, { viejo }, crear)).toEqual({ anNumber: 'AN-0807' });
    expect(consultas).toHaveLength(0);
  });

  it('APAGADA: lo de siempre y no cuenta nada', async () => {
    const { prisma, consultas } = prismaFalso();
    const r = reglasFalsas('apagada');
    const folios = new FoliosService(prisma as never, r.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    expect(await folios.conFolio('ACTIVITY', 1, { viejo }, crear)).toEqual({ anNumber: 'AN-0807' });
    expect(consultas).toHaveLength(0);
    expect(r.svc.decidir).not.toHaveBeenCalled();
  });

  it('APRENDIZAJE: usa el de siempre, SOLO LEE (cero escrituras) y cuenta si el contador habría dado otro', async () => {
    // Contador y máximo coinciden: el nuevo daría AN-0807, igual que el viejo.
    const igual = prismaFalso({ contador: 806, maximo: 806 });
    const r1 = reglasFalsas('aprendizaje');
    const f1 = new FoliosService(igual.prisma as never, r1.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    expect(await f1.conFolio('ACTIVITY', 7, { viejo }, crear)).toEqual({ anNumber: 'AN-0807' });
    expect(escrituras(igual.consultas)).toHaveLength(0);
    expect(r1.cuentas).toEqual([{ clave: CLAVE, companyId: 7, chocaria: false }]);
    expect(igual.contadorActual()).toBe(806);

    // El contador va adelantado (alguien quemó folios): habría dado otro.
    const adelantado = prismaFalso({ contador: 820, maximo: 806 });
    const r2 = reglasFalsas('aprendizaje');
    const f2 = new FoliosService(adelantado.prisma as never, r2.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    expect(await f2.conFolio('ACTIVITY', 7, { viejo }, crear)).toEqual({ anNumber: 'AN-0807' }); // se usó el viejo
    expect(r2.cuentas).toEqual([{ clave: CLAVE, companyId: 7, chocaria: true }]);
    expect(escrituras(adelantado.consultas)).toHaveLength(0);
  });

  it('APRENDIZAJE: si el alta choca contra el índice único, cuenta el choque y el error sale IGUAL', async () => {
    const { prisma } = prismaFalso({ contador: 806, maximo: 806 });
    const r = reglasFalsas('aprendizaje');
    const folios = new FoliosService(prisma as never, r.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    const error = Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['companyId', 'anNumber'] } });
    await expect(folios.conFolio('ACTIVITY', 7, { viejo }, () => Promise.reject(error))).rejects.toBe(error);
    expect(r.cuentas).toEqual([{ clave: CLAVE, companyId: 7, chocaria: true }]);

    // Un error de otra causa no cuenta como choque.
    const r2 = reglasFalsas('aprendizaje');
    const f2 = new FoliosService(prisma as never, r2.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    const otro = new Error('el alta falló por otra cosa');
    await expect(f2.conFolio('ACTIVITY', 7, { viejo }, () => Promise.reject(otro))).rejects.toBe(otro);
    expect(r2.cuentas).toEqual([{ clave: CLAVE, companyId: 7, chocaria: false }]);
  });

  it('APRENDIZAJE: que falle contar o calcular el contador jamás tumba el alta', async () => {
    const { prisma } = prismaFalso({ contador: 806, maximo: 806 });
    prisma.$queryRaw.mockRejectedValue(new Error('la base no contestó'));
    const r = reglasFalsas('aprendizaje');
    r.svc.decidir.mockRejectedValue(new Error('no se pudo contar'));
    const folios = new FoliosService(prisma as never, r.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    expect(await folios.conFolio('ACTIVITY', 7, { viejo }, crear)).toEqual({ anNumber: 'AN-0807' });
  });

  it('ACTIVA: usa el contador (UPDATE … RETURNING), no el generador de siempre, y cuenta cada alta como aplicada', async () => {
    const { prisma, consultas, contadorActual } = prismaFalso({ contador: 806, maximo: 806 });
    const r = reglasFalsas('activa');
    const folios = new FoliosService(prisma as never, r.svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    const viejoEspia = jest.fn(viejo);
    expect(await folios.conFolio('ACTIVITY', 7, { viejo: viejoEspia }, crear)).toEqual({ anNumber: 'AN-0807' });
    expect(viejoEspia).not.toHaveBeenCalled();
    expect(consultas[0]!.sql).toMatch(/^UPDATE folio_counters SET valor = valor \+ 1/);
    expect(consultas[0]!.valores).toEqual([7, 'AN-']);
    expect(contadorActual()).toBe(807);
    expect(r.cuentas).toEqual([{ clave: CLAVE, companyId: 7, chocaria: true }]);
  });

  it('ACTIVA sin contador todavía: lo siembra desde el máximo real con un solo INSERT … ON CONFLICT', async () => {
    const { prisma, consultas, contadorActual } = prismaFalso({ contador: null, maximo: 806 });
    const folios = new FoliosService(prisma as never, reglasFalsas('activa').svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    expect(await folios.siguienteFolio('ACTIVITY', 7)).toBe('AN-0807');
    const insercion = consultas.find((c) => c.sql.startsWith('INSERT INTO folio_counters'))!;
    expect(insercion.sql).toContain('ON CONFLICT ("companyId", serie) DO UPDATE SET valor = folio_counters.valor + 1');
    expect(contadorActual()).toBe(807);
  });

  it('el regex del máximo va como PARÁMETRO (en la plantilla `\\d` se cuece a `d`)', async () => {
    const { prisma, consultas } = prismaFalso({ contador: null, maximo: 0 });
    const folios = new FoliosService(prisma as never, reglasFalsas('activa').svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    await folios.siguienteFolio('ACTIVITY', 7);
    const maximo = consultas.find((c) => c.sql.includes('AS max'))!;
    expect(maximo.valores).toEqual(expect.arrayContaining(['(\\d{1,15})$', '\\d{1,15}$']));
    expect(maximo.sql).not.toMatch(/'[^']*\bd\+\$'/); // ningún `'d+$'` pegado en la plantilla
  });

  it('exige una empresa válida', async () => {
    const { prisma } = prismaFalso();
    const folios = new FoliosService(prisma as never);
    await expect(folios.siguienteFolio('ACTIVITY', 0)).rejects.toThrow('empresa válida');
    await expect(folios.siguienteFolio('ACTIVITY', 1.5)).rejects.toThrow('empresa válida');
    await expect(folios.vistaPrevia('ACTIVITY', -3)).rejects.toThrow('empresa válida');
  });

  it('si el folio que toca ya existe, avanza (máximo seis intentos) y re-sincroniza el contador', async () => {
    const { prisma, consultas } = prismaFalso({ contador: 5, maximo: 8, existentes: ['AN-0006', 'AN-0007'] });
    const folios = new FoliosService(prisma as never);
    expect(await folios.siguienteFolio('ACTIVITY', 7)).toBe('AN-0009');
    expect(consultas.some((c) => c.sql.includes('GREATEST'))).toBe(true);

    const siempreOcupado = prismaFalso({ contador: 5, maximo: 5 });
    siempreOcupado.prisma.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('UPDATE folio_counters') && sql.includes('valor + 1')) return [{ valor: 9 }];
      if (sql.includes('SELECT 1 AS uno')) return [{ uno: 1 }];
      return [{ max: 5, valor: 9 }];
    });
    await expect(new FoliosService(siempreOcupado.prisma as never).siguienteFolio('ACTIVITY', 7)).rejects.toThrow('tras 6 intentos');
  });
});

/** Mientras el integrador no agregue la regla al catálogo, estas pruebas la simulan para recorrer el camino de punta a punta. */
describe('ActivitiesService y MaintenanceContractsService con la regla', () => {
  const estabaEnCatalogo = (CLAVES_REGLA as string[]).includes(CLAVE);
  beforeAll(() => {
    if (!estabaEnCatalogo) {
      (REGLAS as Record<string, unknown>)[CLAVE] = { defecto: 'aprendizaje', dias: 7, descripcion: 'prueba' };
      (CLAVES_REGLA as string[]).push(CLAVE);
    }
  });
  afterAll(() => {
    if (!estabaEnCatalogo) {
      delete (REGLAS as Record<string, unknown>)[CLAVE];
      (CLAVES_REGLA as string[]).splice((CLAVES_REGLA as string[]).indexOf(CLAVE), 1);
    }
  });

  function actividades(modo: ModoRegla | null, estado: { contador?: number | null; maximo?: number } = { contador: 806, maximo: 806 }) {
    const falso = prismaFalso(estado);
    const consultasViejas: string[] = [];
    const create = jest.fn((args: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: 1, estatus: 'Pendiente', responsableId: 2, creadoPorId: 3, assignmentCharge: null, responsable: { id: 2, nombre: 'Joan' }, creador: { nombre: 'David' }, ...args.data }),
    );
    // El generador de siempre usa `$queryRaw` con su `SELECT "anNumber"`; el contador usa las sentencias de arriba.
    const original = falso.prisma.$queryRaw.getMockImplementation()!;
    falso.prisma.$queryRaw.mockImplementation(async (strings: TemplateStringsArray, ...valores: unknown[]) => {
      const sql = strings.join('?').replace(/\s+/g, ' ').trim();
      if (sql.startsWith('SELECT "anNumber" FROM "Activity"')) {
        consultasViejas.push(sql);
        return [{ anNumber: `AN-${String(estado.maximo ?? 0).padStart(4, '0')}` }];
      }
      return original(strings, ...valores);
    });
    const prisma = {
      $queryRaw: falso.prisma.$queryRaw,
      activity: { create },
      user: { findUnique: jest.fn().mockResolvedValue({ isActive: true, nombre: 'Ana' }) },
      activityAssignee: { upsert: jest.fn().mockResolvedValue({}) },
      activityEvidence: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const reglas = modo === null ? undefined : reglasFalsas(modo);
    const service = new ActivitiesService(
      prisma as never, {} as never, { publishEntityLifecycle: jest.fn() } as never,
      undefined, undefined, undefined, undefined, undefined, reglas?.svc as never,
    );
    return { service, create, falso, consultasViejas, reglas };
  }
  const dto = { titulo: 'Instalación', creadoPorId: 3, responsableId: 2 };

  it('SIN servicio de reglas, create() da el folio de siempre (máximo + 1) y no toca el contador', async () => {
    const { service, create, falso, consultasViejas } = actividades(null);
    const a = await service.create(dto as never, 1, { sinAviso: true });
    expect(a.anNumber).toBe('AN-0807');
    expect(create.mock.calls[0]![0].data['anNumber']).toBe('AN-0807');
    expect(consultasViejas).toHaveLength(1);
    expect(falso.consultas.some((c) => c.sql.includes('folio_counters'))).toBe(false);
    expect(await service.getNextAnNumber(1)).toBe('AN-0807');
  });

  it('con la regla APAGADA: igual que hoy; con un anNumber manual: se respeta y no se consulta nada', async () => {
    const { service, falso, consultasViejas } = actividades('apagada');
    expect((await service.create(dto as never, 1, { sinAviso: true })).anNumber).toBe('AN-0807');
    expect(falso.consultas.some((c) => c.sql.includes('folio_counters'))).toBe(false);
    const antes = consultasViejas.length;
    expect((await service.create({ ...dto, anNumber: ' AN-9000 ' } as never, 1, { sinAviso: true })).anNumber).toBe('AN-9000');
    expect(consultasViejas).toHaveLength(antes);
  });

  it('en APRENDIZAJE, create() sigue dando el de siempre y la vista previa también', async () => {
    const { service, falso, reglas } = actividades('aprendizaje');
    expect((await service.create(dto as never, 1, { sinAviso: true })).anNumber).toBe('AN-0807');
    expect(escrituras(falso.consultas)).toHaveLength(0);
    expect(reglas!.cuentas).toEqual([{ clave: CLAVE, companyId: 1, chocaria: false }]);
    expect(await service.getNextAnNumber(1)).toBe('AN-0807');
  });

  it('en ACTIVA, create() usa el contador y la vista previa lo lee sin moverlo', async () => {
    const { service, falso, consultasViejas } = actividades('activa');
    expect(await service.getNextAnNumber(1)).toBe('AN-0807');
    expect(falso.contadorActual()).toBe(806);
    expect((await service.create(dto as never, 1, { sinAviso: true })).anNumber).toBe('AN-0807');
    expect(falso.contadorActual()).toBe(807);
    expect(consultasViejas).toHaveLength(0);
  });

  it('en ACTIVA, si el alta falla por otra causa el folio se devuelve (el contador baja)', async () => {
    const { service, create, falso } = actividades('activa');
    create.mockRejectedValueOnce(new Error('falló el alta'));
    await expect(service.create(dto as never, 1, { sinAviso: true })).rejects.toThrow('falló el alta');
    expect(falso.contadorActual()).toBe(806);
  });

  function contratos(modo: ModoRegla | null) {
    const falso = prismaFalso({ contador: 806, maximo: 806 });
    const original = falso.prisma.$queryRaw.getMockImplementation()!;
    falso.prisma.$queryRaw.mockImplementation(async (strings: TemplateStringsArray, ...valores: unknown[]) => {
      const sql = strings.join('?').replace(/\s+/g, ' ').trim();
      if (sql.startsWith('SELECT "anNumber" FROM "Activity"')) return [{ anNumber: 'AN-0806' }];
      return original(strings, ...valores);
    });
    const visita = {
      id: 7, activityId: null, companyId: 1, operationalProjectId: 40, assignedToId: 4,
      contract: {
        id: 9, status: 'ACTIVE', ownerId: 3, slaResolutionHours: 8, contractNumber: 'MC-00001', title: 'Mantenimiento', description: null,
        serviceScope: null, frequency: 'MONTHLY', clientId: 5, companyId: 1, operationalProjectId: 40, branch: null, client: { name: 'Cliente' },
      },
    };
    const create = jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: 77, ...args.data }));
    const prisma = {
      $queryRaw: falso.prisma.$queryRaw,
      activity: { create },
      maintenanceContractVisit: { findFirst: jest.fn().mockResolvedValue(visita), update: jest.fn().mockResolvedValue({}) },
    };
    const reglas = modo === null ? undefined : reglasFalsas(modo);
    const servicio = new MaintenanceContractsService(
      prisma as never, { notifyActivityAssigned: jest.fn().mockResolvedValue(undefined) } as never, {} as never, undefined, reglas?.svc as never,
    );
    return { servicio, create, falso, prisma };
  }

  it('la visita de un contrato: SIN la regla da el folio de siempre; en ACTIVA usa el mismo contador que las actividades', async () => {
    const sin = contratos(null);
    const a = await sin.servicio.materializeVisitAsActivity(7, undefined, 1);
    expect(a).toMatchObject({ alreadyExists: false, anNumber: 'AN-0807' });
    expect(sin.falso.consultas.some((c) => c.sql.includes('folio_counters'))).toBe(false);

    const activa = contratos('activa');
    const b = await activa.servicio.materializeVisitAsActivity(7, undefined, 1);
    expect(b).toMatchObject({ alreadyExists: false, anNumber: 'AN-0807' });
    expect(activa.falso.contadorActual()).toBe(807);
    expect(activa.create.mock.calls[0]![0].data['anNumber']).toBe('AN-0807');
  });

  /**
   * Lo que dice la guía de lo que se ve en `GET /api/reglas-nuevas/resumen`. Va con el `ReglasNuevasService` REAL (solo
   * la lectura de `system_settings` es de mentira), porque quien suma `choques` y `aplicadas` es `decidirRegla`.
   */
  describe('lo que cuenta la regla REAL en cada posición (lo que enseña el resumen)', () => {
    const error409 = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['companyId', 'anNumber'] } });

    function conReglaReal(modo: ModoRegla, estado: { contador: number | null; maximo: number } = { contador: 806, maximo: 806 }) {
      const falso = prismaFalso(estado);
      const reglas = new ReglasNuevasService({
        systemSetting: { findMany: jest.fn(async () => [{ key: `reglas.${CLAVE}.modo`, value: modo }]) },
      } as never);
      const folios = new FoliosService(falso.prisma as never, reglas);
      const total = async () => (await reglas.resumen()).reglas.find((x) => (x.clave as string) === CLAVE)!.total;
      /** El generador de siempre sobre la misma «tabla»: el mayor guardado + 1. */
      const viejoReal = jest.fn(async () => `AN-${String(estado.maximo + 1).padStart(4, '0')}`);
      /** Un alta que guarda: el folio queda en la tabla (sube el máximo real). */
      const guardar = async (folio: string) => {
        estado.maximo = Math.max(estado.maximo, Number(folio.slice(3)));
        return { anNumber: folio };
      };
      return { folios, total, falso, viejoReal, guardar, estado };
    }

    it('ACTIVA: cada alta guardada suma evaluada, choque y aplicada a la vez (los tres números son iguales); la que falla no suma', async () => {
      const { folios, total, falso, viejoReal, guardar } = conReglaReal('activa');
      for (let i = 0; i < 3; i++) await folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, guardar);
      await expect(folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, () => Promise.reject(new Error('falló el alta')))).rejects.toThrow('falló el alta');
      const visto = await total();
      expect(visto).toEqual({ evaluadas: 3, choques: 3, aplicadas: 3 });
      expect(visto.choques).toBe(visto.evaluadas);
      expect(visto.aplicadas).toBe(visto.evaluadas);
      expect(viejoReal).not.toHaveBeenCalled();
      expect(falso.contadorActual()).toBe(809); // el folio del alta fallida se devolvió
    });

    it('ACTIVA: un choque contra el índice único que se reintenta cuenta UNA sola alta, y el folio ocupado se salta', async () => {
      const { folios, total, viejoReal, guardar } = conReglaReal('activa');
      let intentos = 0;
      const creada = await folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, async (folio) => {
        if (intentos++ === 0) throw error409(); // otro camino ya tenía AN-0807
        return guardar(folio);
      });
      expect(intentos).toBe(2);
      expect(creada).toEqual({ anNumber: 'AN-0808' });
      expect(await total()).toEqual({ evaluadas: 1, choques: 1, aplicadas: 1 });
    });

    it('APRENDIZAJE: con el contador al día no hay choques (aunque pasen muchas altas) y nunca se aplica nada', async () => {
      const { folios, total, falso, viejoReal, guardar } = conReglaReal('aprendizaje');
      const emitidos: string[] = [];
      for (let i = 0; i < 4; i++) emitidos.push((await folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, guardar)).anNumber);
      expect(emitidos).toEqual(['AN-0807', 'AN-0808', 'AN-0809', 'AN-0810']); // idéntico al «máximo + 1» de hoy
      expect(await total()).toEqual({ evaluadas: 4, choques: 0, aplicadas: 0 });
      expect(escrituras(falso.consultas)).toHaveLength(0);
      expect(falso.contadorActual()).toBe(806);
    });

    it('APRENDIZAJE: cuenta también el alta que falla (evaluada) y solo es choque si fue el índice único o si el contador habría diferido', async () => {
      const { folios, total, viejoReal, guardar } = conReglaReal('aprendizaje');
      await expect(folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, () => Promise.reject(new Error('falló el alta')))).rejects.toThrow('falló el alta');
      expect(await total()).toEqual({ evaluadas: 1, choques: 0, aplicadas: 0 });
      const unico = error409();
      await expect(folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, () => Promise.reject(unico))).rejects.toBe(unico);
      expect(await total()).toEqual({ evaluadas: 2, choques: 1, aplicadas: 0 });
      await folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, guardar);
      expect(await total()).toEqual({ evaluadas: 3, choques: 1, aplicadas: 0 });
    });

    it('APRENDIZAJE: si el contador está adelantado, cada alta que habría tenido otro folio es un choque', async () => {
      const { folios, total, viejoReal, guardar } = conReglaReal('aprendizaje', { contador: 820, maximo: 806 });
      expect((await folios.conFolio('ACTIVITY', 7, { viejo: viejoReal }, guardar)).anNumber).toBe('AN-0807'); // se usó el de siempre
      expect(await total()).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    });
  });
});

describe('FoliosService dentro de Nest', () => {
  it('se arma con el PrismaService y, si existe, el ReglasNuevasService; sin él también (es opcional)', async () => {
    const conReglas = await Test.createTestingModule({
      providers: [FoliosService, { provide: PrismaService, useValue: {} }, { provide: ReglasNuevasService, useValue: { modo: async () => 'apagada' } }],
    }).compile();
    expect(conReglas.get(FoliosService)).toBeInstanceOf(FoliosService);
    expect(await conReglas.get(FoliosService).modo('ACTIVITY')).toBe('apagada');

    const sinReglas = await Test.createTestingModule({ providers: [FoliosService, { provide: PrismaService, useValue: {} }] }).compile();
    expect(await sinReglas.get(FoliosService).modo('ACTIVITY')).toBe('apagada');
  });
});

describe('FolioService (las 12 series de siempre): la siembra', () => {
  it('manda los regex como PARÁMETRO, no dentro de la plantilla (donde `\\d` se cuece a `d` y la siembra salía en cero)', async () => {
    const llamadas: Consulta[] = [];
    const prisma = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...valores: unknown[]) => {
        const sql = strings.join('?').replace(/\s+/g, ' ').trim();
        llamadas.push({ sql, valores });
        if (sql.startsWith('UPDATE folio_counters')) return [];
        if (sql.startsWith('INSERT INTO folio_counters')) return [{ valor: Number(valores[2]) }];
        return [{ max: 7 }];
      }),
    };
    const folio = await new FolioService(prisma as never).next('MANAGED_DOCUMENT', 3);
    expect(folio).toBe('DOC-000008');
    const maximo = llamadas.find((c) => c.sql.includes('AS max'))!;
    expect(maximo.valores).toEqual(expect.arrayContaining(['(\\d{1,9})$', '\\d{1,9}$']));
    expect(maximo.sql).not.toMatch(/'[^']*\bd\+\$'/);
  });
});

describe('dos personas dan de alta a la vez con «máximo + 1»', () => {
  const choque = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['companyId', 'anNumber'] } });

  it.each(['apagada', 'aprendizaje'] as const)('con la regla %s, quien pierde el número recibe el siguiente y no un error', async (modo) => {
    const { prisma } = prismaFalso({ maximo: 806 });
    const { svc } = reglasFalsas(modo);
    const folios = new FoliosService(prisma as never, svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    const viejo = jest.fn().mockResolvedValueOnce('AN-0807').mockResolvedValueOnce('AN-0808');
    const crear = jest.fn(async (folio: string) => {
      if (folio === 'AN-0807') throw choque();
      return folio;
    });
    await expect(folios.conFolio('ACTIVITY', 7, { viejo }, crear)).resolves.toBe('AN-0808');
  });

  it('dentro de una transacción no reintenta: ya quedó abortada', async () => {
    const { prisma } = prismaFalso();
    const { svc } = reglasFalsas('apagada');
    const folios = new FoliosService(prisma as never, svc as never).usarCatalogoDeReglasParaPruebas([CLAVE]);
    const crear = jest.fn(async () => {
      throw choque();
    });
    await expect(folios.conFolio('ACTIVITY', 7, { viejo: async () => 'AN-0807', tx: prisma as never }, crear)).rejects.toThrow('Unique');
    expect(crear).toHaveBeenCalledTimes(1);
  });
});
