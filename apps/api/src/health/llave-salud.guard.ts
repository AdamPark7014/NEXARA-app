import { CanActivate, ExecutionContext, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'crypto';

/** Largo mínimo de la llave. Una llave más corta se trata como si no hubiera (falla cerrada). */
export const LLAVE_SALUD_MIN = 32;

/**
 * Protege las rutas de salud que lee el monitor (Gatus) con una llave de solo lectura (`HEALTH_READ_TOKEN`).
 *
 *   - Sin la variable, o con menos de 32 caracteres: la ruta NO EXISTE (404). No hay respaldo por IP.
 *   - La llave llega en `X-Health-Token` o en `Authorization: Bearer`.
 *   - Se compara en tiempo constante; el error nunca repite la llave.
 */
@Injectable()
export class LlaveSaludGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const esperada = (process.env.HEALTH_READ_TOKEN ?? '').trim();
    if (esperada.length < LLAVE_SALUD_MIN) throw new NotFoundException();

    const req = context.switchToHttp().getRequest<{ headers?: Record<string, unknown> }>();
    const cabeceras = req?.headers ?? {};
    let recibida = '';
    const propia = cabeceras['x-health-token'];
    if (typeof propia === 'string') recibida = propia.trim();
    if (!recibida) {
      const auth = cabeceras['authorization'];
      if (typeof auth === 'string' && /^bearer\s+/i.test(auth)) recibida = auth.replace(/^bearer\s+/i, '').trim();
    }
    if (!recibida) throw new UnauthorizedException('Falta la llave de salud');

    const a = Buffer.from(recibida, 'utf8');
    const b = Buffer.from(esperada, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new UnauthorizedException('Llave de salud incorrecta');
    return true;
  }
}
