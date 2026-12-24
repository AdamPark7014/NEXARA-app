import { ForbiddenException } from '@nestjs/common';
import { ActivityIncidentsController, ActivityRecommendationsController } from './activity-issues.controller';

const TERE = { id: 23, roleKey: 'rh', permissions: ['activities.view'] };
const LUIS = { id: 7, roleKey: 'dir_operaciones', permissions: ['activities.view', 'activities.manage'] };
const CAMPO = { id: 27, roleKey: 'ing_campo', permissions: ['activities.view'] };

const RECOMENDACION = { id: 1, tipo: 'MEJORA', descripcion: 'Cambiar switch', costoEstimado: 4500, cotizacion: { id: 3, quoteNumber: 'C-1', total: 9000 } };

function servicio(alcance?: { registra: boolean; resuelve: boolean }) {
  return {
    alcanceIncidencias: jest.fn(async (_id: number, u: any) => alcance ?? { registra: u.id !== 27, resuelve: u.id !== 27 }),
    listIncidents: jest.fn(async () => [{ id: 1, tipo: 'FALTA_MATERIAL' }]),
    addIncident: jest.fn(async () => ({ id: 1 })),
    resolveIncident: jest.fn(async () => ({ id: 1 })),
    reopenIncident: jest.fn(async () => ({ reopened: true })),
    listRecommendations: jest.fn(async () => [RECOMENDACION]),
    addRecommendation: jest.fn(async () => ({ id: 1 })),
    updateRecommendation: jest.fn(async () => RECOMENDACION),
  };
}

describe('incidencias y recomendaciones: quién registra y quién ve el costo', () => {
  it('registra quien reparte el trabajo y RH; un técnico que no está en la actividad, no', async () => {
    const s = servicio();
    const c = new ActivityIncidentsController(s as any);
    await c.add(5, { tipo: 'CLIMA', descripcion: 'Lluvia' }, TERE, 1);
    await c.add(5, { tipo: 'CLIMA', descripcion: 'Lluvia' }, LUIS, 1);
    expect(s.addIncident).toHaveBeenCalledTimes(2);
    expect(s.addIncident).toHaveBeenLastCalledWith(5, expect.anything(), 7, 1, false);
    await expect(c.add(5, { tipo: 'CLIMA', descripcion: 'Lluvia' }, CAMPO, 1)).rejects.toThrow(ForbiddenException);
  });

  it('quien ejecuta registra que faltó material y se avisa a su jefe; no la resuelve ni la reabre', async () => {
    const s = servicio({ registra: true, resuelve: false });
    const c = new ActivityIncidentsController(s as any);
    await c.add(5, { tipo: 'FALTA_MATERIAL', descripcion: 'Faltaron 40 m de cable' }, CAMPO, 1);
    expect(s.addIncident).toHaveBeenCalledWith(5, expect.anything(), 27, 1, true);
    await expect(c.resolve(5, 1, {}, CAMPO, 1)).rejects.toThrow(ForbiddenException);
    await expect(c.reopen(5, 1, CAMPO, 1)).rejects.toThrow(ForbiddenException);
    expect(await c.list(5, CAMPO, 1)).toEqual([{ id: 1, tipo: 'FALTA_MATERIAL', puedeResolver: false }]);
  });

  it('a RH el costo y el total de la cotización le llegan vacíos; a Luis, completos', async () => {
    const c = new ActivityRecommendationsController(servicio() as any);
    const [deTere] = (await c.list(5, TERE, 1)) as any[];
    expect(deTere.costoEstimado).toBeNull();
    expect(deTere.cotizacion.total).toBeNull();
    expect(deTere.descripcion).toBe('Cambiar switch');
    const [deLuis] = (await c.list(5, LUIS, 1)) as any[];
    expect(deLuis.costoEstimado).toBe(4500);
  });

  it('RH no captura montos ni liga cotizaciones', async () => {
    const s = servicio();
    const c = new ActivityRecommendationsController(s as any);
    c.add(5, { tipo: 'MEJORA', descripcion: 'x', costoEstimado: 10 }, TERE, 1);
    expect(s.addRecommendation).toHaveBeenCalledWith(5, { tipo: 'MEJORA', descripcion: 'x' }, 23, 1);
    await c.update(5, 1, { estado: 'DESCARTADA', costoEstimado: 10, cotizacionId: 3 }, TERE, 1);
    expect(s.updateRecommendation).toHaveBeenCalledWith(5, 1, { estado: 'DESCARTADA' }, 1);
  });
});
