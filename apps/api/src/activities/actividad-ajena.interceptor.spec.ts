import { ForbiddenException } from '@nestjs/common';
import { of } from 'rxjs';
import { ActividadAjenaInterceptor, rutaDeActividad } from './actividad-ajena.interceptor.js';
import { canCancelActivity, canReassignFrom } from './activity-superiors.js';
import { appSinSelectorDeActividad } from '../asignaciones/acceso-asignar.js';

const AJENA = { responsableId: 5, creadoPorId: 6, projectId: null, clientId: null, assignees: [] as Array<{ userId: number }> };

function abrir(user: unknown, url: string, actividad: unknown = AJENA) {
  const findFirst = jest.fn().mockResolvedValue(actividad);
  const i = new ActividadAjenaInterceptor({ activity: { findFirst } } as never);
  const ctx = { getType: () => 'http', switchToHttp: () => ({ getRequest: () => ({ user, originalUrl: url, method: 'GET' }) }) };
  return { findFirst, r: i.intercept(ctx as never, { handle: () => of('ok') }) };
}

describe('las actividades de otros (Adam, 28-12-2026)', () => {
  const liz = { id: 68, roleKey: 'coord_admin', permissions: [] };

  it.each(['adjuntos', 'adjuntos/9/archivo', 'team', 'timeline', 'materiales', 'evidencia-campos', 'incidencias', ''])(
    'Lizeth, ventas y finanzas no abren «%s» de una ajena',
    async (sub) => {
      for (const roleKey of ['coord_admin', 'coord_ventas', 'administrativo', 'vendedor']) {
        await expect(abrir({ ...liz, roleKey }, `/api/activities/7/${sub}?x=1`).r).rejects.toBeInstanceOf(ForbiddenException);
      }
    },
  );

  it('la suya, la que creó y donde está en el equipo sí abren', async () => {
    for (const mia of [{ responsableId: 68 }, { creadoPorId: 68 }, { assignees: [{ userId: 68 }] }]) {
      await expect(abrir(liz, '/api/activities/7/adjuntos', { ...AJENA, ...mia }).r).resolves.toBeDefined();
    }
  });

  it('Lizeth no lee resúmenes, reportes ni el catálogo para ligar; su formulario sí contesta', async () => {
    for (const r of ['summary', 'reportes/incidencias', 'export/csv', 'dispatch-board', '7/ligar']) {
      await expect(abrir(liz, `/api/activities/${r}`, { ...AJENA, responsableId: 68 }).r).rejects.toBeInstanceOf(ForbiddenException);
    }
    for (const r of ['tipos', 'next-an']) await expect(abrir(liz, `/api/activities/${r}`).r).resolves.toBeDefined();
  });

  it('a los demás no les cuesta ni una consulta', async () => {
    const { r, findFirst } = abrir({ id: 1, roleKey: 'coord_operaciones' }, '/api/activities/7/adjuntos');
    await expect(r).resolves.toBeDefined();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('no cancelan ni pasan a otro lo que ya le habían dado a alguien más', () => {
    const cadena = { responsableId: 5, creadoPorId: 68, assignmentCharge: null, members: [], managersOf: new Map([[5, new Set([68])]]) } as never;
    for (const [roleKey, puede] of [['coord_admin', false], ['coord_ventas', false], ['administrativo', false], ['coord_operaciones', true]] as const) {
      expect([roleKey, canCancelActivity({ id: 68, roleKey }, cadena), canReassignFrom({ id: 68, roleKey }, cadena, 5)]).toEqual([roleKey, puede, puede]);
    }
  });
});

describe('piezas', () => {
  it('rutaDeActividad', () => {
    expect(rutaDeActividad('/api//activities/12/Team/?a=1')).toEqual({ id: 12, resto: 'team' });
    expect(rutaDeActividad('/api/activities')).toBeNull();
    expect(rutaDeActividad('/api/me/activities/12')).toBeNull();
  });

  it('solo a las apps de hasta la 1.5.9 se les acepta un gasto sin actividad', () => {
    expect(appSinSelectorDeActividad('NexaraApp/1.5.9 (Android 14; samsung) OkHttp')).toBe(true);
    expect(appSinSelectorDeActividad('NexaraApp/1.6.0 (iOS 18; iPhone)')).toBe(false);
    expect(appSinSelectorDeActividad('Mozilla/5.0')).toBe(false);
    expect(appSinSelectorDeActividad(undefined)).toBe(false);
  });
});
