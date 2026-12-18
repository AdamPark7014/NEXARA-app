import { CallHandler, ExecutionContext, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, map, Observable, switchMap } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import { limpiarEntradaSinPrecios, ocultarContratos, ocultarMontos } from './montos.js';
import { esSuperAdmin, puedeVerPrecios, pusoElPrecio, reglasActivas, whereProyectosQueLlevo, type Actor } from './visibilidad.js';

/** Marca un controlador o ruta de Contabilidad: ahí la contadora sí ve montos (decisión 2 de la matriz). */
export const MONTOS_PARA_CONTADORA = 'visibilidad:montosParaContadora';
export const MontosParaContadora = () => SetMetadata(MONTOS_PARA_CONTADORA, true);

/**
 * Marca las rutas de Proyectos (Adam, 16-12-2026): quien lleva un proyecto (su responsable, quien hizo su
 * cotización o quien lo vendió) ve el dinero de ESE proyecto aunque no tenga «Ver precios». En la ficha se
 * decide por el `:id`; en la lista, renglón por renglón.
 */
export const MONTOS_POR_PROYECTO = 'visibilidad:montosPorProyecto';
/**
 * `venta` (Proyectos): quien puso el precio ve todo; el responsable ve lo que cuesta; el resto, nada.
 * `costo` (Costos): pasa completo a quien lleva el proyecto, porque ahí el servicio ya reserva venta y margen al dueño.
 */
export type ModoMontosPorProyecto = 'venta' | 'costo';
export const MontosPorProyecto = (modo: ModoMontosPorProyecto = 'venta') => SetMetadata(MONTOS_POR_PROYECTO, modo);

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
    if (!reglasActivas()) return this.porPapel(context, next);
    const req = context.switchToHttp().getRequest();
    const actor: Actor | undefined = req?.user;
    if (puedeVerPrecios(actor)) return next.handle();
    const destinos = [context.getHandler(), context.getClass()];
    const esLectura = ['GET', 'HEAD'].includes(String(req?.method ?? 'GET').toUpperCase());
    const esconder = (v: unknown) => ocultarMontos(ocultarContratos(v));

    const modo = this.reflector.getAllAndOverride<ModoMontosPorProyecto | undefined>(MONTOS_POR_PROYECTO, destinos);
    if (modo) {
      return from(this.proyectosQueLleva(actor)).pipe(
        switchMap((mios) => {
          const id = Number(req?.params?.id);
          const enUnProyecto = Number.isInteger(id) && id > 0;
          // Ve todo el dinero de ese proyecto: quien puso el precio; en Costos, cualquiera que lo lleve.
          const completo = (proyectoId: number) => mios.get(proyectoId) === 'precio' || (modo === 'costo' && mios.has(proyectoId));
          const deUno = (proyectoId: number, v: unknown) =>
            completo(proyectoId) ? v : mios.has(proyectoId) ? ocultarMontos(ocultarContratos(v), { dejarCostos: true }) : esconder(v);
          if (enUnProyecto && completo(id)) return next.handle();
          if (!esLectura) limpiarEntradaSinPrecios(req?.body);
          const porRenglon = (filas: unknown[]) => filas.map((fila) => deUno(Number((fila as { id?: unknown } | null)?.id), fila));
          return next.handle().pipe(
            map((v) => {
              if (enUnProyecto) return deUno(id, v);
              // Las listas: cada proyecto por separado; lo que no es de un proyecto, oculto.
              if (Array.isArray(v)) return porRenglon(v);
              const filas = (v as { proyectos?: unknown } | null)?.proyectos;
              if (Array.isArray(filas)) return { ...(esconder({ ...(v as object), proyectos: [] }) as object), proyectos: porRenglon(filas) };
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

  /**
   * Con el interruptor general apagado, las rutas de Proyectos (`venta`) igual dejan de mandar el dinero a quien no
   * le toca (Adam, 18-12-2026: «que la API no le muestre el dinero que no le toca»). Es la misma regla que la ficha
   * (`projects/mi-papel.ts`): ven el dinero de un proyecto la dirección, quien lo lleva (responsable, quien lo cotizó
   * o lo vendió) y la contadora. Los demás lo reciben en `null` con `montosOcultos`. Lo que no es Proyectos no cambia.
   */
  private porPapel(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const destinos = [context.getHandler(), context.getClass()];
    const modo = this.reflector.getAllAndOverride<ModoMontosPorProyecto | undefined>(MONTOS_POR_PROYECTO, destinos);
    if (modo !== 'venta') return next.handle();
    const req = context.switchToHttp().getRequest();
    const actor: Actor | undefined = req?.user;
    if (!actor?.id || esSuperAdmin(actor) || String(actor.roleKey ?? '').toLowerCase() === 'ceo') return next.handle();
    // Solo lo que se lee: lo que alguien da de alta o edita no se toca (no se le borra un precio que sí capturó).
    if (!['GET', 'HEAD'].includes(String(req?.method ?? 'GET').toUpperCase())) return next.handle();
    return from(this.esContadora(actor, req?.user?.roleKey)).pipe(
      switchMap((contadora) => {
        if (contadora) return next.handle();
        return from(this.proyectosQueLleva(actor)).pipe(
          switchMap((mios) => {
            const id = Number(req?.params?.id);
            const enUnProyecto = Number.isInteger(id) && id > 0;
            if (enUnProyecto && mios.has(id)) return next.handle();
            const deUno = (proyectoId: number, v: unknown) => (mios.has(proyectoId) ? v : ocultarMontos(v));
            const porRenglon = (filas: unknown[]) => filas.map((fila) => deUno(Number((fila as { id?: unknown } | null)?.id), fila));
            return next.handle().pipe(
              map((v) => {
                if (enUnProyecto) return deUno(id, v);
                if (Array.isArray(v)) return porRenglon(v);
                const filas = (v as { proyectos?: unknown } | null)?.proyectos;
                if (Array.isArray(filas)) return { ...(ocultarMontos({ ...(v as object), proyectos: [] }) as object), proyectos: porRenglon(filas) };
                const items = (v as { items?: unknown } | null)?.items;
                if (Array.isArray(items)) return { ...(ocultarMontos({ ...(v as object), items: [] }) as object), items: porRenglon(items) };
                return ocultarMontos(v);
              }),
            );
          }),
        );
      }),
    );
  }

  /**
   * Los proyectos que lleva el actor y cómo: `precio` si lo cotizó o lo vendió, `costo` si solo es su responsable.
   * Una consulta por petición; el aislamiento por empresa lo pone Prisma.
   */
  private async proyectosQueLleva(actor: Actor | undefined): Promise<Map<number, 'precio' | 'costo'>> {
    const id = Number(actor?.id);
    if (!Number.isInteger(id) || id <= 0) return new Map();
    const filas = await this.prisma.operationalProject
      .findMany({
        where: { AND: [whereProyectosQueLlevo(id), { deletedAt: null }] },
        select: {
          id: true,
          responsableId: true,
          vendorId: true,
          cotizacion: { select: { createdById: true } },
          cotizacionesLigadas: { where: { createdById: id }, select: { createdById: true }, take: 1 },
        },
      })
      .catch(() => []);
    return new Map(filas.map((f) => [f.id, pusoElPrecio({ id }, f) ? ('precio' as const) : ('costo' as const)]));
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
