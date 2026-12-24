import { applyDecorators, CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS } from '../common/permissions.js';
import { RBAC } from '../common/rbac.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { papelEnProyecto } from './mi-papel.js';

const EDITA_EL_PROYECTO = 'proyectos:edita';
export const SOLO_QUIEN_LO_LLEVA = 'Solo quien lleva este proyecto puede cambiarlo.';

/**
 * Rutas que cambian un proyecto. La ficha le enseña los botones a quien lo lleva (`miPapel.gestiona`): su responsable,
 * quien lo cotizó y quien lo vendió. Antes el servidor pedía además «administrar actividades», que administración no
 * tiene: abría un proyecto a su nombre y al guardar cualquier cambio recibía 403.
 */
export const EditaElProyecto = () =>
  applyDecorators(RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ACCESS] }), SetMetadata(EDITA_EL_PROYECTO, true));

/** Va después de `RbacGuard`. Quien administra actividades pasa como siempre; los demás, solo en los que llevan. */
@Injectable()
export class EditaElProyectoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.reflector.get<boolean>(EDITA_EL_PROYECTO, context.getHandler())) return true;
    const req = context.switchToHttp().getRequest();
    const user = req?.user;
    if (user?.isSuperAdmin || user?.permissions?.includes(PERMISSIONS.ACTIVITIES_MANAGE)) return true;
    const id = Number(req?.params?.id);
    const proyecto =
      Number.isInteger(id) && id > 0
        ? await this.prisma.operationalProject.findUnique({
            where: { id },
            select: {
              responsableId: true,
              vendorId: true,
              cotizacion: { select: { createdById: true } },
              cotizacionesLigadas: { select: { createdById: true } },
            },
          })
        : null;
    if (!user?.id || !proyecto || !papelEnProyecto(user, proyecto).gestiona) throw new ForbiddenException(SOLO_QUIEN_LO_LLEVA);
    return true;
  }
}
