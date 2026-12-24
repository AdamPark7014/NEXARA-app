import { checkUrlAccess } from './url-matrix';
import { ROLES, type RoleKey } from './roles.v2';

/**
 * Recorrido perfil por perfil (24-12-2026): botones y pantallas que la persona ya veía y que la matriz le negaba.
 * Quién decide de verdad lo sigue diciendo cada servicio; aquí solo se comprueba que la puerta no estorbe.
 */
describe('lo que cada perfil ve también lo puede hacer', () => {
  const JEFES: RoleKey[] = [ROLES.DIR_OPERACIONES, ROLES.COORD_ADMIN, ROLES.COORD_OPERACIONES, ROLES.ARQUITECTO, ROLES.ENC_SOPORTE];

  it.each(JEFES)('%s puede aprobar la comida a destiempo de su gente', (rol) => {
    expect(checkUrlAccess(rol, '/api/lunch-breaks/12/revision', 'PATCH').allowed).toBe(true);
  });

  it('Tere (RH) abre lo que supervisa: la actividad, su evidencia y dónde está cada quien', () => {
    for (const ruta of [
      '/api/activities/584',
      '/api/me/activities/584/evidencias',
      '/api/activity-evidence/584/campos',
      '/api/activity-evidence/584/geocerca',
      '/api/gps/team',
      '/api/gps/trajectory',
      '/api/operational-projects',
      '/api/tool-requests/kits/users',
    ]) {
      expect([ruta, checkUrlAccess(ROLES.RH, ruta, 'GET').allowed]).toEqual([ruta, true]);
    }
  });

  it('Tere (RH) registra y cierra incidencias y recomendaciones de una actividad', () => {
    for (const [ruta, metodo] of [
      ['/api/activities/584/incidencias', 'POST'],
      ['/api/activities/584/incidencias/3/resolver', 'PATCH'],
      ['/api/activities/584/incidencias/3/reabrir', 'PATCH'],
      ['/api/activities/584/recomendaciones', 'POST'],
      ['/api/activities/584/recomendaciones/3', 'PATCH'],
    ]) {
      expect([ruta, checkUrlAccess(ROLES.RH, ruta, metodo).allowed]).toEqual([ruta, true]);
    }
  });

  it('Luis y David llegan al mapa y al recorrido de su gente', () => {
    for (const rol of [ROLES.DIR_OPERACIONES, ROLES.COORD_OPERACIONES]) {
      expect(checkUrlAccess(rol, '/api/gps/team', 'GET').allowed).toBe(true);
      expect(checkUrlAccess(rol, '/api/gps/trajectory', 'GET').allowed).toBe(true);
    }
  });

  it('una cuenta de cliente no gana nada de lo del personal', () => {
    for (const [ruta, metodo] of [
      ['/api/guardias', 'GET'],
      ['/api/guardias', 'POST'],
      ['/api/festivos', 'GET'],
      ['/api/activity-feed', 'GET'],
      ['/api/ai/complejidad/sugerir', 'POST'],
      ['/api/ai/estandar/tabla', 'GET'],
      ['/api/activities/584/equipos', 'PUT'],
      ['/api/activities/584/adjuntos/9', 'DELETE'],
    ] as const) {
      expect([ruta, checkUrlAccess(ROLES.CLIENTE, ruta, metodo).allowed]).toEqual([ruta, false]);
    }
  });

  it('la ubicación del equipo sigue cerrada a los técnicos', () => {
    expect(checkUrlAccess(ROLES.ING_CAMPO, '/api/gps/team', 'GET').allowed).toBe(false);
  });

  const PERSONAL: RoleKey[] = [...JEFES, ROLES.RH, ROLES.ADMINISTRATIVO, ROLES.ING_CAMPO, ROLES.ING_SOPORTE, ROLES.LIDER_DISENO];

  it.each(PERSONAL)('%s ve sus guardias, quita su adjunto y define los equipos de lo propio', (rol) => {
    for (const [ruta, metodo] of [
      ['/api/guardias', 'GET'],
      ['/api/guardias/cobertura', 'GET'],
      ['/api/activities/584/adjuntos/9', 'DELETE'],
      ['/api/activities/584/equipos', 'PUT'],
    ]) {
      expect([ruta, checkUrlAccess(rol, ruta, metodo).allowed]).toEqual([ruta, true]);
    }
  });

  it.each(JEFES)('%s programa y quita guardias', (rol) => {
    expect(checkUrlAccess(rol, '/api/guardias', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/guardias/3', 'DELETE').allowed).toBe(true);
  });
});
