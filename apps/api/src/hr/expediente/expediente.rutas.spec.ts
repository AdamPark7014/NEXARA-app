import { checkUrlAccess } from '../../common/rbac/url-matrix.js';
import { ALL_ROLES, ROLES } from '../../common/rbac/roles.v2.js';
import { ExpedienteController } from './expediente.controller.js';
import { RhSolicitudesController } from '../rh-solicitudes.controller.js';

describe('Rutas de expediente y aprobación con alcance en el servicio', () => {
  it.each(ALL_ROLES)('%s puede llegar a la validación del expediente propio y sus pendientes', (rol) => {
    expect(checkUrlAccess(rol, '/api/hr/expediente/50', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/expediente/documentos', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/expediente/documentos/3', 'DELETE').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/solicitudes-aprobacion/mis-pendientes', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/expediente/solicitudes/9/decidir', 'POST').allowed).toBe(true);
  });

  it.each([ROLES.CEO, ROLES.RH])('%s puede enviar cambios e importar', (rol) => {
    expect(checkUrlAccess(rol, '/api/hr/expediente/cambios', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/expediente/solicitudes/9/cancelar', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/expediente/50/perfil', 'PATCH').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/personal-import/confirmar', 'POST').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/hr/expediente/50/sensibles', 'PATCH').allowed).toBe(true);
  });

  // Los botones que RH ve en Medidas, Cargos, Incidencias y la ficha (web y apps) tienen que contestar.
  // Las cuentas de dirección pasan antes, por correo (`isSuperAdmin`).
  it.each([
    ['rh', 'PATCH', '/api/users/50/hr'],
    ['rh', 'POST', '/api/hr/archivos'],
    ['rh', 'POST', '/api/hr/medidas-disciplinarias'],
    ['rh', 'PATCH', '/api/hr/medidas-disciplinarias/3/estado'],
    ['rh', 'POST', '/api/hr/cargos-perdida'],
    ['rh', 'PATCH', '/api/hr/cargos-perdida/3/conformidad'],
    ['rh', 'POST', '/api/hr/cargos-perdida/3/enviar'],
    ['rh', 'POST', '/api/hr/incidencias'],
    ['rh', 'PATCH', '/api/hr/incidencias/3'],
  ] as const)('%s puede %s %s', (rol, metodo, ruta) => {
    expect(checkUrlAccess(rol, ruta, metodo).allowed).toBe(true);
  });

  it('los endpoints propios no exigen permisos de administración de personal', () => {
    for (const handler of [ExpedienteController.prototype.obtener, ExpedienteController.prototype.subirDocumento,
      ExpedienteController.prototype.decidir, RhSolicitudesController.prototype.misPendientes]) {
      expect(Reflect.getMetadata('rbac', handler)).toEqual({});
    }
  });
});
