/**
 * Asignar herramienta sin que la pidan y comprobar que se usó (Adam, 25-12-2026: «tú se los apruebas antes de que ellos
 * te lo pidan, como que ya apartado, y ellos ya generan la comprobación»). El préstamo nace aprobado, con su código de
 * recolección, y de ahí sigue el mismo camino que uno pedido: entrega, uso y devolución.
 */
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ESTATUS_CERRADOS } from '../activities/rellenar-tiempos.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { comprobacionDeUso, nombresDePiezas, piezasElegidas } from './asignar-herramienta.js';
import { generarPickupCode, vencimientoPickup } from './pickup-code.js';
import { plazoDePrestamo } from './plazo-prestamo.js';
import { ToolRequestsService } from './tool-requests.service.js';
import { assertCanManageTools } from './tools-access.js';

export type AsignarHerramientaDto = {
  usuarioId?: unknown;
  inventoryItemIds?: unknown;
  inventoryItemId?: unknown;
  actividadId?: unknown;
  destino?: string | null;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
  startDate?: unknown;
  expectedReturnDate?: unknown;
  /** Para qué. Opcional si va con actividad: se usa su título. */
  reason?: unknown;
};

type QuienAsigna = { id: number; nombre?: string | null; email?: string | null };

const VIVAS = ['PENDING', 'APPROVED', 'IN_USE'] as const;

@Injectable()
export class AsignarHerramientaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly solicitudes: ToolRequestsService,
    private readonly avisos: NotificationHierarchyService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  async asignar(d: AsignarHerramientaDto, actor: QuienAsigna, companyId?: number | null) {
    assertCanManageTools(actor.email);
    const cid = requireCompanyId(companyId);
    const usuarioId = Number(d.usuarioId);
    if (!Number.isInteger(usuarioId) || usuarioId <= 0) throw new BadRequestException('Elige a quién se le asigna');
    if (usuarioId === Number(actor.id) && !isCeoEquivalentEmail(actor.email)) {
      throw new ForbiddenException('No puedes asignarte herramienta: pídela y la aprueba dirección.');
    }
    const ids = piezasElegidas(d);

    const persona = await this.prisma.user.findFirst({
      where: { id: usuarioId, isActive: true, companyMemberships: { some: { companyId: cid } } },
      select: { id: true, nombre: true, roleKey: true },
    });
    if (!persona || persona.roleKey === 'cliente') throw new BadRequestException('Esa persona no está activa en la empresa');

    const actividad = await this.actividadAbierta(d.actividadId, cid);
    const proposito = await this.solicitudes.resolverPropositoDeSolicitud(
      // Con actividad de un proyecto, el préstamo se carga solo a ese proyecto.
      actividad?.projectId ? { destino: 'PROYECTO', proyectoId: actividad.projectId } : d,
      cid,
    );
    const motivo = String(d.reason ?? '').trim() || actividad?.titulo || 'Asignada por el encargado de herramientas';
    const plazo = plazoDePrestamo({ reason: motivo, startDate: d.startDate, expectedReturnDate: d.expectedReturnDate });

    const ahora = new Date();
    const horas = await this.parametros?.numero('herramientas.codigo_vigencia_h', cid).catch(() => undefined);
    // Si es para otro día, el código cuenta desde ese día: apartarla con tiempo no debe caducarlo antes de recogerla.
    const cuentaDesde = plazo.startDate > ahora ? plazo.startDate : ahora;
    const pickupExpiresAt = vencimientoPickup(cuentaDesde, horas && horas > 0 ? horas : undefined);
    // Un solo código para todas: la persona dicta uno y el almacén entrega pieza por pieza.
    const pickupCode = generarPickupCode();

    const creadas = await this.prisma.$transaction(async (tx) => {
      // Bloquea las piezas: dos personas asignando la misma a la vez pasan de una en una.
      await tx.$queryRaw`SELECT id FROM tool_inventory_items WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
      const piezas = await tx.toolInventoryItem.findMany({ where: { id: { in: ids }, ...companyWhere(cid) } });
      if (piezas.length !== ids.length) throw new BadRequestException('Una de las herramientas no existe en el inventario');
      const fuera = piezas.find((p) => p.status !== 'AVAILABLE');
      if (fuera) throw new ConflictException(`${fuera.toolName} (${fuera.serialNumber}) ya no está disponible.`);
      const ocupada = await tx.toolRequest.findFirst({
        where: { inventoryItemId: { in: ids }, status: { in: [...VIVAS] }, ...companyWhere(cid) },
        select: { toolName: true, serialNumber: true, status: true, usuario: { select: { nombre: true } } },
      });
      if (ocupada) {
        const como = ocupada.status === 'PENDING' ? 'ya la pidió' : 'ya la tiene apartada';
        throw new ConflictException(`${ocupada.toolName} (${ocupada.serialNumber}): ${ocupada.usuario.nombre} ${como}.`);
      }
      const sinFoto = piezas.find((p) => !p.panoramicPhotoUrl?.trim() || !p.serialPhotoUrl?.trim());
      if (sinFoto) throw new BadRequestException(`${sinFoto.toolName} no tiene fotos en el inventario: agrégalas antes de asignarla.`);

      const filas = [];
      for (const id of ids) {
        const p = piezas.find((x) => x.id === id)!;
        filas.push(
          await tx.toolRequest.create({
            data: {
              companyId: cid,
              usuarioId,
              inventoryItemId: p.id,
              toolName: p.toolName,
              model: p.model,
              serialNumber: p.serialNumber,
              generalPhotoUrl: p.panoramicPhotoUrl,
              specificationsPhotoUrl: p.serialPhotoUrl,
              activityId: actividad?.id ?? null,
              destino: proposito?.destino ?? null,
              proyectoId: proposito?.proyectoId ?? null,
              servicioClienteId: proposito?.servicioClienteId ?? null,
              reason: plazo.reason,
              startDate: plazo.startDate,
              expectedReturnDate: plazo.expectedReturnDate,
              status: 'APPROVED',
              approvalDate: ahora,
              approvedBy: actor.id,
              asignadoPorId: actor.id,
              pickupCode,
              pickupExpiresAt,
            },
          }),
        );
      }
      return filas;
    });

    if (usuarioId !== Number(actor.id)) {
      await this.avisos.notifyToolAssigned({
        userId: usuarioId,
        toolRequestId: creadas[0].id,
        herramientas: nombresDePiezas(creadas.map((c) => c.toolName)),
        cuantas: creadas.length,
        quien: actor.nombre ?? null,
        pickupCode,
        pickupExpiresAt,
      });
    }
    return { ids: creadas.map((c) => c.id), persona: persona.nombre, pickupCode, pickupExpiresAt };
  }

  /** La persona enseña que la herramienta está en uso. Solo lo suyo y solo mientras la trae. */
  async comprobar(id: number, usuarioId: number, d: { fotos: unknown; nota?: unknown }, companyId?: number | null) {
    const cid = requireCompanyId(companyId);
    const p = await this.prisma.toolRequest.findFirst({
      where: { id, usuarioId, ...companyWhere(cid) },
      select: { status: true, toolName: true, comprobacionFotos: true, comprobacionNota: true, comprobadoAt: true, asignadoPorId: true, approvedBy: true, usuario: { select: { nombre: true } } },
    });
    if (!p) throw new NotFoundException('No encontramos ese préstamo entre los tuyos');
    if (p.status !== 'IN_USE') {
      throw new BadRequestException(p.status === 'APPROVED' ? 'Primero recoge la herramienta en almacén' : 'Este préstamo ya se cerró');
    }
    const queda = comprobacionDeUso({ fotos: p.comprobacionFotos, nota: p.comprobacionNota }, d);
    const r = await this.prisma.toolRequest.updateMany({
      where: { id, usuarioId, status: 'IN_USE' },
      data: { comprobacionFotos: queda.fotos as unknown as Prisma.InputJsonValue, comprobacionNota: queda.nota, comprobadoAt: new Date() },
    });
    if (!r.count) throw new BadRequestException('Este préstamo acaba de cambiar: actualiza la pantalla');
    const interesado = p.asignadoPorId ?? p.approvedBy;
    // Solo la primera vez: agregar otra foto no vuelve a avisar.
    if (interesado && interesado !== usuarioId && !p.comprobadoAt) {
      await this.avisos.notifyToolProved({ userId: interesado, toolRequestId: id, toolName: p.toolName, persona: p.usuario.nombre });
    }
    return { ok: true, fotos: queda.fotos, nota: queda.nota };
  }

  private async actividadAbierta(valor: unknown, cid: number) {
    const id = Number(valor);
    if (!(id > 0)) return null;
    const act = await this.prisma.activity.findFirst({
      where: { id, companyId: cid, deletedAt: null },
      select: { id: true, titulo: true, estatus: true, projectId: true },
    });
    if (!act) throw new BadRequestException('Actividad no encontrada');
    if (ESTATUS_CERRADOS.includes(act.estatus)) throw new BadRequestException('Esa actividad ya está cerrada: elige otra o asígnala sin actividad');
    return act;
  }
}
