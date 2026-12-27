import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { avisoDeDecisionRepetida } from '../../common/decision-ya-tomada.js';
import { ESTATUS_CERRADOS } from '../../activities/rellenar-tiempos.js';
import { isCeoEquivalentEmail } from '../../common/platform-accounts.js';
import { companyWhere, requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { NotificationHierarchyService } from '../../notifications/notification-hierarchy.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { fechaDePrestamo } from '../../tool-requests/plazo-prestamo.js';
import { ToolRequestsService } from '../../tool-requests/tool-requests.service.js';
import { canCreateToolLoan } from '../../tool-requests/tools-access.js';
import { normalizarFotosMovimiento } from '../evidencia-salida.js';
import { WarehouseService } from '../warehouse.service.js';
import {
  MATERIAL_ABIERTO,
  MAX_FOTOS_MATERIAL,
  almacenQueAlcanza,
  cantidad,
  cantidadesPorRenglon,
  disponibleEn,
  enUnaFrase,
  exigirEnteros,
  renglones,
  textoCorto,
  unidadDe,
  usoDe,
  type EstatusMaterial,
  type Renglon,
} from './material-reglas.js';

export type PedirMaterialDto = {
  /** Solo al asignar: para quién es. */
  usuarioId?: unknown;
  items?: unknown;
  actividadId?: unknown;
  destino?: string | null;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
  paraCuando?: unknown;
  nota?: unknown;
};

export type ActorMaterial = { id: number; nombre?: string | null; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean | null };

const PERSONA = { select: { id: true, nombre: true, avatarUrl: true } } as const;
const INCLUYE = {
  usuario: PERSONA,
  asignadoPor: PERSONA,
  decididoPor: PERSONA,
  entregadoPor: PERSONA,
  activity: { select: { id: true, anNumber: true, titulo: true } },
  proyecto: { select: { id: true, title: true } },
  servicioCliente: { select: { id: true, nombre: true } },
  items: {
    orderBy: { id: 'asc' as const },
    include: { product: { select: { id: true, name: true, sku: true, tipoArticulo: true, unitName: true, thumbnailUrl: true, imageUrl: true } } },
  },
} satisfies Prisma.MaterialSolicitudInclude;
type Fila = Prisma.MaterialSolicitudGetPayload<{ include: typeof INCLUYE }>;

const num = (v: unknown) => (v == null ? null : Number(v));
const urls = (v: unknown) => normalizarFotosMovimiento(v).map((f) => f.url);

/** Lo que leen la web y las apps. Sin costos: también lo ve quien lo pide. */
function salida(f: Fila) {
  return {
    id: f.id,
    estatus: f.estatus as EstatusMaterial,
    usuario: f.usuario,
    asignadoPor: f.asignadoPor,
    decididoPor: f.decididoPor,
    decididoAt: f.decididoAt,
    motivoRechazo: f.motivoRechazo,
    entregadoPor: f.entregadoPor,
    entregadoAt: f.entregadoAt,
    comprobadoAt: f.comprobadoAt,
    cerradoAt: f.cerradoAt,
    creadoAt: f.createdAt,
    paraCuando: f.paraCuando,
    nota: f.nota,
    actividad: f.activity ? { id: f.activity.id, folio: f.activity.anNumber, titulo: f.activity.titulo } : null,
    destino: f.destino,
    para: f.activity?.titulo ?? f.proyecto?.title ?? f.servicioCliente?.nombre ?? (f.destino === 'OPERATIVO' ? 'Operativo' : null),
    entregaFotos: urls(f.entregaFotos),
    comprobacionFotos: urls(f.comprobacionFotos),
    comprobacionNota: f.comprobacionNota,
    items: f.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      nombre: i.product.name,
      sku: i.product.sku,
      unidad: unidadDe(i.product),
      imagenUrl: i.product.thumbnailUrl ?? i.product.imageUrl,
      pedida: Number(i.pedida),
      apartada: num(i.apartada),
      usada: num(i.usada),
      devuelta: num(i.devuelta),
    })),
  };
}
export type MaterialSalida = ReturnType<typeof salida> & { disponibles?: Record<number, number> };

@Injectable()
export class MaterialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly almacen: WarehouseService,
    private readonly herramientas: ToolRequestsService,
    private readonly avisos: NotificationHierarchyService,
  ) {}

  /** Lo que hay para pedir: nombre, unidad y cuánto queda libre. Sin precios ni costos. */
  async catalogo(q: string | undefined, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const palabras = String(q ?? '').trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 6);
    const productos = await this.prisma.product.findMany({
      where: {
        ...companyWhere(cid),
        stockLevels: { some: { locationId: null, companyId: cid } },
        AND: palabras.map((p) => ({
          OR: [
            { name: { contains: p, mode: 'insensitive' as const } },
            { sku: { contains: p, mode: 'insensitive' as const } },
            { codigoBarras: { equals: p, mode: 'insensitive' as const } },
            { upc: p },
            { ean: p },
          ],
        })),
      },
      select: {
        id: true, name: true, sku: true, tipoArticulo: true, unitName: true, thumbnailUrl: true, imageUrl: true,
        stockLevels: { where: { locationId: null, companyId: cid }, select: { warehouseId: true, quantity: true, reservedQty: true } },
      },
      orderBy: { name: 'asc' },
      take: 40,
    });
    return productos
      .map((p) => ({ productId: p.id, nombre: p.name, sku: p.sku, unidad: unidadDe(p), imagenUrl: p.thumbnailUrl ?? p.imageUrl, disponible: disponibleEn(p.stockLevels) }))
      .sort((a, b) => Number(b.disponible > 0) - Number(a.disponible > 0));
  }

  async mio(usuarioId: number, companyId: number | null) {
    const filas = await this.prisma.materialSolicitud.findMany({
      where: { usuarioId, companyId: requireCompanyId(companyId) },
      include: INCLUYE,
      orderBy: { id: 'desc' },
      take: 100,
    });
    return filas.map(salida);
  }

  /** Lo de toda la empresa para quien opera el almacén. Lo que está por aprobar dice cuánto hay libre de cada cosa. */
  async lista(companyId: number | null, cual: 'abiertas' | 'todas'): Promise<MaterialSalida[]> {
    const cid = requireCompanyId(companyId);
    const filas = await this.prisma.materialSolicitud.findMany({
      where: { companyId: cid, ...(cual === 'abiertas' ? { estatus: { in: MATERIAL_ABIERTO } } : {}) },
      include: INCLUYE,
      orderBy: { id: 'desc' },
      take: 200,
    });
    const ids = [...new Set(filas.filter((f) => f.estatus === 'PENDIENTE').flatMap((f) => f.items.map((i) => i.productId)))];
    const niveles = ids.length ? await this.niveles(this.prisma, ids, cid) : new Map();
    return filas.map((f) =>
      f.estatus === 'PENDIENTE' ? { ...salida(f), disponibles: Object.fromEntries(f.items.map((i) => [i.productId, disponibleEn(niveles.get(i.productId) ?? [])])) } : salida(f),
    );
  }

  async pedir(d: PedirMaterialDto, actor: ActorMaterial, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    if (!canCreateToolLoan(actor)) throw new ForbiddenException('Dirección no pide material: lo asigna.');
    const { datos, filas } = await this.preparar(d, actor.id, cid, true);
    const creada = await this.prisma.materialSolicitud.create({
      data: { ...datos, usuarioId: actor.id, companyId: cid, items: { create: filas.map((f) => ({ productId: f.productId, pedida: f.cantidad })) } },
      include: INCLUYE,
    });
    await this.avisos.notifyMaterialRequested({ userId: actor.id, solicitudId: creada.id, persona: creada.usuario.nombre, que: this.frase(creada, 'pedida') });
    return salida(creada);
  }

  /** Sin que lo pidan: nace apartado. O se aparta todo o no se aparta nada. */
  async asignar(d: PedirMaterialDto, actor: ActorMaterial, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const usuarioId = Number(d.usuarioId);
    if (!Number.isInteger(usuarioId) || usuarioId <= 0) throw new BadRequestException('Elige a quién se le asigna');
    this.noParaSi(usuarioId, actor, 'No puedes asignarte material: pídelo y lo aprueba dirección.');
    const persona = await this.prisma.user.findFirst({
      where: { id: usuarioId, isActive: true, companyMemberships: { some: { companyId: cid } } },
      select: { id: true, roleKey: true },
    });
    if (!persona || persona.roleKey === 'cliente') throw new BadRequestException('Esa persona no está activa en la empresa');
    const { datos, filas } = await this.preparar(d, usuarioId, cid, false);
    const creada = await this.prisma.$transaction(async (tx) => {
      const s = await tx.materialSolicitud.create({
        data: {
          ...datos, usuarioId, companyId: cid, estatus: 'APARTADO', asignadoPorId: actor.id, decididoPorId: actor.id, decididoAt: new Date(),
          items: { create: filas.map((f) => ({ productId: f.productId, pedida: f.cantidad })) },
        },
        include: INCLUYE,
      });
      await this.apartar(tx, s, new Map(s.items.map((i) => [i.id, Number(i.pedida)])), actor.id, cid);
      return tx.materialSolicitud.findUniqueOrThrow({ where: { id: s.id }, include: INCLUYE });
    });
    if (usuarioId !== Number(actor.id)) {
      await this.avisos.notifyMaterial({
        userId: usuarioId, solicitudId: creada.id, type: 'MATERIAL_APPROVED', title: 'Te asignaron material',
        message: `${actor.nombre ? `${actor.nombre} te apartó` : 'Tienes apartado'} ${this.frase(creada, 'apartada')}. Pasa por él al almacén.`,
      });
    }
    return salida(creada);
  }

  /** Ya aprobado (o entregado) o ya rechazado: el aviso si quedó como se pide; si no, un 400 con quién decidió. */
  private async yaDecidida(pide: 'approve' | 'reject', s: { estatus: string; decididoPorId?: number | null }, actor: ActorMaterial) {
    if (['PENDIENTE', 'CANCELADO'].includes(s.estatus)) return null;
    const quien = s.decididoPorId ? await this.prisma.user.findUnique({ where: { id: s.decididoPorId }, select: { id: true, nombre: true } }) : null;
    return avisoDeDecisionRepetida(pide, { autorizada: s.estatus !== 'RECHAZADO', quien }, actor.id);
  }

  /** Sin cantidades aprueba lo pedido; con ellas, lo que se va a surtir (0 = no se surte). */
  async aprobar(id: number, d: { items?: unknown }, actor: ActorMaterial, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const s = await this.viva(id, cid);
    this.noParaSi(s.usuarioId, actor, 'No puedes aprobar tu propio material: lo aprueba dirección.');
    const avisoDecision = await this.yaDecidida('approve', s, actor);
    if (avisoDecision) return { ...(await this.una(id)), avisoDecision };
    const dichas = cantidadesPorRenglon(d?.items);
    const surtir = new Map(s.items.map((i) => [i.id, dichas.get(i.id) ?? Number(i.pedida)]));
    if (![...surtir.values()].some((n) => n > 0)) throw new BadRequestException('Aprueba al menos un artículo, o recházalo');
    exigirEnteros(s.items.map((i) => ({ productId: i.productId, cantidad: surtir.get(i.id)! })), s.items.map((i) => i.product));
    const fila = await this.prisma.$transaction(async (tx) => {
      await this.pasar(tx, id, 'PENDIENTE', { estatus: 'APARTADO', decididoPorId: actor.id, decididoAt: new Date() });
      await this.apartar(tx, s, surtir, actor.id, cid);
      return tx.materialSolicitud.findUniqueOrThrow({ where: { id }, include: INCLUYE });
    });
    const menos = s.items.some((i) => surtir.get(i.id)! < Number(i.pedida));
    await this.avisos.notifyMaterial({
      userId: s.usuarioId, solicitudId: id, type: 'MATERIAL_APPROVED', title: menos ? 'Te aprobaron parte del material' : 'Material aprobado',
      message: `Apartado: ${this.frase(fila, 'apartada')}. Pasa por él al almacén.`,
    });
    return salida(fila);
  }

  async rechazar(id: number, d: { motivo?: unknown }, actor: ActorMaterial, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const s = await this.viva(id, cid);
    const avisoDecision = await this.yaDecidida('reject', s, actor);
    if (avisoDecision) return { ...(await this.una(id)), avisoDecision };
    const motivo = textoCorto(d?.motivo);
    if (!motivo) throw new BadRequestException('Di por qué se rechaza');
    await this.pasar(this.prisma, id, 'PENDIENTE', { estatus: 'RECHAZADO', decididoPorId: actor.id, decididoAt: new Date(), motivoRechazo: motivo });
    await this.avisos.notifyMaterial({ userId: s.usuarioId, solicitudId: id, type: 'MATERIAL_REJECTED', title: 'Material rechazado', message: `${this.frase(s, 'pedida')}: ${motivo}` });
    return this.una(id);
  }

  /** Quien lo pidió, mientras nadie contesta; quien opera el almacén, también lo ya apartado (y lo libera). */
  async cancelar(id: number, actor: ActorMaterial, opera: boolean, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const s = await this.viva(id, cid);
    if (s.usuarioId !== actor.id && !opera) throw new NotFoundException('No encontramos esa solicitud entre las tuyas');
    if (s.estatus === 'APARTADO' && !opera) throw new BadRequestException('Ya está apartado: pide al almacén que lo libere');
    if (!['PENDIENTE', 'APARTADO'].includes(s.estatus)) throw new BadRequestException('Ya se entregó: comprueba lo que usaste y lo demás regresa al almacén');
    if (s.items.some((i) => i.salidaId)) throw new BadRequestException('Una parte ya salió: termina de entregarla y lo que sobre regresa al almacén');
    await this.prisma.$transaction(async (tx) => {
      await this.pasar(tx, id, s.estatus as EstatusMaterial, { estatus: 'CANCELADO', cerradoAt: new Date() });
      for (const i of s.items) if (i.reservaId) await this.almacen.releaseReservation(i.reservaId, cid, { tx });
    });
    if (s.usuarioId !== actor.id) {
      await this.avisos.notifyMaterial({ userId: s.usuarioId, solicitudId: id, type: 'MATERIAL_REJECTED', title: 'Ya no está apartado', message: `Se canceló: ${this.frase(s, 'pedida')}.` });
    }
    return this.una(id);
  }

  /**
   * Sale del almacén con foto. Cada artículo consume su reserva y guarda su movimiento en la misma transacción: si uno
   * falla a la mitad, al reintentar solo salen los que faltan.
   */
  async entregar(id: number, d: { fotos: unknown }, actor: ActorMaterial, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const s = await this.viva(id, cid);
    if (s.estatus !== 'APARTADO') throw new BadRequestException(s.estatus === 'PENDIENTE' ? 'Primero hay que aprobarlo' : 'Este material ya se entregó');
    const fotos = normalizarFotosMovimiento(d.fotos).slice(0, MAX_FOTOS_MATERIAL);
    if (!fotos.length) throw new BadRequestException('Toma al menos una foto de lo que sale');
    for (const i of s.items) {
      const n = Number(i.apartada ?? 0);
      const fromWarehouseId = i.warehouseId;
      if (!(n > 0) || i.salidaId || !fromWarehouseId) continue;
      const salir = async () => this.almacen.createStockMovement(
        {
          type: 'DISPATCH', productId: i.productId, fromWarehouseId, quantity: n,
          activityId: s.activityId ?? undefined, projectId: s.activityId ? undefined : (s.proyectoId ?? undefined),
          recibidoPorId: s.usuarioId, reference: `Material ${s.id}`, notes: s.nota ?? undefined, fotos,
        },
        actor.id,
        cid,
        {
          reservaId: i.reservaId,
          alGuardar: async (tx, salidaId) => {
            const r = await tx.materialSolicitudItem.updateMany({ where: { id: i.id, salidaId: null }, data: { salidaId } });
            if (!r.count) throw new ConflictException('Ese artículo ya se entregó');
          },
        },
      );
      // Dos toques a la vez: el segundo encuentra la reserva ya usada. Se le dice lo que pasó, no lo que falló por dentro.
      await salir().catch(async (e: unknown) => {
        const ya = await this.prisma.materialSolicitudItem.findFirst({ where: { id: i.id, salidaId: { not: null } }, select: { id: true } });
        throw ya ? new ConflictException('Este material ya se entregó: actualiza la pantalla') : e;
      });
    }
    await this.pasar(this.prisma, id, 'APARTADO', { estatus: 'ENTREGADO', entregadoPorId: actor.id, entregadoAt: new Date(), entregaFotos: fotos as unknown as Prisma.InputJsonValue });
    if (s.usuarioId !== actor.id) {
      await this.avisos.notifyMaterial({
        userId: s.usuarioId, solicitudId: id, type: 'MATERIAL_APPROVED', title: 'Recibiste material',
        message: `${this.frase(s, 'apartada')}. Al terminar, comprueba con una foto en qué se usó.`,
      });
    }
    return this.una(id);
  }

  /** La persona dice cuánto usó y lo enseña. Si sobró algo, queda esperando a que el almacén lo reciba. */
  async comprobar(id: number, d: { items?: unknown; nota?: unknown; fotos: unknown }, actor: ActorMaterial, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const s = await this.viva(id, cid);
    if (s.usuarioId !== actor.id) throw new NotFoundException('No encontramos ese material entre el tuyo');
    if (s.estatus !== 'ENTREGADO') throw new BadRequestException(s.comprobadoAt ? 'Ya lo comprobaste' : 'Primero recoge el material en almacén');
    const fotos = normalizarFotosMovimiento(d.fotos).slice(0, MAX_FOTOS_MATERIAL);
    if (!fotos.length) throw new BadRequestException('Toma al menos una foto de dónde quedó el material');
    const uso = usoDe(s.items.map((i) => ({ id: i.id, apartada: i.apartada, nombre: i.product.name })), cantidadesPorRenglon(d.items));
    exigirEnteros(uso.filas.map((f) => ({ productId: s.items.find((i) => i.id === f.id)!.productId, cantidad: f.usada })), s.items.map((i) => i.product));
    const ahora = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.pasar(tx, id, 'ENTREGADO', {
        estatus: uso.sobra ? 'POR_DEVOLVER' : 'CERRADO',
        comprobadoAt: ahora,
        comprobacionFotos: fotos as unknown as Prisma.InputJsonValue,
        comprobacionNota: textoCorto(d.nota),
        ...(uso.sobra ? {} : { cerradoAt: ahora }),
      });
      for (const f of uso.filas) await tx.materialSolicitudItem.update({ where: { id: f.id }, data: { usada: f.usada } });
    });
    const interesado = s.entregadoPorId ?? s.asignadoPorId ?? s.decididoPorId;
    if (interesado && interesado !== actor.id) {
      await this.avisos.notifyMaterial({
        userId: interesado, solicitudId: id, type: 'USER_ACTION_CONFIRMED', title: uso.sobra ? 'Va a regresar material' : 'Material comprobado',
        message: uso.sobra
          ? `${s.usuario.nombre} regresa ${enUnaFrase(uso.filas.filter((f) => f.sobra > 0).map((f) => { const p = s.items.find((i) => i.id === f.id)!.product; return { cantidad: f.sobra, nombre: p.name, unidad: unidadDe(p) }; }))}.`
          : `${s.usuario.nombre} comprobó ${this.frase(s, 'apartada')}.`,
      });
    }
    return this.una(id);
  }

  /** Lo que sobró vuelve a la existencia. Si llegó menos, se dice cuánto llegó y la diferencia queda como usada. */
  async recibir(id: number, d: { items?: unknown }, actor: ActorMaterial, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const s = await this.viva(id, cid);
    if (s.estatus !== 'POR_DEVOLVER') throw new BadRequestException('No hay material por recibir en esta solicitud');
    const dichas = cantidadesPorRenglon(d?.items);
    for (const i of s.items) {
      const sobra = Number(cantidad(Number(i.apartada ?? 0) - Number(i.usada ?? i.apartada ?? 0)));
      if (!(sobra > 0) || i.devuelta != null || !i.warehouseId) continue;
      const llega = dichas.get(i.id) ?? sobra;
      if (llega > sobra) throw new BadRequestException(`${i.product.name}: debían regresar ${cantidad(sobra)}`);
      exigirEnteros([{ productId: i.productId, cantidad: llega }], [i.product]);
      const usada = Number(cantidad(Number(i.apartada) - llega));
      if (llega === 0) {
        await this.prisma.materialSolicitudItem.update({ where: { id: i.id }, data: { devuelta: 0, usada } });
        continue;
      }
      const costo = i.salidaId ? await this.prisma.stockMovement.findFirst({ where: { id: i.salidaId, companyId: cid }, select: { unitCost: true } }) : null;
      await this.almacen.createStockMovement(
        {
          type: 'RETURN', productId: i.productId, toWarehouseId: i.warehouseId, quantity: llega, unitCost: Number(costo?.unitCost ?? 0) || undefined,
          activityId: s.activityId ?? undefined, projectId: s.activityId ? undefined : (s.proyectoId ?? undefined), reference: `Sobrante de material ${s.id}`,
        },
        actor.id,
        cid,
        {
          alGuardar: async (tx, devolucionId) => {
            const r = await tx.materialSolicitudItem.updateMany({ where: { id: i.id, devolucionId: null }, data: { devolucionId, devuelta: llega, usada } });
            if (!r.count) throw new ConflictException('Ese artículo ya se recibió');
          },
        },
      );
    }
    await this.pasar(this.prisma, id, 'POR_DEVOLVER', { estatus: 'CERRADO', cerradoAt: new Date() });
    return this.una(id);
  }

  // ── Lo común ──────────────────────────────────────────────────────────

  private noParaSi(usuarioId: number, actor: ActorMaterial, mensaje: string) {
    if (Number(usuarioId) === Number(actor.id) && !isCeoEquivalentEmail(actor.email)) throw new ForbiddenException(mensaje);
  }

  private frase(s: Fila, que: 'pedida' | 'apartada') {
    return enUnaFrase(s.items.filter((i) => Number(i[que] ?? 0) > 0).map((i) => ({ cantidad: i[que], nombre: i.product.name, unidad: unidadDe(i.product) })));
  }

  private async viva(id: number, cid: number): Promise<Fila> {
    const s = await this.prisma.materialSolicitud.findFirst({ where: { id, companyId: cid }, include: INCLUYE });
    if (!s) throw new NotFoundException('No encontramos esa solicitud de material');
    return s;
  }

  private async una(id: number) {
    return salida(await this.prisma.materialSolicitud.findUniqueOrThrow({ where: { id }, include: INCLUYE }));
  }

  /** Cambia de estado solo si sigue en el que se vio: dos toques a la vez no lo pasan dos veces. */
  private async pasar(db: Prisma.TransactionClient, id: number, de: EstatusMaterial, data: Prisma.MaterialSolicitudUncheckedUpdateManyInput) {
    const r = await db.materialSolicitud.updateMany({ where: { id, estatus: de }, data });
    if (!r.count) throw new ConflictException('Alguien acaba de moverla: actualiza la pantalla');
  }

  private async niveles(db: Prisma.TransactionClient, ids: number[], cid: number) {
    const filas = await db.stockLevel.findMany({
      where: { productId: { in: ids }, locationId: null, companyId: cid, warehouse: { isActive: true } },
      select: { productId: true, warehouseId: true, quantity: true, reservedQty: true },
    });
    const m = new Map<number, typeof filas>();
    for (const f of filas) m.set(f.productId, [...(m.get(f.productId) ?? []), f]);
    return m;
  }

  private async apartar(tx: Prisma.TransactionClient, s: Fila, surtir: Map<number, number>, actorId: number, cid: number) {
    const niveles = await this.niveles(tx, s.items.map((i) => i.productId), cid);
    // Mismo orden siempre: dos solicitudes con los mismos artículos no se bloquean entre sí.
    for (const i of [...s.items].sort((a, b) => a.productId - b.productId)) {
      const n = surtir.get(i.id) ?? 0;
      if (n <= 0) {
        await tx.materialSolicitudItem.update({ where: { id: i.id }, data: { apartada: 0 } });
        continue;
      }
      const suyos = niveles.get(i.productId) ?? [];
      const warehouseId = almacenQueAlcanza(suyos, n);
      if (!warehouseId) {
        const hay = Math.max(0, ...suyos.map((x) => Number(x.quantity) - Number(x.reservedQty)));
        throw new ConflictException(`${i.product.name}: hay ${cantidad(hay)} ${unidadDe(i.product)} libres y se necesitan ${cantidad(n)}.`);
      }
      const reserva = await this.almacen.createReservation(
        { productId: i.productId, warehouseId, quantity: n, reason: `Material para ${s.usuario.nombre}`.slice(0, 200), referenceType: 'MATERIAL', referenceId: s.id },
        actorId,
        tx,
      );
      await tx.materialSolicitudItem.update({ where: { id: i.id }, data: { apartada: n, warehouseId, reservaId: reserva.id } });
    }
  }

  /** Lo que comparten pedir y asignar: artículos que existen, a qué trabajo se carga y para cuándo. */
  private async preparar(d: PedirMaterialDto, usuarioId: number, cid: number, soloSuyas: boolean) {
    const filas: Renglon[] = renglones(d.items);
    const productos = await this.prisma.product.findMany({
      where: { id: { in: filas.map((f) => f.productId) }, ...companyWhere(cid) },
      select: { id: true, name: true, tipoArticulo: true, unitName: true },
    });
    if (productos.length !== filas.length) throw new BadRequestException('Uno de los artículos ya no está en el almacén');
    exigirEnteros(filas, productos);
    const actividadId = Number(d.actividadId) > 0 ? Number(d.actividadId) : null;
    let proyectoDeActividad: number | null = null;
    if (actividadId) {
      const act = await this.prisma.activity.findFirst({
        where: {
          id: actividadId, companyId: cid, deletedAt: null,
          ...(soloSuyas ? { OR: [{ responsableId: usuarioId }, { assignees: { some: { userId: usuarioId, retiradoAt: null } } }] } : {}),
        },
        select: { estatus: true, projectId: true },
      });
      if (!act) throw new BadRequestException(soloSuyas ? 'Solo puedes pedir material para una actividad tuya' : 'Actividad no encontrada');
      if (ESTATUS_CERRADOS.includes(act.estatus)) throw new BadRequestException('Esa actividad ya está cerrada: elige otra o sigue sin actividad');
      proyectoDeActividad = act.projectId;
    }
    const para = await this.herramientas.resolverPropositoDeSolicitud(proyectoDeActividad ? { destino: 'PROYECTO', proyectoId: proyectoDeActividad } : d, cid);
    if (!actividadId && !para) throw new BadRequestException('Di para qué es: proyecto, servicio u operativo');
    const paraCuando = d.paraCuando ? fechaDePrestamo(d.paraCuando) : null;
    if (d.paraCuando && !paraCuando) throw new BadRequestException('La fecha no es válida');
    return {
      filas,
      datos: {
        activityId: actividadId,
        destino: para?.destino ?? null,
        proyectoId: para?.proyectoId ?? null,
        servicioClienteId: para?.servicioClienteId ?? null,
        paraCuando,
        nota: textoCorto(d.nota),
      },
    };
  }
}
