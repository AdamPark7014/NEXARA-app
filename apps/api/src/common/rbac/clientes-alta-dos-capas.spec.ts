/**
 * Alta de clientes: las DOS capas tienen que decir lo mismo.
 *
 *   1. `ventas/client-permissions.ts` (`CLIENT_ADMIN_ROLE_KEYS`) decide en el servicio quién agrega y corrige clientes.
 *   2. `checkUrlAccess` (url-matrix) decide antes si la petición siquiera llega al servicio.
 *
 * Visto en la revisión visual del 16-12-2026: una cuenta con rol `ceo` (no super administradora por correo) abría
 * «Nuevo proyecto», tocaba «Dar de alta un cliente» y recibía «No se pudo crear el cliente»: el servicio la dejaba,
 * la matriz no (el CEO solo traía lectura de `/api/**`). Las cuentas reales de dirección saltan la matriz por correo,
 * por eso no se notaba; la cuenta de revisión de las tiendas sí la pisa.
 */
import { checkUrlAccess } from './url-matrix';
import { CLIENT_ADMIN_ROLE_KEYS } from '../../ventas/client-permissions.js';

const puede = (rol: string, url: string, metodo: 'GET' | 'POST' | 'PATCH') => checkUrlAccess(rol as never, url, metodo).allowed;

describe('Alta de clientes: la matriz deja pasar a quien el servicio deja crear', () => {
  it.each(CLIENT_ADMIN_ROLE_KEYS)('%s crea un cliente, busca parecidos antes y lo corrige', (rol) => {
    expect(puede(rol, '/api/ventas/clientes/parecidos', 'POST')).toBe(true);
    expect(puede(rol, '/api/ventas/clientes', 'POST')).toBe(true);
    expect(puede(rol, '/api/ventas/clientes/15', 'PATCH')).toBe(true);
    expect(puede(rol, '/api/ventas/clientes/permisos', 'GET')).toBe(true);
  });

  it.each(['ing_campo', 'disenador'])('%s sigue sin editar el padrón desde la matriz', (rol) => {
    expect(puede(rol, '/api/ventas/clientes/15', 'PATCH')).toBe(false);
  });
});
