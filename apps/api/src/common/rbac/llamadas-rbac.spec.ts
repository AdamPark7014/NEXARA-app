import { checkUrlAccess } from './url-matrix';
import { ROLES } from './roles.v2';

/**
 * Llamadas (16-12-2026): la matriz deja pasar a todo el personal, como el chat; quién cambia la config o las
 * cuentas clave lo decide el servicio (dirección). Antes vivían en Core ola 1 y Luis (dir_operaciones), Lizeth
 * (coord_admin), Tere (rh), Paulina (contabilidad) y ventas no podían llamar ni contestar.
 */
describe('llamadas: todo rol interno pasa la matriz', () => {
  const rutas: Array<[string, 'GET' | 'POST' | 'PUT']> = [
    ['/api/llamadas/estado', 'GET'],
    ['/api/llamadas/activas', 'GET'],
    ['/api/llamadas', 'POST'],
    ['/api/llamadas/7/contestar', 'POST'],
    ['/api/llamadas/7/colgar', 'POST'],
    ['/api/llamadas/7/pasar', 'POST'],
    ['/api/llamadas/7/grabacion/partes', 'POST'],
    ['/api/llamadas/reuniones/3/entrar', 'POST'],
    ['/api/llamadas/7/resumen-cliente', 'POST'],
    ['/api/llamadas/config', 'PUT'],
    ['/api/llamadas/cuentas-clave/5', 'PUT'],
  ];

  it.each(Object.values(ROLES))('%s', (role) => {
    for (const [ruta, metodo] of rutas) {
      expect({ role, ruta, metodo, ok: checkUrlAccess(role, ruta, metodo).allowed }).toEqual({ role, ruta, metodo, ok: true });
    }
  });
});
