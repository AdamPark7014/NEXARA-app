import { armarDecisiones, DecisionesService, puedeDecidir } from './decisiones.service';

const contadora = { id: 7, permissions: ['contabilidad.manage'], email: 'conta@x.mx' };

describe('«Lo que me toca decidir»', () => {
  it('cada grupo sale solo con su permiso; herramientas además exige dirección o Iván', () => {
    expect(puedeDecidir(contadora)).toEqual({ gastos: true, vehiculos: false, herramientas: false, cotizaciones: false });
    expect(puedeDecidir({ id: 1, isSuperAdmin: true }).vehiculos).toBe(true);
    expect(puedeDecidir({ id: 3, permissions: ['tools.manage'], email: 'alguien@x.mx' }).herramientas).toBe(false);
  });

  it('un gasto grande lo enseña pero sin aprobar aquí, con el motivo', () => {
    const r = armarDecisiones({
      actor: contadora,
      gastos: [
        { id: 1, concepto: 'Cable', montoSolicitado: '500', usuarioId: 9, fechaSolicitud: new Date('2026-12-19'), usuario: { nombre: 'Ana' } },
        { id: 2, concepto: 'Andamio', montoSolicitado: '999999', usuarioId: 9, usuario: { nombre: 'Ana' } },
      ],
      vehiculos: [],
      herramientas: [],
      cotizaciones: [],
    });
    expect(r.total).toBe(2);
    const [g] = r.grupos;
    expect(g.clave).toBe('gastos');
    expect(g.importe).toBe(1000499);
    expect(g.elementos[0].aprobable).toBe(true);
    expect(g.elementos[1].aprobable).toBe(false);
    expect(g.elementos[1].motivoNo).toMatch(/dirección/);
  });

  it('un gasto que la persona capturó para otro no se lo aprueba ella misma', () => {
    const r = armarDecisiones({
      actor: contadora,
      gastos: [{ id: 3, concepto: 'Gas', montoSolicitado: 100, usuarioId: 9, createdById: 7 }],
      vehiculos: [],
      herramientas: [],
      cotizaciones: [],
    });
    expect(r.grupos[0].elementos[0].aprobable).toBe(false);
  });

  it('grupos vacíos no salen; las cotizaciones se abren, no se aprueban a ciegas', () => {
    const r = armarDecisiones({
      actor: { id: 5 },
      gastos: [],
      vehiculos: [],
      herramientas: [],
      cotizaciones: [{ id: 8, folioEnviado: 'NEX-1', clientCompany: 'Acme', projectName: 'CCTV', total: '1200.5' }],
    });
    expect(r.grupos.map((g) => g.clave)).toEqual(['cotizaciones']);
    expect(r.grupos[0].elementos[0]).toMatchObject({ titulo: 'NEX-1 · Acme', detalle: 'CCTV', monto: 1200.5, aprobable: false, href: '/erp/cotizaciones/8' });
  });

  it('préstamos de vehículo: solo los del paso que la persona firma; sin empresa no hay bandeja', async () => {
    const prisma: any = {
      expense: { findMany: jest.fn() },
      vehicleControl: { findMany: jest.fn().mockResolvedValue([{ id: 1, approvalStep: 0 }, { id: 2, approvalStep: 1 }]) },
      toolRequest: { findMany: jest.fn() },
      cotizacion: { findMany: jest.fn() },
    };
    const reglas: any = { cadena: jest.fn(async () => ({ chain: [{ role: 'coord_admin' }, { role: 'ceo' }] })) };
    const svc = new DecisionesService(prisma, reglas);
    const liz = { id: 3, roleKey: 'coord_admin', permissions: ['vehicles.review'] };
    const r = await svc.misDecisiones(liz, 1);
    expect(r.grupos[0].elementos.map((e) => e.id)).toEqual([1]);
    await expect(svc.misDecisiones(liz, null)).rejects.toThrow();
  });

  it('no consulta lo que la persona no puede decidir y nunca trae lo suyo', async () => {
    const prisma: any = {
      expense: { findMany: jest.fn().mockResolvedValue([]) },
      vehicleControl: { findMany: jest.fn().mockResolvedValue([]) },
      toolRequest: { findMany: jest.fn().mockResolvedValue([]) },
      cotizacion: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const r = await new DecisionesService(prisma).misDecisiones(contadora, 1);
    expect(r).toEqual({ grupos: [], total: 0 });
    expect(prisma.vehicleControl.findMany).not.toHaveBeenCalled();
    expect(prisma.toolRequest.findMany).not.toHaveBeenCalled();
    expect(prisma.cotizacion.findMany).not.toHaveBeenCalled();
    const where = prisma.expense.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: 1, estatusPago: 'Pendiente', NOT: [{ usuarioId: 7 }, { createdById: 7 }] });
  });
});
