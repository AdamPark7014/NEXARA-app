import { NotificationHierarchyService } from './notification-hierarchy.service.js';

function crear(usuarios: Array<{ id: number; email?: string; puesto?: string }> = [{ id: 1 }], falla = false) {
  const findMany = jest.fn(async () => {
    if (falla) throw new Error('caída');
    return usuarios.map((u) => ({ email: `persona${u.id}@nexara.com.mx`, ...u }));
  });
  const createNotification = jest.fn(async () => ({}));
  const servicio = new NotificationHierarchyService({ createNotification } as any, {
    user: { findMany }, viatico: { findFirst: jest.fn(async () => ({ companyId: 7 })) },
    vehicleControl: { findFirst: jest.fn(async () => ({ companyId: 7 })) },
  } as any);
  return { servicio, findMany, createNotification };
}

const base = { viaticId: 12, requesterName: 'Mauricio', amount: 3200.5, role: 'ceo', companyId: 7 };

describe('NotificationHierarchyService.notifyViaticNextApprover', () => {
  it('avisa a dirección, también a Adam (24-12-2026); no a cuentas demo ni tester', async () => {
    const { servicio, createNotification } = crear([
      { id: 1, email: 'gerencia@nexara.com.mx' }, { id: 2, email: 'developer@nexara.com.mx' },
      { id: 3, email: 'demo@nexara.com.mx' }, { id: 4, email: 'play.review@nexara.com.mx' },
      { id: 5, puesto: 'Tester' },
      { id: 6, email: 'claudia.bernal@nexara.com.mx' },
    ]);
    expect(await servicio.notifyViaticNextApprover(base)).toBe(2);
    expect(createNotification.mock.calls.map((c: any[]) => c[0].userId)).toEqual([1, 2]);
  });

  it('nunca le pide a quien lo solicitó que lo firme', async () => {
    const { servicio, createNotification } = crear([{ id: 1 }, { id: 22 }]);
    await servicio.notifyViaticRequested(22, 12, 'Técnico', 100);
    await servicio.notifyVehicleRequested(22, 15, 'Técnico', 'Unidad');
    expect(createNotification.mock.calls.map((c: any[]) => c[0].userId)).toEqual([1, 1]);
  });

  it('una firma que no es de dirección no le llega a Adam', async () => {
    const { servicio, createNotification } = crear([{ id: 2, email: 'developer@nexara.com.mx' }, { id: 8 }]);
    await servicio.notifyViaticRequested(22, 12, 'Técnico', 100);
    expect(createNotification.mock.calls.map((c: any[]) => c[0].userId)).toEqual([8]);
  });

  it('un gasto nuevo avisa a quien lo autoriza; arriba del tope ya lo avisa el flujo de firmas', async () => {
    const { servicio, createNotification } = crear([{ id: 1 }, { id: 5 }, { id: 9 }]);
    await servicio.notifyExpenseRequested({ id: 40, companyId: 7, usuarioId: 9, createdById: 5, concepto: 'Papelería', montoSolicitado: 350 }, 'Mónica Pérez');
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 1, type: 'WORKFLOW_PENDING', entityType: 'Expense', relatedEntityId: 40, priority: 'high' }));
    await servicio.notifyExpenseRequested({ id: 41, companyId: 7, usuarioId: 9, montoSolicitado: 9000 });
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('la herramienta la aprueban Christian e Iván, no los administradores del departamento', async () => {
    const { servicio, findMany, createNotification } = crear([{ id: 1, email: 'gerencia@nexara.com.mx' }, { id: 4, email: 'administracion.ventas@nexara.com.mx' }, { id: 6 }]);
    await servicio.notifyToolRequested(22, 3, 'Técnico', 'Taladro');
    expect((findMany.mock.calls[0] as any[])[0].where.email.in).toContain('administracion.ventas@nexara.com.mx');
    expect(createNotification.mock.calls.map((c: any[]) => c[0].userId)).toEqual([1, 4]);
  });

  it('empresa contradictoria no produce avisos', async () => {
    const { servicio, createNotification } = crear();
    expect(await servicio.notifyViaticNextApprover({ ...base, companyId: 8 })).toBe(0);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('la solicitud avisa al project manager de su empresa, en lugar de supervisores genéricos (21-12-2026)', async () => {
    const { servicio, findMany, createNotification } = crear();
    await servicio.notifyViaticRequested(22, 12, 'Técnico', 100);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { OR: [{ roleKey: { in: ['coord_operaciones'] } }], isActive: true, companyMemberships: { some: { companyId: 7 } } } }));
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ companyId: 7, type: 'VIATICO_ASSIGNED' }));
  });

  it('el viático de un proyecto de arquitecto le avisa a esa persona, no a todo su puesto (24-12-2026)', async () => {
    const { servicio, findMany, createNotification } = crear([{ id: 30 }]);
    await servicio.notifyViaticRequested(22, 12, 'Técnico', 100, 'arquitecto', 30);
    await servicio.notifyViaticNextApprover({ ...base, role: 'arquitecto', personaId: 30 });
    expect(findMany.mock.calls.map((c: any[]) => c[0].where)).toEqual([0, 1].map(() => ({ id: 30, isActive: true, companyMemberships: { some: { companyId: 7 } } })));
    expect(createNotification).toHaveBeenCalledTimes(2);
  });

  it('con todas sus firmas, avisa a administración que falta pagarlo', async () => {
    const { servicio, findMany, createNotification } = crear();
    expect(await servicio.notifyViaticPorPagar({ viaticId: 12, requesterName: 'Técnico', amount: 800 })).toBe(1);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { roleKey: 'coord_admin', isActive: true, companyMemberships: { some: { companyId: 7 } } } }));
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Viático autorizado, falta pagarlo', message: expect.stringContaining('$800.00') }));
  });

  it('la solicitud de vehículo avisa a Liz y a dirección dentro de su empresa', async () => {
    const { servicio, findMany } = crear();
    await servicio.notifyVehicleRequested(22, 15, 'Técnico', 'Unidad');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ OR: [{ roleKey: { in: ['coord_admin', 'ceo'] } }, expect.anything()], isActive: true, companyMemberships: { some: { companyId: 7 } } }) }));
  });
  it('avisa con prioridad alta a quien le toca el siguiente paso, con el monto y quién lo pidió', async () => {
    const { servicio, createNotification } = crear([{ id: 1 }, { id: 2 }]);
    expect(await servicio.notifyViaticNextApprover(base)).toBe(2);
    expect(createNotification).toHaveBeenCalledTimes(2);
    const arg = (createNotification.mock.calls[0] as any[])[0];
    expect(arg).toMatchObject({
      userId: 1,
      type: 'VIATICO_ASSIGNED',
      category: 'viatics',
      priority: 'high',
      relatedEntityId: 12,
      companyId: 7,
    });
    expect(arg.message).toContain('Mauricio');
    expect(arg.message).toContain('$3200.50');
  });

  it('busca por rol dentro de la empresa y, si el paso es del CEO, también al dueño de la plataforma', async () => {
    const { servicio, findMany } = crear();
    await servicio.notifyViaticNextApprover(base);
    const where = (findMany.mock.calls[0] as any[])[0].where;
    expect(where.isActive).toBe(true);
    expect(where.companyMemberships).toEqual({ some: { companyId: 7 } });
    expect(where.OR[0]).toEqual({ roleKey: { in: ['ceo'] } });
    expect(where.OR).toHaveLength(2);
  });

  it('un paso que no es del CEO se busca solo por rol', async () => {
    const { servicio, findMany } = crear();
    await servicio.notifyViaticNextApprover({ ...base, role: 'dir_admin' });
    expect((findMany.mock.calls[0] as any[])[0].where.OR).toEqual([{ roleKey: { in: ['dir_admin'] } }]);
  });

  it('un fallo no rompe el flujo de aprobación', async () => {
    const { servicio, createNotification } = crear([{ id: 1 }], true);
    expect(await servicio.notifyViaticNextApprover(base)).toBe(0);
    expect(createNotification).not.toHaveBeenCalled();
  });
});
