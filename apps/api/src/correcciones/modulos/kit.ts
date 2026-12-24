import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isPaidStatus } from '../../common/status/operational-status.js';
import { workDateColumn } from '../../common/time/workday.js';
import { esDireccion } from '../../me/equipo-alcance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { proximaInspeccion } from '../../tool-requests/kit-inspecciones.js';
import { hasToolsManageAccess, TOOLS_MANAGE_EMAILS } from '../../tool-requests/tools-access.js';
import type { ActorCorreccion, AplicarCorreccion, ModuloCorregible, OpcionInterna } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

const DICTAMEN = 'deshacer-dictamen';
const REVISION = 'quitar-revision';
const [CHRISTIAN, ENCARGADO] = TOOLS_MANAGE_EMAILS;
/** Así une `resolveKitEvent` lo que se reportó con las notas de quien dictaminó. */
const NOTAS_DE_RESOLUCION = '\n\nResolución: ';

type Tx = Prisma.TransactionClient;

/**
 * Una pieza del kit de alguien (`registro` = id de la asignación): el último daño dictaminado y la última revisión.
 * Cuando el dictamen le dio un reemplazo, se corrige desde la pieza nueva, que es la que se ve en su kit.
 */
@Injectable()
export class KitCorregible implements ModuloCorregible {
  readonly modulo = 'kit';

  constructor(
    private readonly prisma: PrismaService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const kit = await this.pieza(this.prisma, registro, companyId);
    const suyo = kit?.userId === actor.id;
    const administra = hasToolsManageAccess(actor.email, actor.permissions) || esDireccion(actor);
    if (!kit || (!suyo && !administra)) throw new NotFoundException('Esa herramienta no está en su kit');
    const titulo = kit.inventoryItem.toolName;
    // A quien trae el kit no se le ofrece: lo que se le dictaminó lo corrige quien administra.
    if (!administra || !kit.isActive) return { titulo, personaId: kit.userId, opciones: [] };

    const gente = await this.personas.activas(companyId);
    const dirige = esDireccion(actor);
    const ofrecer = (soloDireccion: boolean, o: Pick<OpcionInterna, 'clave' | 'titulo' | 'detalle' | 'boton'>, bandeja: string) =>
      dirige || (!soloDireccion && !suyo)
        ? this.personas.directa(o)
        : this.personas.pedida(
            { ...o, tituloParaQuienDecide: bandeja, decidenIds: this.personas.conCorreo([soloDireccion || actor.email?.toLowerCase() === ENCARGADO ? CHRISTIAN : ENCARGADO], gente, actor.id) },
            gente,
          );

    const opciones: OpcionInterna[] = [];
    const evento = await this.dictamen(this.prisma, kit);
    const multa = evento ? await this.multa(this.prisma, evento.fineId, companyId) : null;
    // Una multa pagada ya es dinero recibido: no se borra desde aquí.
    if (evento && !(multa && isPaidStatus(multa.estatusPago))) {
      const queSePierde = [
        multa ? 'Se quita la multa.' : null,
        evento.replacementItemId ? 'Recupera su herramienta y la de reemplazo vuelve al almacén.' : null,
        'El daño vuelve a quedar por resolver.',
      ]
        .filter(Boolean)
        .join(' ');
      opciones.push(
        ofrecer(
          multa?.estatusAprobacion === 'Aprobado',
          { clave: DICTAMEN, titulo: 'El daño se resolvió mal', detalle: queSePierde, boton: 'Volver a pendiente' },
          `Volver a pendiente el daño de ${titulo}`,
        ),
      );
    }
    if (await this.ultimaRevision(this.prisma, kit.id)) {
      opciones.push(
        ofrecer(
          false,
          { clave: REVISION, titulo: 'La última revisión está mal', detalle: 'Se quita para que la registres otra vez.', boton: 'Quitar revisión' },
          `Quitar la última revisión de ${titulo}`,
        ),
      );
    }
    return { titulo, personaId: kit.userId, opciones };
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    if (clave !== DICTAMEN && clave !== REVISION) throw new BadRequestException('Esa corrección no existe');
    if (!hasToolsManageAccess(actor.email, actor.permissions) && !esDireccion(actor)) {
      throw new BadRequestException('Solo quien administra herramientas corrige los kits');
    }
    return this.prisma.$transaction(async (tx) => {
      const kit = await this.pieza(tx, registro, companyId);
      if (!kit?.isActive) throw new ConflictException('Esa herramienta ya no está en su kit');
      if (kit.userId === actor.id && !esDireccion(actor)) throw new BadRequestException('Lo de tu propio kit lo corrige alguien más');
      const antes = clave === DICTAMEN ? await this.deshacerDictamen(tx, kit, actor, companyId) : await this.quitarRevision(tx, kit);
      await tx.auditLog.create({
        data: {
          entityType: clave === DICTAMEN ? 'tool_kit_event' : 'tool_kit_inspection',
          entityId: antes.id,
          action: clave === DICTAMEN ? 'dictamen_deshecho' : 'revision_quitada',
          previousData: JSON.parse(JSON.stringify(antes.previo)),
          changes: { motivo: datos.motivo, asignacion: kit.id },
          userId: actor.id,
          companyId,
          source: 'correccion',
        },
      });
      return clave === DICTAMEN ? 'El daño volvió a quedar por resolver' : 'Revisión quitada: regístrala otra vez';
    });
  }

  private async deshacerDictamen(tx: Tx, kit: Pieza, actor: ActorCorreccion, companyId: number) {
    const evento = await this.dictamen(tx, kit);
    if (!evento) throw new ConflictException('Ese daño ya está por resolver: actualiza la pantalla');
    const multa = await this.multa(tx, evento.fineId, companyId);
    if (multa && isPaidStatus(multa.estatusPago)) throw new ConflictException('La multa ya se pagó: no se puede quitar desde aquí');
    if (multa?.estatusAprobacion === 'Aprobado' && !esDireccion(actor)) {
      throw new BadRequestException('Dirección ya aprobó la multa: solo dirección la quita');
    }

    // Dos toques a la vez: solo el primero lo regresa.
    const r = await tx.toolKitEvent.updateMany({
      where: { id: evento.id, resolution: evento.resolution },
      data: {
        resolution: 'PENDING',
        resolvedById: null,
        resolvedAt: null,
        fineId: null,
        replacementItemId: null,
        description: sinNotasDeResolucion(evento.description),
      },
    });
    if (!r.count) throw new ConflictException('Alguien lo cambió antes: actualiza la pantalla');
    // Si se pagó o se aprobó mientras tanto, no coincide y no se borra nada.
    if (multa) {
      const borradas = await tx.fine.deleteMany({ where: { id: multa.id, estatusPago: multa.estatusPago, estatusAprobacion: multa.estatusAprobacion } });
      if (!borradas.count) throw new ConflictException('La multa acaba de cambiar: actualiza la pantalla');
    }

    const original = evento.assignment;
    if (evento.replacementItemId) await this.regresarOriginal(tx, kit, original, actor.id);
    else {
      await tx.toolInventoryItem.updateMany({
        where: { id: original.inventoryItemId, status: 'IN_REPAIR' },
        data: { status: 'ASSIGNED', updatedById: actor.id },
      });
    }
    return { id: evento.id, previo: { evento, multa, reemplazo: evento.replacementItemId ? kit : null } };
  }

  /** La pieza de reemplazo vuelve al almacén y la original, a su kit. */
  private async regresarOriginal(tx: Tx, reemplazo: Pieza, original: { id: number; inventoryItemId: number }, actorId: number) {
    const pendiente = await tx.toolKitEvent.count({ where: { assignmentId: reemplazo.id, resolution: 'PENDING' } });
    if (pendiente) throw new ConflictException('La de reemplazo tiene un daño por resolver: resuélvelo primero');
    const [pieza, enOtroKit, prestada] = await Promise.all([
      tx.toolInventoryItem.findUnique({ where: { id: original.inventoryItemId }, select: { status: true } }),
      tx.toolKitAssignment.count({ where: { inventoryItemId: original.inventoryItemId, isActive: true } }),
      tx.toolRequest.count({ where: { inventoryItemId: original.inventoryItemId, status: { in: ['APPROVED', 'IN_USE'] } } }),
    ]);
    if (enOtroKit || prestada) throw new ConflictException('Su herramienta original ya la trae otra persona');
    if (!pieza || pieza.status === 'RETIRED') throw new ConflictException('Su herramienta original ya se dio de baja');

    const cerrada = await tx.toolKitAssignment.updateMany({
      where: { id: reemplazo.id, isActive: true },
      data: { isActive: false, returnedAt: new Date(), proximaInspeccion: null },
    });
    if (!cerrada.count) throw new ConflictException('Alguien lo cambió antes: actualiza la pantalla');
    await tx.toolInventoryItem.updateMany({
      where: { id: reemplazo.inventoryItemId, status: 'ASSIGNED' },
      data: { status: 'AVAILABLE', updatedById: actorId },
    });
    await tx.toolKitAssignment.update({
      where: { id: original.id },
      data: { isActive: true, returnedAt: null, replacementCount: { decrement: 1 } },
    });
    await tx.toolInventoryItem.update({ where: { id: original.inventoryItemId }, data: { status: 'ASSIGNED', updatedById: actorId } });
  }

  private async quitarRevision(tx: Tx, kit: Pieza) {
    const revision = await this.ultimaRevision(tx, kit.id);
    if (!revision) throw new ConflictException('Ya no hay una revisión que quitar: actualiza la pantalla');
    const r = await tx.toolKitInspection.deleteMany({ where: { id: revision.id } });
    if (!r.count) throw new ConflictException('Alguien la quitó antes: actualiza la pantalla');
    // La próxima vuelve a contar desde la revisión de antes; si era la única, toca hoy.
    const previa = await this.ultimaRevision(tx, kit.id);
    const cada = kit.inspeccionCadaDias;
    await tx.toolKitAssignment.update({
      where: { id: kit.id },
      data: { proximaInspeccion: !cada ? null : previa ? proximaInspeccion(previa.fecha, cada, previa.estado) : workDateColumn(new Date()) },
    });
    return { id: revision.id, previo: { revision, proximaInspeccion: kit.proximaInspeccion } };
  }

  private async pieza(tx: Tx | PrismaService, registro: string, companyId: number) {
    const id = Number(registro);
    if (!Number.isInteger(id) || id <= 0) return null;
    return tx.toolKitAssignment.findFirst({ where: { id, companyId }, include: { inventoryItem: { select: { toolName: true } } } });
  }

  /** El último daño ya dictaminado de esa pieza, o el que se la dio como reemplazo. */
  private async dictamen(tx: Tx | PrismaService, kit: Pieza) {
    const evento = await tx.toolKitEvent.findFirst({
      where: {
        resolution: { not: 'PENDING' },
        OR: [
          { assignmentId: kit.id, replacementItemId: null },
          { replacementItemId: kit.inventoryItemId, assignment: { userId: kit.userId, isActive: false, companyId: kit.companyId } },
        ],
      },
      orderBy: { resolvedAt: 'desc' },
      include: { assignment: true },
    });
    // Un reemplazo de antes de esta asignación: la pieza volvió al almacén y se le dio otra vez.
    if (evento?.replacementItemId && (!evento.resolvedAt || Math.abs(evento.resolvedAt.getTime() - kit.assignedAt.getTime()) > 60_000)) return null;
    return evento;
  }

  private multa(tx: Tx | PrismaService, id: number | null, companyId: number) {
    return id ? tx.fine.findFirst({ where: { id, companyId } }) : Promise.resolve(null);
  }

  private ultimaRevision(tx: Tx | PrismaService, assignmentId: number) {
    return tx.toolKitInspection.findFirst({ where: { assignmentId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }] });
  }
}

type Pieza = NonNullable<Awaited<ReturnType<KitCorregible['pieza']>>>;

export function sinNotasDeResolucion(descripcion: string): string {
  const i = descripcion.lastIndexOf(NOTAS_DE_RESOLUCION);
  return i < 0 ? descripcion : descripcion.slice(0, i);
}
