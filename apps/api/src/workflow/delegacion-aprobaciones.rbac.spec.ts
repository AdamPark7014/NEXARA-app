import { checkUrlAccess } from '../common/rbac/url-matrix';
import { ROLES } from '../common/rbac/roles.v2';

/**
 * La matriz de URL por rol decide quién llega a cada ruta de «Cuando no esté» (el servicio decide el resto). Quien puede
 * crear una delegación (los roles con `/api/workflow/**`) tiene que poder también ver las suyas y cancelarlas, y
 * «Tu firma» la abre cualquier rol.
 */
const CON_FLUJO = [ROLES.CEO, ROLES.DIR_OPERACIONES, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN, ROLES.ADMINISTRATIVO, ROLES.RH, ROLES.CONTABILIDAD];

describe('rutas de delegación y de «Tu firma» por rol', () => {
  it.each(CON_FLUJO)('%s puede crear, ver y cancelar sus delegaciones', (rol) => {
    expect(checkUrlAccess(rol, '/api/workflow/delegaciones', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/workflow/delegaciones/mias', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/workflow/delegaciones/candidatos', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/workflow/delegaciones/12/cancelar', 'POST').allowed).toBe(true);
  });

  it.each([ROLES.VENDEDOR, ROLES.COORD_VENTAS, ROLES.ING_CAMPO, ROLES.DISENADOR, ROLES.CLIENTE])(
    '%s no llega a crear delegaciones (no decide aprobaciones)',
    (rol) => {
      expect(checkUrlAccess(rol, '/api/workflow/delegaciones', 'POST').allowed).toBe(false);
    },
  );

  it.each(Object.values(ROLES).filter((r) => r !== ROLES.CLIENTE))('%s abre su propio «Tu firma»', (rol) => {
    expect(checkUrlAccess(rol, '/api/workflow/mi-firma', 'GET').allowed).toBe(true);
  });
});
