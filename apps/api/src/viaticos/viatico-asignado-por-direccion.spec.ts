import { naceAutorizado } from './autorizan-viaticos.js';
import { ViaticosService } from './viaticos.service.js';

/** Adam, 25-12-2026: lo que asigna dirección ya va aprobado; la persona solo recibe el dinero y comprueba. */
const EMPRESA = 7;

function montar() {
  const prisma: any = {
    companyProfile: { findFirst: jest.fn().mockResolvedValue({ id: EMPRESA }) },
    user: { findUnique: jest.fn().mockImplementation(({ where }: any) => Promise.resolve({ id: where.id, nombre: `Usuario ${where.id}`, isActive: true })) },
    viatico: { create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 90, ...data, User: { id: data.usuarioId } })), update: jest.fn().mockResolvedValue({}) },
  };
  const avisos = { notifyViaticRequested: jest.fn(), notifyViaticAssignedToUser: jest.fn(), notifyViaticPorPagar: jest.fn() };
  const eventos = { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn() };
  const bitacora = { log: jest.fn().mockResolvedValue(undefined) };
  const service = new ViaticosService(prisma, avisos as any, eventos as any, { postOperationalDisbursement: jest.fn() } as any, bitacora as any);
  const asignar = (actor: any, usuarioId = 3) => service.assign({ usuarioId, destino: 'OPERATIVO', montoSolicitado: 800, categoria: 'ALIMENTACION' }, actor, EMPRESA);
  return { prisma, avisos, eventos, bitacora, asignar };
}

describe('viático que asigna dirección', () => {
  it('solo dirección, y nunca para sí misma', () => {
    expect(naceAutorizado({ id: 1, isSuperAdmin: true }, 3)).toBe(true);
    expect(naceAutorizado({ id: 1, roleKey: 'ceo' }, 3)).toBe(true);
    expect(naceAutorizado({ id: 1, isSuperAdmin: true }, 1)).toBe(false);
    expect(naceAutorizado({ id: 5, roleKey: 'coord_admin' }, 3)).toBe(false);
    expect(naceAutorizado({ id: 5, roleKey: 'coord_operaciones' }, 3)).toBe(false);
    expect(naceAutorizado(null, 3)).toBe(false);
  });

  it('queda aprobado por el monto asignado, con su firma y sin pedir otra', async () => {
    const { prisma, avisos, eventos, bitacora, asignar } = montar();
    await asignar({ id: 1, nombre: 'Dirección', isSuperAdmin: true });
    const { data } = prisma.viatico.create.mock.calls[0][0];
    expect(data).toMatchObject({ estatus: 'Aprobado', montoAprobado: 800, approvalStep: 0, asignadoPorId: 1, origen: 'ASIGNACION' });
    expect(data.approvalTrail).toEqual([expect.objectContaining({ role: 'ceo', userId: 1, action: 'approve' })]);
    expect(bitacora.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'APPROVE', entityId: 90 }), 1);
    expect(avisos.notifyViaticRequested).not.toHaveBeenCalled();
    expect(eventos.requestAutoApproval).not.toHaveBeenCalled();
  });

  it.each([
    ['la gestora', { id: 5, nombre: 'Gestora', roleKey: 'coord_admin' }, 3],
    ['dirección para sí misma', { id: 1, nombre: 'Dirección', isSuperAdmin: true }, 1],
  ])('lo que asigna %s sigue esperando sus firmas', async (_quien, actor, usuarioId) => {
    const { prisma, asignar } = montar();
    await asignar(actor, usuarioId);
    const { data } = prisma.viatico.create.mock.calls[0][0];
    expect(data).toMatchObject({ estatus: 'Pendiente', approvalTrail: [] });
    expect(data.montoAprobado).toBeUndefined();
  });
});
