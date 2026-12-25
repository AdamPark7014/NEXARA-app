import { ForbiddenException } from '@nestjs/common';
import { of } from 'rxjs';
import { deriveModuleKeysFromPaths } from '../../me/navigation-module-map.js';
import { sinLectura } from '../../me/lectura-por-modulo.js';
import { PARTES_DEL_PERFIL, clavesDePartes, limpiarPartesOcultas, parteDeRuta, partesDelRol } from './partes-del-perfil.js';
import { PartesOcultasInterceptor, parteNegada } from './partes-ocultas.interceptor.js';
import { ALL_ROLES, type RoleKey } from './roles.v2.js';
import { checkUrlAccess, listAllowedUrls } from './url-matrix.js';

const repetidos = (l: string[]) => l.filter((x, i) => l.indexOf(x) !== i);

describe('catálogo de partes del perfil', () => {
  it('no repite ids, ni claves de menú, ni rutas, ni formas de decirlo', () => {
    expect(repetidos(PARTES_DEL_PERFIL.map((p) => p.id))).toEqual([]);
    expect(repetidos(PARTES_DEL_PERFIL.flatMap((p) => p.web))).toEqual([]);
    expect(repetidos(PARTES_DEL_PERFIL.flatMap((p) => p.app))).toEqual([]);
    expect(repetidos(PARTES_DEL_PERFIL.flatMap((p) => p.api))).toEqual([]);
    expect(repetidos(PARTES_DEL_PERFIL.flatMap((p) => p.dichos))).toEqual([]);
  });

  it('las formas de decirlo van sin acentos ni mayúsculas: así se comparan', () => {
    for (const d of PARTES_DEL_PERFIL.flatMap((p) => p.dichos)) expect(d).toMatch(/^[a-z0-9 ]+$/);
  });

  it('cada parte de un puesto de verdad la abre ese puesto', () => {
    // La bandeja del arquitecto es la de evidencias (`/me/team`), no la de firmas.
    const porPersona = new Set(['arquitecto approvals']);
    const deMas: string[] = [];
    for (const rol of ALL_ROLES) {
      const nav = deriveModuleKeysFromPaths(listAllowedUrls(rol).map((r) => r.path));
      for (const p of partesDelRol(rol)) {
        const enMenu = p.web.some((k) => nav.webModuleIds.includes(k as never)) || p.app.some((k) => nav.moduleKeys.includes(k));
        const enApi = p.api.some((u) => checkUrlAccess(rol, u, 'GET').allowed);
        if (!enMenu && !enApi && !porPersona.has(`${rol} ${p.id}`)) deMas.push(`${rol} ${p.id}`);
      }
    }
    expect(deMas).toEqual([]);
  });

  it('Nómina y Gastos solo se ofrecen a quien de verdad los lee', () => {
    const abre = (rol: RoleKey) => sinLectura({ roleKey: rol, permisos: ['contabilidad.view', 'contabilidad.manage', 'hr.manage'], isSuperAdmin: false }).web;
    for (const rol of ALL_ROLES) {
      for (const id of ['employee-payments', 'expenses-admin']) {
        if (partesDelRol(rol).some((p) => p.id === id)) expect([rol, id, abre(rol).includes(id)]).toEqual([rol, id, false]);
      }
    }
  });

  it('dirección general y el cliente no tienen partes que quitar', () => {
    expect(partesDelRol('ceo')).toEqual([]);
    expect(partesDelRol('super_admin')).toEqual([]);
    expect(partesDelRol('cliente')).toEqual([]);
    expect(partesDelRol(null)).toEqual([]);
  });

  it('limpia lo que no existe y lo repetido', () => {
    expect(limpiarPartesOcultas(['erp-costos', 'inventado', 'erp-proyectos', 'erp-costos', null])).toEqual(['erp-proyectos', 'erp-costos']);
    expect(limpiarPartesOcultas('erp-costos')).toEqual([]);
    expect(clavesDePartes(['erp-videovigilancia'])).toEqual({ web: ['erp-videovigilancia'], app: ['erp-videovigilancia'] });
  });

  it('la ruta más específica gana: Facturación no es Contabilidad, Incidencias no es Plantilla', () => {
    expect(parteDeRuta('/api/accounting/invoices/4')?.id).toBe('invoicing');
    expect(parteDeRuta('/api/accounting/ledger')?.id).toBe('erp-contabilidad');
    expect(parteDeRuta('/api/hr/incidencias')?.id).toBe('fines');
    expect(parteDeRuta('/api/hrx')).toBeNull();
    expect(parteDeRuta('/api/me/activities')).toBeNull();
  });
});

describe('lo quitado tampoco contesta por la API', () => {
  const josue = { partesOcultas: ['erp-videovigilancia', 'erp-vehiculos'] };

  it('niega sus rutas, con parámetros, mayúsculas o diagonales de más', () => {
    expect(parteNegada(josue, '/api/cctv-disenos?page=2', 'GET')?.id).toBe('erp-videovigilancia');
    expect(parteNegada(josue, '/API//Cctv-Disenos/9/', 'POST')?.id).toBe('erp-videovigilancia');
    expect(parteNegada(josue, '/api/proyectos', 'GET')).toBeNull();
  });

  it('el vehículo dentro de una actividad sigue: es su trabajo', () => {
    expect(parteNegada(josue, '/api/vehicles/por-actividad/44', 'GET')).toBeNull();
    expect(parteNegada(josue, '/api/vehicles', 'POST')?.id).toBe('erp-vehiculos');
  });

  it('sin partes quitadas no cambia nada, y a la plataforma no se le quita', () => {
    expect(parteNegada({}, '/api/cctv-disenos', 'GET')).toBeNull();
    expect(parteNegada(null, '/api/cctv-disenos', 'GET')).toBeNull();
    expect(parteNegada({ ...josue, isSuperAdmin: true }, '/api/cctv-disenos', 'GET')).toBeNull();
  });

  it('el interceptor contesta 403 con palabras claras y deja pasar lo demás', () => {
    const contexto = (url: string) => ({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => ({ user: josue, originalUrl: url, method: 'GET' }) }) }) as never;
    const next = { handle: jest.fn(() => of('ok')) };
    const i = new PartesOcultasInterceptor();
    expect(() => i.intercept(contexto('/api/cctv-disenos'), next)).toThrow(ForbiddenException);
    expect(() => i.intercept(contexto('/api/cctv-disenos'), next)).toThrow('«Diseños de cámaras» no está en tu perfil');
    expect(next.handle).not.toHaveBeenCalled();
    i.intercept(contexto('/api/proyectos'), next);
    expect(next.handle).toHaveBeenCalledTimes(1);
  });
});
