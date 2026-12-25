import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { parteDeRuta, tieneOculta, type ParteDelPerfil, type QuienTienePartes } from './partes-del-perfil.js';
import { SHARED_SESSION_URL_RULES, checkUrlRules } from './url-matrix.js';

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Express no distingue mayúsculas ni diagonales repetidas: aquí tampoco. */
function rutaDeApi(url: string | null | undefined): string {
  return String(url ?? '').split(/[?#]/)[0].replace(/\/{2,}/g, '/').replace(/\/+$/, '').toLowerCase();
}

/** La parte que esta persona tiene quitada y que esta petición abriría; si no, null. */
export function parteNegada(quien: QuienTienePartes, url: string | null | undefined, metodo: string | null | undefined): ParteDelPerfil | null {
  if (!quien?.partesOcultas?.length) return null;
  const ruta = rutaDeApi(url);
  const parte = parteDeRuta(ruta);
  if (!parte || !tieneOculta(quien, parte.id)) return null;
  // Lo propio de cada sesión (mi lugar, mis pendientes, «¿puedo entrar?») le contesta a todo el personal.
  return checkUrlRules(SHARED_SESSION_URL_RULES, ruta, (metodo ?? 'GET').toUpperCase() as Metodo).allowed ? null : parte;
}

export function mensajeParteNegada(parte: ParteDelPerfil): string {
  return `«${parte.etiqueta}» no está en tu perfil. Si lo necesitas, pídelo a Recursos Humanos.`;
}

/**
 * Lo que se le quitó a una persona tampoco le contesta por la API. Es un interceptor global y no un guardia porque hay
 * módulos con guardias propios (Ventas, Reportes): así vale para todos sin tocar cada uno. Corre después de los guards.
 */
@Injectable()
export class PartesOcultasInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    const parte = parteNegada(req?.user, req?.originalUrl ?? req?.url, req?.method);
    if (parte) throw new ForbiddenException(mensajeParteNegada(parte));
    return next.handle();
  }
}
