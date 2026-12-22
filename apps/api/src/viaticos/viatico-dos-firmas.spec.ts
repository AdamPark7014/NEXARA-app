import 'reflect-metadata';
import { ViaticosService } from './viaticos.service';

/** Las dos firmas de un viático de punta a punta en el servicio: quién puede, en qué orden, qué se guarda y a quién se avisa. */
const REGLA = { chain: [{ role: 'coord_operaciones', label: 'Project manager' }, { role: 'ceo', label: 'Dueño', isFinal: true }], origen: 'reglas', reglaIds: [1, 2] };
const PM = { id: 2, nombre: 'PM', roleKey: 'coord_operaciones' };
const DUENO = { id: 1, nombre: 'Dueño', roleKey: 'ceo', isSuperAdmin: true };
const ADMIN = { id: 7, nombre: 'Administración', roleKey: 'coord_admin' };

function armar(inicial: Record<string, unknown> = {}, gente: Array<{ id: number; roleKey: string }> = []) {
  const fila: Record<string, any> = {
    id: 50, usuarioId: 20, companyId: 1, origen: 'SOLICITUD', asignadoPorId: null, estatus: 'Pendiente', approvalStep: 0, approvalTrail: null,
    montoSolicitado: 1200, montoAprobado: null, fechaSolicitud: new Date('2026-12-21T18:00:00Z'), ...inicial,
  };
  const personas = [{ id: 1, roleKey: 'ceo' }, { id: 2, roleKey: 'coord_operaciones' }, { id: 7, roleKey: 'coord_admin' }, { id: 20, roleKey: 'ing_campo' }, ...gente];
  const copia = () => ({ ...fila, User: { id: fila['usuarioId'], nombre: 'Quien pidió' } });
  const viatico = {
    findFirst: jest.fn(async () => ({ ...fila })),
    findUnique: jest.fn(async () => copia()),
    updateMany: jest.fn(async ({ where, data }: any) => {
      if ((where.estatus !== undefined && where.estatus !== fila['estatus']) || (where.approvalStep !== undefined && where.approvalStep !== fila['approvalStep'])) return { count: 0 };
      Object.assign(fila, data);
      return { count: 1 };
    }),
  };
  const user = {
    findUnique: jest.fn(async ({ where }: any) => personas.find((p) => p.id === where.id) ?? null),
    findMany: jest.fn(async ({ where }: any) => personas.filter((p) => p.roleKey === where.roleKey).map((p) => ({ ...p, email: `p${p.id}@empresa.mx`, puesto: 'x' }))),
  };
  const avisos = { notifyViaticReview: jest.fn(async () => undefined), notifyViaticNextApprover: jest.fn(async () => 1), notifyViaticPorPagar: jest.fn(async () => 1) };
  const reglas = { cadena: jest.fn(async () => REGLA) };
  const servicio: any = new ViaticosService({ viatico, user } as never, avisos as never, { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn() } as never, {} as never, { log: jest.fn(async () => undefined) } as never);
  servicio.reglasAprobacion = reglas;
  return { servicio, fila, avisos, viatico };
}

describe('viáticos · dos firmas en orden', () => {
  it('project manager y luego dueño: hasta la segunda no queda aprobado, y entonces se avisa a quien paga', async () => {
    const { servicio, fila, avisos } = armar();
    await servicio.approveOrReject(50, PM, 'approve', undefined, 1);
    expect(fila).toMatchObject({ estatus: 'Pendiente', approvalStep: 1 });
    expect(avisos.notifyViaticNextApprover).toHaveBeenCalledWith(expect.objectContaining({ role: 'ceo', amount: 1200 }));
    expect(avisos.notifyViaticPorPagar).not.toHaveBeenCalled();

    await servicio.approveOrReject(50, DUENO, 'approve', undefined, 1);
    expect(fila).toMatchObject({ estatus: 'Aprobado', approvalStep: 2, montoAprobado: 1200 });
    expect(fila['approvalTrail'].map((e: any) => e.role)).toEqual(['coord_operaciones', 'ceo']);
    expect(avisos.notifyViaticPorPagar).toHaveBeenCalledTimes(1);
  });

  it('el dueño no puede firmar antes que el project manager, pero sí rechazar', async () => {
    const { servicio, fila } = armar();
    await expect(servicio.approveOrReject(50, DUENO, 'approve', undefined, 1)).rejects.toThrow('Primero lo autoriza Project manager');
    expect(fila['approvalStep']).toBe(0);
    await servicio.approveOrReject(50, DUENO, 'reject', 'No procede', 1);
    expect(fila['estatus']).toBe('Rechazado');
  });

  it('administración no aprueba ni rechaza', async () => {
    const { servicio } = armar();
    await expect(servicio.approveOrReject(50, ADMIN, 'approve', undefined, 1)).rejects.toThrow();
    await expect(servicio.approveOrReject(50, ADMIN, 'reject', 'x', 1)).rejects.toThrow();
    expect(await servicio.puedeDecidir({ id: 50, usuarioId: 20, companyId: 1, estatus: 'Pendiente', approvalStep: 0, montoSolicitado: 1200 }, ADMIN, 1)).toMatchObject({ aprobar: false });
  });

  it('dos toques seguidos del project manager cuentan una vez: el segundo no firma por el dueño', async () => {
    const { servicio, fila } = armar();
    const r = await Promise.allSettled([servicio.approveOrReject(50, PM, 'approve', undefined, 1), servicio.approveOrReject(50, PM, 'approve', undefined, 1)]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(fila).toMatchObject({ estatus: 'Pendiente', approvalStep: 1 });
    await expect(servicio.approveOrReject(50, PM, 'approve', undefined, 1)).rejects.toThrow();
  });

  it('dos toques seguidos del dueño tampoco: queda aprobado una sola vez', async () => {
    const { servicio, fila, avisos } = armar({ approvalStep: 1 });
    const r = await Promise.allSettled([servicio.approveOrReject(50, DUENO, 'approve', undefined, 1), servicio.approveOrReject(50, DUENO, 'approve', undefined, 1)]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(fila['approvalTrail']).toHaveLength(1);
    expect(avisos.notifyViaticPorPagar).toHaveBeenCalledTimes(1);
  });

  it('el viático del único project manager lo cierra dirección con una firma', async () => {
    const { servicio, fila } = armar({ usuarioId: 2 });
    await expect(servicio.approveOrReject(50, PM, 'approve', undefined, 1)).rejects.toThrow('tu propio');
    await servicio.approveOrReject(50, DUENO, 'approve', undefined, 1);
    expect(fila).toMatchObject({ estatus: 'Aprobado', approvalStep: 2 });
  });

  it('si hay otro project manager, le toca a él y dirección espera', async () => {
    const { servicio, fila } = armar({ usuarioId: 2 }, [{ id: 3, roleKey: 'coord_operaciones' }]);
    await expect(servicio.approveOrReject(50, DUENO, 'approve', undefined, 1)).rejects.toThrow('Primero');
    await servicio.approveOrReject(50, { id: 3, nombre: 'Otro', roleKey: 'coord_operaciones' }, 'approve', undefined, 1);
    expect(fila['approvalStep']).toBe(1);
  });

  it('el recorte del project manager llega al dueño y es lo que queda autorizado', async () => {
    const { servicio, fila, avisos } = armar();
    await servicio.approveOrReject(50, PM, 'approve', undefined, 1, 800);
    expect(avisos.notifyViaticNextApprover).toHaveBeenCalledWith(expect.objectContaining({ amount: 800 }));
    await servicio.approveOrReject(50, DUENO, 'approve', undefined, 1);
    expect(fila['montoAprobado']).toBe(800);
  });
});
