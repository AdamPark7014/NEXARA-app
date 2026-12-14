import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ServiciosPortalService } from './servicios-portal.service.js';

/**
 * Portal de servicio: cliente o sucursal. Token propio en `Authorization: Bearer`, con audiencia
 * `nexara-servicio-portal`; no pasa por la estrategia `jwt` del personal ni le sirve a ella.
 */
@Injectable()
export class ServicioPortalGuard implements CanActivate {
  constructor(private readonly portal: ServiciosPortalService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const cabecera = String(req.headers?.authorization ?? '');
    const token = cabecera.startsWith('Bearer ') ? cabecera.slice(7).trim() : '';
    if (!token) throw new UnauthorizedException('Entra con tu correo y contraseña.');
    req.servicioPortal = this.portal.verificar(token);
    return true;
  }
}
