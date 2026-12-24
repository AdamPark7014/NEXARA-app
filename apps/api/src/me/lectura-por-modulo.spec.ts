import 'reflect-metadata';
import { AuthService } from '../auth/auth.service.js';
import { ExpensesController } from '../expenses/expenses.controller.js';
import { ControlNominaController } from '../employee-payments/control-nomina.controller.js';
import { UsersController } from '../users/users.controller.js';
import { FinesController } from '../fines/fines.controller.js';
import { IncidenciasPersonalController } from '../hr/incidencias/incidencias-personal.controller.js';
import { InvoicesController } from '../accounting/invoices.controller.js';
import { ProyectosProfesionalController } from '../projects/proyectos-profesional.controller.js';
import { GestionViaticosController } from '../gestion-viaticos/gestion-viaticos.controller.js';
import { PanelGastosController } from '../viaticos/panel-gastos.controller.js';
import { VehiclesController } from '../vehicles/vehicles.controller.js';
import { ALL_ROLES, ROLES, type RoleKey } from '../common/rbac/roles.v2.js';
import { listAllowedUrls } from '../common/rbac/url-matrix.js';
import { deriveModuleKeysFromPaths } from './navigation-module-map.js';
import { LECTURA_POR_MODULO, clavesDePagina, puedeLeer, sinLectura } from './lectura-por-modulo.js';

/**
 * Menú = lo que se puede leer (Adam, 07-12-2026: Luis veía «Gastos» y al entrar «No tienes permisos»).
 * 1) La tabla copia los @RBAC de verdad: si alguien cambia el decorador, esto falla.
 * 2) Por rol: ningún módulo del menú responde 403 a su lista.
 */
const CONTROLADORES: Record<string, any> = {
  ExpensesController,
  ControlNominaController,
  UsersController,
  FinesController,
  IncidenciasPersonalController,
  InvoicesController,
  ProyectosProfesionalController,
  GestionViaticosController,
  PanelGastosController,
  VehiclesController,
};

/** Permisos reales de un rol, con la misma función que usa el inicio de sesión. */
const permisosDe = (roleKey: RoleKey): string[] =>
  (AuthService.prototype as any).resolveUserPermissions.call(
    Object.create(AuthService.prototype),
    { roleKey, email: 'rol@prueba.local', role: null },
    roleKey === ROLES.SUPER_ADMIN,
  );

const menuDe = (roleKey: RoleKey) => {
  const base = deriveModuleKeysFromPaths(listAllowedUrls(roleKey).map((r) => r.path));
  const sin = sinLectura({ roleKey, permisos: permisosDe(roleKey), isSuperAdmin: roleKey === ROLES.SUPER_ADMIN });
  return { web: base.webModuleIds.filter((m) => !sin.web.includes(m)), app: base.moduleKeys.filter((m) => !sin.app.includes(m)) };
};

describe('lectura por módulo: el menú solo enseña lo que se puede leer', () => {
  it.each(LECTURA_POR_MODULO.map((l) => [l.fuente, l] as const))('%s: permisos iguales al @RBAC', (_f, l) => {
    const [clase, metodo] = l.fuente.split('.');
    const Ctrl = CONTROLADORES[clase];
    expect(Ctrl).toBeDefined();
    const rbac = Reflect.getMetadata('rbac', Ctrl.prototype[metodo]) ?? {};
    expect([...(l.permisos ?? [])].sort()).toEqual([...(rbac.permissions ?? [])].sort());
    expect([...(l.algunPermiso ?? [])].sort()).toEqual([...(rbac.anyPermissions ?? [])].sort());
  });

  it.each(LECTURA_POR_MODULO.map((l) => [l.pagina, l] as const))('%s abre claves de menú', (_p, l) => {
    // Un renglón puede ser solo de la web o solo de las apps, cuando abren pantallas distintas.
    expect(l.web.length + l.app.length > 0 || Boolean(l.seccion)).toBe(true);
    // Cada clave existe en lo que la ruta de esa página abre: no se esconde un módulo que no es suyo.
    const abre = deriveModuleKeysFromPaths([l.pagina]);
    for (const k of l.web) expect(abre.webModuleIds).toContain(k);
    for (const k of l.app) expect(abre.moduleKeys).toContain(k);
  });

  const internos = ALL_ROLES.filter((r) => r !== ROLES.CLIENTE);
  it.each(internos)('%s: ningún módulo de su menú responde 403 al abrirlo', (rol) => {
    const quien = { roleKey: rol, permisos: permisosDe(rol), isSuperAdmin: rol === ROLES.SUPER_ADMIN };
    const { web, app } = menuDe(rol);
    for (const l of LECTURA_POR_MODULO) {
      const c = clavesDePagina(l.pagina);
      const enMenu = c.web.some((k) => web.includes(k)) || c.app.some((k) => app.includes(k));
      if (enMenu) expect({ rol, pagina: l.pagina, lee: puedeLeer(l, quien) }).toEqual({ rol, pagina: l.pagina, lee: true });
    }
  });

  it('Director de Operaciones (Luis) ya no ve Gastos ni Nómina', () => {
    const { web, app } = menuDe(ROLES.DIR_OPERACIONES);
    for (const k of ['expenses-admin', 'erp-gastos', 'employee-payments', 'erp-pagos-empleados']) expect(web).not.toContain(k);
    expect(app).not.toContain('expenses');
    expect(app).not.toContain('employee-payments');
  });

  it('RH conserva Nómina (control semanal) y Plantilla; Coordinación administrativa no ve Plantilla, Multas ni Nómina', () => {
    expect(menuDe(ROLES.RH).web).toEqual(expect.arrayContaining(['employee-payments', 'hr']));
    const ca = menuDe(ROLES.COORD_ADMIN).web;
    for (const m of ['hr', 'fines', 'employee-payments']) expect(ca).not.toContain(m);
    expect(ca).toContain('gestion-viaticos');
  });

  it('«Incidencias y sanciones» en la web es de quien las decide; el supervisor general ve las de su gente en otra pantalla', () => {
    const l = LECTURA_POR_MODULO.find((x) => x.pagina === '/erp/hr/incidencias')!;
    const abre = (rol: RoleKey) => puedeLeer(l, { roleKey: rol, permisos: permisosDe(rol), isSuperAdmin: false });
    for (const rol of [ROLES.RH, ROLES.CEO, ROLES.DIR_ADMIN]) expect({ rol, abre: abre(rol) }).toEqual({ rol, abre: true });
    for (const rol of [ROLES.DIR_OPERACIONES, ROLES.COORD_OPERACIONES, ROLES.COORD_ADMIN, ROLES.ADMINISTRATIVO, ROLES.ING_CAMPO]) expect({ rol, abre: abre(rol) }).toEqual({ rol, abre: false });
  });

  it('Mesa de viáticos: la gestora y la contadora sí; Dirección administrativa no', () => {
    const l = LECTURA_POR_MODULO.find((x) => x.pagina === '/erp/gestion-viaticos')!;
    const de = (roleKey: RoleKey, extra: { email?: string; puesto?: string } = {}) =>
      puedeLeer(l, { roleKey, permisos: permisosDe(roleKey), isSuperAdmin: false, ...extra });
    expect(de(ROLES.COORD_ADMIN)).toBe(true);
    expect(de(ROLES.CONTABILIDAD)).toBe(true);
    // El panel pide «contabilidad.manage»: un puesto de contadora sin ese permiso no lo abriría, así que no se ofrece.
    expect(de(ROLES.ADMINISTRATIVO, { puesto: 'Contadora general' })).toBe(false);
    expect(de(ROLES.ADMINISTRATIVO)).toBe(false);
    expect(de(ROLES.DIR_ADMIN)).toBe(false);
  });

  it('Vehículos: diseño y ventas conservan el módulo (Mis vehículos) sin la pestaña Flotilla', () => {
    for (const rol of [ROLES.DISENADOR, ROLES.VENDEDOR]) {
      const sin = sinLectura({ roleKey: rol, permisos: permisosDe(rol), isSuperAdmin: false });
      expect(sin.secciones).toContain('erp-vehiculos:flotilla');
      expect(sin.web).not.toContain('erp-vehiculos');
    }
    const ops = sinLectura({ roleKey: ROLES.DIR_OPERACIONES, permisos: permisosDe(ROLES.DIR_OPERACIONES), isSuperAdmin: false });
    expect(ops.secciones).not.toContain('erp-vehiculos:flotilla');
  });

  // Punto 7.10 de la lista de Adam: «Contadora sin nómina» (pidió que la contadora nunca vea «Nómina y pagos»).
  it('7.10: la contadora ya no ve Nómina; Dirección sí', () => {
    const web = menuDe(ROLES.CONTABILIDAD).web;
    for (const k of ['employee-payments', 'erp-pagos-empleados']) expect(web).not.toContain(k);
    const nomina = LECTURA_POR_MODULO.find((x) => x.pagina === '/erp/finance/employee-payments')!;
    const admin = ROLES.ADMINISTRATIVO;
    expect(puedeLeer(nomina, { roleKey: admin, permisos: [...permisosDe(admin), 'contabilidad:view'], isSuperAdmin: false, puesto: 'Contadora general' })).toBe(false);
    expect(puedeLeer(nomina, { roleKey: ROLES.CEO, permisos: permisosDe(ROLES.CEO), isSuperAdmin: false })).toBe(true);
  });

  // Barrido por perfil del 18-12-2026: Liz tenía «Usuarios» y al entrar leía «No se pudieron cargar los roles ni los
  // departamentos». Quien da de alta y edita cuentas es Tere (RH) y la dirección.
  it('Usuarios: Coordinación administrativa no lo ve; RH y Dirección sí', () => {
    expect(menuDe(ROLES.COORD_ADMIN).web).not.toContain('users');
    expect(menuDe(ROLES.RH).web).toContain('users');
    expect(menuDe(ROLES.CEO).web).toContain('users');
    expect(menuDe(ROLES.RH).web).toContain('hr');
  });

  it('Mesa de viáticos: la página lee el panel nuevo, y la contadora lo abre (antes caía en «No tienes permisos»)', () => {
    const l = LECTURA_POR_MODULO.find((x) => x.pagina === '/erp/gestion-viaticos')!;
    expect(l.url).toBe('/api/viatics/panel');
  });

  it('Contabilidad y Dirección ven Gastos; Dirección también Nómina', () => {
    for (const rol of [ROLES.CONTABILIDAD, ROLES.CEO]) {
      const web = menuDe(rol).web;
      // El CEO los recibe con las claves de Core (`erp-gastos`), Contabilidad con las de Finanzas: cualquiera vale.
      const gastos = web.includes('expenses-admin') || web.includes('erp-gastos');
      const nomina = web.includes('employee-payments') || web.includes('erp-pagos-empleados');
      expect({ rol, gastos, nomina }).toEqual({ rol, gastos: true, nomina: rol === ROLES.CEO });
    }
  });
});
