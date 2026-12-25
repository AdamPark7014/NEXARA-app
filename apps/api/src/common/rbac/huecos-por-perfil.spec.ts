import { AuthService } from '../../auth/auth.service';
import { PERMISSIONS } from '../permissions.js';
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

  it('el arquitecto firma los viáticos de sus proyectos (24-12-2026), sin pagar ni asignar', () => {
    expect(checkUrlAccess(ROLES.ARQUITECTO, '/api/viatics/12/approve', 'PATCH').allowed).toBe(true);
    expect(checkUrlAccess(ROLES.ARQUITECTO, '/api/viatics/assign', 'POST').allowed).toBe(false);
    expect(checkUrlAccess(ROLES.ARQUITECTO, '/api/viatics/panel/12/pagar', 'POST').allowed).toBe(false);
  });

  it('Tere (RH) abre lo que supervisa: la actividad, su evidencia y dónde está cada quien', () => {
    for (const ruta of [
      '/api/activities/584',
      '/api/me/activities/584/evidencias',
      '/api/activity-evidence/584/campos',
      '/api/activity-evidence/584/geocerca',
      '/api/activity-evidence/584/evidencia.zip',
      '/api/gps/team',
      '/api/gps/trajectory',
      '/api/operational-projects',
      '/api/tool-requests/kits/users',
    ]) {
      expect([ruta, checkUrlAccess(ROLES.RH, ruta, 'GET').allowed]).toEqual([ruta, true]);
    }
  });

  it('quien crea una actividad da de alta el proyecto que le falta, sin llegar a editar ni cerrar proyectos', () => {
    for (const rol of [ROLES.DIR_OPERACIONES, ROLES.ADMINISTRATIVO, ROLES.ENC_SOPORTE, ROLES.ING_SOPORTE, ROLES.LIDER_DISENO]) {
      expect([rol, checkUrlAccess(rol, '/api/operational-projects/alta-rapida', 'POST').allowed]).toEqual([rol, true]);
      expect([rol, checkUrlAccess(rol, '/api/operational-projects', 'POST').allowed]).toEqual([rol, false]);
      expect([rol, checkUrlAccess(rol, '/api/operational-projects/5', 'PATCH').allowed]).toEqual([rol, false]);
    }
    expect(checkUrlAccess(ROLES.CLIENTE, '/api/operational-projects/alta-rapida', 'POST').allowed).toBe(false);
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

  it.each([ROLES.DIR_OPERACIONES, ROLES.ADMINISTRATIVO, ROLES.COORD_OPERACIONES, ROLES.ARQUITECTO, ROLES.COORD_ADMIN] as RoleKey[])(
    '%s crea el proyecto que falta desde la actividad o desde «Asignar con IA»',
    (rol) => {
      expect(checkUrlAccess(rol, '/api/operational-projects/alta-rapida', 'POST').allowed).toBe(true);
    },
  );

  it.each(JEFES)('%s usa «Revisar con IA» en la actividad', (rol) => {
    expect(checkUrlAccess(rol, '/api/ai/revision/actividad/584', 'POST').allowed).toBe(true);
  });

  it('quien cotiza o hace documentos elige a qué servicio van', () => {
    for (const rol of [ROLES.ARQUITECTO, ROLES.ADMINISTRATIVO, ROLES.COORD_OPERACIONES, ROLES.COORD_ADMIN, ROLES.DIR_OPERACIONES]) {
      expect([rol, checkUrlAccess(rol, '/api/servicios/opciones', 'GET').allowed]).toEqual([rol, true]);
    }
    // Elegir no abre el módulo: el arquitecto sigue sin el panel de Servicios.
    expect(checkUrlAccess(ROLES.ARQUITECTO, '/api/servicios/panel', 'GET').allowed).toBe(false);
  });

  it('el rol administrativo factura completo: elige la cuenta del cobro y descarta su borrador, sin abrir bancos', () => {
    expect(checkUrlAccess(ROLES.ADMINISTRATIVO, '/api/accounting/invoices/cuentas-de-cobro', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(ROLES.ADMINISTRATIVO, '/api/accounting/invoices/31', 'DELETE').allowed).toBe(true);
    expect(checkUrlAccess(ROLES.ADMINISTRATIVO, '/api/accounting/banking/accounts', 'GET').allowed).toBe(false);
  });

  it('coordinación administrativa desliga el pago que ligó mal', () => {
    expect(checkUrlAccess(ROLES.COORD_ADMIN, '/api/accounting/workspace/mesa/vinculos/8', 'DELETE').allowed).toBe(true);
    expect(checkUrlAccess(ROLES.COORD_ADMIN, '/api/accounting/invoices/31', 'DELETE').allowed).toBe(false);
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
      ['/api/activities/584/incidencias', 'POST'],
    ] as const) {
      expect([ruta, checkUrlAccess(ROLES.CLIENTE, ruta, metodo).allowed]).toEqual([ruta, false]);
    }
  });

  it('la ubicación del equipo sigue cerrada a los técnicos', () => {
    expect(checkUrlAccess(ROLES.ING_CAMPO, '/api/gps/team', 'GET').allowed).toBe(false);
  });

  const PERSONAL: RoleKey[] = [...JEFES, ROLES.RH, ROLES.ADMINISTRATIVO, ROLES.ING_CAMPO, ROLES.ING_SOPORTE, ROLES.LIDER_DISENO];

  it.each(PERSONAL)('%s ve sus guardias, quita su adjunto, define los equipos de lo propio y registra que faltó material', (rol) => {
    for (const [ruta, metodo] of [
      ['/api/activities/584/incidencias', 'POST'],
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

  it.each([ROLES.DIR_OPERACIONES, ROLES.ADMINISTRATIVO, ROLES.ARQUITECTO, ROLES.COORD_ADMIN, ROLES.COORD_OPERACIONES])(
    '%s crea la actividad de un paso desde la ficha del proyecto que lleva',
    (rol) => {
      expect(checkUrlAccess(rol, '/api/operational-projects/3/activities', 'POST').allowed).toBe(true);
      expect(checkUrlAccess(rol, '/api/operational-projects/3/pasos/levantamiento/indicaciones', 'POST').allowed).toBe(true);
    },
  );

  it('la ficha del vehículo pregunta por «Costos» sin que a un técnico le conteste un error', () => {
    for (const rol of [ROLES.ING_CAMPO, ROLES.ING_SOPORTE, ROLES.LIDER_DISENO, ROLES.RH]) {
      expect([rol, checkUrlAccess(rol, '/api/costos/acceso', 'GET').allowed]).toEqual([rol, true]);
      expect([rol, checkUrlAccess(rol, '/api/costos/tarifas', 'GET').allowed]).toEqual([rol, false]);
    }
  });

  it.each([ROLES.COORD_VENTAS, ROLES.VENDEDOR, ROLES.DISENADOR, ROLES.CONTABILIDAD])('%s ve Desempeño, como todo el personal', (rol) => {
    expect(checkUrlAccess(rol, '/api/desempeno', 'GET').allowed).toBe(true);
    expect(checkUrlAccess(rol, '/api/desempeno/mi-lugar', 'GET').allowed).toBe(true);
  });

  describe('permiso y matriz dicen lo mismo: web y apps pintan sus botones con el permiso', () => {
    const auth = new AuthService({} as never, {} as never);
    const permisos = (rol: RoleKey) => auth.resolveUserPermissions({ email: 'alguien@ejemplo.test', roleKey: rol } as never, false);
    const BOTONES: Array<[string, string, string]> = [
      [PERMISSIONS.STOCK_MANAGE, '/api/stock/movements', 'POST'],
      [PERMISSIONS.STOCK_MANAGE, '/api/stock/cycle-counts', 'POST'],
      [PERMISSIONS.WAREHOUSE_MANAGE, '/api/warehouse', 'POST'],
      [PERMISSIONS.PROCUREMENT_MANAGE, '/api/procurement/purchase-orders', 'POST'],
      [PERMISSIONS.PROCUREMENT_APPROVE, '/api/procurement/requisitions/1/approve', 'PATCH'],
      [PERMISSIONS.VEHICLES_REVIEW, '/api/vehicles/1/approve', 'PATCH'],
      [PERMISSIONS.VEHICLES_INVENTORY, '/api/vehicles/inventory', 'POST'],
    ];
    // Dirección (`ceo`) no entra: su cuenta es superadministrador y no pasa por la matriz.
    const REVISADOS = [...PERSONAL, ROLES.CONTABILIDAD, ROLES.COORD_VENTAS, ROLES.VENDEDOR, ROLES.DISENADOR];

    it.each(REVISADOS)('%s no trae un permiso cuyo botón le contestaría 403', (rol) => {
      const suyos = permisos(rol);
      const sobran = BOTONES.filter(([permiso, ruta, metodo]) => suyos.includes(permiso) && !checkUrlAccess(rol, ruta, metodo as 'POST').allowed);
      expect(sobran).toEqual([]);
    });

    it('el personal administrativo lleva las compras sin aprobarlas', () => {
      const suyos = permisos(ROLES.ADMINISTRATIVO);
      expect(suyos).toEqual(expect.arrayContaining([PERMISSIONS.PROCUREMENT_VIEW, PERMISSIONS.PROCUREMENT_REQUEST, PERMISSIONS.PROCUREMENT_MANAGE]));
      expect(suyos).not.toContain(PERMISSIONS.PROCUREMENT_APPROVE);
      expect(suyos).not.toContain(PERMISSIONS.STOCK_MANAGE);
      for (const [ruta, metodo] of [
        ['/api/procurement/requisitions', 'GET'],
        ['/api/procurement/requisitions', 'POST'],
        ['/api/procurement/purchase-orders', 'POST'],
        ['/api/procurement/purchase-orders/suppliers', 'POST'],
        ['/api/procurement/rfq', 'POST'],
        ['/api/procurement/goods-receipts', 'POST'],
      ] as const) {
        expect([ruta, checkUrlAccess(ROLES.ADMINISTRATIVO, ruta, metodo).allowed]).toEqual([ruta, true]);
      }
    });

    it('el supervisor general consulta almacén y compras, y sigue pidiendo lo que le falta', () => {
      const suyos = permisos(ROLES.DIR_OPERACIONES);
      expect(suyos).toEqual(expect.arrayContaining([PERMISSIONS.STOCK_VIEW, PERMISSIONS.WAREHOUSE_VIEW, PERMISSIONS.PROCUREMENT_VIEW, PERMISSIONS.PROCUREMENT_REQUEST]));
      expect(suyos).not.toContain(PERMISSIONS.STOCK_MANAGE);
    });
  });

  it.each(JEFES)('%s ve el kit de la persona a la que asigna', (rol) => {
    expect(checkUrlAccess(rol, '/api/tool-requests/kits/users', 'GET').allowed).toBe(true);
  });

  it('el project manager preautoriza la multa que la cadena le pone a él, sin llegar a crearlas ni editarlas', () => {
    expect(checkUrlAccess(ROLES.COORD_OPERACIONES, '/api/fines/3/approve', 'PATCH').allowed).toBe(true);
    expect(checkUrlAccess(ROLES.COORD_OPERACIONES, '/api/fines', 'POST').allowed).toBe(false);
    expect(checkUrlAccess(ROLES.COORD_OPERACIONES, '/api/fines/3', 'PATCH').allowed).toBe(false);
  });
});
