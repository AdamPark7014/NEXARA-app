import { PERMISSIONS } from '../../common/permissions.js';
import { PLATFORM_OWNER_EMAIL, esExterna } from '../../common/platform-accounts.js';
import { soloSuAsistencia } from '../../common/rbac/solo-lo-suyo.js';
import { checkUrlAccess } from '../../common/rbac/url-matrix.js';
import { puedeVender } from '../../crm/crm-reglas.js';
import { esContadora, esGestora } from '../../gestion-viaticos/gestion-viaticos.helpers.js';
import { administraPersonal } from '../../users/user-creation-policy.js';
import { accesoVehiculos } from '../../vehicles/acceso-vehiculos.js';
import type { AlcanceReportes } from './catalogo.js';

/** Lo que trae la sesión, más el puesto, que se lee de la base. */
export type QuienReporta = {
  id: number;
  email: string | null;
  puesto: string | null;
  roleKey: string | null;
  isSuperAdmin: boolean;
  accesos: string[];
  permissions: string[];
};

/**
 * Lo que cada quien puede descargar: sus permisos y accesos, más si tiene gente y si lleva un proyecto (de la base).
 * Lo usan la pantalla «Reportes» y el menú (`me/navigation`), para que nadie vea una entrada que abre a nada.
 */
export function alcanceDeReportes(q: QuienReporta, { tieneEquipo, llevaProyectos }: { tieneEquipo: boolean; llevaProyectos: boolean }): AlcanceReportes {
  return {
    tieneEquipo,
    ...(soloSuAsistencia(q) ? { soloSuAsistencia: true } : {}),
    esRh: q.roleKey === 'rh',
    externa: esExterna({ email: q.email, roleKey: q.roleKey }),
    gestionaViaticos: esGestora(q.roleKey, q.isSuperAdmin) || esContadora(q),
    gestionaVehiculos: accesoVehiculos(q).gestiona,
    cotiza: q.isSuperAdmin || q.permissions.includes(PERMISSIONS.COTIZACIONES_ACCESS),
    clientes: q.isSuperAdmin || puedeVender(q) || Boolean(q.roleKey && checkUrlAccess(q.roleKey as Parameters<typeof checkUrlAccess>[0], '/erp/clientes', 'GET').allowed),
    llevaProyectos,
    factura: q.isSuperAdmin || q.permissions.includes(PERMISSIONS.INVOICING_VIEW),
    administraPersonal: administraPersonal({ email: q.email, roleKey: q.roleKey, isSuperAdmin: q.isSuperAdmin }, PLATFORM_OWNER_EMAIL),
  };
}
