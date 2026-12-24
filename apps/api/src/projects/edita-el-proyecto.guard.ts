import { applyDecorators, CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS } from '../common/permissions.js';
import { RBAC } from '../common/rbac.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { papelEnProyecto, type ActorPapel } from './mi-papel.js';

const EDITA_EL_PROYECTO = 'proyectos:edita';
export const SOLO_QUIEN_LO_LLEVA = 'Solo quien lleva este proyecto puede cambiarlo.';

/**
 * Rutas que cambian un proyecto. La ficha le enseña los botones a quien lo lleva (`miPapel.gestiona`): su responsable,
 * quien lo cotizó y quien lo vendió. Antes el servidor pedía además «administrar actividades», que administración no
 * tiene: abría un proyecto a su nombre y al guardar cualquier cambio recibía 403.
 */
export const EditaElProyecto = () =>
  applyDecorators(RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CONSOLE_ACCESS] }), SetMetadata(EDITA_EL_PROYECTO, true));

/** Si lleva el proyecto (o la dirección, que los lleva todos). Uno que no existe no lo lleva nadie. */
export async function llevaElProyectoConId(prisma: PrismaService, user: ActorPapel | null | undefined, id: number): Promise<boolean> {
  if (!user?.id || !Number.isInteger(id) || id <= 0) return false;
  const proyecto = await prisma.operationalProject.findUnique({
    where: { id },
    select: {
      responsableId: true,
      vendorId: true,
      cotizacion: { select: { createdById: true } },
      cotizacionesLigadas: { select: { createdById: true } },
    },
  });
  return Boolean(proyecto && papelEnProyecto(user, proyecto).gestiona);
}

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
    if (!(await llevaElProyectoConId(this.prisma, user, Number(req?.params?.id)))) throw new ForbiddenException(SOLO_QUIEN_LO_LLEVA);
    return true;
  }
}
