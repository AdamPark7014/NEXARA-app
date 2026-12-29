import { CallHandler, ConflictException, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { catchError, from, map, of, switchMap, throwError, type Observable } from 'rxjs';
import { sinMargenAjeno } from '../common/rbac/solo-lo-suyo.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { COTIZACION_AJENA, cambiaPrecios, esSuyaLaCotizacion, sinMargenes, sinSuMargen } from './margen-ajeno.js';

/**
 * Toda ruta de cotizaciones con `:id`: a quien no le toca el margen ajeno, la de otra persona le llega como la ve el
 * cliente, sin PDF interno y sin poder cambiarle precios (los guardaría sin su costo ni su margen).
 */
@Injectable()
export class MargenAjenoInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest();
    const id = Number(req?.params?.id);
    if (!sinMargenAjeno(req?.user) || !Number.isInteger(id) || id <= 0) return next.handle();
    const consulta = this.prisma.cotizacion.findFirst({ where: { id }, select: { createdById: true, asignadoAId: true } });
    return from(consulta).pipe(
      switchMap((q) => {
        if (!q || esSuyaLaCotizacion(q, req.user.id)) return next.handle();
        const ruta = String(req?.route?.path ?? '');
        if (ruta.endsWith('/costos-de-hoy')) return of({});
        if (ruta.endsWith('/pdf/internal')) throw new ForbiddenException('El PDF interno trae costo y margen: solo lo baja quien lleva la cotización.');
        if (ruta.endsWith('/pdf/vista-previa') || ruta.endsWith('/paquetes') || (req.method === 'PUT' && cambiaPrecios(req.body))) {
          throw new ForbiddenException(COTIZACION_AJENA);
        }
        return next.handle().pipe(
          map((v) => sinSuMargen(v)),
          // «La cotización deja 7 % de margen…»: el aviso de que falta la firma, sin la cifra.
          catchError((e: unknown) =>
            throwError(() => (e instanceof ConflictException && /% de margen/.test(e.message) ? new ConflictException(e.message.replace(/ deja .* mínimo, y necesita/, ' necesita')) : e)),
          ),
        );
      }),
    );
  }
}

/** Proyectos y clientes comerciales: el mismo dato, guardado en el proyecto de venta. */
@Injectable()
export class SinMargenDeVentaInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!sinMargenAjeno(ctx.switchToHttp().getRequest()?.user)) return next.handle();
    return next.handle().pipe(map((v) => sinMargenes(v)));
  }
}
