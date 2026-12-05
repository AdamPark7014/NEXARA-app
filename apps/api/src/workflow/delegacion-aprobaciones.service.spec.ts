import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { DelegacionAprobacionesService } from './delegacion-aprobaciones.service.js';

// 04-12-2026 12:00 en México (18:00 UTC).
const AHORA = new Date('2026-12-04T18:00:00Z');
const EMPRESA = 7;

type Usuario = {
  id: number;
  nombre: string;
  email: string;
  roleKey: string;
  roleId: number;
  isActive: boolean;
  empresas: number[];
  role: { nombre: string; accesoConsoleAdmin: boolean };
};
const usuario = (id: number, nombre: string, roleKey: string, extra: Partial<Usuario> = {}): Usuario => ({
  id,
  nombre,
  email: `u${id}@prueba.test`,
  roleKey,
  roleId: id,
  isActive: true,
  empresas: [EMPRESA],
  role: { nombre: roleKey, accesoConsoleAdmin: roleKey === 'ceo' },
  ...extra,
});

type Fila = {
  id: number;
  companyId: number;
  delegadorId: number;
  delegadoId: number;
  desde: Date;
  hasta: Date;
  motivo: string;
  canceladaAt: Date | null;
  canceladaPorId: number | null;
  createdAt: Date;
};
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

/** Base de mentira en memoria: solo entiende los filtros que usa el servicio. */
function montar(usuarios: Usuario[], filas: Fila[] = []) {
  const tabla: Fila[] = [...filas];
  let secuencia = 100;
  const coincide = (f: Fila, where: any): boolean => {
    for (const [k, v] of Object.entries(where ?? {})) {
      if (k === 'OR') {
        if (!(v as any[]).some((o) => coincide(f, o))) return false;
      } else if (k === 'desde' || k === 'hasta') {
        const c = v as { lte?: Date; gte?: Date };
        const valor = (f as any)[k].getTime();
        if (c.lte && !(valor <= c.lte.getTime())) return false;
        if (c.gte && !(valor >= c.gte.getTime())) return false;
      } else if ((f as any)[k] !== v) return false;
    }
    return true;
  };
  const delegacionAprobacion = {
    findMany: jest.fn(async ({ where, orderBy }: any) => {
      const filas = tabla.filter((f) => coincide(f, where));
      // Solo se entiende el orden que usa el servicio: por `desde` y luego por `id`, o por `id`.
      return orderBy ? filas.sort((a, b) => a.desde.getTime() - b.desde.getTime() || a.id - b.id) : filas;
    }),
    findFirst: jest.fn(async ({ where }: any) => tabla.find((f) => coincide(f, where)) ?? null),
    create: jest.fn(async ({ data }: any) => {
      const f: Fila = { id: ++secuencia, canceladaAt: null, canceladaPorId: null, createdAt: AHORA, ...data };
      tabla.push(f);
      return f;
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const objetivo = tabla.filter((f) => coincide(f, where));
      objetivo.forEach((f) => Object.assign(f, data));
      return { count: objetivo.length };
    }),
  };
  const user = {
    findFirst: jest.fn(async ({ where }: any) => {
      const u = usuarios.find((x) => x.id === where.id);
      if (!u) return null;
      if (where.isActive && !u.isActive) return null;
      const empresa = where.companyMemberships?.some?.companyId;
      if (empresa != null && !u.empresas.includes(empresa)) return null;
      return u;
    }),
    findMany: jest.fn(async ({ where, orderBy }: any) => {
      const ids: number[] | undefined = where.id?.in;
      const sinId: number | undefined = where.id?.not;
      const empresa = where.companyMemberships?.some?.companyId;
      const filas = usuarios.filter(
        (u) =>
          (!ids || ids.includes(u.id)) &&
          (sinId == null || u.id !== sinId) &&
          (!where.isActive || u.isActive) &&
          (empresa == null || u.empresas.includes(empresa)),
      );
      return orderBy?.nombre ? [...filas].sort((a, b) => a.nombre.localeCompare(b.nombre)) : filas;
    }),
    findUnique: jest.fn(async ({ where }: any) => usuarios.find((u) => u.id === where.id) ?? null),
  };
  const prisma: any = { delegacionAprobacion, user, $executeRaw: jest.fn(async () => 0) };
  prisma.$transaction = jest.fn(async (fn: any) => fn(prisma));
  const createNotification = jest.fn(async () => ({}));
  // El AuthService real: así se prueba qué roles de verdad pueden decidir aprobaciones.
  const auth = new AuthService({} as any, {} as any);
  const servicio = new DelegacionAprobacionesService(prisma, { createNotification } as any, auth);
  return { servicio, tabla, delegacionAprobacion, createNotification, prisma };
}

const LUIS = usuario(1, 'Luis', 'ceo');
const SOFIA = usuario(2, 'Sofía', 'dir_admin');
const TERE = usuario(3, 'Tere', 'rh');
const BETO = usuario(4, 'Beto', 'coord_ventas'); // la matriz de URL no le abre `/api/workflow`
const AJENA = usuario(5, 'Ajena', 'dir_admin', { empresas: [99] });
const INACTIVA = usuario(6, 'Baja', 'dir_admin', { isActive: false });
const TODOS = [LUIS, SOFIA, TERE, BETO, AJENA, INACTIVA];

const fila = (id: number, delegadorId: number, delegadoId: number, desde: string, hasta: string, extra: Partial<Fila> = {}): Fila => ({
  id,
  companyId: EMPRESA,
  delegadorId,
  delegadoId,
  desde: dia(desde),
  hasta: dia(hasta),
  motivo: 'Vacaciones',
  canceladaAt: null,
  canceladaPorId: null,
  createdAt: AHORA,
  ...extra,
});

const cuerpo = { delegadoId: 2, desde: '2026-12-07', hasta: '2026-12-14', motivo: 'Viaje a Monterrey' };

describe('DelegacionAprobacionesService.crear', () => {
  it('crea la delegación de quien la pide y le avisa al delegado', async () => {
    const { servicio, tabla, createNotification, prisma } = montar(TODOS);
    const r = await servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA);
    expect(r).toMatchObject({
      delegador: { id: 1, nombre: 'Luis' },
      delegado: { id: 2, nombre: 'Sofía' },
      desde: '2026-12-07',
      hasta: '2026-12-14',
      motivo: 'Viaje a Monterrey',
      estado: 'programada',
      canceladaAt: null,
    });
    expect(tabla).toHaveLength(1);
    expect(tabla[0]).toMatchObject({ companyId: EMPRESA, delegadorId: 1, delegadoId: 2 });
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1); // candado de la empresa
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect((createNotification.mock.calls[0] as any[])[0]).toMatchObject({
      userId: 2,
      type: 'WORKFLOW_PENDING',
      triggerUserId: 1,
      companyId: EMPRESA,
    });
    expect((createNotification.mock.calls[0] as any[])[0].message).toMatch(/07-12-2026 al 14-12-2026/);
  });

  it('empezar hoy cuenta como vigente, también a las 20:00 de México aunque en UTC ya sea mañana', async () => {
    const tarde = new Date('2026-12-05T02:00:00Z'); // 04-12 20:00 en México
    const { servicio } = montar(TODOS);
    const r = await servicio.crear({ id: 1 }, { ...cuerpo, desde: '2026-12-04', hasta: '2026-12-04' }, EMPRESA, tarde);
    expect(r.estado).toBe('vigente');
  });

  it('nadie se delega a sí mismo y no escribe nada', async () => {
    const { servicio, tabla } = montar(TODOS);
    await expect(servicio.crear({ id: 1 }, { ...cuerpo, delegadoId: 1 }, EMPRESA, AHORA)).rejects.toBeInstanceOf(BadRequestException);
    expect(tabla).toHaveLength(0);
  });

  it('valida fechas y motivo antes de tocar la base', async () => {
    const { servicio, prisma } = montar(TODOS);
    await expect(servicio.crear({ id: 1 }, { ...cuerpo, desde: '2026-12-01' }, EMPRESA, AHORA)).rejects.toThrow(/pasado/);
    await expect(servicio.crear({ id: 1 }, { ...cuerpo, motivo: '' }, EMPRESA, AHORA)).rejects.toThrow(/motivo/);
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('exige empresa', async () => {
    const { servicio } = montar(TODOS);
    await expect(servicio.crear({ id: 1 }, cuerpo, null, AHORA)).rejects.toBeDefined();
  });

  it('quien no puede aprobar no puede delegar (403)', async () => {
    const { servicio, tabla } = montar(TODOS);
    await expect(servicio.crear({ id: 4 }, { ...cuerpo, delegadoId: 2 }, EMPRESA, AHORA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tabla).toHaveLength(0);
  });

  it('el delegado debe poder aprobar de verdad: rol sin acceso al flujo → 422 con su nombre', async () => {
    const { servicio, tabla } = montar(TODOS);
    const error = await servicio.crear({ id: 1 }, { ...cuerpo, delegadoId: 4 }, EMPRESA, AHORA).catch((e) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(String(error.message)).toMatch(/Beto no tiene permiso para aprobar/);
    expect(tabla).toHaveLength(0);
  });

  it('el delegado debe estar activo y en la misma empresa (400)', async () => {
    const { servicio } = montar(TODOS);
    await expect(servicio.crear({ id: 1 }, { ...cuerpo, delegadoId: 5 }, EMPRESA, AHORA)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.crear({ id: 1 }, { ...cuerpo, delegadoId: 6 }, EMPRESA, AHORA)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.crear({ id: 1 }, { ...cuerpo, delegadoId: 777 }, EMPRESA, AHORA)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sin traslapes: otra delegación mía en esas fechas → 409', async () => {
    const { servicio, tabla } = montar(TODOS, [fila(10, 1, 3, '2026-12-10', '2026-12-20')]);
    await expect(servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA)).rejects.toBeInstanceOf(ConflictException);
    expect(tabla).toHaveLength(1);
  });

  it('las canceladas o de otras fechas no estorban', async () => {
    const { servicio, tabla } = montar(TODOS, [
      fila(10, 1, 3, '2026-12-10', '2026-12-20', { canceladaAt: AHORA }),
      fila(11, 1, 3, '2026-12-15', '2026-12-20'),
    ]);
    await servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA);
    expect(tabla).toHaveLength(3);
  });

  it('un doble toque devuelve la misma delegación: no duplica ni avisa otra vez', async () => {
    const { servicio, tabla, createNotification } = montar(TODOS);
    const a = await servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA);
    const b = await servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA);
    expect(b.id).toBe(a.id);
    expect(tabla).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('el delegado no puede estar ausente él mismo en esas fechas (409)', async () => {
    const { servicio } = montar(TODOS, [fila(10, 2, 3, '2026-12-10', '2026-12-12')]);
    await expect(servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA)).rejects.toThrow(/estará ausente/);
  });

  it('quien ya está cubriendo a otro no puede ausentarse en esas fechas (409)', async () => {
    const { servicio } = montar(TODOS, [fila(10, 3, 1, '2026-12-10', '2026-12-12')]);
    await expect(servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA)).rejects.toThrow(/estás cubriendo/);
  });

  it('un delegado puede cubrir a varios al mismo tiempo', async () => {
    const { servicio, tabla } = montar(TODOS, [fila(10, 3, 2, '2026-12-07', '2026-12-14')]);
    await servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA);
    expect(tabla.map((f) => f.delegadoId)).toEqual([2, 2]);
  });

  it('un aviso que no sale no tumba la delegación', async () => {
    const { servicio, createNotification, tabla } = montar(TODOS);
    createNotification.mockRejectedValueOnce(new Error('push caído'));
    await expect(servicio.crear({ id: 1 }, cuerpo, EMPRESA, AHORA)).resolves.toMatchObject({ estado: 'programada' });
    expect(tabla).toHaveLength(1);
  });
});

describe('DelegacionAprobacionesService.candidatos', () => {
  it('solo activos de la empresa que pueden aprobar, sin mí y por nombre (los mismos que crear aceptaría)', async () => {
    const { servicio } = montar(TODOS);
    const r = await servicio.candidatos({ id: 1 }, EMPRESA);
    expect(r).toEqual([
      { id: 2, nombre: 'Sofía' },
      { id: 3, nombre: 'Tere' },
    ]);
    for (const c of r) {
      const { servicio: otro } = montar(TODOS);
      await expect(otro.crear({ id: 1 }, { ...cuerpo, delegadoId: c.id }, EMPRESA, AHORA)).resolves.toBeDefined();
    }
  });

  it('exige empresa', async () => {
    const { servicio } = montar(TODOS);
    await expect(servicio.candidatos({ id: 1 }, null)).rejects.toBeDefined();
  });
});

describe('DelegacionAprobacionesService.mias', () => {
  const base = [
    fila(10, 1, 2, '2026-12-07', '2026-12-14'), // la di, programada
    fila(11, 3, 1, '2026-12-01', '2026-12-06'), // la recibí, vigente
    fila(12, 1, 3, '2026-11-01', '2026-11-10'), // la di, vencida
    fila(13, 1, 2, '2026-12-20', '2026-12-22', { canceladaAt: AHORA }), // cancelada
    fila(14, 3, 2, '2026-12-07', '2026-12-14'), // ajena
    { ...fila(15, 1, 2, '2026-12-07', '2026-12-14'), companyId: 99 }, // otra empresa
  ];

  it('por omisión solo lo programado o vigente, separado en dadas y recibidas', async () => {
    const { servicio } = montar(TODOS, base);
    const r = await servicio.mias({ id: 1 }, EMPRESA, {}, AHORA);
    expect(r.hoy).toBe('2026-12-04');
    expect(r.dadas.map((d) => [d.id, d.estado])).toEqual([[10, 'programada']]);
    expect(r.recibidas.map((d) => [d.id, d.estado, d.delegador.nombre])).toEqual([[11, 'vigente', 'Tere']]);
  });

  it('con historial trae también lo vencido y lo cancelado de los últimos 90 días', async () => {
    const { servicio } = montar(TODOS, base);
    const r = await servicio.mias({ id: 1 }, EMPRESA, { historial: true }, AHORA);
    expect(r.dadas.map((d) => [d.id, d.estado])).toEqual([
      [12, 'vencida'],
      [10, 'programada'],
      [13, 'cancelada'],
    ]);
  });
});

describe('DelegacionAprobacionesService.cancelar', () => {
  const programada = () => [fila(10, 1, 2, '2026-12-07', '2026-12-14')];

  it('quien delegó cancela, queda quién y cuándo, y se le avisa al delegado', async () => {
    const { servicio, tabla, createNotification } = montar(TODOS, programada());
    const r = await servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA);
    expect(r.estado).toBe('cancelada');
    expect(tabla[0]).toMatchObject({ canceladaAt: AHORA, canceladaPorId: 1 });
    expect(createNotification.mock.calls.map((c: any[]) => c[0].userId)).toEqual([2]);
  });

  it('el delegado también puede devolverla, y se le avisa al delegador', async () => {
    const { servicio, createNotification } = montar(TODOS, programada());
    await servicio.cancelar({ id: 2 }, 10, EMPRESA, AHORA);
    expect(createNotification.mock.calls.map((c: any[]) => c[0].userId)).toEqual([1]);
  });

  it('la dirección puede cancelar la de otros y se avisa a las dos partes', async () => {
    const { servicio, createNotification } = montar(TODOS, [fila(10, 3, 2, '2026-12-07', '2026-12-14')]);
    await servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA);
    expect(createNotification.mock.calls.map((c: any[]) => c[0].userId).sort()).toEqual([2, 3]);
  });

  it('un tercero sin rol de dirección recibe 403 y no cambia nada', async () => {
    const { servicio, tabla } = montar(TODOS, programada());
    await expect(servicio.cancelar({ id: 3 }, 10, EMPRESA, AHORA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tabla[0].canceladaAt).toBeNull();
  });

  it('no existe, o es de otra empresa → 404', async () => {
    const { servicio } = montar(TODOS, [{ ...programada()[0], companyId: 99 }]);
    await expect(servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.cancelar({ id: 1 }, 404, EMPRESA, AHORA)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('cancelar dos veces devuelve lo mismo y no vuelve a avisar', async () => {
    const { servicio, createNotification } = montar(TODOS, programada());
    await servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA);
    const otra = await servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA);
    expect(otra.estado).toBe('cancelada');
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('una delegación que ya venció no se cancela (400)', async () => {
    const { servicio } = montar(TODOS, [fila(10, 1, 2, '2026-11-01', '2026-11-10')]);
    await expect(servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('si otra persona la canceló en el mismo instante, devuelve la ya cancelada sin avisar', async () => {
    const { servicio, delegacionAprobacion, createNotification } = montar(TODOS, programada());
    delegacionAprobacion.updateMany.mockResolvedValueOnce({ count: 0 });
    const r = await servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA);
    expect(r.id).toBe(10);
    expect(createNotification).not.toHaveBeenCalled();
  });
});

describe('DelegacionAprobacionesService.delegantesVigentes', () => {
  it('solo las vigentes hoy (ambos extremos inclusive), sin cancelar y con delegador activo en la empresa', async () => {
    const { servicio } = montar(TODOS, [
      fila(10, 1, 3, '2026-12-04', '2026-12-04'), // hoy mismo
      fila(11, 2, 3, '2026-12-01', '2026-12-03'), // ayer terminó
      fila(12, 2, 3, '2026-12-05', '2026-12-09'), // mañana empieza
      fila(13, 2, 3, '2026-12-01', '2026-12-09', { canceladaAt: AHORA }),
      fila(14, 6, 3, '2026-12-01', '2026-12-09'), // delegador dado de baja
      fila(15, 5, 3, '2026-12-01', '2026-12-09'), // delegador de otra empresa
      fila(16, 1, 2, '2026-12-01', '2026-12-09'), // de otro delegado
    ]);
    const r = await servicio.delegantesVigentes(3, EMPRESA, AHORA);
    expect(r.map((d) => d.persona.id)).toEqual([1]);
    expect(r[0]).toMatchObject({ delegacionId: 10, desde: '2026-12-04', hasta: '2026-12-04' });
    expect(r[0].persona).toMatchObject({ nombre: 'Luis', roleKey: 'ceo', roleId: 1 });
  });

  it('a las 20:00 de México todavía es el día de México, no el de UTC', async () => {
    const { servicio } = montar(TODOS, [fila(10, 1, 3, '2026-12-04', '2026-12-04')]);
    expect(await servicio.delegantesVigentes(3, EMPRESA, new Date('2026-12-05T02:00:00Z'))).toHaveLength(1);
    expect(await servicio.delegantesVigentes(3, EMPRESA, new Date('2026-12-05T07:00:00Z'))).toHaveLength(0);
  });

  it('delegadosVigentesDe: quiénes cubren hoy a un aprobador', async () => {
    const { servicio } = montar(TODOS, [
      fila(10, 1, 3, '2026-12-04', '2026-12-09'),
      fila(11, 1, 2, '2026-12-04', '2026-12-09'),
      fila(12, 1, 2, '2026-12-10', '2026-12-12'),
    ]);
    expect((await servicio.delegadosVigentesDe(1, EMPRESA, AHORA)).sort()).toEqual([2, 3]);
  });
});

describe('candado de la empresa y vigencia al decidir', () => {
  it('cancelar toma el mismo candado de la empresa que crear y decidir', async () => {
    const { servicio, prisma } = montar(TODOS, [fila(10, 1, 2, '2026-12-07', '2026-12-14')]);
    await servicio.cancelar({ id: 1 }, 10, EMPRESA, AHORA);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('conDelegacionVigente escribe dentro del candado y de la transacción cuando la delegación sigue vigente', async () => {
    const { servicio, prisma } = montar(TODOS, [fila(10, 1, 3, '2026-12-04', '2026-12-09')]);
    const escribir = jest.fn(async (tx: any) => (tx === prisma ? 'escrito' : 'otra transacción'));
    await expect(servicio.conDelegacionVigente(10, 3, EMPRESA, escribir, AHORA)).resolves.toBe('escrito');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(escribir).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['cancelada', fila(10, 1, 3, '2026-12-04', '2026-12-09', { canceladaAt: AHORA })],
    ['de otro delegado', fila(10, 1, 2, '2026-12-04', '2026-12-09')],
    ['vencida', fila(10, 1, 3, '2026-12-01', '2026-12-03')],
    ['que aún no empieza', fila(10, 1, 3, '2026-12-05', '2026-12-09')],
    ['de otra empresa', { ...fila(10, 1, 3, '2026-12-04', '2026-12-09'), companyId: 99 }],
  ])('conDelegacionVigente no escribe si la delegación está %s (403)', async (_motivo, f) => {
    const { servicio } = montar(TODOS, [f]);
    const escribir = jest.fn(async () => 'escrito');
    await expect(servicio.conDelegacionVigente(10, 3, EMPRESA, escribir, AHORA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(escribir).not.toHaveBeenCalled();
  });
});
