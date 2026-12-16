import { AlertsService } from './alerts.service.js';

/** Parámetros › Proyectos: debajo de qué margen real se avisa a dirección. De fábrica, 10 %. */
describe('aviso de margen crítico por empresa', () => {
  // Presupuesto 100,000 y costo 88,000: margen real de 12 %.
  const proyecto = (companyId: number) => ({
    id: companyId, companyId, name: `Proyecto ${companyId}`, budget: 100000, margin: null,
    costProducts: 88000, costViaticos: 0, costOperativo: 0, opportunity: { ownerId: null },
  });

  function armar(parametros?: unknown) {
    const prisma = {
      salesProject: { findMany: jest.fn(async () => [proyecto(1), proyecto(2)]) },
      user: { findMany: jest.fn(async () => [{ id: 50 }]) },
      notification: { findMany: jest.fn(async () => []) },
    };
    const notifications = { createBulkNotifications: jest.fn(async (filas: unknown[]) => filas) };
    return { service: new AlertsService(prisma as any, notifications as any, parametros as any), notifications };
  }
  const avisados = (n: any) => n.createBulkNotifications.mock.calls.flatMap(([filas]: any) => filas);

  it('con 10 % de fábrica, un margen de 12 % no avisa', async () => {
    const { service, notifications } = armar();
    await service.checkMarginAlerts();
    expect(avisados(notifications)).toHaveLength(0);
  });

  it('la empresa que sube el umbral a 15 % sí recibe el aviso, y el texto dice su umbral; la otra no', async () => {
    const parametros = { numero: jest.fn(async (_clave: string, companyId: number) => (companyId === 1 ? 15 : 10)) };
    const { service, notifications } = armar(parametros);
    await service.checkMarginAlerts();
    expect(parametros.numero).toHaveBeenCalledWith('proyectos.alerta_margen_pct', 1);
    const filas = avisados(notifications);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ relatedEntityId: 1, message: expect.stringContaining('umbral 15%') });
  });

  it('si Parámetros falla, rige el 10 % de fábrica', async () => {
    const { service, notifications } = armar({ numero: jest.fn(async () => { throw new Error('sin base'); }) });
    await service.checkMarginAlerts();
    expect(avisados(notifications)).toHaveLength(0);
  });
});
