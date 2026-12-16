import { ForbiddenException } from '@nestjs/common';
import { VendedorGuard } from './vendedor.guard.js';

const contexto = (user: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as never;

describe('VendedorGuard', () => {
  const guardia = new VendedorGuard();

  it('deja pasar a quien vende por su puesto o por «También vende»', () => {
    expect(guardia.canActivate(contexto({ id: 1, roleKey: 'vendedor' }))).toBe(true);
    expect(guardia.canActivate(contexto({ id: 9, roleKey: 'ing_campo', accesos: ['ventas.vender'] }))).toBe(true);
  });

  it('a los demás les dice cómo conseguirlo', () => {
    expect(() => guardia.canActivate(contexto({ id: 9, roleKey: 'ing_campo', accesos: [] }))).toThrow(ForbiddenException);
    expect(() => guardia.canActivate(contexto({ id: 9, roleKey: 'ing_campo' }))).toThrow('Ventas es para quien vende. Pide a dirección que te prenda «También vende».');
  });

  it('un portal de cliente nunca entra', () => {
    expect(() => guardia.canActivate(contexto({ id: 3, isClient: true, roleKey: 'vendedor' }))).toThrow(ForbiddenException);
    expect(() => guardia.canActivate(contexto(undefined))).toThrow(ForbiddenException);
  });
});
