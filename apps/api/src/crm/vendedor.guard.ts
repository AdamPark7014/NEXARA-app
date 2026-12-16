import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { puedeVender } from './crm-reglas.js';

/** Ventas es de quien vende: por su puesto o porque le prendieron «También vende» en Usuarios. */
@Injectable()
export class VendedorGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest()?.user;
    if (!user || user.isClient || user.isBranchUser) throw new ForbiddenException('Ventas es solo para personal de Nexara.');
    if (!puedeVender(user)) throw new ForbiddenException('Ventas es para quien vende. Pide a dirección que te prenda «También vende».');
    return true;
  }
}
