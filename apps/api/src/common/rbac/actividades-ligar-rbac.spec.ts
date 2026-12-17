/**
 * «Ligar» una actividad a un proyecto, cliente de servicio, cliente comercial o interna (Adam, 17-12-2026).
 * La matriz deja pasar a todo el que crea o abre actividades; quién de verdad puede lo decide el servicio
 * (`puedeLigar`: quien la tiene, quien la asignó o su jefe).
 */
import { checkUrlAccess } from './url-matrix';
import { ROLES } from './roles.v2';

const puede = (rol: string, metodo: 'GET' | 'POST') => checkUrlAccess(rol as never, '/api/activities/12/ligar', metodo).allowed;

/** Los que abren el detalle de una actividad. */
const ABREN = Object.values(ROLES).filter(
  (rol) => rol !== ROLES.SUPER_ADMIN && rol !== ROLES.CLIENTE && checkUrlAccess(rol as never, '/api/activities/12', 'GET').allowed,
);

describe('Ligar actividad: la matriz no se la come', () => {
  it('hay roles que abren actividades (la prueba no pasa en vacío)', () => {
    expect(ABREN).toEqual(expect.arrayContaining([ROLES.CEO, ROLES.DIR_OPERACIONES, ROLES.ADMINISTRATIVO, ROLES.ING_CAMPO]));
  });

  it.each(ABREN)('%s ve las opciones y liga', (rol) => {
    expect(puede(rol, 'GET')).toBe(true);
    expect(puede(rol, 'POST')).toBe(true);
  });

  it('el cliente no', () => {
    expect(puede(ROLES.CLIENTE, 'POST')).toBe(false);
  });
});
