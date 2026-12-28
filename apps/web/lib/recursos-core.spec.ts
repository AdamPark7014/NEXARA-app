import { describe, expect, it } from 'vitest';
import {
  MIS_VEHICULOS_PATH,
  VEHICULOS_PATH,
  coreVehiclesHome,
  isCoreMount,
  puedeDarDeAltaVehiculos,
  puedeGestionarInventarioVehiculos,
  puedeVerGpsDireccion,
  puedeVerUbicacionDeOtros,
  puedeVerUbicacionDeTodos,
  vehiclesBasePath,
} from './recursos-core';
import { ALL_ROLES, ROLES } from './rbac/roles';
// La regla de la API es la fuente: la web solo la repite para pintar o esconder la página.
import {
  puedeVerGpsDireccion as puedeVerGpsDireccionApi,
  puedeVerUbicacionDeSuGente as puedeVerUbicacionDeSuGenteApi,
  puedeVerUbicacionDeTodos as puedeVerUbicacionDeTodosApi,
} from '../../api/src/attendance/asistencia-confiable';

describe('recursos de Core', () => {
  it('el GPS de la flotilla es solo de Dirección General, igual que en la API', () => {
    for (const email of [
      'gerencia@nexara.com.mx',
      'Claudia.Bernal@nexara.com.mx',
      'coordinador@nexara.com.mx',
      'operaciones@nexara.com.mx',
      'developer@nexara.com.mx',
      '',
    ]) {
      expect(puedeVerGpsDireccion({ email }), email).toBe(puedeVerGpsDireccionApi({ email }));
    }
    expect(puedeVerGpsDireccion({ email: 'gerencia@nexara.com.mx' })).toBe(true);
    expect(puedeVerGpsDireccion({ email: 'operaciones@nexara.com.mx' })).toBe(false);
    expect(puedeVerGpsDireccion(null)).toBe(false);
  });

  it("la ubicación de la gente la ven dirección y RH, igual que la API; los vehículos no", () => {
    const tere = { email: "tere.garcia@nexara.com.mx", roleKey: "rh" };
    const casos = [tere, { email: "gerencia@nexara.com.mx", roleKey: "ceo" }, { email: "operaciones@nexara.com.mx", roleKey: "coord_operaciones" }, null];
    expect(casos.map((u) => puedeVerUbicacionDeTodos(u))).toEqual([true, true, false, false]);
    for (const u of casos) expect(puedeVerUbicacionDeTodos(u)).toBe(puedeVerUbicacionDeTodosApi(u));
    expect(puedeVerGpsDireccion(tere)).toBe(false);
  });

  it("Luis y David ven la de su gente; un técnico, Liz o el arquitecto no", () => {
    for (const roleKey of ALL_ROLES) {
      const u = { email: "persona@nexara.com.mx", roleKey };
      expect([roleKey, puedeVerUbicacionDeOtros(u)]).toEqual([roleKey, puedeVerUbicacionDeTodosApi(u) || puedeVerUbicacionDeSuGenteApi(u)]);
    }
    expect(puedeVerUbicacionDeOtros({ roleKey: "coord_operaciones" })).toBe(true);
    expect(puedeVerUbicacionDeOtros({ roleKey: "ing_campo" })).toBe(false);
  });

  it('en Core, quien no gestiona flotilla cae en «Mis vehículos» y puede pedir', () => {
    // Antes, el que no tenía par OPS de vehículos (RH, ventas, contabilidad…) caía en la
    // flotilla, donde no podía pedir nada.
    for (const role of [ROLES.ING_CAMPO, ROLES.RH, ROLES.VENDEDOR, ROLES.CONTABILIDAD, ROLES.ARQUITECTO]) {
      expect(coreVehiclesHome({ roleKey: role }), role).toBe(MIS_VEHICULOS_PATH);
    }
    for (const role of [ROLES.COORD_OPERACIONES, ROLES.DIR_OPERACIONES, ROLES.ADMINISTRATIVO, ROLES.CEO]) {
      expect(coreVehiclesHome({ roleKey: role }), role).toBe(VEHICULOS_PATH);
    }
    expect(coreVehiclesHome({ roleKey: ROLES.CEO, isSuperAdmin: true })).toBe(VEHICULOS_PATH);
    // Todo rol resuelve a una de las dos pantallas.
    for (const role of ALL_ROLES) {
      expect([VEHICULOS_PATH, MIS_VEHICULOS_PATH]).toContain(coreVehiclesHome({ roleKey: role }));
    }
  });

  it('las pantallas de OPS arman sus enlaces según dónde están montadas', () => {
    expect(isCoreMount('/erp/vehiculos/3')).toBe(true);
    expect(isCoreMount('/ops/vehicles/3')).toBe(false);
    expect(isCoreMount(null)).toBe(false);
    expect(vehiclesBasePath('/erp/vehiculos')).toBe('/erp/vehiculos');
    expect(vehiclesBasePath('/ops/vehicles')).toBe('/ops/vehicles');
  });

  it('quien corrige unidades no por eso las da de alta', () => {
    expect(puedeDarDeAltaVehiculos({ permissions: ['vehicles.inventory'] })).toBe(false);
    expect(puedeDarDeAltaVehiculos({ permissions: ['vehicles.create'] })).toBe(true);
    expect(puedeDarDeAltaVehiculos({ permissions: [], isSuperAdmin: true })).toBe(true);
    expect(puedeDarDeAltaVehiculos(null)).toBe(false);
  });

  it('corregir la flotilla solo con vehicles.inventory o superadmin', () => {
    expect(puedeGestionarInventarioVehiculos({ permissions: ['vehicles.inventory'] })).toBe(true);
    expect(puedeGestionarInventarioVehiculos({ permissions: [], isSuperAdmin: true })).toBe(true);
    expect(puedeGestionarInventarioVehiculos({ permissions: [] })).toBe(false);
    expect(puedeGestionarInventarioVehiculos(null)).toBe(false);
  });
});
