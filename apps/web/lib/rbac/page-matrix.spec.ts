import { coreMovedModulePath } from '@/lib/core-surface';
import { describe, expect, it } from 'vitest';
import { allowedPrefixes, canOpenPage, normalizePathToCanonical } from './page-matrix';
import { ALL_ROLES, ROLES } from './roles';

describe('canOpenPage · guardas de ruta por rol', () => {
  it('super_admin entra en cualquier ruta', () => {
    expect(canOpenPage(ROLES.SUPER_ADMIN, '/erp/accounting')).toBe(true);
    expect(canOpenPage(ROLES.SUPER_ADMIN, '/lab/ai')).toBe(true);
    expect(canOpenPage(ROLES.SUPER_ADMIN, '/tickets/9')).toBe(true);
  });

  it('el cliente externo solo ve el portal de tickets', () => {
    expect(canOpenPage(ROLES.CLIENTE, '/tickets')).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/tickets/1234')).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/integra')).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/integra/video')).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/integra/settings')).toBe(false);
    expect(canOpenPage(ROLES.CLIENTE, '/erp/dashboard')).toBe(false);
    expect(canOpenPage(ROLES.CLIENTE, '/crm/quotes')).toBe(false);
    expect(canOpenPage(ROLES.CLIENTE, '/ops/activities')).toBe(false);
  });

  it('todo el personal interno abre «Mis recibos de nómina» y su detalle; el cliente externo no', () => {
    const internos = ALL_ROLES.filter((r) => r !== ROLES.CLIENTE);
    for (const role of internos) {
      expect(canOpenPage(role, '/erp/recibos-nomina'), `${role} lista`).toBe(true);
      expect(canOpenPage(role, '/erp/recibos-nomina/12'), `${role} detalle`).toBe(true);
    }
    expect(canOpenPage(ROLES.CLIENTE, '/erp/recibos-nomina')).toBe(false);
    for (const role of internos) expect(canOpenPage(role, '/erp/ausencias'), `${role} vacaciones y permisos`).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/erp/ausencias')).toBe(false);
    expect(canOpenPage(ROLES.CLIENTE, '/erp/recibos-nomina/12')).toBe(false);
  });

  it('el vendedor se queda en su panel y no llega a contabilidad', () => {
    expect(canOpenPage(ROLES.VENDEDOR, '/erp/accounting')).toBe(false);
    expect(canOpenPage(ROLES.VENDEDOR, '/erp/banking')).toBe(false);
    expect(canOpenPage(ROLES.VENDEDOR, '/erp/users')).toBe(false);
  });

  it('todo el personal abre el formulario para autoasignarse una actividad', () => {
    for (const role of [
      ROLES.LIDER_DISENO,
      ROLES.ENC_SOPORTE,
      ROLES.ADMINISTRATIVO,
      ROLES.CONTABILIDAD,
      ROLES.RH,
      ROLES.ING_CAMPO,
      ROLES.ING_SOPORTE,
      ROLES.DISENADOR,
      ROLES.VENDEDOR,
      ROLES.COORD_VENTAS,
      ROLES.DIR_OPERACIONES,
      ROLES.COORD_ADMIN,
    ]) {
      expect(canOpenPage(role, '/erp/mis-actividades/nueva'), role).toBe(true);
      expect(canOpenPage(role, '/erp/pizarra'), role).toBe(true);
      // Quien abre la actividad abre sus pestañas (bug real 25-11: «Evidencias» regresaba a Actividades).
      for (const pestana of ['', '/evidencias', '/historial', '/cotizacion']) {
        expect(canOpenPage(role, `/erp/actividades/742${pestana}`), `${role} ${pestana}`).toBe(true);
      }
    }
    expect(canOpenPage(ROLES.CLIENTE, '/erp/mis-actividades/nueva')).toBe(false);
  });

  it('quien tiene gente a su cargo abre /erp/perfiles (bug real: redirigía al instante)', () => {
    // La página se autogestiona con `cargarContextoAlta` (EmptyState si no puede), pero esta capa
    // la bloqueaba antes de llegar ahí para cualquiera sin /erp/** — David y Luis (coord_operaciones)
    // y Antonio (ing_soporte) veían el ítem «Perfiles» en el menú y, al entrar, rebotaban al home.
    for (const role of [
      ROLES.ARQUITECTO,
      ROLES.DIR_OPERACIONES,
      ROLES.ADMINISTRATIVO,
      ROLES.COORD_OPERACIONES,
      ROLES.ING_CAMPO,
      ROLES.ING_SOPORTE,
      ROLES.ENC_SOPORTE,
      ROLES.COORD_VENTAS,
      ROLES.VENDEDOR,
      ROLES.LIDER_DISENO,
      ROLES.DISENADOR,
      ROLES.RH,
      ROLES.CONTABILIDAD,
    ]) {
      expect(canOpenPage(role, '/erp/perfiles'), role).toBe(true);
    }
    // CEO y dirección administrativa ya entraban por su /erp/**; el cliente de portal no debe.
    expect(canOpenPage(ROLES.CEO, '/erp/perfiles')).toBe(true);
    expect(canOpenPage(ROLES.DIR_ADMIN, '/erp/perfiles')).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/erp/perfiles')).toBe(false);
  });

  it('coordinación administrativa solo abre viáticos, vehículos y lo de cualquier empleado (Adam, 28-12-2026)', () => {
    for (const ruta of ['/erp/finance/viatics', '/erp/vehiculos', '/erp/vehiculos/7', '/erp/approvals', '/erp', '/erp/chat', '/erp/notifications-center', '/erp/my-profile', '/erp/mis-actividades/nueva']) {
      expect(canOpenPage(ROLES.COORD_ADMIN, ruta), ruta).toBe(true);
    }
    for (const ruta of ['/crm/quotes', '/crm/clients', '/erp/cotizaciones', '/erp/contabilidad', '/erp/banking', '/erp/finance/expenses', '/erp/finance/employee-payments', '/erp/proyectos', '/erp/almacen', '/erp/warehouse', '/erp/procurement', '/erp/users', '/erp/perfiles', '/erp/hr', '/erp/hr/fines', '/erp/asistencias', '/erp/desempeno', '/erp/servicios', '/erp/videovigilancia', '/erp/costos', '/ops/activities']) {
      expect(canOpenPage(ROLES.COORD_ADMIN, ruta), ruta).toBe(false);
    }
  });

  it('contabilidad entra en finanzas pero no en el laboratorio', () => {
    expect(canOpenPage(ROLES.CONTABILIDAD, '/erp/accounting')).toBe(true);
    expect(canOpenPage(ROLES.CONTABILIDAD, '/erp/invoicing')).toBe(true);
    expect(canOpenPage(ROLES.CONTABILIDAD, '/erp/finance/viatics')).toBe(true);
    expect(canOpenPage(ROLES.CONTABILIDAD, '/lab/ai')).toBe(false);
    expect(canOpenPage(ROLES.CONTABILIDAD, '/ops/activities')).toBe(false);
  });

  it('el comodín /** cubre el prefijo desnudo y sus descendientes', () => {
    expect(canOpenPage(ROLES.CEO, '/erp')).toBe(true);
    expect(canOpenPage(ROLES.CEO, '/erp/finance/expenses')).toBe(true);
  });

  it('los ejecutivos no entran en las páginas "mis-*" de OPS, que son personales', () => {
    // /ops/** les da acceso al panel entero; la denegación explícita evita que
    // un director acabe en la bandeja personal de otro y la vea como propia.
    for (const role of [ROLES.CEO, ROLES.DIR_ADMIN, ROLES.DIR_OPERACIONES, ROLES.ARQUITECTO]) {
      expect(canOpenPage(role, '/ops/my-activities')).toBe(false);
      expect(canOpenPage(role, '/ops/my-viatics')).toBe(false);
      expect(canOpenPage(role, '/ops/my-vehicles')).toBe(false);
    }
    // El ingeniero de campo sí es el dueño de esas páginas.
    expect(canOpenPage(ROLES.ING_CAMPO, '/ops/my-activities')).toBe(true);
  });

  it('acepta rutas legacy en español normalizándolas antes de decidir', () => {
    expect(canOpenPage(ROLES.CONTABILIDAD, '/core/contabilidad')).toBe(true);
    expect(canOpenPage(ROLES.VENDEDOR, '/sales/cotizaciones')).toBe(true);
    expect(canOpenPage(ROLES.CLIENTE, '/portal/1')).toBe(true);
  });

  it('deniega por defecto: un panel que no está en ninguna whitelist se bloquea para todos', () => {
    // Ojo: dentro de un panel permitido con `/erp/**` cualquier sub-ruta pasa,
    // aunque la página no exista. La whitelist es por panel, no por página.
    for (const role of ALL_ROLES) {
      if (role === ROLES.SUPER_ADMIN) continue;
      expect(canOpenPage(role, '/panel-inexistente/lo-que-sea')).toBe(false);
    }
  });

  it('un rol acotado a páginas concretas no hereda el resto del panel', () => {
    // CONTABILIDAD no tiene `/erp/**`, solo páginas sueltas: una ruta ERP que
    // no esté listada tiene que caer.
    expect(canOpenPage(ROLES.CONTABILIDAD, '/erp/procurement')).toBe(false);
    expect(canOpenPage(ROLES.CONTABILIDAD, '/erp/users')).toBe(false);
    expect(canOpenPage(ROLES.VENDEDOR, '/erp/ruta-que-no-existe')).toBe(false);
  });

  it('cada rol declarado tiene reglas: ninguno se queda sin panel', () => {
    for (const role of ALL_ROLES) {
      expect(allowedPrefixes(role).length).toBeGreaterThan(0);
    }
  });
});

describe('Viáticos (24-12-2026)', () => {
  it('lo abre todo el personal: el técnico pide y el project manager firma; el cliente no', () => {
    for (const role of ALL_ROLES) expect([role, canOpenPage(role, '/erp/finance/viatics')]).toEqual([role, role !== ROLES.CLIENTE]);
  });

  it('un aviso con la ruta vieja lleva a Viáticos y no al Inicio', () => {
    expect(coreMovedModulePath('/ops/my-viatics')).toBe('/erp/finance/viatics');
    expect(coreMovedModulePath('/ops/viatics')).toBe('/erp/finance/viatics');
  });
});

describe('normalizePathToCanonical', () => {
  it('traduce prefijos de panel legacy', () => {
    expect(normalizePathToCanonical('/core/dashboard')).toBe('/erp/dashboard');
    expect(normalizePathToCanonical('/sales/cotizaciones')).toBe('/crm/quotes');
    expect(normalizePathToCanonical('/portal')).toBe('/tickets');
  });

  it('deja intacta una ruta ya canónica', () => {
    expect(normalizePathToCanonical('/erp/dashboard')).toBe('/erp/dashboard');
    expect(normalizePathToCanonical('/erp/contabilidad/polizas')).toBe(
      '/erp/contabilidad/polizas',
    );
  });

  it('remapea las pólizas a su sitio nuevo bajo el hub', () => {
    // Pólizas dejó de vivir en /erp/accounting y pasó a ser una sección del
    // escritorio de contabilidad. La prueba anterior usaba /erp/accounting como
    // ejemplo de ruta canónica y por eso se rompió: ya no lo es, es la legacy.
    expect(normalizePathToCanonical('/erp/accounting')).toBe('/erp/contabilidad/polizas');
  });
});
