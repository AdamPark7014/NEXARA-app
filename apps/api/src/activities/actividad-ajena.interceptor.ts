import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { sinEvidenciaAjena, soloSusTareas } from '../common/rbac/solo-lo-suyo.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { puedeVerDetalleActividad } from './detalle-actividad-propia.js';

const NO_ES_TUYA = 'Esta actividad no es tuya.';

/** Lo que hay detrás de `/api/activities/…`: el id de una actividad y su subruta, o una consulta de toda la empresa. */
export function rutaDeActividad(url: string | null | undefined): { id: number | null; resto: string } | null {
  const ruta = String(url ?? '').split(/[?#]/)[0].replace(/\/{2,}/g, '/').replace(/\/+$/, '').toLowerCase();
  const m = /^\/api\/activities\/([^/]+)(?:\/(.*))?$/.exec(ruta);
  if (!m) return null;
  return /^\d+$/.test(m[1]) ? { id: Number(m[1]), resto: m[2] ?? '' } : { id: null, resto: `${m[1]}${m[2] ? `/${m[2]}` : ''}` };
}

/** Lo único sin id que usa el formulario de la tarea propia; lo demás (resumen, reportes, exportar) es de toda la empresa. */
const DEL_FORMULARIO = /^(tipos|next-an|traslado-propuesta|clientes-de-servicio|clientes-comerciales|tiempo-calculado|evidencia-estandar)$/;
const deTodaLaEmpresa = (r: { id: number | null; resto: string }) => (r.id === null ? !DEL_FORMULARIO.test(r.resto) : r.resto === 'ligar');

/**
 * Lizeth, ventas y finanzas: de las actividades, solo las suyas (Adam, 28-12-2026). El detalle ya se revisaba; sus
 * subrutas (adjuntos, equipo, materiales, línea de tiempo, incidencias…) solo miraban la empresa. Aquí se revisan todas
 * juntas, para que una subruta nueva no vuelva a quedar abierta.
 */
@Injectable()
export class ActividadAjenaInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    if (!soloSusTareas(req?.user)) return next.handle();
    const ruta = rutaDeActividad(req.originalUrl ?? req.url);
    if (!ruta) return next.handle();
    if (sinEvidenciaAjena(req.user) && deTodaLaEmpresa(ruta)) throw new ForbiddenException('No está en tu perfil.');
    if (ruta.id === null) return next.handle();
    const actividad = await this.prisma.activity.findFirst({
      where: { id: ruta.id },
      select: {
        responsableId: true,
        creadoPorId: true,
        projectId: true,
        clientId: true,
        assignees: { where: { retiradoAt: null }, select: { userId: true } },
      },
    });
    if (!puedeVerDetalleActividad(req.user, actividad)) throw new ForbiddenException(NO_ES_TUYA);
    return next.handle();
  }
}
