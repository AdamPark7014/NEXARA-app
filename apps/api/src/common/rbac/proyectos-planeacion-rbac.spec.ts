/**
 * Planeación del proyecto (3.10/3.11) y reparto por persona (3.5): se guardan con PUT.
 *
 * Visto en la revisión visual del 16-12-2026: «Guardar planeación» respondía «Tu puesto no tiene permiso para hacer
 * esto en proyectos». `PROYECTOS_CORE_URL_RULES` abría GET, POST, PATCH y DELETE de `/api/proyectos/**`, pero no PUT,
 * así que quien lleva proyectos por esa regla (dirección, administración, ventas) creaba y editaba el proyecto y no
 * podía guardar su planeación ni el reparto. Quién puede de verdad lo sigue decidiendo el servicio.
 */
import { checkUrlAccess, PROYECTOS_CORE_URL_RULES, URL_MATRIX } from './url-matrix';
import { ROLES } from './roles.v2';

const puede = (rol: string, url: string, metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE') =>
  checkUrlAccess(rol as never, url, metodo).allowed;

/** Los roles que editan proyectos: los que ya pueden corregir uno (PATCH). */
const EDITAN_PROYECTOS = Object.values(ROLES).filter(
  (rol) => rol !== ROLES.SUPER_ADMIN && puede(rol, '/api/proyectos/7', 'PATCH'),
);

describe('Planeación y reparto del proyecto: quien edita el proyecto los guarda', () => {
  it('hay roles que editan proyectos (la prueba no pasa en vacío)', () => {
    expect(EDITAN_PROYECTOS).toEqual(expect.arrayContaining([ROLES.CEO, ROLES.DIR_OPERACIONES, ROLES.ADMINISTRATIVO]));
    expect(URL_MATRIX[ROLES.CEO]).toEqual(expect.arrayContaining(PROYECTOS_CORE_URL_RULES));
  });

  it.each(EDITAN_PROYECTOS)('%s guarda la planeación y el reparto por persona', (rol) => {
    expect(puede(rol, '/api/proyectos/7/planeacion', 'PUT')).toBe(true);
    expect(puede(rol, '/api/proyectos/7/planeacion/reparto', 'PUT')).toBe(true);
  });

  it('el cliente sigue sin guardar la planeación', () => {
    expect(puede(ROLES.CLIENTE, '/api/proyectos/7/planeacion', 'PUT')).toBe(false);
  });
});
