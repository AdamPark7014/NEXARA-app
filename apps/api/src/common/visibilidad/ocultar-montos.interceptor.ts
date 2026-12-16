import { CallHandler, ExecutionContext, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, map, Observable, switchMap } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import { limpiarEntradaSinPrecios, ocultarContratos, ocultarMontos } from './montos.js';
import { esSuperAdmin, puedeVerPrecios, reglasActivas, whereProyectosQueLlevo, type Actor } from './visibilidad.js';

/** Marca un controlador o ruta de Contabilidad: ahí la contadora sí ve montos (decisión 2 de la matriz). */
export const MONTOS_PARA_CONTADORA = 'visibilidad:montosParaContadora';
export const MontosParaContadora = () => SetMetadata(MONTOS_PARA_CONTADORA, true);

/**
 * Marca las rutas de Proyectos (Adam, 16-12-2026): quien lleva un proyecto (su responsable, quien hizo su
 * cotización o quien lo vendió) ve el dinero de ESE proyecto aunque no tenga «Ver precios». En la ficha se
 * decide por el `:id`; en la lista, renglón por renglón.
 */
export const MONTOS_POR_PROYECTO = 'visibilidad:montosPorProyecto';
export const MontosPorProyecto = () => SetMetadata(MONTOS_POR_PROYECTO, true);

const RE_CONTADORA = /\bcontador(a|\(a\))?\b|\bcontabilidad\b/i;

/**
 * Entrega 2 · montos. Con el interruptor prendido y sin «Ver precios», la respuesta sale con los montos
 * en `null` y `montosOcultos: true`. Apagado, no toca nada ni consulta la base.
 */
@Injectable()
export class OcultarMontosInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!reglasActivas()) return next.handle();
    const req = context.switchToHttp().getRequest();
    const actor: Actor | undefined = req?.user;
    if (puedeVerPrecios(actor)) return next.handle();
    const destinos = [context.getHandler(), context.getClass()];
    const esLectura = ['GET', 'HEAD'].includes(String(req?.method ?? 'GET').toUpperCase());
    const esconder = (v: unknown) => ocultarMontos(ocultarContratos(v));

    if (this.reflector.getAllAndOverride<boolean>(MONTOS_POR_PROYECTO, destinos)) {
      return from(this.proyectosQueLleva(actor)).pipe(
        switchMap((mios) => {
          const id = Number(req?.params?.id);
          const enUnProyecto = Number.isInteger(id) && id > 0;
          // Su proyecto: lo ve y lo guarda completo.
          if (enUnProyecto && mios.has(id)) return next.handle();
          if (!esLectura) limpiarEntradaSinPrecios(req?.body);
          return next.handle().pipe(
            map((v) => {
              // La lista: lo suyo con montos, lo demás sin ellos.
              if (!enUnProyecto && Array.isArray(v)) {
                return v.map((fila) => (mios.has(Number((fila as { id?: unknown } | null)?.id)) ? fila : esconder(fila)));
              }
              return esconder(v);
            }),
          );
        }),
      );
    }

    const paraContadora = this.reflector.getAllAndOverride<boolean>(MONTOS_PARA_CONTADORA, destinos);
    return from(paraContadora ? this.esContadora(actor, req?.user?.roleKey) : Promise.resolve(false)).pipe(
      switchMap((exenta) => {
        if (exenta) return next.handle();
        if (!esLectura) limpiarEntradaSinPrecios(req?.body);
        const respuesta = next.handle();
        return respuesta.pipe(map((v) => esconder(v)));
      }),
    );
  }

  /** Ids de los proyectos que lleva el actor (una consulta por petición; el aislamiento por empresa lo pone Prisma). */
  private async proyectosQueLleva(actor: Actor | undefined): Promise<Set<number>> {
    const id = Number(actor?.id);
    if (!Number.isInteger(id) || id <= 0) return new Set();
    const filas = await this.prisma.operationalProject
      .findMany({ where: { AND: [whereProyectosQueLlevo(id), { deletedAt: null }] }, select: { id: true } })
      .catch(() => [] as Array<{ id: number }>);
    return new Set(filas.map((f) => f.id));
  }

  /** El puesto no viene en el token; es lo que distingue a la contadora (igual que en Costos). */
  private async esContadora(actor: Actor | undefined, roleKey?: string | null): Promise<boolean> {
    if (!actor?.id || esSuperAdmin(actor)) return Boolean(actor?.id);
    if (roleKey === 'contabilidad') return true;
    const fila = await this.prisma.user
      .findUnique({ where: { id: Number(actor.id) }, select: { puesto: true } })
      .catch(() => null);
    return RE_CONTADORA.test(String(fila?.puesto ?? ''));
  }
}
