import 'reflect-metadata';
import { puedeRegresarViatico } from '../expenses/autorizacion-gasto';
import { firmaDe, firmasDeViatico, turnoDe } from './firma-viatico';
import { ViaticosService } from './viaticos.service';

/**
 * El viático de un proyecto que lleva un arquitecto lo firma primero ese arquitecto y luego dirección (Adam,
 * 24-12-2026). Sin proyecto, o si el proyecto no es de un arquitecto, sigue firmando primero el project manager.
 */
const PM = { id: 2, nombre: 'PM', roleKey: 'coord_operaciones' };
const DUENO = { id: 1, nombre: 'Dueño', roleKey: 'ceo', isSuperAdmin: true };
const ARQ = { id: 30, nombre: 'Arquitecta Uno', roleKey: 'arquitecto' };
const OTRO_ARQ = { id: 31, nombre: 'Arquitecto Dos', roleKey: 'arquitecto' };
const TECNICO = { id: 20, nombre: 'Técnico', roleKey: 'ing_campo' };
const HORA = 3_600_000;

function base(responsable: Record<string, unknown> | null = { ...ARQ, isActive: true, companyMemberships: [{ companyId: 1 }] }) {
  const personas = [PM, DUENO, ARQ, OTRO_ARQ, TECNICO];
  return {
    user: {
      findUnique: jest.fn(async ({ where }: any) => personas.find((p) => p.id === where.id) ?? null),
      findMany: jest.fn(async ({ where }: any) => personas.filter((p) => p.roleKey === where.roleKey).map((p) => ({ ...p, email: `p${p.id}@empresa.mx`, puesto: 'x' }))),
    },
    operationalProject: { findFirst: jest.fn(async ({ where }: any) => (where.id === 5 && where.companyId === 1 ? { responsable } : null)) },
    activity: { findFirst: jest.fn(async ({ where }: any) => (where.id === 80 ? { projectId: 5 } : { projectId: null })) },
  };
}

const viatico = (x: Record<string, unknown> = {}) => ({
  id: 50, usuarioId: 20, companyId: 1, origen: 'SOLICITUD', asignadoPorId: null, estatus: 'Pendiente', approvalStep: 0, approvalTrail: null,
  montoSolicitado: 1200, fechaSolicitud: new Date(), destino: 'PROYECTO', proyectoId: 5, actividadId: null, ...x,
});

describe('viático de un proyecto que lleva un arquitecto', () => {
  it('le toca al arquitecto que lo lleva, no al project manager ni a otro arquitecto', async () => {
    const prisma = base();
    expect((await firmaDe(prisma, undefined, viatico(), ARQ, 1)).aprobar).toBe(true);
    expect((await firmaDe(prisma, undefined, viatico(), OTRO_ARQ, 1)).aprobar).toBe(false);
    const delPm = await firmaDe(prisma, undefined, viatico(), PM, 1);
    expect(delPm).toMatchObject({ aprobar: false, rechazar: false });
    expect(delPm.motivo).toContain('Arquitecta Uno');
    expect(await firmaDe(prisma, undefined, viatico(), DUENO, 1)).toMatchObject({ aprobar: false, rechazar: true, motivo: 'Primero lo autoriza Arquitecta Uno.' });
  });

  it('el aviso va a esa persona', async () => {
    expect(await turnoDe(base(), undefined, viatico(), 1)).toEqual({ rol: 'arquitecto', personaId: 30 });
    expect(await turnoDe(base(), undefined, viatico({ approvalStep: 1 }), 1)).toEqual({ rol: 'ceo' });
  });

  it('el arquitecto no firma el paso de dirección', async () => {
    expect((await firmaDe(base(), undefined, viatico({ approvalStep: 1 }), ARQ, 1)).aprobar).toBe(false);
    expect((await firmaDe(base(), undefined, viatico({ approvalStep: 1 }), DUENO, 1)).aprobar).toBe(true);
  });

  it('si en un día no contesta, el project manager lo puede cubrir y el arquitecto sigue pudiendo', async () => {
    const viejo = viatico({ fechaSolicitud: new Date(Date.now() - 25 * HORA) });
    expect((await firmaDe(base(), undefined, viejo, PM, 1)).aprobar).toBe(true);
    expect((await firmaDe(base(), undefined, viejo, ARQ, 1)).aprobar).toBe(true);
    expect((await firmaDe(base(), undefined, viejo, OTRO_ARQ, 1)).aprobar).toBe(false);
    // Lo que el propio project manager pidió o asignó tampoco lo cubre él.
    expect((await firmaDe(base(), undefined, { ...viejo, usuarioId: 2 }, PM, 1)).aprobar).toBe(false);
    expect((await firmaDe(base(), undefined, { ...viejo, origen: 'ASIGNACION', asignadoPorId: 2 }, PM, 1)).aprobar).toBe(false);
  });

  it('lo toma del proyecto de la actividad cuando el viático no lo dice', async () => {
    expect(await turnoDe(base(), undefined, viatico({ destino: null, proyectoId: null, actividadId: 80 }), 1)).toMatchObject({ personaId: 30 });
  });

  it.each([
    ['sin proyecto', viatico({ destino: 'OPERATIVO', proyectoId: null }), undefined],
    ['de un servicio', viatico({ destino: 'SERVICIO', proyectoId: null, actividadId: 80 }), undefined],
    ['proyecto sin responsable', viatico(), null],
    ['el responsable no es arquitecto', viatico(), { id: 40, nombre: 'Ing', roleKey: 'ing_campo', isActive: true, companyMemberships: [{ companyId: 1 }] }],
    ['el arquitecto ya no está activo', viatico(), { ...ARQ, isActive: false, companyMemberships: [{ companyId: 1 }] }],
    ['el arquitecto es quien lo pidió', viatico({ usuarioId: 30 }), undefined],
    ['el arquitecto lo asignó', viatico({ origen: 'ASIGNACION', asignadoPorId: 30 }), undefined],
  ])('%s: firma el project manager', async (_caso, v, responsable) => {
    const prisma = responsable === undefined ? base() : base(responsable);
    expect(await turnoDe(prisma, undefined, v, 1)).toEqual({ rol: 'coord_operaciones' });
    expect((await firmaDe(prisma, undefined, v, PM, 1)).aprobar).toBe(true);
    expect((await firmaDe(prisma, undefined, v, ARQ, 1)).aprobar).toBe(false);
  });

  it('el viático del project manager en ese proyecto lo firma el arquitecto; dirección no se adelanta', async () => {
    expect((await firmaDe(base(), undefined, viatico({ usuarioId: 2 }), ARQ, 1)).aprobar).toBe(true);
    expect((await firmaDe(base(), undefined, viatico({ usuarioId: 2 }), DUENO, 1)).aprobar).toBe(false);
  });

  it('el de otro arquitecto también espera a quien lleva el proyecto', async () => {
    expect((await firmaDe(base(), undefined, viatico({ usuarioId: 31 }), ARQ, 1)).aprobar).toBe(true);
    expect((await firmaDe(base(), undefined, viatico({ usuarioId: 31 }), DUENO, 1)).aprobar).toBe(false);
  });

  it('una lista pregunta una sola vez por cada proyecto', async () => {
    const prisma = base();
    const memoria = new Map();
    await Promise.all([1, 2, 3].map((id) => firmasDeViatico(prisma, undefined, viatico({ id }), 1, memoria)));
    expect(prisma.operationalProject.findFirst).toHaveBeenCalledTimes(1);
  });

  it('de punta a punta: firma el arquitecto, se avisa a dirección, y ella lo cierra', async () => {
    const fila: Record<string, any> = viatico({ montoAprobado: null });
    const prisma: any = {
      ...base(),
      viatico: {
        findFirst: jest.fn(async () => ({ ...fila })),
        findUnique: jest.fn(async () => ({ ...fila, User: { id: 20, nombre: 'Técnico' } })),
        updateMany: jest.fn(async ({ data }: any) => { Object.assign(fila, data); return { count: 1 }; }),
      },
    };
    const avisos = { notifyViaticReview: jest.fn(async () => undefined), notifyViaticNextApprover: jest.fn(async () => 1), notifyViaticPorPagar: jest.fn(async () => 1) };
    const servicio = new ViaticosService(prisma, avisos as never, { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn() } as never, {} as never, { log: jest.fn(async () => undefined) } as never);
    expect(await servicio.puedeDecidir(fila, PM, 1)).toMatchObject({ aprobar: false, espera: 'Arquitecta Uno' });
    await expect(servicio.approveOrReject(50, PM, 'approve', undefined, 1)).rejects.toThrow('Arquitecta Uno');
    await servicio.approveOrReject(50, ARQ, 'approve', undefined, 1);
    expect(fila).toMatchObject({ estatus: 'Pendiente', approvalStep: 1 });
    expect(avisos.notifyViaticNextApprover).toHaveBeenCalledWith(expect.objectContaining({ role: 'ceo' }));
    expect(await servicio.puedeDecidir(fila, PM, 1)).toMatchObject({ espera: 'Dirección' });
    await servicio.approveOrReject(50, DUENO, 'approve', undefined, 1);
    expect(fila['estatus']).toBe('Aprobado');
    expect(fila['approvalTrail'].map((e: any) => e.role)).toEqual(['arquitecto', 'ceo']);
  });

  it('el detalle ya dice si te toca, para quien lo abre desde el aviso', async () => {
    const prisma: any = { ...base(), viatico: { findFirst: jest.fn(async () => ({ ...viatico(), _count: { tickets: 0 }, tickets: [] })) } };
    const servicio = new ViaticosService(prisma, {} as never, {} as never, {} as never, {} as never);
    expect(await servicio.findOne(50, { ...ARQ, permissions: ['viatics.manage'] }, 1)).toMatchObject({ puedeDecidir: { aprobar: true } });
    expect(await servicio.findOne(50, { ...PM, permissions: ['viatics.manage'] }, 1)).toMatchObject({ puedeDecidir: { aprobar: false, espera: 'Arquitecta Uno' } });
  });

  it('regresar una decisión no es del arquitecto: a él no se le ofrece', () => {
    const cerrado = viatico({ estatus: 'Rechazado' });
    expect(puedeRegresarViatico(cerrado as any, { ...ARQ, permissions: ['viatics.manage'] }, 0).regresar).toBe(false);
    expect(puedeRegresarViatico(cerrado as any, { ...PM, permissions: ['viatics.manage'] }, 0).regresar).toBe(true);
  });

  it('el arquitecto ve en su lista los de sus proyectos y los suyos, aunque sean de otra área', () => {
    const servicio: any = new ViaticosService({} as never, {} as never, {} as never, {} as never, {} as never);
    const where = servicio.buildListWhere({ ...ARQ, departmentId: 3, permissions: ['viatics.manage'] }, 1);
    expect(where.OR).toEqual(expect.arrayContaining([
      { usuarioId: 30 },
      { proyecto: { responsableId: 30 } },
      { destino: null, Activity: { project: { responsableId: 30 } } },
    ]));
    expect(where.companyId).toBe(1);
    // Los demás de su área ya no (Adam, 29-12-2026); sin departamento tampoco ve los de toda la empresa.
    expect(where.OR).toHaveLength(3);
    expect(servicio.buildListWhere({ ...ARQ, departmentId: null, permissions: ['viatics.manage'] }, 1).OR).toEqual(where.OR);
  });

  it('comprobar o repartir, solo los suyos', () => {
    const servicio: any = new ViaticosService({} as never, {} as never, {} as never, {} as never, {} as never);
    const quien = { ...ARQ, permissions: ['viatics.manage'] };
    expect(() => servicio.assertPuedeTocarSuViatico({ usuarioId: 20 }, quien, 'comprobar')).toThrow('Solo puedes comprobar tus propios viáticos');
    expect(() => servicio.assertPuedeTocarSuViatico({ usuarioId: 30 }, quien, 'comprobar')).not.toThrow();
  });
});
