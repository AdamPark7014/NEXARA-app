import {
  accionPermitida,
  administraAccesos,
  categoriaPorReglas,
  contrasenaValida,
  diasDeEstancia,
  faltaParaResolver,
  folioTexto,
  montoPorPersona,
  nivelServicio,
  normalizarPrefijo,
  periodosDeEstancia,
  prefijoSugerido,
  prioridadPorReglas,
} from './servicios-reglas.js';

describe('servicios-reglas', () => {
  it('solo Christian, Adam, Luis y David administran accesos', () => {
    expect([1, 2, 7, 8].every((id) => administraAccesos({ id }))).toBe(true);
    expect(administraAccesos({ id: 35, orgRoleKey: 'ceo' })).toBe(false);
    expect(administraAccesos({ id: 68, orgRoleKey: 'coord_admin' })).toBe(false);
    expect(administraAccesos(null)).toBe(false);
  });

  it('gestión, técnico o nada según el rol', () => {
    expect(nivelServicio({ id: 7, orgRoleKey: 'dir_operaciones' })).toBe('gestion');
    expect(nivelServicio({ id: 38, orgRoleKey: 'administrativo' })).toBe('gestion');
    expect(nivelServicio({ id: 39, orgRoleKey: 'ing_soporte' })).toBe('tecnico');
    expect(nivelServicio({ id: 10, orgRoleKey: 'ing_campo' })).toBe('tecnico');
    expect(nivelServicio({ id: 69, orgRoleKey: 'rh' })).toBe('ninguno');
    expect(nivelServicio({ id: 3, orgRoleKey: 'arquitecto' })).toBe('ninguno');
    expect(nivelServicio({ id: 99, isSuperAdmin: true })).toBe('gestion');
    expect(nivelServicio({ id: null, orgRoleKey: 'ceo' })).toBe('ninguno');
  });

  it('prefijo del folio por cliente', () => {
    expect(prefijoSugerido('TASK US')).toBe('TUS');
    expect(prefijoSugerido('SE')).toBe('SE');
    expect(prefijoSugerido('Tiendas Soriana S.A. de C.V.')).toBe('TSO');
    expect(prefijoSugerido('Grupo de Restaurantes Toks Liverpool')).toBe('GRTL');
    expect(normalizarPrefijo('t-us', 'TASK US')).toBe('TUS');
    expect(normalizarPrefijo('x', 'Walmart')).toBe('WAL');
    expect(folioTexto('TUS', 7)).toBe('TUS-0007');
    expect(folioTexto('SE', 12345)).toBe('SE-12345');
  });

  it('categoría y prioridad por reglas', () => {
    expect(categoriaPorReglas('Se cayó el POS 7', 'no podemos vender')).toBe('POS');
    expect(prioridadPorReglas('Se cayó el POS 7', 'no podemos vender')).toBe('URGENTE');
    expect(categoriaPorReglas('Formatear computadora de gerencia')).toBe('COMPUTO');
    expect(categoriaPorReglas('Cámara 3 sin imagen en el NVR')).toBe('CCTV');
    expect(categoriaPorReglas('No hay internet en caja')).toBe('POS');
    expect(categoriaPorReglas('Revisión general')).toBe('OTRO');
    expect(prioridadPorReglas('La impresora dejó de imprimir')).toBe('ALTA');
    expect(prioridadPorReglas('Mantenimiento preventivo mensual')).toBe('BAJA');
    expect(prioridadPorReglas('Instalar un punto de venta nuevo')).toBe('NORMAL');
  });

  it('flujo del ticket', () => {
    expect(accionPermitida('ABIERTO', 'asignar')).toBe(true);
    expect(accionPermitida('ABIERTO', 'entrada')).toBe(false);
    expect(accionPermitida('ASIGNADO', 'entrada')).toBe(true);
    expect(accionPermitida('EN_SITIO', 'salida')).toBe(true);
    expect(accionPermitida('EN_SITIO', 'cancelar')).toBe(false);
    expect(accionPermitida('RESUELTO', 'cerrar')).toBe(true);
    expect(accionPermitida('CERRADO', 'reabrir')).toBe(true);
    expect(accionPermitida('CANCELADO', 'reabrir')).toBe(false);
  });

  it('resolver pide foto de antes y de después', () => {
    expect(faltaParaResolver({ antes: 0, despues: 0 })).toMatch(/antes y una de después/);
    expect(faltaParaResolver({ antes: 1, despues: 0 })).toBe('Falta la foto de después.');
    expect(faltaParaResolver({ antes: 0, despues: 2 })).toBe('Falta la foto de antes.');
    expect(faltaParaResolver({ antes: 2, despues: 1 })).toBeNull();
  });

  it('estancia foránea: días y semanas', () => {
    const d = (s: string) => new Date(`${s}T00:00:00Z`);
    expect(diasDeEstancia(d('2026-12-01'), d('2026-12-01'))).toBe(1);
    expect(diasDeEstancia(d('2026-12-01'), d('2026-12-31'))).toBe(31);
    expect(diasDeEstancia(d('2026-12-05'), d('2026-12-01'))).toBe(0);
    expect(periodosDeEstancia(d('2026-12-01'), d('2026-12-31'), 'SEMANAL')).toBe(5);
    expect(montoPorPersona(d('2026-12-01'), d('2026-12-10'), 'DIARIO', 450)).toBe(4500);
    expect(montoPorPersona(d('2026-12-01'), d('2026-12-14'), 'SEMANAL', 2500.5)).toBe(5001);
  });

  it('contraseña del portal', () => {
    expect(contrasenaValida('corta1')).toMatch(/10 caracteres/);
    expect(contrasenaValida('soloLetrasLargas')).toMatch(/letras y números/);
    expect(contrasenaValida('Sucursal2026x')).toBeNull();
  });
});
