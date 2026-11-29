import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ActivityTeamService } from './activity-team.service.js';

/**
 * H4 (informe de tablas por empresa, 29-11-2026): sumar al equipo, reasignar o pedir apoyo a una persona de OTRA
 * empresa. Aquí hay DOS empresas (7 y 8) con su gente en una tabla de usuarios en memoria que respeta el filtro
 * `companyMemberships: { some: { companyId } }`, igual que la base real.
 */
const EMPRESA = 7;
const OTRA_EMPRESA = 8;

type Usuario = { id: number; nombre: string; email: string; managerId: number | null; empresas: number[]; isActive: boolean };

const USUARIOS: Usuario[] = [
  { id: 1, nombre: 'Christian', email: 'gerencia@nexara.com.mx', managerId: null, empresas: [EMPRESA], isActive: true },
  { id: 3, nombre: 'Alejandro', email: 'alejandro@nexara.com.mx', managerId: 4, empresas: [EMPRESA], isActive: true },
  { id: 4, nombre: 'Antonio', email: 'jose.ramirez@nexara.com.mx', managerId: 1, empresas: [EMPRESA], isActive: true },
  { id: 9, nombre: 'Roberto', email: 'roberto@nexara.com.mx', managerId: 4, empresas: [EMPRESA], isActive: true },
  // Persona de la otra empresa. Su jefe es de ESTA empresa: el organigrama cruzado que no debe alcanzarse.
  { id: 50, nombre: 'Zoe Ajena Secreta', email: 'zoe@otra-empresa.mx', managerId: 4, empresas: [OTRA_EMPRESA], isActive: true },
  { id: 51, nombre: 'Baja Ajena', email: 'baja@otra-empresa.mx', managerId: null, empresas: [OTRA_EMPRESA], isActive: false },
];

const ACTIVIDAD = {
  id: 10,
  companyId: EMPRESA,
  responsableId: 3,
  creadoPorId: 6,
  anNumber: 'A-010',
  titulo: 'Mantenimiento de CCTV',
  estatus: 'En Proceso',
  assignmentCharge: 'ejecucion',
  coreKind: 'servicio',
  assignees: [{ userId: 3, rol: 'LEAD', asignadoAt: new Date('2026-09-17T15:00:00Z') }],
};

const JEFE = { id: 4, email: 'jose.ramirez@nexara.com.mx' };
const MOTIVO = 'Se enfermó y no puede seguir';

function coincide(u: Usuario, where: any): boolean {
  if (where?.id != null && typeof where.id === 'number' && u.id !== where.id) return false;
  if (where?.isActive != null && u.isActive !== where.isActive) return false;
  const empresa = where?.companyMemberships?.some?.companyId;
  if (empresa != null && !u.empresas.includes(empresa)) return false;
  return true;
}

function armar() {
  const filas: any[] = [];
  const tx = {
    activity: { update: jest.fn().mockResolvedValue({}) },
    activityReassignment: { create: jest.fn().mockResolvedValue({ id: 1 }) },
    activityAssignee: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 2 }),
      update: jest.fn().mockResolvedValue({ id: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    activityEvidence: { upsert: jest.fn().mockResolvedValue({ id: 3 }) },
  };
  const prisma = {
    // La actividad solo existe para su empresa: es el filtro de empresa de siempre.
    activity: {
      findFirst: jest.fn(async ({ where }: any) =>
        where.id === ACTIVIDAD.id && where.companyId === ACTIVIDAD.companyId ? ACTIVIDAD : null,
      ),
    },
    user: {
      findFirst: jest.fn(async ({ where, select }: any) => {
        const u = USUARIOS.find((x) => coincide(x, where));
        if (!u) return null;
        return select ? Object.fromEntries(Object.keys(select).map((k) => [k, (u as any)[k]])) : u;
      }),
      findMany: jest.fn(async ({ where }: any) => USUARIOS.filter((x) => coincide(x, where))),
    },
    activityAssignee: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(async ({ data }: any) => {
        const persona = USUARIOS.find((u) => u.id === data.userId)!;
        const fila = { id: 100 + filas.length, ...data, user: { id: persona.id, nombre: persona.nombre, email: persona.email } };
        filas.push(fila);
        return fila;
      }),
      update: jest.fn().mockResolvedValue({ id: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    activityReassignment: { findMany: jest.fn().mockResolvedValue([]) },
    activityEvidence: { upsert: jest.fn().mockResolvedValue({ id: 1 }) },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  return { service: new ActivityTeamService(prisma as any, undefined as any), prisma, tx, filas };
}

describe('sumar al equipo: solo gente de la empresa de la actividad', () => {
  it('una persona de la misma empresa se suma igual que siempre, con su nombre y su correo', async () => {
    const { service, prisma } = armar();
    const miembro = await service.addMember(10, { userId: 9 }, EMPRESA, 4, { sinAviso: true });
    expect(miembro).toMatchObject({ userId: 9, rol: 'TECNICO', companyId: EMPRESA, asignadoPorId: 4 });
    expect(miembro.user).toEqual({ id: 9, nombre: 'Roberto', email: 'roberto@nexara.com.mx' });
    expect(prisma.activityEvidence.upsert).toHaveBeenCalledTimes(1);
  });

  it('una persona de OTRA empresa da 404, no se suma y no se escribe nada', async () => {
    const { service, prisma, filas } = armar();
    await expect(service.addMember(10, { userId: 50 }, EMPRESA, 4, { sinAviso: true })).rejects.toThrow(NotFoundException);
    expect(filas).toHaveLength(0);
    expect(prisma.activityAssignee.create).not.toHaveBeenCalled();
    expect(prisma.activityEvidence.upsert).not.toHaveBeenCalled();
  });

  it('el 404 de la persona ajena es el mismo que el de una que no existe y no trae su nombre ni su correo', async () => {
    const { service } = armar();
    const ajena = await service.addMember(10, { userId: 50 }, EMPRESA, 4, { sinAviso: true }).catch((e) => e);
    const inexistente = await service.addMember(10, { userId: 999 }, EMPRESA, 4, { sinAviso: true }).catch((e) => e);
    const baja = await service.addMember(10, { userId: 51 }, EMPRESA, 4, { sinAviso: true }).catch((e) => e);
    for (const e of [ajena, inexistente, baja]) expect(e).toBeInstanceOf(NotFoundException);
    expect(ajena.message).toBe(inexistente.message);
    expect(JSON.stringify(ajena.getResponse())).not.toMatch(/Zoe|otra-empresa|Ajena/);
  });

  it('recorrer ids no sirve para listar a la otra empresa: ningún id ajeno devuelve datos', async () => {
    const { service } = armar();
    for (const userId of [50, 51]) {
      const r = await service.addMember(10, { userId }, EMPRESA, 4, { sinAviso: true }).catch((e) => e);
      expect(r).toBeInstanceOf(NotFoundException);
    }
  });

  it('la consulta lleva la empresa de la sesión y no la que diga el cuerpo', async () => {
    const { service, prisma } = armar();
    await service.addMember(10, { userId: 9, companyId: OTRA_EMPRESA } as never, EMPRESA, 4, { sinAviso: true });
    const where = (prisma.user.findFirst as jest.Mock).mock.calls[0][0].where;
    expect(where).toEqual({ id: 9, isActive: true, companyMemberships: { some: { companyId: EMPRESA } } });
  });

  it('desde la empresa 8 la actividad de la 7 ni se ve: 404 antes de mirar a la persona', async () => {
    const { service, prisma } = armar();
    await expect(service.addMember(10, { userId: 50 }, OTRA_EMPRESA, 4, { sinAviso: true })).rejects.toThrow(NotFoundException);
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });
});

describe('pasar la actividad a otro compañero: solo a gente de la empresa', () => {
  it('a alguien de la misma empresa la pasa igual que siempre', async () => {
    const { service, tx } = armar();
    const r = await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, EMPRESA);
    expect(r).toMatchObject({ reassigned: true, de: 3, a: 9, retiradoAnterior: true, motivo: MOTIVO });
    expect(tx.activity.update.mock.calls[0][0].data.responsableId).toBe(9);
    expect(tx.activityReassignment.create.mock.calls[0][0].data).toMatchObject({ deUsuarioId: 3, aUsuarioId: 9, companyId: EMPRESA });
  });

  it('a alguien de OTRA empresa da 404 y no cambia nada', async () => {
    const { service, prisma, tx } = armar();
    const e = await service.reassign(10, { aUsuarioId: 50, motivo: MOTIVO }, JEFE, EMPRESA).catch((x) => x);
    expect(e).toBeInstanceOf(NotFoundException);
    expect(JSON.stringify(e.getResponse())).not.toMatch(/Zoe|otra-empresa|Ajena/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.update).not.toHaveBeenCalled();
    expect(tx.activityReassignment.create).not.toHaveBeenCalled();
    expect(tx.activityAssignee.create).not.toHaveBeenCalled();
  });

  it('la consulta del compañero lleva la empresa de la sesión', async () => {
    const { service, prisma } = armar();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, EMPRESA);
    const where = (prisma.user.findFirst as jest.Mock).mock.calls[0][0].where;
    expect(where).toEqual({ id: 9, isActive: true, companyMemberships: { some: { companyId: EMPRESA } } });
  });
});

describe('quién puede asignar: el padrón es el de la empresa', () => {
  // Antonio (ingeniero de soporte) no asigna a cualquiera: solo a su organigrama hacia abajo.
  const ANTONIO = { id: 4, email: 'jose.ramirez@nexara.com.mx', roleKey: 'ing_soporte', isSuperAdmin: false };

  it('a quien está debajo de él en su empresa lo puede asignar', async () => {
    const { service } = armar();
    await expect(service.assertPuedeAsignar(ANTONIO, 10, 9, EMPRESA)).resolves.toBeUndefined();
    await expect(service.assertPuedeAsignar(ANTONIO, 10, 3, EMPRESA)).resolves.toBeUndefined();
  });

  it('una persona de otra empresa colgada de su organigrama ya no cuenta: 403 sin decir nada de ella', async () => {
    const { service } = armar();
    const e = await service.assertPuedeAsignar(ANTONIO, 10, 50, EMPRESA).catch((x) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(e.message).toBe('Solo puedes asignar a gente de tu equipo');
    expect(JSON.stringify(e.getResponse())).not.toMatch(/Zoe|otra-empresa|Ajena/);
  });

  it('el padrón se lee solo de la empresa de la sesión y sin empresa no se lee nada', async () => {
    const { service, prisma } = armar();
    await service.assertPuedeAsignar(ANTONIO, 10, 9, EMPRESA);
    expect((prisma.user.findMany as jest.Mock).mock.calls[0][0].where).toEqual({
      isActive: true,
      companyMemberships: { some: { companyId: EMPRESA } },
    });
    await expect(service.assertPuedeAsignar(ANTONIO, 10, 9, null)).rejects.toThrow(ForbiddenException);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
  });

  it('coordinación y gerencia siguen asignando a cualquiera de su empresa; la persona ajena la frena addMember', async () => {
    const { service } = armar();
    const CEO = { id: 1, email: 'gerencia@nexara.com.mx', roleKey: 'ceo', isSuperAdmin: false };
    await expect(service.assertPuedeAsignar(CEO, 10, 9, EMPRESA)).resolves.toBeUndefined();
    // No hay revisión en esta puerta para quien asigna a cualquiera: la segunda llave (addMember) es la que cierra.
    await expect(service.assertPuedeAsignar(CEO, 10, 50, EMPRESA)).resolves.toBeUndefined();
    await expect(service.addMember(10, { userId: 50 }, EMPRESA, 1, { sinAviso: true })).rejects.toThrow(NotFoundException);
  });
});
