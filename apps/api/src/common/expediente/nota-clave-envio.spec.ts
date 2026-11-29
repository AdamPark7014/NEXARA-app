import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { ExpedienteController, ExpedienteService } from './expediente.service';

/**
 * Contrato de la nota repetida (`POST /api/expediente/:tipo/:id/notas` con `Idempotency-Key`):
 * la misma persona, la misma clave y el mismo registro devuelven la nota ya guardada, sin guardar otra,
 * con el mismo cuerpo y el mismo código, sin límite de tiempo. Sin clave, todo como siempre.
 */

type Fila = Record<string, any>;

const AHORA = new Date('2026-11-29T18:00:00.000Z');
const MAS = (ms: number) => new Date(AHORA.getTime() + ms);
const DIEZ_MIN = 10 * 60 * 1000;
const UN_ANIO = 365 * 24 * 60 * 60 * 1000;

const CLAVE = 'a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60';
const OTRA_CLAVE = 'b7e2d3c4-6a5f-4e81-9b02-1c3d4e5f6a71';

const marco = { id: 5, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
const luis = { id: 8, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
const otraEmpresa = { id: 50, permissions: [PERMISSIONS.ACTIVITIES_VIEW] };
const sinPermiso = { id: 40, permissions: [PERMISSIONS.AUDIT_VIEW] };

/**
 * Una base de mentira con lo que usa el servicio. `retraso` hace que cada lectura y cada escritura ceda el turno,
 * así dos peticiones simultáneas se entrelazan como en la vida real; `conCandado` decide si `$transaction` existe
 * (y entonces `pg_advisory_xact_lock` hace turnar a quien pide el mismo candado).
 */
function armarBase(opciones: { modo?: string | null; conCandado?: boolean } = {}) {
  const conCandado = opciones.conCandado ?? true;
  const auditoria: Fila[] = [];
  /** La hora que se le pone a lo que se guarda: la prueba la mueve junto con el `ahora` que le pasa al servicio. */
  const reloj = { ahora: AHORA };
  let secuencia = 1000;
  const ceder = () => new Promise<void>((r) => setImmediate(r));
  const personas: Record<number, string> = { 5: 'Marco Antonio Rosales', 8: 'Luis García', 50: 'Persona de la otra empresa', 40: 'Auditor' };
  const persona = (id: number | null) => (id != null && personas[id] ? { id, nombre: personas[id] } : null);

  const actividades: Fila[] = [
    { id: 5, companyId: 1 },
    { id: 7, companyId: 1 },
    { id: 6, companyId: 2 },
  ];

  const cumple = (f: Fila, where: Fila): boolean => {
    for (const [k, v] of Object.entries(where)) {
      if (k === 'changes') {
        const [camino] = (v as Fila)['path'] as string[];
        if ((f['changes'] as Fila | null)?.[camino!] !== (v as Fila)['equals']) return false;
        continue;
      }
      if (k === 'createdAt') {
        if (!(f['createdAt'] >= (v as Fila)['gte'])) return false;
        continue;
      }
      if (f[k] !== v) return false;
    }
    return true;
  };

  const auditLog = (reg: Fila[]) => ({
    create: jest.fn(async ({ data }: Fila) => {
      await ceder();
      const fila = { id: ++secuencia, createdAt: reloj.ahora, ...data };
      reg.push(fila);
      return { ...fila, user: persona(fila['userId']) };
    }),
    findFirst: jest.fn(async ({ where, orderBy }: Fila) => {
      await ceder();
      const orden = Array.isArray(orderBy) && orderBy[0]?.id === 'asc' ? 1 : -1;
      const f = reg.filter((r) => cumple(r, where)).sort((a, b) => (a['id'] - b['id']) * orden)[0];
      return f ? { ...f, user: persona(f['userId']) } : null;
    }),
    findMany: jest.fn(async ({ where, take }: Fila) => {
      await ceder();
      return reg
        .filter((r) => cumple(r, where))
        .sort((a, b) => b['createdAt'].getTime() - a['createdAt'].getTime() || b['id'] - a['id'])
        .slice(0, take)
        .map((f) => ({ ...f, user: persona(f['userId']) }));
    }),
  });

  const principal = {
    systemSetting: { findFirst: jest.fn(async () => (opciones.modo == null ? null : { value: opciones.modo })) },
    auditLog: auditLog(auditoria),
    activity: {
      findFirst: jest.fn(async ({ where }: Fila) => actividades.find((a) => a['id'] === where['id'] && a['companyId'] === where['companyId']) ?? null),
    },
    user: { findMany: jest.fn(async () => []) },
  };

  // Candados de la base: quien pide el mismo candado espera a que la transacción de quien lo tiene termine.
  const colas = new Map<string, Promise<void>>();
  const candadosPedidos: string[] = [];
  const transacciones = { abiertas: 0, maxSimultaneas: 0 };
  const prisma: Fila = { ...principal };
  if (conCandado) {
    prisma['$transaction'] = jest.fn(async (fn: (tx: Fila) => Promise<unknown>) => {
      transacciones.abiertas += 1;
      transacciones.maxSimultaneas = Math.max(transacciones.maxSimultaneas, transacciones.abiertas);
      const sueltas: Array<() => void> = [];
      const tx = {
        ...principal,
        $executeRaw: async (_texto: TemplateStringsArray, clave: string) => {
          candadosPedidos.push(clave);
          const previo = colas.get(clave) ?? Promise.resolve();
          let soltar!: () => void;
          const mio = new Promise<void>((r) => (soltar = r));
          colas.set(clave, previo.then(() => mio));
          await previo;
          sueltas.push(soltar);
          return 1;
        },
      };
      try {
        return await fn(tx);
      } finally {
        sueltas.forEach((s) => s());
        transacciones.abiertas -= 1;
      }
    });
  }

  const servicio = new ExpedienteService(prisma as never, undefined);
  return { prisma, servicio, controlador: new ExpedienteController(servicio), auditoria, candadosPedidos, transacciones, reloj };
}

const notas = (auditoria: Fila[]) => auditoria.filter((f) => f['changes']?.clase === 'comentario');

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});

describe('nota repetida · misma persona, misma clave, mismo registro', () => {
  it('el reenvío contesta la nota ya guardada, con el mismo cuerpo, y no guarda otra', async () => {
    const { servicio, auditoria } = armarBase();
    const primera = await servicio.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, AHORA, CLAVE);
    const segunda = await servicio.comentar('Activity', 5, 'Llegan el lunes.', 1, marco, MAS(DIEZ_MIN), CLAVE);
    expect(segunda).toEqual(primera);
    expect(notas(auditoria)).toHaveLength(1);
    expect(primera).toMatchObject({ clase: 'comentario', nota: 'Llegan el lunes.', autor: { id: 5, nombre: 'Marco Antonio Rosales' }, titulo: 'comentó' });
  });

  it('sin límite de tiempo: un año después, la misma clave sigue contestando la misma nota', async () => {
    const { servicio, auditoria } = armarBase();
    const primera = await servicio.comentar('Activity', 5, 'Faltan 6 cámaras.', 1, marco, AHORA, CLAVE);
    const tarde = await servicio.comentar('Activity', 5, 'Faltan 6 cámaras.', 1, marco, MAS(UN_ANIO), CLAVE);
    expect(tarde).toEqual(primera);
    expect(notas(auditoria)).toHaveLength(1);
  });

  it('con la misma clave, aunque el texto llegue distinto, se contesta la primera nota y no se guarda otra', async () => {
    const { servicio, auditoria } = armarBase();
    const primera = await servicio.comentar('Activity', 5, 'Texto original.', 1, marco, AHORA, CLAVE);
    const segunda = await servicio.comentar('Activity', 5, 'Texto cambiado.', 1, marco, MAS(DIEZ_MIN), CLAVE);
    expect(segunda).toEqual(primera);
    expect(notas(auditoria)).toHaveLength(1);
  });

  it('por la ruta (controlador): la cabecera llega al servicio y repetir contesta lo mismo', async () => {
    const { controlador, auditoria } = armarBase();
    const a = await controlador.comentar('actividades', 5, { nota: 'Desde la cola.' }, 1, marco, CLAVE);
    const b = await controlador.comentar('actividades', 5, { nota: 'Desde la cola.' }, 1, marco, CLAVE);
    expect(b).toEqual(a);
    expect(notas(auditoria)).toHaveLength(1);
  });

  it('el controlador lee la cabecera `Idempotency-Key` (no el cuerpo ni la consulta)', () => {
    const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, ExpedienteController, 'comentar') as Record<string, { index: number; data?: unknown }>;
    const cabeceras = Object.values(args).filter((a) => a.data === 'idempotency-key');
    expect(cabeceras).toHaveLength(1);
    expect(cabeceras[0]!.index).toBe(5);
  });
});

describe('nota repetida · la clave no cruza personas, registros ni empresas', () => {
  it('otra persona con la misma clave guarda su propia nota', async () => {
    const { servicio, auditoria } = armarBase();
    const deMarco = await servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE);
    const deLuis = await servicio.comentar('Activity', 5, 'Hola', 1, luis, MAS(DIEZ_MIN), CLAVE);
    expect(deLuis.id).not.toBe(deMarco.id);
    expect(deLuis.autor).toMatchObject({ id: 8 });
    expect(notas(auditoria)).toHaveLength(2);
  });

  it('otro registro con la misma clave guarda su propia nota', async () => {
    const { servicio, auditoria } = armarBase();
    const a = await servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE);
    const b = await servicio.comentar('Activity', 7, 'Hola', 1, marco, MAS(DIEZ_MIN), CLAVE);
    expect(b.id).not.toBe(a.id);
    expect(notas(auditoria).map((f) => f['entityId']).sort()).toEqual([5, 7]);
  });

  it('otra empresa, con el mismo número de registro y la misma clave, no ve ni repite la nota de la primera', async () => {
    const { servicio, auditoria } = armarBase();
    const a = await servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE);
    // La actividad 5 no existe en la empresa 2: 404, y la nota de la empresa 1 no sale.
    await expect(servicio.comentar('Activity', 5, 'Hola', 2, otraEmpresa, MAS(DIEZ_MIN), CLAVE)).rejects.toBeInstanceOf(NotFoundException);
    // Y en su propio registro (la 6), la misma clave guarda otra nota.
    const b = await servicio.comentar('Activity', 6, 'Hola', 2, otraEmpresa, MAS(DIEZ_MIN), CLAVE);
    expect(b.id).not.toBe(a.id);
    expect(notas(auditoria).map((f) => f['companyId']).sort()).toEqual([1, 2]);
  });

  it('quien no puede ver el registro no recibe la nota ya guardada aunque conozca la clave', async () => {
    const { servicio, auditoria } = armarBase();
    await servicio.comentar('Activity', 5, 'Interno', 1, marco, AHORA, CLAVE);
    await expect(servicio.comentar('Activity', 5, 'Interno', 1, sinPermiso, MAS(DIEZ_MIN), CLAVE)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.comentar('Activity', 5, 'Interno', 1, undefined, MAS(DIEZ_MIN), CLAVE)).rejects.toBeInstanceOf(NotFoundException);
    expect(notas(auditoria)).toHaveLength(1);
  });

  it('la clave de otra persona no sirve para repetir una nota que esa persona no escribió', async () => {
    const { servicio, auditoria } = armarBase();
    const deMarco = await servicio.comentar('Activity', 5, 'Mía', 1, marco, AHORA, CLAVE);
    const deLuis = await servicio.comentar('Activity', 5, 'De Luis', 1, luis, MAS(DIEZ_MIN), CLAVE);
    expect(deLuis.nota).toBe('De Luis');
    expect(deLuis.id).not.toBe(deMarco.id);
    expect(notas(auditoria)).toHaveLength(2);
  });
});

describe('nota repetida · lo que no cambia', () => {
  it('claves distintas con la misma nota más de 30 s después son dos notas; en menos de 30 s sigue valiendo la regla de siempre', async () => {
    const { servicio, auditoria, reloj } = armarBase();
    const a = await servicio.comentar('Activity', 5, 'Llegó el material.', 1, marco, AHORA, CLAVE);
    reloj.ahora = MAS(60_000);
    const b = await servicio.comentar('Activity', 5, 'Llegó el material.', 1, marco, MAS(60_000), OTRA_CLAVE);
    expect(b.id).not.toBe(a.id);
    expect(notas(auditoria)).toHaveLength(2);
    const c = await servicio.comentar('Activity', 5, 'Llegó el material.', 1, marco, MAS(60_000), 'c1d2e3f4-0000-4000-8000-123456789abc');
    // Misma nota, misma persona, dentro de los 30 s del segundo envío: es el mismo envío.
    expect(c.id).toBe(b.id);
    expect(notas(auditoria)).toHaveLength(2);
  });

  it('sin cabecera todo sigue como antes: la regla de 30 s y nada guardado de más', async () => {
    const { servicio, auditoria, prisma } = armarBase();
    const a = await servicio.comentar('Activity', 5, 'Sin clave.', 1, marco, AHORA);
    const b = await servicio.comentar('Activity', 5, 'Sin clave.', 1, marco, MAS(10_000));
    const c = await servicio.comentar('Activity', 5, 'Sin clave.', 1, marco, MAS(DIEZ_MIN));
    expect(b).toEqual(a);
    expect(c.id).not.toBe(a.id);
    expect(notas(auditoria)).toHaveLength(2);
    expect(auditoria.every((f) => !('claveEnvio' in (f['changes'] ?? {})))).toBe(true);
    // Sin clave no se abre transacción ni se pide candado.
    expect(prisma['$transaction']).not.toHaveBeenCalled();
  });

  it.each([
    ['vacía', ''],
    ['solo espacios', '        '],
    ['muy corta', 'abc'],
    ['de 121 caracteres', 'a'.repeat(121)],
    ['con espacios en medio', 'clave con espacios 12345'],
    ['con comas (dos cabeceras juntas)', 'aaaaaaaa-1111, bbbbbbbb-2222'],
    ['con saltos de línea', 'aaaaaaaa\nbbbbbbbb'],
    ['con comillas', 'aaaaaaaa"; DROP TABLE x;--'],
    ['con acentos', 'clave-ñandú-12345'],
    ['de otro tipo', 12345678 as unknown as string],
  ])('una clave %s se ignora: la nota se guarda como sin clave y no falla', async (_nombre, mala) => {
    const { servicio, auditoria, prisma } = armarBase();
    const a = await servicio.comentar('Activity', 5, 'Se guarda.', 1, marco, AHORA, mala as string);
    expect(a).toMatchObject({ clase: 'comentario', nota: 'Se guarda.' });
    expect(auditoria).toHaveLength(1);
    expect('claveEnvio' in auditoria[0]!['changes']).toBe(false);
    expect(prisma['$transaction']).not.toHaveBeenCalled();
    // Y sigue valiendo la regla de 30 s, como sin clave.
    const b = await servicio.comentar('Activity', 5, 'Se guarda.', 1, marco, MAS(5_000), mala as string);
    expect(b.id).toBe(a.id);
  });

  it('una clave de 8 a 120 caracteres con letras, números y . _ : ~ @ + = / - es válida', async () => {
    const { servicio, auditoria } = armarBase();
    for (const clave of ['12345678', 'a'.repeat(120), 'ios:UUID_1234.abcd~x@y+z=/-']) {
      await servicio.comentar('Activity', 5, `nota ${clave.length}`, 1, marco, AHORA, clave);
    }
    expect(auditoria.filter((f) => typeof f['changes']['claveEnvio'] === 'string')).toHaveLength(3);
  });

  it('no cambia permisos, validación ni modo: sin permiso 404, texto fuera de rango 400, historial apagado u observar 503', async () => {
    const { servicio, auditoria } = armarBase();
    await expect(servicio.comentar('Activity', 5, 'Hola', 1, sinPermiso, AHORA, CLAVE)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.comentar('Activity', 5, '', 1, marco, AHORA, CLAVE)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.comentar('Activity', 5, 'x'.repeat(501), 1, marco, AHORA, CLAVE)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.comentar('Activity', 5, 'Hola', 1, { permissions: [PERMISSIONS.ACTIVITIES_VIEW] }, AHORA, CLAVE)).rejects.toBeInstanceOf(ForbiddenException);
    expect(auditoria).toHaveLength(0);
    for (const modo of ['apagado', 'observar']) {
      reiniciarCachePiloto();
      const base = armarBase({ modo });
      await expect(base.servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE)).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(base.auditoria).toHaveLength(0);
    }
  });

  it('si la primera búsqueda de la clave falla, la nota no se pierde: se busca otra vez bajo candado y se guarda', async () => {
    const { servicio, prisma, auditoria } = armarBase();
    prisma['auditLog'].findFirst.mockRejectedValueOnce(new Error('base lenta'));
    const a = await servicio.comentar('Activity', 5, 'No se pierde.', 1, marco, AHORA, CLAVE);
    expect(a.nota).toBe('No se pierde.');
    expect(notas(auditoria)).toHaveLength(1);
  });

  it('un error de la base al guardar sigue avisándose, no se calla', async () => {
    const { servicio, prisma } = armarBase();
    prisma['auditLog'].create.mockRejectedValueOnce(new Error('base caída'));
    await expect(servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE)).rejects.toThrow('base caída');
  });
});

describe('nota repetida · la clave nunca sale', () => {
  it('en la base solo queda la huella (32 caracteres), nunca la clave de la app', async () => {
    const { servicio, auditoria } = armarBase();
    await servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE);
    const guardada = auditoria[0]!['changes'];
    expect(guardada.claveEnvio).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(auditoria)).not.toContain(CLAVE);
  });

  it('ni el historial que se le muestra a la gente ni la entrada de la nota la traen', async () => {
    const { servicio } = armarBase();
    const nota = await servicio.comentar('Activity', 5, 'Hola', 1, marco, AHORA, CLAVE);
    const historial = await servicio.consultar('Activity', 5, 1, marco, 100, AHORA);
    for (const salida of [nota, historial]) {
      const texto = JSON.stringify(salida);
      expect(texto).not.toContain(CLAVE);
      expect(texto).not.toMatch(/claveEnvio/i);
    }
    expect(historial.entradas).toHaveLength(1);
    expect(historial.entradas[0]).toEqual(nota);
  });
});

describe('nota repetida · dos peticiones al mismo tiempo con la misma clave', () => {
  it('con el candado de la base (en esta o en otra instancia de la API), solo se guarda una nota y todas contestan la misma', async () => {
    const { servicio, auditoria, candadosPedidos, transacciones } = armarBase();
    const salidas = await Promise.all(
      Array.from({ length: 6 }, () => servicio.comentar('Activity', 5, 'Doble toque.', 1, marco, AHORA, CLAVE)),
    );
    expect(notas(auditoria)).toHaveLength(1);
    expect(new Set(salidas.map((s) => s.id)).size).toBe(1);
    // Se entrelazaron de verdad: varias transacciones abiertas a la vez, turnándose en el mismo candado.
    expect(transacciones.maxSimultaneas).toBeGreaterThan(1);
    expect(new Set(candadosPedidos).size).toBe(1);
    expect(candadosPedidos[0]).toBe(`exp-nota:1:Activity:5:5:${auditoria[0]!['changes'].claveEnvio}`);
  });

  it('el candado es por persona, registro y clave: dos claves distintas al mismo tiempo no se esperan entre sí', async () => {
    const { servicio, candadosPedidos } = armarBase();
    await Promise.all([
      servicio.comentar('Activity', 5, 'Una', 1, marco, AHORA, CLAVE),
      servicio.comentar('Activity', 5, 'Otra', 1, marco, AHORA, OTRA_CLAVE),
      servicio.comentar('Activity', 5, 'De Luis', 1, luis, AHORA, CLAVE),
    ]);
    expect(new Set(candadosPedidos).size).toBe(3);
  });

  it('CONTROL: sin candado (una base sin transacciones) la misma carrera SÍ guarda varias; es lo que el candado evita', async () => {
    const { servicio, auditoria } = armarBase({ conCandado: false });
    await Promise.all(Array.from({ length: 6 }, () => servicio.comentar('Activity', 5, 'Doble toque.', 1, marco, AHORA, CLAVE)));
    expect(notas(auditoria).length).toBeGreaterThan(1);
  });

  it('LÍMITE HONESTO: dos notas iguales con claves distintas en el mismo instante no tienen candado y pueden duplicarse', async () => {
    const { servicio, auditoria } = armarBase();
    await Promise.all([
      servicio.comentar('Activity', 5, 'Mismo texto.', 1, marco, AHORA, CLAVE),
      servicio.comentar('Activity', 5, 'Mismo texto.', 1, marco, AHORA, OTRA_CLAVE),
    ]);
    // Solo las frena la regla de 30 s, que mira lo ya guardado: en el mismo instante no ve nada.
    expect(notas(auditoria)).toHaveLength(2);
  });
});
