/**
 * `GET /api/me/perfil` y `GET /api/me/perfil/de/:id` (punto 6.6). Van bajo `/api/me`, que la matriz de URL ya abre en
 * lectura a todo el personal; quién ve a quién lo decide el servicio.
 */
import { UnauthorizedException } from '@nestjs/common';
import { PerfilUnicoController } from './perfil-unico.controller.js';
import { checkUrlAccess } from '../common/rbac/url-matrix.js';

describe('PerfilUnicoController', () => {
  const armar = () => {
    const llamadas: any[] = [];
    const servicio = {
      mio: async (...args: any[]) => (llamadas.push(['mio', ...args]), { ok: true }),
      de: async (...args: any[]) => (llamadas.push(['de', ...args]), { ok: true }),
    };
    return { controlador: new PerfilUnicoController(servicio as any), llamadas };
  };
  const joan = { id: 9, email: 'joan.sanchez@nexara.com.mx', roleKey: 'ing_campo', isSuperAdmin: false, permissions: ['x'] };

  it('vive en /api/me/perfil y /api/me/perfil/de/:id', () => {
    expect(Reflect.getMetadata('path', PerfilUnicoController)).toBe('me');
    expect(Reflect.getMetadata('path', PerfilUnicoController.prototype.mio)).toBe('perfil');
    expect(Reflect.getMetadata('path', PerfilUnicoController.prototype.de)).toBe('perfil/de/:id');
    expect(Reflect.getMetadata('path', PerfilUnicoController.prototype.ficha)).toBe('persona/:id');
  });

  it('la matriz de URL deja leerlo a instaladores y soporte', () => {
    for (const rol of ['ing_campo', 'ing_soporte']) {
      expect(checkUrlAccess(rol as any, '/api/me/perfil', 'GET').allowed).toBe(true);
      expect(checkUrlAccess(rol as any, '/api/me/perfil/de/12', 'GET').allowed).toBe(true);
    }
  });

  it('el mío se pide con quien pregunta y su empresa', async () => {
    const { controlador, llamadas } = armar();
    await controlador.mio(joan, 7);
    expect(llamadas).toEqual([['mio', { id: 9, email: joan.email, roleKey: 'ing_campo', isSuperAdmin: false }, 7]]);
  });

  it('el de otra persona lleva su id', async () => {
    const { controlador, llamadas } = armar();
    await controlador.de(joan, 7, 12);
    expect(llamadas).toEqual([['de', { id: 9, email: joan.email, roleKey: 'ing_campo', isSuperAdmin: false }, 7, 12]]);
  });

  it('una cuenta de cliente o de sucursal no entra', () => {
    const { controlador } = armar();
    expect(() => controlador.mio({ id: 3, isClient: true }, 7)).toThrow(UnauthorizedException);
    expect(() => controlador.mio({ id: 3, isBranchUser: true }, 7)).toThrow(UnauthorizedException);
    expect(() => controlador.ficha({ id: 3, isClient: false, roleKey: 'cliente' }, 7, 9)).toThrow(UnauthorizedException);
    expect(() => controlador.de({}, 7, 9)).toThrow(UnauthorizedException);
  });
});
