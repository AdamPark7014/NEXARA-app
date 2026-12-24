import { checkUrlAccess } from './url-matrix';
import { ROLES } from './roles.v2';

/** 11-11: a Jorge (arquitecto) «Mi perfil» le enseñaba «Tu rol no puede acceder a GET /api/users/mfa/status». */
describe('lo propio de cada quien lo puede abrir cualquier rol', () => {
  const propias: Array<[string, 'GET' | 'POST' | 'PATCH' | 'DELETE']> = [
    ['/api/users/mfa/status', 'GET'],
    ['/api/users/mfa/setup', 'POST'],
    ['/api/users/mfa/confirm', 'POST'],
    ['/api/users/mfa/disable', 'POST'],
    ['/api/workflow/my-pending', 'GET'],
    ['/api/ai/voz/estado', 'GET'],
    ['/api/users/me', 'GET'],
    ['/api/integra/identity/me', 'GET'],
    // Perfil de las apps (20-12-2026).
    ['/api/me/resumen-mes', 'GET'],
    ['/api/me/avisos', 'GET'],
    ['/api/me/avisos', 'PATCH'],
    ['/api/me/dispositivos', 'GET'],
    ['/api/me/dispositivos/42', 'DELETE'],
    ['/api/me/foto', 'POST'],
    ['/api/me/contrasena', 'POST'],
    // Mis incidencias (24-12-2026).
    ['/api/me/incidencias', 'GET'],
    ['/api/me/incidencias/7', 'GET'],
    ['/api/me/incidencias/7/version', 'POST'],
  ];

  it.each(Object.values(ROLES))('%s', (role) => {
    for (const [ruta, metodo] of propias) {
      expect({ role, ruta, ok: checkUrlAccess(role, ruta, metodo).allowed }).toEqual({ role, ruta, ok: true });
    }
  });
});
