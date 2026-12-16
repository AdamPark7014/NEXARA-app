import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { reglasActivas, veTodosLosProyectos, whereProyectosVisibles, type Actor } from './visibilidad.js';

/**
 * Quién ve qué · proyectos (Adam, 16-12-2026). En las rutas `…/:id` de Proyectos, quien no lleva el proyecto,
 * no está en su equipo y no ve todos recibe «no encontrado»: no se le confirma que el proyecto existe.
 * Con el interruptor apagado, o en rutas sin `:id` (lista, vocabulario), no consulta nada.
 */
@Injectable()
export class ProyectoVisibleGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!reglasActivas()) return true;
    const req = context.switchToHttp().getRequest();
    const id = Number(req?.params?.id);
    if (!Number.isInteger(id) || id <= 0) return true;
    const actor: Actor | undefined = req?.user;
    if (veTodosLosProyectos(actor)) return true;
    const fila = await this.prisma.operationalProject.findFirst({ where: { AND: [{ id }, whereProyectosVisibles(actor)] }, select: { id: true } });
    if (!fila) throw new NotFoundException('Proyecto no encontrado');
    return true;
  }
}
