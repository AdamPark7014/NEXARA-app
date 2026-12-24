import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import { firmaPosible, montoQueVa, pasoVigente } from '../viaticos/autorizan-viaticos.js';
import { firmasDeViatico, type MemoriaDeFirmas } from '../viaticos/firma-viatico.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma, type NotificationType } from '@prisma/client';
import { esDestinatarioFinanzas } from '../common/finance-notification-recipient.js';
import { assertRefsBelongToCompany } from '../common/tenant/assert-refs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { LecturaVehiculoService } from '../costos/vehiculos/lectura-vehiculo.service.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import {
  diaMexico,
  esContadora,
  esGestora,
  normalizarTipo,
  ordenarBandeja,
  plazoFacturacionPorOmision,
  sumaTicketsParaCosto,
  venceHoy,
  type FilaBandeja,
  type TipoTicket,
} from './gestion-viaticos.helpers.js';
import { coincideImporte, dentroDeDias } from '../accounting/buzon-sat/ingest-cfdi.js';
import { portalDeGasolinera } from '../accounting/buzon-sat/portales-gasolina.js';
import type { TicketLeido } from '../costos/vehiculos/lectura-ia.js';
import {
  avanceComprobacion,
  corregirDiaMes,
  dudasDeNotas,
  dudasDelTicket,
  instanteDelTicket,
  notasConDudas,
  notasConRepetido,
  pesos,
} from './comprobacion-tickets.js';
import { armarReporte, rangoReporte } from './reporte-viaticos.js';
import { CAMPOS_PAPEL, DICE_OTRO_GASTO, dudaDeLectura, EN_OTRO_VIATICO, mismoNumero, mismoTicketEnOtro, papelDe, parejaDe, parejasPorPreguntar, repetidosDeFilas, repetidosSinConfirmar, type FilaPapel, type Papel } from './mismo-gasto.js';
import { fotoSinRegistrar, resumenLiquidacion } from '../viaticos/viatico-reparto.js';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pagadosSinCubrir } from '../viaticos/destino-gasto.js';
import { getUploadSubdir } from '../common/upload-paths.js';

/** Lo de un viático de antes: su foto suelta y lo que se registró a mano. */
const VIATICO_CON_FOTO = {
  id: true, usuarioId: true, actividadId: true, categoria: true, estatus: true, fechaSolicitud: true,
  ticketEvidenciaUrl: true, montoComprobado: true, comprobadoPorId: true, fechaComprobacion: true,
} as const;
type ViaticoConFoto = Prisma.ViaticoGetPayload<{ select: typeof VIATICO_CON_FOTO }>;

type Sesion = {
  id?: number | string | null;
  roleKey?: string | null;
  email?: string | null;
  puesto?: string | null;
  isSuperAdmin?: boolean;
  isClient?: boolean;
  isBranchUser?: boolean;
  permissions?: string[];
};

/** Los comprobantes viven en estas dos carpetas; nada de fuera se abre para leerlo. */
const COMPROBANTE_GUARDADO = /^\/uploads\/(viatics|viatico-tickets)\/([A-Za-z0-9][A-Za-z0-9._-]{0,150})$/;

/** Lo que la lectura aporta al ticket además del total, la fecha y el comercio. */
const datosDelPapel = (leido: TicketLeido | null) =>
  leido?.esTicket
    ? {
        litros: leido.litros,
        precioLitro: leido.precioLitro,
        combustible: leido.combustible,
        folioTicket: leido.folio,
        webFacturacion: leido.webFacturacion,
        horaTicket: leido.hora,
        ivaMonto: leido.iva,
      }
    : {};

const YA_APROBADOS = ['APROBADO', 'FACTURADO', 'NO_FACTURABLE'];
const DIA_CORTO = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: WORKDAY_TIMEZONE });
/** Texto ajeno dentro de una duda: sin puntos ni separadores, que parten las dudas guardadas en `notas`. */
const enUnaLinea = (v: unknown, max: number) => String(v ?? '').replace(/[.·\s]+/g, ' ').trim().slice(0, max).trim();
/** Al aprobar una foto suelta no se espera más que esto a la IA: el total ya lo puso una persona. */
const ESPERA_LECTURA_MS = 8_000;

/** Lo que se dice en el ticket cuando alguien corrige su importe. */
const corregido = (de: unknown, a: number) => `El importe se corrigió de ${pesos(Number(de))} a ${pesos(a)}.`;

@Injectable()
export class GestionViaticosService {
  private readonly logger = new Logger(GestionViaticosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly lectura: LecturaVehiculoService,
    /** Quién firma (tabla `reglas_aprobacion`). Sin él, o sin filas, la cadena de fábrica (gestora y luego CEO). */
    @Optional() private readonly reglasAprobacion?: ReglasAprobacionService,
  ) {}

  private async actor(sesion: Sesion, companyId: number) {
    requireCompanyId(companyId);
    const id = Number(sesion?.id);
    if (!Number.isFinite(id) || id <= 0 || sesion?.isClient || sesion?.isBranchUser) {
      throw new ForbiddenException('Solo el personal interno puede usar esta mesa.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id, companyMemberships: { some: { companyId } } },
      select: { id: true, email: true, roleKey: true, puesto: true, nombre: true, isActive: true },
    });
    if (!user || user.isActive === false) throw new ForbiddenException('Tu usuario no está activo.');
    return {
      ...user,
      isSuperAdmin: Boolean(sesion.isSuperAdmin),
      permissions: sesion.permissions ?? [],
    };
  }

  /** Importe para leer de un vistazo en la bandeja: «$5,795.58», con separador de miles. */
  private pesos(v: unknown): string {
    return `$${this.num(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  private num(v: unknown): number {
    if (typeof v === 'object' && v && 'toNumber' in (v as object)) {
      return (v as { toNumber: () => number }).toNumber();
    }
    return Number(v) || 0;
  }

  private async idsPorRol(companyId: number, roleKey: string): Promise<number[]> {
    const rows = await this.prisma.user.findMany({
      where: { roleKey, isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, email: true, puesto: true },
    }).catch((error) => {
      this.logger.warn(`No se pudieron buscar destinatarios de viáticos: ${String(error)}`);
      return [];
    });
    return rows.filter((r) => this.cuentaReal(r)).map((r) => r.id);
  }

  private async idsContadora(companyId: number): Promise<number[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId } },
        OR: [
          { roleKey: ROLES.CONTABILIDAD },
          { roleKey: ROLES.ADMINISTRATIVO, email: { startsWith: 'finanzas@' } },
          { roleKey: ROLES.ADMINISTRATIVO, puesto: { contains: 'contadora', mode: 'insensitive' } },
          { roleKey: ROLES.ADMINISTRATIVO, puesto: { contains: 'contable', mode: 'insensitive' } },
          { roleKey: ROLES.ADMINISTRATIVO, puesto: { contains: 'finanza', mode: 'insensitive' } },
        ],
      },
      select: { id: true, email: true, puesto: true },
    }).catch((error) => {
      this.logger.warn(`No se pudieron buscar destinatarios contables: ${String(error)}`);
      return [];
    });
    return rows.filter((r) => this.cuentaReal(r)).map((r) => r.id);
  }

  private cuentaReal(user: { email?: string | null; puesto?: string | null }) {
    return esDestinatarioFinanzas(user);
  }

  private async avisar(
    userIds: number[],
    payload: {
      type: NotificationType;
      title: string;
      message: string;
      triggerUserId?: number;
      relatedEntityId: number;
      companyId: number;
      relatedUrl?: string;
      priority?: 'low' | 'normal' | 'high';
    },
  ) {
    const destinatarios = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(userIds)] }, isActive: true,
        companyMemberships: { some: { companyId: payload.companyId } } },
      select: { id: true, email: true, puesto: true },
    }).catch((error) => {
      this.logger.warn(`No se pudieron validar destinatarios del aviso: ${String(error)}`);
      return [];
    });
    for (const userId of destinatarios.filter((u) => this.cuentaReal(u)).map((u) => u.id)) {
      await this.notifications
        .createNotification({
          userId,
          type: payload.type,
          category: 'finance',
          title: payload.title,
          message: payload.message,
          triggerUserId: payload.triggerUserId,
          relatedEntityId: payload.relatedEntityId,
          entityType: 'ViaticoTicket',
          relatedUrl: payload.relatedUrl ?? '/erp/gestion-viaticos',
          priority: payload.priority ?? 'normal',
          companyId: payload.companyId,
          dedupeSeconds: payload.type === 'VIATICO_TICKET_VENCE_HOY' ? 86400 : 120,
          excludeActor: false,
        })
        .catch((error) =>
          this.logger.warn(`Aviso ${payload.type} falló para user=${userId}: ${String(error?.message ?? error)}`),
        );
    }
  }

  /** Recalcula montoComprobado del viático con la suma de tickets que ya cuentan. */
  async sincronizarCostoViatico(viaticoId: number, companyId: number, actorId: number, db: Prisma.TransactionClient = this.prisma) {
    const tickets = await db.viaticoTicket.findMany({
      where: { viaticoId, ...companyWhere(companyId) },
      select: { estado: true, monto: true },
    });
    const suma = sumaTicketsParaCosto(tickets);
    await db.viatico.updateMany({
      where: { id: viaticoId, ...companyWhere(companyId) },
      data: {
        montoComprobado: suma > 0 ? suma : null,
        fechaComprobacion: suma > 0 ? new Date() : null,
        comprobadoPorId: suma > 0 ? actorId : null,
      },
    });
    return suma;
  }

  /** El bloqueo del padre serializa también aprobaciones de tickets distintos del mismo viático. */
  private async cambiarEstado(id: number, viaticoId: number, companyId: number, actorId: number,
    origen: string, destino: string, data: Prisma.ViaticoTicketUpdateInput,
    /** Lo que se revisa ya con el viático bloqueado, antes de cambiar nada. */
    antes?: (tx: Prisma.TransactionClient) => Promise<void>) {
    return this.prisma.$transaction(async (tx) => {
      await this.bloquearViatico(tx, viaticoId, companyId);
      const actual = await tx.viaticoTicket.findFirst({ where: { id, companyId } });
      if (!actual) throw new NotFoundException('No encontramos ese ticket.');
      if (actual.estado === destino) return { ticket: actual, cambio: false };
      if (actual.estado !== origen) throw new BadRequestException('El ticket ya cambió de estado. Actualiza la lista.');
      if (antes) await antes(tx);
      const ticket = await tx.viaticoTicket.update({ where: { id, companyId }, data });
      if (destino === 'RECHAZADO') {
        await this.soltarRespaldos(tx, id, companyId);
        await this.soltarRepetidos(tx, companyId);
      }
      else await this.sincronizarCostoViatico(viaticoId, companyId, actorId, tx);
      return { ticket, cambio: true };
    });
  }

  /**
   * Los viáticos de antes traen una sola foto y su importe a mano. El costo se arma solo con tickets, así que al aprobar el
   * primero ese importe se perdía: la foto pasa a ser un ticket más. Lo que registró quien gastó queda por revisar.
   */
  private async conservarLoDeAntes(tx: Prisma.TransactionClient, viaticoId: number, companyId: number) {
    const v = await tx.viatico.findFirst({ where: { id: viaticoId, ...companyWhere(companyId) }, select: VIATICO_CON_FOTO });
    const monto = this.num(v?.montoComprobado);
    if (!v?.ticketEvidenciaUrl || !(monto > 0)) return;
    const tickets = await tx.viaticoTicket.findMany({ where: { viaticoId, ...companyWhere(companyId) }, select: { estado: true, fotoUrl: true } });
    if (tickets.some((t) => t.fotoUrl === v.ticketEvidenciaUrl || ['APROBADO', 'FACTURADO', 'NO_FACTURABLE'].includes(t.estado))) return;
    const loRevisaron = v.comprobadoPorId != null && v.comprobadoPorId !== v.usuarioId;
    await tx.viaticoTicket.create({ data: { ...this.ticketDeLaFoto(v, companyId, monto),
      ...(loRevisaron ? { estado: 'APROBADO', revisadoPorId: v.comprobadoPorId, revisadoAt: v.fechaComprobacion ?? new Date() } : {}) } });
  }

  /** La foto vieja del viático, como ticket por revisar. Sin lectura, la fecha es la del viático. */
  private ticketDeLaFoto(v: ViaticoConFoto, companyId: number, monto: number, lectura?: { leido: TicketLeido; hash: string } | null) {
    if (v.ticketEvidenciaUrl!.length > 500) throw new BadRequestException('Esa foto se guardó en un formato viejo. Pide que la suban otra vez como ticket.');
    return {
      companyId, viaticoId: v.id, actividadId: v.actividadId ?? null, usuarioId: v.usuarioId, monto, estado: 'PENDIENTE',
      tipo: normalizarTipo(v.categoria), fechaHora: v.fechaSolicitud ?? new Date(), fotoUrl: v.ticketEvidenciaUrl!,
      notas: 'Foto que ya traía el viático; el importe se escribió a mano.',
      ...(lectura ? this.loLeidoDeLaFoto(v, monto, lectura) : {}),
    };
  }

  /** La foto suelta como si ya fuera un ticket, para compararla antes de guardarla. */
  private filaDeLaFoto(data: ReturnType<GestionViaticosService['ticketDeLaFoto']>): FilaPapel & { viaticoId: number } {
    return { createdAt: new Date(), ...data, id: Number.MAX_SAFE_INTEGER };
  }

  /** Lo que la IA leyó en la foto de antes: con su fecha, hora y folio se reconoce si otro ticket es el mismo gasto. */
  private loLeidoDeLaFoto(v: ViaticoConFoto, monto: number, { leido, hash }: { leido: TicketLeido; hash: string }) {
    if (!leido.esTicket) return { archivoHash: hash };
    const tipo = normalizarTipo(leido.tipo && leido.tipo !== 'OTRO' ? leido.tipo : v.categoria);
    const dia = leido.fecha ? corregirDiaMes(leido.fecha, v.fechaSolicitud) : null;
    const fechaHora = instanteDelTicket(dia, leido.hora) ?? v.fechaSolicitud ?? new Date();
    return {
      ...datosDelPapel(leido),
      archivoHash: hash, tipo, fechaHora, documento: leido.documento ?? null,
      estacionComercio: leido.comercio?.slice(0, 160) || null, rfcEmisor: leido.rfc || null,
      fechaLimiteFacturacion: plazoFacturacionPorOmision(tipo, fechaHora, true),
      notas: [leido.importe == null
        ? 'Foto que ya traía el viático; el importe se escribió a mano.'
        : leido.importe === monto
          ? 'Foto que ya traía el viático; la IA leyó el total y lo confirmó quien la revisó.'
          : `Foto que ya traía el viático; la IA leyó ${pesos(leido.importe)} y quien la revisó puso ${pesos(monto)}.`, dudaDeLectura(leido.dudosos)].filter(Boolean).join(' '),
    };
  }

  /** Los bytes de un comprobante ya guardado, o `null` si no está o no es de las carpetas de viáticos. */
  private async archivoGuardado(url: string): Promise<Buffer | null> {
    const m = COMPROBANTE_GUARDADO.exec(url);
    return m ? readFile(join(getUploadSubdir(__dirname, m[1]), m[2])).catch(() => null) : null;
  }

  /** Lo que la IA leyó de esa foto: lo que quedó en memoria o, si la API se reinició, otra lectura sin hacer esperar a nadie. */
  private async lecturaDeLaFoto(companyId: number, foto: Buffer): Promise<TicketLeido | null> {
    const guardada = this.lectura.ticketYaLeido(companyId, foto);
    if (guardada || !this.lectura.disponible()) return guardada;
    let reloj: NodeJS.Timeout | undefined;
    const tope = new Promise<null>((listo) => { reloj = setTimeout(() => listo(null), ESPERA_LECTURA_MS); });
    return Promise.race([this.lectura.leerTicket(companyId, foto).catch(() => null), tope]).finally(() => clearTimeout(reloj));
  }

  /**
   * De estos tickets sin revisar, los que ya están en otro viático de la empresa, y con cuál: otra persona, otra foto u otra
   * fecha leída. El repetido es el más nuevo, o el que falta de aprobar. Lo que administración ya confirmó no se busca.
   */
  private async enOtrosViaticos(db: Pick<Prisma.TransactionClient, 'viaticoTicket'>, companyId: number,
    propios: ReadonlyArray<FilaPapel & { viaticoId: number }>): Promise<Map<number, string>> {
    const salida = new Map<number, string>();
    const buscar = propios.filter((t) => t.estado === 'PENDIENTE' && !t.gastoDistinto);
    const hashes = buscar.flatMap((t) => (t.archivoHash ? [t.archivoHash] : []));
    const folios = buscar.flatMap((t) => (t.folioTicket ? [t.folioTicket] : []));
    if (!buscar.length) return salida;
    const cerca = (t: FilaPapel, dias: number) => new Date(new Date(t.fechaHora).getTime() + dias * 86_400_000);
    const filas = await db.viaticoTicket.findMany({
      where: {
        ...companyWhere(companyId),
        estado: { notIn: ['RECHAZADO', 'RETIRADO'] },
        viatico: { deletedAt: null },
        OR: [
          ...(hashes.length ? [{ archivoHash: { in: hashes } }] : []),
          ...(folios.length ? [{ folioTicket: { in: folios } }] : []),
          // El número escrito de otra forma («A-12», «A 12») o sin leer: mismo importe en esos días.
          ...buscar.map((t) => ({ monto: Number(t.monto), fechaHora: { gte: cerca(t, -2), lte: cerca(t, 2) } })),
        ],
      },
      select: { ...CAMPOS_PAPEL, viaticoId: true, viatico: { select: { motivo: true, User: { select: { nombre: true } } } } },
      orderBy: { id: 'asc' },
      take: 2000,
    });
    for (const t of buscar) {
      const papel = papelDe(t);
      const iguales = filas.filter((o) => o.viaticoId !== t.viaticoId && (o.id < t.id || YA_APROBADOS.includes(o.estado)) && mismoTicketEnOtro(papel, papelDe(o)));
      const otro = iguales.find((o) => YA_APROBADOS.includes(o.estado)) ?? iguales[0];
      if (!otro) continue;
      const numero = enUnaLinea(otro.folioTicket, 40);
      const motivo = enUnaLinea(otro.viatico?.motivo, 60);
      salida.set(t.id, `${EN_OTRO_VIATICO}${numero ? ` (número ${numero})` : ''}: el de ${enUnaLinea(otro.viatico?.User?.nombre, 60) || 'otra persona'}${motivo ? `, «${motivo}»` : ''}, por ${pesos(this.num(otro.monto))}, subido el ${enUnaLinea(DIA_CORTO.format(new Date(otro.createdAt)), 20)}.`);
    }
    return salida;
  }

  /** Al rechazar o quitar un ticket, el que estaba detenido por repetirlo vuelve a sumar. */
  private async soltarRepetidos(tx: Prisma.TransactionClient, companyId: number) {
    const detenidos = await tx.viaticoTicket.findMany({
      where: { ...companyWhere(companyId), estado: 'PENDIENTE', notas: { contains: EN_OTRO_VIATICO } },
      select: { ...CAMPOS_PAPEL, viaticoId: true },
    });
    if (!detenidos.length) return;
    const siguen = await this.enOtrosViaticos(tx, companyId, detenidos);
    for (const t of detenidos) {
      if (siguen.has(t.id)) continue;
      await tx.viaticoTicket.updateMany({ where: { id: t.id, companyId, estado: 'PENDIENTE', notas: t.notas }, data: { notas: notasConRepetido(t.notas, null) } });
    }
  }

  /** Lo que hay que confirmar antes de aprobar: otro ticket aprobado que podría ser el mismo gasto, aquí o en otro viático. */
  private async repetidoAlAprobar(tx: Prisma.TransactionClient, companyId: number, fila: FilaPapel & { viaticoId: number }) {
    const { papeles, entregado } = await this.papelesDe(fila.viaticoId, companyId, tx);
    const este = papeles.find((p) => p.id === fila.id) ?? papelDe(fila);
    // Contra TODOS los aprobados: con tres iguales, el segundo y el tercero solo hacían pareja con el primero.
    const aprobados = papeles.filter((p) => YA_APROBADOS.includes(p.estado));
    const conPapeles = papeles.filter((p) => aprobados.some((a) => a.id === p.id || a.id === p.respaldoDeId));
    const parejas: number[] = [];
    let otroImporte = false;
    for (let par = parejaDe(este, conPapeles, entregado); par; par = parejaDe(este, conPapeles, entregado)) {
      const { ticketId } = par;
      const reciente = Math.max(este.id, ticketId);
      parejas.push(reciente);
      otroImporte ||= this.num(papeles.find((p) => p.id === ticketId)?.monto) !== this.num(fila.monto);
      (reciente === este.id ? este : conPapeles.find((p) => p.id === reciente)!).gastoDistinto = true;
    }
    const enOtro = (await this.enOtrosViaticos(tx, companyId, [fila])).get(fila.id) ?? null;
    const aqui = !parejas.length ? null : otroImporte
      ? 'Ya aprobaste otro ticket con el mismo número en este viático. Ábrelos: si es el mismo, corrige el importe y júntalos; si son dos gastos, confírmalo.'
      : `Ya aprobaste otro ticket por ${pesos(this.num(fila.monto))} en este viático. Ábrelos: si es el mismo gasto, júntalos; si son dos gastos, confírmalo.`;
    const mensaje = [aqui, enOtro && `${enOtro}${aqui ? '' : ' Si es el mismo ticket, no lo apruebes; si es otro gasto, confírmalo.'}`].filter(Boolean).join(' ');
    return { parejas, enOtro, mensaje: mensaje || null };
  }

  private exigirQueNoSeRepita(repetido: { mensaje: string | null }, confirmado: boolean) {
    if (repetido.mensaje && !confirmado) throw new BadRequestException({ message: repetido.mensaje, code: 'POSIBLE_MISMO_GASTO' });
  }

  /** El viático con su foto suelta, si quien pregunta la puede dar por buena. */
  private async fotoPorRevisar(tx: Pick<Prisma.TransactionClient, 'viatico' | 'viaticoTicket'>, actor: { id: number; roleKey: string | null; isSuperAdmin: boolean }, viaticoId: number, companyId: number) {
    const v = await tx.viatico.findFirst({ where: { id: viaticoId, deletedAt: null, ...companyWhere(companyId) }, select: VIATICO_CON_FOTO });
    if (!v) throw new NotFoundException('No encontramos ese viático.');
    if (!this.revisa(actor, v.usuarioId)) throw new ForbiddenException('Solo administración o dirección dan por buena la foto de un viático.');
    if (!v.ticketEvidenciaUrl) throw new BadRequestException('Este viático no tiene foto que revisar.');
    if (!['Aprobado', 'Pagado'].includes(v.estatus)) throw new BadRequestException(`Este viático está en «${v.estatus}»: todavía no hay nada que comprobar.`);
    const ya = await tx.viaticoTicket.findFirst({ where: { viaticoId, companyId, fotoUrl: v.ticketEvidenciaUrl } });
    if (ya) throw new BadRequestException('Esa foto ya está entre sus tickets: revísala ahí.');
    return v;
  }

  private async bloquearViatico(tx: Prisma.TransactionClient, viaticoId: number, companyId: number) {
    await tx.$queryRaw`SELECT id FROM viaticos WHERE id = ${viaticoId} AND "companyId" = ${companyId} FOR UPDATE`;
  }

  /** Al rechazar o retirar un ticket, su otro papel sigue probando el gasto: toma su lugar y vuelve a revisión. */
  private async soltarRespaldos(tx: Prisma.TransactionClient, ticketId: number, companyId: number) {
    const [primero, ...resto] = await tx.viaticoTicket.findMany({
      where: { respaldoDeId: ticketId, estado: 'RESPALDO', companyId }, orderBy: { id: 'asc' }, select: { id: true },
    });
    if (!primero) return;
    await tx.viaticoTicket.update({ where: { id: primero.id, companyId }, data: { estado: 'PENDIENTE', respaldoDeId: null } });
    for (const r of resto) await tx.viaticoTicket.update({ where: { id: r.id, companyId }, data: { respaldoDeId: primero.id } });
  }

  /** Los papeles del viático y cuánto se entregó. */
  private async papelesDe(viaticoId: number, companyId: number, db: Prisma.TransactionClient = this.prisma) {
    const viatico = await db.viatico.findFirst({
      where: { id: viaticoId, ...companyWhere(companyId) }, select: { montoAprobado: true, montoSolicitado: true },
    });
    const filas = await db.viaticoTicket.findMany({
      where: { viaticoId, ...companyWhere(companyId) }, select: CAMPOS_PAPEL, orderBy: { id: 'asc' },
    });
    const papeles = filas.map(papelDe);
    return { papeles, entregado: viatico?.montoAprobado ?? viatico?.montoSolicitado };
  }

  /** Quien revisa los tickets de este viático: la gestora, pero no los de su propio viático (los revisa dirección). */
  private revisa(actor: { id: number; roleKey: string | null; isSuperAdmin: boolean }, usuarioId: number): boolean {
    return esGestora(actor.roleKey, actor.isSuperAdmin) && !(actor.roleKey === 'coord_admin' && usuarioId === actor.id);
  }

  async bandeja(sesion: Sesion, companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    if (!esGestora(actor.roleKey, actor.isSuperAdmin) && !esContadora(actor)) {
      throw new ForbiddenException('Solo la gestora de viáticos, dirección o la contadora ven esta bandeja.');
    }

    if (!esGestora(actor.roleKey, actor.isSuperAdmin)) {
      const pendientes = await this.porFacturar(sesion, companyId);
      return { hoy: pendientes.hoy, items: pendientes.items.map((t) => ({
        clave: `ticket_hoy:${t.id}`, urgencia: 'ticket_hoy' as const,
        titulo: 'Ticket por facturar', resumen: this.pesos(t.monto),
        accion: 'Facturar', href: '/erp/gestion-viaticos?vista=por-facturar', entidadId: t.id, puedeRevisar: false,
        venceHoy: t.venceHoy,
      })), conteo: { total: pendientes.items.length }, iaTicketsDisponible: false };
    }

    const hoy = diaMexico(new Date());
    const filas: FilaBandeja[] = [];

    const ticketsHoy = await this.prisma.viaticoTicket.findMany({
      where: {
        ...companyWhere(companyId),
        estado: 'APROBADO',
        puedeFacturar: true,
        fechaLimiteFacturacion: { equals: new Date(`${hoy}T00:00:00.000Z`) },
      },
      include: {
        viatico: {
          select: {
            id: true,
            motivo: true,
            User: { select: { nombre: true, avatarUrl: true } },
          },
        },
        respaldos: { where: { estado: 'RESPALDO' }, select: { id: true, fotoUrl: true } },
      },
      take: 100,
      orderBy: { createdAt: 'asc' },
    });
    for (const t of ticketsHoy) {
      filas.push({
        clave: `ticket_hoy:${t.id}`,
        // Ya está aprobado: aquí solo se factura. Sin esto la web enseñaba «Aprobar» y «Rechazar» que la API niega.
        puedeRevisar: false,
        fotoUrl: t.fotoUrl,
        archivos: [t.fotoUrl, ...(t.respaldos ?? []).map((r) => r.fotoUrl)],
        viaticoId: t.viaticoId,
        urgencia: 'ticket_hoy',
        titulo: `Ticket por facturar hoy · ${t.tipo.toLowerCase()}`,
        resumen: `${t.viatico.User?.nombre ?? 'Técnico'} · ${this.pesos(t.monto)} · ${t.estacionComercio || 'sin comercio'}`,
        accion: 'Facturar o marcar no facturable',
        href: '/erp/gestion-viaticos?vista=por-facturar',
        entidadId: t.id,
        venceHoy: true,
        monto: this.num(t.monto),
        createdAt: t.createdAt.toISOString(),
      });
    }

    // Tickets pendientes de Liz
    const ticketsPend = await this.prisma.viaticoTicket.findMany({
      where: { ...companyWhere(companyId), estado: 'PENDIENTE' },
      include: {
        viatico: { select: { User: { select: { nombre: true, avatarUrl: true } }, motivo: true, montoAprobado: true, montoSolicitado: true, tickets: { select: CAMPOS_PAPEL } } },
        respaldos: { where: { estado: 'RESPALDO' }, select: { id: true, fotoUrl: true } },
      },
      take: 100,
      orderBy: { createdAt: 'asc' },
    });
    // Antes de aprobar se dice aquí mismo cuál podría ser otro papel del mismo gasto: la mesa no enseña los demás tickets.
    const repetidos = new Map<number, Map<number, number>>();
    for (const t of ticketsPend) {
      if (!repetidos.has(t.viaticoId)) repetidos.set(t.viaticoId, repetidosDeFilas(t.viatico.tickets, t.viatico.montoAprobado ?? t.viatico.montoSolicitado));
    }
    const enOtros = await this.enOtrosViaticos(this.prisma, companyId, ticketsPend);
    for (const t of ticketsPend) {
      const urgencia = venceHoy(t.fechaLimiteFacturacion, hoy) ? 'ticket_hoy' : 'comprobacion';
      filas.push({
        clave: `ticket_pend:${t.id}`,
        fotoUrl: t.fotoUrl,
        archivos: [t.fotoUrl, ...(t.respaldos ?? []).map((r) => r.fotoUrl)],
        viaticoId: t.viaticoId,
        puedeRevisar: true,
        dudas: dudasDeNotas(notasConRepetido(t.notas, enOtros.get(t.id) ?? null)),
        urgencia,
        titulo: `Ticket por revisar · ${t.tipo.toLowerCase()}`,
        resumen: `${t.viatico.User?.nombre ?? 'Técnico'} · ${this.pesos(t.monto)}${enOtros.has(t.id) ? ' · ya está en otro viático: no suma hasta confirmar' : repetidos.get(t.viaticoId)?.has(t.id) ? ' · mismo importe que otro ticket: no suma hasta confirmar' : ''}`,
        accion: 'Aprobar o rechazar ticket',
        href: '/erp/gestion-viaticos?vista=tickets',
        entidadId: t.id,
        venceHoy: urgencia === 'ticket_hoy',
        monto: this.num(t.monto),
        createdAt: t.createdAt.toISOString(),
      });
    }

    // Viáticos entregados sin tickets / sin comprobar
    const aMedias = await pagadosSinCubrir(this.prisma, companyId);
    const sinComprobar = await this.prisma.viatico.findMany({
      where: {
        ...companyWhere(companyId),
        deletedAt: null,
        OR: [{ estatus: 'Aprobado', montoComprobado: null }, { id: { in: aMedias } }],
      },
      select: {
        id: true,
        motivo: true,
        montoAprobado: true,
        montoSolicitado: true,
        fechaSolicitud: true,
        User: { select: { nombre: true, avatarUrl: true } },
        tickets: { select: { id: true }, take: 1 },
      },
      take: 80,
      orderBy: { fechaSolicitud: 'asc' },
    });
    for (const v of sinComprobar) {
      filas.push({
        clave: `comp:${v.id}`,
        urgencia: 'comprobacion',
        titulo: v.tickets.length ? 'Viático con tickets aún sin cerrar' : 'Viático entregado sin tickets',
        resumen: `${v.User?.nombre ?? 'Persona'} · ${this.pesos(v.montoAprobado ?? v.montoSolicitado)} · ${v.motivo || 'sin motivo'}`,
        accion: 'Pedir tickets o marcar comprobado',
        href: `/erp/finance/viatics?id=${v.id}`,
        entidadId: v.id,
        monto: this.num(v.montoAprobado ?? v.montoSolicitado),
        createdAt: v.fechaSolicitud.toISOString(),
      });
    }

    // Solicitudes de viático pendientes (paso gestora o CEO)
    const viaticosPend = await this.prisma.viatico.findMany({
      where: { ...companyWhere(companyId), deletedAt: null, estatus: 'Pendiente' },
      select: {
        id: true,
        motivo: true,
        montoSolicitado: true,
        approvalStep: true,
        approvalTrail: true,
        estatus: true,
        fechaSolicitud: true,
        usuarioId: true,
        origen: true,
        asignadoPorId: true,
        destino: true,
        proyectoId: true,
        actividadId: true,
        asignadoPor: { select: { roleKey: true } },
        User: { select: { nombre: true, avatarUrl: true, roleKey: true } },
      },
      take: 80,
      orderBy: { fechaSolicitud: 'asc' },
    });
    const memoria: MemoriaDeFirmas = new Map();
    for (const v of viaticosPend) {
      // La misma regla que decide (`autorizan-viaticos.ts`): el botón sale solo a quien le toca.
      const { chain, personas } = await firmasDeViatico(this.prisma, this.reglasAprobacion, v, companyId, memoria);
      const paso = chain[pasoVigente(chain, v.approvalStep)];
      const monto = montoQueVa(this.num(v.montoSolicitado), v.approvalTrail);
      filas.push({
        clave: `via:${v.id}`,
        puedeRevisar: firmaPosible(chain, v, actor, personas).aprobar,
        urgencia: 'viatico',
        titulo: paso ? `Viático por autorizar (${paso.label})` : 'Viático por autorizar',
        resumen: `${v.User?.nombre ?? 'Persona'} · ${this.pesos(monto)} · ${v.motivo || 'sin motivo'}`,
        accion: paso && !paso.isFinal ? 'Autorizar y mandar al siguiente paso' : 'Autorizar o rechazar',
        href: `/erp/finance/viatics?id=${v.id}`,
        entidadId: v.id,
        monto,
        createdAt: v.fechaSolicitud.toISOString(),
      });
    }

    // Solicitudes de vehículo pendientes
    const vehPend = await this.prisma.vehicleControl.findMany({
      where: { ...companyWhere(companyId), estatusAprobacion: 'Pendiente' },
      select: {
        id: true,
        motivoUso: true,
        fechaSolicitud: true,
        nombreVehiculo: true,
        solicitante: { select: { nombre: true, avatarUrl: true } },
      },
      take: 60,
      orderBy: { fechaSolicitud: 'asc' },
    });
    for (const v of vehPend) {
      filas.push({
        clave: `veh:${v.id}`,
        urgencia: 'vehiculo',
        titulo: 'Solicitud de vehículo',
        resumen: `${v.solicitante?.nombre ?? 'Persona'} · ${v.nombreVehiculo || 'sin unidad'} · ${v.motivoUso || 'sin motivo'}`,
        accion: 'Asignar vehículo y mandar a autorizar',
        href: `/erp/vehiculos?solicitud=${v.id}`,
        entidadId: v.id,
        createdAt: v.fechaSolicitud.toISOString(),
      });
    }

    // Multas pendientes de aprobación
    const multas = await this.prisma.fine.findMany({
      where: { ...companyWhere(companyId), estatusAprobacion: 'Pendiente' },
      select: {
        id: true,
        razon: true,
        monto: true,
        fechaCreacion: true,
        usuario: { select: { nombre: true, avatarUrl: true } },
      },
      take: 40,
      orderBy: { fechaCreacion: 'asc' },
    });
    for (const m of multas) {
      filas.push({
        clave: `multa:${m.id}`,
        urgencia: 'multa',
        titulo: 'Multa por revisar',
        resumen: `${m.usuario?.nombre ?? 'Persona'} · ${this.pesos(m.monto)} · ${m.razon}`,
        accion: 'Revisar multa',
        href: '/erp/hr/fines',
        entidadId: m.id,
        monto: this.num(m.monto),
        createdAt: m.fechaCreacion.toISOString(),
      });
    }

    // Mantenimientos vencidos (próximo servicio por km/fecha ya pasado — usa planes + último servicio)
    const planes = await this.prisma.vehiculoServicioPlan.findMany({
      where: { ...companyWhere(companyId), activo: true },
      select: { id: true, vehicleId: true, concepto: true, cadaKm: true, cadaMeses: true },
      take: 200,
    });
    if (planes.length) {
      const vehicleIds = [...new Set(planes.map((p) => p.vehicleId))];
      const vehiculos = await this.prisma.vehicleAsset.findMany({
        where: { id: { in: vehicleIds }, ...companyWhere(companyId), activo: true },
        select: { id: true, nombre: true, placas: true },
      });
      const porVehiculo = new Map(vehiculos.map((v) => [v.id, v]));
      const servicios = await this.prisma.vehiculoServicio.findMany({
        where: { vehicleId: { in: vehicleIds }, ...companyWhere(companyId) },
        select: { vehicleId: true, fecha: true, odometro: true, planIds: true },
        orderBy: { fecha: 'desc' },
        take: 500,
      });
      const ahora = new Date();
      for (const plan of planes) {
        const veh = porVehiculo.get(plan.vehicleId);
        if (!veh) continue;
        const hechos = servicios.filter((s) => s.vehicleId === plan.vehicleId && s.planIds?.includes(plan.id));
        const ultimo = hechos[0];
        let vencido = false;
        if (plan.cadaMeses && ultimo) {
          const limite = new Date(ultimo.fecha);
          limite.setMonth(limite.getMonth() + plan.cadaMeses);
          if (limite < ahora) vencido = true;
        } else if (plan.cadaMeses && !ultimo) {
          vencido = true;
        }
        if (vencido) {
          filas.push({
            clave: `mant:${plan.id}`,
            urgencia: 'mantenimiento',
            titulo: `Mantenimiento vencido · ${plan.concepto}`,
            resumen: `${veh.nombre}${veh.placas ? ` (${veh.placas})` : ''}`,
            accion: 'Registrar servicio',
            href: `/erp/vehiculos/${veh.id}`,
            entidadId: plan.id,
            createdAt: ultimo?.fecha?.toISOString?.() ?? null,
          });
        }
      }
    }

    // Vehículos sin responsable
    const sinResp = await this.prisma.vehicleAsset.findMany({
      where: { ...companyWhere(companyId), activo: true, assignedToId: null, estatus: { not: 'Baja' } },
      select: { id: true, nombre: true, placas: true, updatedAt: true },
      take: 40,
    });
    for (const v of sinResp) {
      filas.push({
        clave: `sinresp:${v.id}`,
        urgencia: 'sin_responsable',
        titulo: 'Vehículo sin responsable',
        resumen: `${v.nombre}${v.placas ? ` (${v.placas})` : ''}`,
        accion: 'Asignar responsable',
        href: `/erp/vehiculos/${v.id}`,
        entidadId: v.id,
        createdAt: v.updatedAt.toISOString(),
      });
    }

    const ordenadas = ordenarBandeja(filas);
    const conteo = ordenadas.reduce(
      (acc, f) => {
        acc[f.urgencia] = (acc[f.urgencia] ?? 0) + 1;
        acc.total += 1;
        return acc;
      },
      { total: 0 } as Record<string, number>,
    );

    return { hoy, items: ordenadas, conteo, iaTicketsDisponible: this.lectura.disponible(),
      avisoLimite: 'Esta vista muestra hasta 100 tickets por revisar, 100 por facturar hoy, 80 viáticos por comprobar, 80 solicitudes de viáticos, 60 de vehículos, 40 multas y 40 vehículos sin responsable. Consulta el módulo correspondiente para ver el resto.' };
  }

  async crearTicket(
    sesion: Sesion,
    companyIdRaw: number | null,
    body: {
      viaticoId: number;
      tipo?: string;
      monto: number;
      fechaHora?: string;
      estacionComercio?: string;
      rfcEmisor?: string;
      puedeFacturar?: boolean | string;
      fechaLimiteFacturacion?: string;
      actividadId?: number;
      notas?: string;
    },
    fotoUrl: string,
    /** Los bytes de la foto, para que la IA la lea al subirla (cuesta ~US$0.0002 por ticket). */
    foto?: Buffer,
  ) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    if (!fotoUrl) throw new BadRequestException('Sube la foto del ticket.');
    for (const campo of ['tipo', 'fechaHora', 'estacionComercio', 'rfcEmisor', 'fechaLimiteFacturacion', 'notas'] as const) {
      if (body[campo] != null && typeof body[campo] !== 'string') throw new BadRequestException(`El campo ${campo} debe ser texto.`);
    }
    if (body.puedeFacturar != null && ![true, false, 'true', 'false', '0', '1'].includes(body.puedeFacturar)) {
      throw new BadRequestException('Indica si el ticket se puede facturar.');
    }
    const viaticoId = Number(body.viaticoId);
    if (!Number.isSafeInteger(viaticoId) || viaticoId <= 0) {
      throw new BadRequestException('Indica el viático al que pertenece el ticket.');
    }
    const viatico = await this.prisma.viatico.findFirst({
      where: { id: viaticoId, deletedAt: null, ...companyWhere(companyId) },
      select: {
        id: true, usuarioId: true, actividadId: true, estatus: true, motivo: true,
        categoria: true, foraneo: true, fechaSolicitud: true, montoSolicitado: true, montoAprobado: true,
      },
    });
    if (!viatico) throw new NotFoundException('No encontramos ese viático.');
    const gestora = esGestora(actor.roleKey, actor.isSuperAdmin);
    if (!gestora && viatico.usuarioId !== actor.id) {
      throw new ForbiddenException('Solo puedes subir tickets de tus propios viáticos.');
    }
    if (!['Aprobado', 'Pagado'].includes(viatico.estatus)) {
      throw new BadRequestException(
        `Este viático está en «${viatico.estatus}»: espera a que te entreguen el dinero para comprobarlo.`,
      );
    }
    // La IA lee la foto al subirla (una sola vez: la vista previa y el guardado comparten la lectura en memoria).
    // Si no está disponible o falla, se sigue con lo capturado.
    let leido: TicketLeido | null = null;
    if (foto?.length && this.lectura.disponible()) {
      try {
        leido = await this.lectura.leerTicket(companyId, foto);
        if (leido?.fecha) leido = { ...leido, fecha: corregirDiaMes(leido.fecha, viatico.fechaSolicitud) };
      } catch (e) {
        this.logger.warn(`Lectura del ticket del viático ${viaticoId} falló: ${(e as Error).message}`);
      }
    }
    const montoCapturado = body.monto != null && String(body.monto).trim() !== '';
    const monto = montoCapturado ? Number(body.monto) : leido?.esTicket ? (leido.importe ?? NaN) : NaN;
    if (!montoCapturado && !Number.isFinite(monto)) {
      throw new BadRequestException({
        message: leido && !leido.esTicket
          ? 'Esa foto no parece un ticket. Si sí lo es, escribe el total.'
          : 'No pude leer el total del ticket. Escríbelo tú.',
        code: 'TICKET_SIN_TOTAL',
      });
    }
    if (!Number.isFinite(monto) || monto <= 0 || monto > 99999999.99 || Math.abs(monto * 100 - Math.round(monto * 100)) > 0.00001) {
      throw new BadRequestException('Indica un monto mayor a cero, con un máximo de dos decimales.');
    }
    const tipo = normalizarTipo(body.tipo || leido?.tipo);
    const fechaHora = body.fechaHora
      ? new Date(body.fechaHora)
      : instanteDelTicket(leido?.fecha ?? null, leido?.hora ?? null) ?? new Date();
    if (Number.isNaN(fechaHora.getTime())) throw new BadRequestException('Fecha u hora del ticket inválida.');
    const puedeFacturar =
      body.puedeFacturar === false || body.puedeFacturar === 'false' || body.puedeFacturar === '0'
        ? false
        : true;
    let fechaLimite: Date | null = null;
    if (body.fechaLimiteFacturacion) {
      const dia = body.fechaLimiteFacturacion;
      const d = new Date(`${dia}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dia) {
        throw new BadRequestException('Fecha límite de facturación inválida.');
      }
      fechaLimite = puedeFacturar ? d : null;
    } else {
      fechaLimite = plazoFacturacionPorOmision(tipo, fechaHora, puedeFacturar);
    }
    let actividadId =
      body.actividadId != null && body.actividadId !== ('' as unknown)
        ? Number(body.actividadId)
        : viatico.actividadId;
    if (actividadId != null && (!Number.isSafeInteger(actividadId) || actividadId <= 0)) {
      throw new BadRequestException('Indica una actividad válida.');
    }
    await assertRefsBelongToCompany(companyId, [{ modelo: this.prisma.activity, ids: [actividadId], etiqueta: 'Actividad' }]);
    if (actividadId != null && actividadId !== viatico.actividadId) {
      throw new BadRequestException('El ticket debe corresponder a la misma actividad del viático. Vincula primero el viático a la actividad.');
    }

    // El match contra lo pedido: fecha, categoría, foráneo, repetidos y lo que la lectura no confirmó.
    const archivoHash = foto?.length ? createHash('sha256').update(foto).digest('hex') : null;
    const entregado = viatico.montoAprobado ?? viatico.montoSolicitado;
    const fechaTicket = leido?.fecha ?? (body.fechaHora ? diaMexico(fechaHora) : null);
    // Con el viático bloqueado: dos envíos a la vez (doble toque, la cola sin señal) se ven uno al otro.
    const { ticket, otros, dudas, principal, yaEstaba } = await this.prisma.$transaction(async (tx) => {
      await this.bloquearViatico(tx, viaticoId, companyId);
      const otros = await tx.viaticoTicket.findMany({
        where: { viaticoId, ...companyWhere(companyId) },
        select: CAMPOS_PAPEL,
        orderBy: { id: 'asc' },
      });
      // La misma foto otra vez (la señal se cortó y la app la reenvió): se contesta con el ticket que ya está.
      const igual = archivoHash ? otros.find((o) => o.archivoHash === archivoHash && !['RECHAZADO', 'RETIRADO'].includes(o.estado)) : undefined;
      if (igual) {
        const guardado = await tx.viaticoTicket.findFirst({ where: { id: igual.id, companyId } });
        if (guardado) return { ticket: guardado, otros, dudas: ['Esta foto ya estaba subida: no se sumó otra vez.'], principal: null, yaEstaba: true };
      }
      const nuevo: Papel = {
        id: Number.MAX_SAFE_INTEGER, estado: 'PENDIENTE', monto, dia: leido?.dudosos?.includes('fecha') ? null : fechaTicket, hora: leido?.hora ?? null,
        folio: leido?.folio, folioDudoso: leido?.dudosos?.includes('folio'), comercio: leido?.comercio ?? body.estacionComercio, rfc: leido?.rfc ?? body.rfcEmisor,
        documento: leido?.documento ?? null, hash: archivoHash,
      };
      const pareja = parejaDe(nuevo, otros.map(papelDe), entregado);
      const principal = pareja?.relacion === 'mismo' ? otros.find((o) => o.id === pareja.ticketId) ?? null : null;
      const mismoImporte = this.num(otros.find((o) => o.id === pareja?.ticketId)?.monto) === monto;
      const dudas = dudasDelTicket({
        leido,
        monto,
        montoCapturado,
        tipo,
        tipoLeido: leido?.tipo ? normalizarTipo(leido.tipo) : null,
        fechaTicket,
        viatico: { categoria: viatico.categoria, foraneo: viatico.foraneo, fechaSolicitud: viatico.fechaSolicitud ?? new Date() },
        // El mismo importe lo decide `parejaDe`; aquí queda el folio repetido con otro importe.
        otros: pareja ? [] : otros.filter((o) => Math.round(this.num(o.monto) * 100) !== Math.round(monto * 100)),
      });
      if (pareja?.relacion === 'posible') {
        dudas.push(mismoImporte
          ? `Mismo importe que otro ticket (${pesos(monto)}): revisa si es el mismo gasto.`
          : 'Tiene el mismo número que otro ticket de este viático: revisa si es el mismo.');
      }
      if (!principal) {
        const enOtro = (await this.enOtrosViaticos(tx, companyId, [{
          id: nuevo.id, viaticoId, estado: 'PENDIENTE', monto, fechaHora, createdAt: new Date(), horaTicket: nuevo.hora, folioTicket: nuevo.folio,
          estacionComercio: nuevo.comercio, rfcEmisor: nuevo.rfc, documento: nuevo.documento, archivoHash, notas: dudaDeLectura(leido?.dudosos),
        }])).get(nuevo.id);
        if (enOtro) dudas.unshift(enOtro);
      }

      const ticket = await tx.viaticoTicket.create({
        data: {
          companyId,
          viaticoId,
          actividadId: actividadId ?? null,
          usuarioId: viatico.usuarioId,
          tipo,
          monto,
          fechaHora,
          estacionComercio: body.estacionComercio?.trim().slice(0, 160) || leido?.comercio?.slice(0, 160) || null,
          rfcEmisor: body.rfcEmisor?.trim().toUpperCase().slice(0, 13) || leido?.rfc || null,
          puedeFacturar,
          fechaLimiteFacturacion: fechaLimite,
          fotoUrl,
          estado: principal ? 'RESPALDO' : 'PENDIENTE',
          respaldoDeId: principal?.id ?? null,
          documento: leido?.documento ?? null,
          archivoHash,
          notas: notasConDudas(principal ? [] : dudas, body.notas),
          ...datosDelPapel(leido),
        },
      });
      return {
        ticket, otros, principal, yaEstaba: false,
        dudas: principal ? [mismoNumero(nuevo, papelDe(principal))
          ? `Es el mismo ticket (número ${enUnaLinea(leido?.folio, 40)}) que ya está en este viático por ${pesos(this.num(principal.monto))}: no se sumó otra vez.`
          : `Es otro papel del mismo gasto de ${pesos(monto)}: quedó como respaldo y no se sumó.`] : dudas,
      };
    });

    const todos = yaEstaba ? otros : [...otros, ticket];
    const repetidos = repetidosDeFilas(todos, entregado);
    const avance = avanceComprobacion(entregado, todos, repetidos);
    const lectura = leido
      ? { importe: leido.importe, fecha: leido.fecha, comercio: leido.comercio, concepto: leido.concepto, confianza: leido.confianza, esTicket: leido.esTicket }
      : null;
    // Un respaldo no agrega nada que revisar: su gasto ya se avisó.
    if (yaEstaba || principal) {
      return { ...ticket, monto: Number(ticket.monto), dudas, yaEstaba, lectura, avance };
    }
    const liz = await this.idsPorRol(companyId, ROLES.COORD_ADMIN);
    await this.avisar(liz, {
      type: 'VIATICO_TICKET_NUEVO',
      title: dudas.length ? 'Ticket de viático por revisar con cuidado' : 'Nuevo ticket de viático',
      message:
        `Hay un ticket de ${tipo.toLowerCase()} por ${pesos(monto)} esperando tu revisión.` +
        (dudas.length ? ` Ojo: ${dudas.join(' ')}` : '') +
        (avance.completo && !repetidos.has(ticket.id) ? ' Con este ya se comprobó todo el viático.' : ''),
      triggerUserId: actor.id,
      relatedEntityId: ticket.id,
      companyId,
      // Abre ese viático, con la foto y los botones; la mesa no dice de cuál es.
      relatedUrl: `/erp/finance/viatics?highlight=${viaticoId}`,
      priority: dudas.length || (fechaLimite && venceHoy(fechaLimite)) ? 'high' : 'normal',
    });

    return {
      ...ticket,
      monto: Number(ticket.monto),
      dudas,
      yaEstaba,
      lectura,
      avance,
    };
  }

  /**
   * Cómo va la comprobación de un viático: cuánto lleva, cuánto falta y sus tickets con las dudas que dejó la lectura.
   * Lo ve quien gastó y la gestora.
   */
  async comprobacion(sesion: Sesion, companyIdRaw: number | null, viaticoId: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    const viatico = await this.prisma.viatico.findFirst({
      where: { id: viaticoId, deletedAt: null, ...companyWhere(companyId) },
      select: { id: true, usuarioId: true, estatus: true, montoSolicitado: true, montoAprobado: true, montoComprobado: true, ticketEvidenciaUrl: true },
    });
    if (!viatico) throw new NotFoundException('No encontramos ese viático.');
    if (viatico.usuarioId !== actor.id && !esGestora(actor.roleKey, actor.isSuperAdmin)) {
      throw new ForbiddenException('Solo quien gastó y administración ven la comprobación de este viático.');
    }
    const guardados = await this.prisma.viaticoTicket.findMany({
      where: { viaticoId, ...companyWhere(companyId), estado: { not: 'RETIRADO' } },
      orderBy: { createdAt: 'asc' },
      select: { ...CAMPOS_PAPEL, tipo: true, fotoUrl: true, motivoRechazo: true, notas: true, facturaPdfUrl: true },
    });
    // Se busca al leer: también detiene los que se subieron antes de este cambio.
    const enOtros = await this.enOtrosViaticos(this.prisma, companyId, guardados.map((t) => ({ ...t, viaticoId })));
    const tickets = guardados.map((t) => (t.estado === 'PENDIENTE' ? { ...t, notas: notasConRepetido(t.notas, enOtros.get(t.id) ?? null) } : t));
    const entregado = viatico.montoAprobado ?? viatico.montoSolicitado;
    const papeles = tickets.map(papelDe);
    const porPreguntar = parejasPorPreguntar(papeles, entregado);
    const repetidos = repetidosSinConfirmar(papeles, entregado);
    /** La pregunta sale una vez, en el que no suma. Si quien gastó ya dijo que es otro gasto, sale en el más reciente. */
    const preguntaDe = (ticketId: number) => {
      const anterior = porPreguntar.get(ticketId);
      return repetidos.get(ticketId) || (anterior != null && !repetidos.has(anterior) ? anterior : null);
    };
    const dueno = viatico.usuarioId === actor.id;
    const revisa = this.revisa(actor, viatico.usuarioId);
    const puedeSubir = viatico.usuarioId === actor.id && ['Aprobado', 'Pagado'].includes(viatico.estatus);
    const avance = this.avanceDe(viatico, tickets, repetidos, dueno);
    const foto = avance.aprobado < avance.entregado && fotoSinRegistrar(viatico, tickets) ? viatico.ticketEvidenciaUrl : null;
    return {
      viaticoId,
      puedeSubir,
      /** La foto suelta de un viático de antes, sin importe. Quien revisa la abre y escribe su total (`registrar-foto`). */
      fotoDeAntes: foto,
      puedeRegistrarFoto: foto != null && revisa,
      iaDisponible: this.lectura.disponible(),
      /** Quien mira revisa los tickets de este viático (no es quien gastó). */
      puedeRevisar: revisa,
      avance,
      tickets: tickets.map(({ archivoHash: _hash, ...t }) => {
        const pendiente = t.estado === 'PENDIENTE';
        const otro = preguntaDe(t.id);
        return {
          ...t,
          monto: Number(t.monto),
          dudas: dudasDeNotas(t.notas),
          /** El ticket con el que podría ser el mismo gasto; null si no hay duda. */
          mismoGastoQue: otro,
          /** Con cuál se repite en otro viático, en palabras. Quien revisa contesta «mismo-gasto» (se rechaza) u «otro-gasto». */
          yaEstaEn: enOtros.get(t.id) ?? null,
          /** «Aprobar» y «Rechazar» aquí mismo, junto a su foto: antes solo estaban en la mesa (22-12-2026). */
          puedeAprobar: pendiente && revisa,
          puedeCorregir: pendiente && (dueno || revisa),
          puedeQuitar: dueno && (pendiente || t.estado === 'RESPALDO'),
          puedeJuntar: otro != null && (dueno || revisa) && (pendiente || tickets.find((x) => x.id === otro)?.estado === 'PENDIENTE'),
          puedeSeparar: t.estado === 'RESPALDO' && (dueno || revisa),
        };
      }),
    };
  }

  /** El avance con su desglose. Sin tickets aprobados, vale lo que se registró a mano en los viáticos de antes. */
  private avanceDe(
    viatico: { montoSolicitado: unknown; montoAprobado: unknown; montoComprobado: unknown },
    tickets: ReadonlyArray<{ id: number; estado: string; monto: unknown } & Partial<FilaPapel>>,
    repetidos: ReadonlyMap<number, number>,
    dueno: boolean,
  ) {
    const avance = avanceComprobacion(viatico.montoAprobado ?? viatico.montoSolicitado, tickets, repetidos, dueno);
    const l = resumenLiquidacion({ ...viatico, tickets });
    const aMano = avance.aprobado === 0 ? (l.comprobado ?? 0) : 0;
    if (!(aMano > 0)) return { ...avance, desglose: l.desglose };
    const comprobado = Math.round((avance.comprobado + aMano) * 100) / 100;
    return {
      ...avance,
      comprobado,
      aprobado: aMano,
      falta: l.faltaComprobar,
      excedente: Math.max(0, Math.round((comprobado - avance.entregado) * 100) / 100),
      completo: avance.entregado > 0 && l.faltaComprobar === 0,
      porcentaje: avance.entregado > 0 ? Math.min(100, Math.round((comprobado / avance.entregado) * 100)) : 0,
      mensaje: l.faltaComprobar > 0 ? `Faltan ${pesos(l.faltaComprobar)} por comprobar.` : l.comprobacion === 'COMPLETA' ? 'Ya está comprobado.' : 'Los tickets ya cubren lo entregado.',
      desglose: l.desglose,
    };
  }

  /**
   * El total que la IA lee en la foto suelta, para que quien revisa lo apruebe o lo corrija (Adam, 22-12-2026: «la ia debe
   * leer el ticket y ponerselo»). Solo propone: no guarda ni aprueba nada, y si no puede leerla dice que se escriba a mano.
   */
  async leerFoto(sesion: Sesion, companyIdRaw: number | null, viaticoId: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const v = await this.fotoPorRevisar(this.prisma, await this.actor(sesion, companyId), viaticoId, companyId);
    const aMano = (mensaje: string) => ({ importe: null, fecha: null, comercio: null, revisar: true, mensaje });
    if (!this.lectura.disponible()) return aMano('La lectura automática no está disponible. Escribe el total que se ve en la foto.');
    const foto = await this.archivoGuardado(v.ticketEvidenciaUrl!);
    if (!foto?.length) return aMano('No se pudo leer la foto. Escribe el total que se ve.');
    let leido: TicketLeido;
    try {
      leido = await this.lectura.leerTicket(companyId, foto);
    } catch (e) {
      this.logger.warn(`Lectura de la foto del viático ${viaticoId} falló: ${(e as Error).message}`);
      return aMano('No se pudo leer la foto. Escribe el total que se ve.');
    }
    if (!leido.esTicket) return aMano('La foto no parece un ticket de compra. Si lo es, escribe su total.');
    if (leido.importe == null) return aMano('No se alcanza a leer el total. Escríbelo tú.');
    const lectura = { leido, hash: createHash('sha256').update(foto).digest('hex') };
    const repetido = await this.repetidoAlAprobar(this.prisma, companyId, this.filaDeLaFoto(this.ticketDeLaFoto(v, companyId, leido.importe, lectura)));
    if (repetido.mensaje) {
      return { importe: leido.importe, fecha: leido.fecha, comercio: leido.comercio, revisar: true, mensaje: `Ojo antes de aprobar. ${repetido.mensaje}` };
    }
    const sinSeguridad = dudaDeLectura(leido.dudosos);
    return {
      importe: leido.importe,
      fecha: leido.fecha ? corregirDiaMes(leido.fecha, v.fechaSolicitud) : null,
      comercio: leido.comercio,
      revisar: leido.motivoRevision != null || sinSeguridad != null,
      mensaje: [leido.motivoRevision
        ? `La IA leyó este total, pero hay que revisarlo. ${leido.motivoRevision}`
        : 'La IA leyó este total. Compáralo con la foto y corrígelo si está mal.', sinSeguridad].filter(Boolean).join(' '),
    };
  }

  /**
   * Los viáticos de antes traen una sola foto sin importe, así que nadie podía cerrarlos (22-12-2026). Quien revisa la abre,
   * escribe su total y queda como un ticket aprobado, con los mismos avisos y la misma pregunta si el importe se repite. Si la
   * rechaza, queda como ticket rechazado con su motivo (sin importe) y a quien gastó le toca subir otro.
   */
  async registrarFoto(sesion: Sesion, companyIdRaw: number | null, viaticoId: number, body: { accion?: string; monto?: unknown; motivo?: string; distinto?: boolean }) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    const rechaza = body?.accion === 'rechazar';
    const motivo = String(body?.motivo ?? '').trim();
    if (rechaza && motivo.length < 3) throw new BadRequestException('Escribe el motivo del rechazo (mínimo 3 caracteres).');
    const monto = rechaza ? 0 : body?.monto == null || body.monto === '' ? NaN : Number(body.monto);
    if (!rechaza && (!Number.isFinite(monto) || monto <= 0 || monto > 99999999.99 || Math.abs(monto * 100 - Math.round(monto * 100)) > 0.00001)) {
      throw new BadRequestException('Indica un monto mayor a cero, con un máximo de dos decimales.');
    }
    // Lo que la IA leyó al abrir la foto se guarda con el ticket: con su número se reconoce si se repite.
    const antes = await this.fotoPorRevisar(this.prisma, actor, viaticoId, companyId);
    const foto = rechaza ? null : await this.archivoGuardado(antes.ticketEvidenciaUrl!);
    const leido = foto ? await this.lecturaDeLaFoto(companyId, foto) : null;
    const lectura = foto && leido ? { leido, hash: createHash('sha256').update(foto).digest('hex') } : null;
    const ticket = await this.prisma.$transaction(async (tx) => {
      await this.bloquearViatico(tx, viaticoId, companyId);
      const v = await this.fotoPorRevisar(tx, actor, viaticoId, companyId);
      const data = this.ticketDeLaFoto(v, companyId, monto, v.ticketEvidenciaUrl === antes.ticketEvidenciaUrl ? lectura : null);
      // Antes de guardarla: si hay que preguntar, la foto se queda como estaba y se puede contestar ahí mismo.
      if (!rechaza) this.exigirQueNoSeRepita(await this.repetidoAlAprobar(tx, companyId, this.filaDeLaFoto(data)), body.distinto === true);
      return tx.viaticoTicket.create({ data });
    });
    await this.revisarTicket(sesion, companyIdRaw, ticket.id, rechaza ? { accion: 'rechazar', motivo } : { accion: 'aprobar', distinto: body.distinto === true });
    return this.comprobacion(sesion, companyIdRaw, viaticoId);
  }

  /**
   * Solicitado contra aprobado, comprobado y lo que falta comprobar o devolver, por persona y por mes (Adam, 18-12-2026).
   * Lo ven la gestora, dirección y la contadora. `usuarioId` filtra a una persona.
   */
  async reporte(
    sesion: Sesion,
    companyIdRaw: number | null,
    q: { desde?: string; hasta?: string; mes?: string; usuarioId?: string },
  ) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    if (!esGestora(actor.roleKey, actor.isSuperAdmin) && !esContadora(actor)) {
      throw new ForbiddenException('Solo la gestora de viáticos, dirección o la contadora ven el reporte.');
    }
    let rango: ReturnType<typeof rangoReporte>;
    try {
      rango = rangoReporte(q);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const usuarioId = Number(q.usuarioId);
    const filas = await this.prisma.viatico.findMany({
      where: {
        deletedAt: null,
        ...companyWhere(companyId),
        fechaSolicitud: { gte: rango.inicio, lt: rango.fin },
        ...(Number.isInteger(usuarioId) && usuarioId > 0 ? { usuarioId } : {}),
      },
      select: {
        id: true, usuarioId: true, estatus: true, fechaSolicitud: true,
        montoSolicitado: true, montoAprobado: true, montoComprobado: true,
        User: { select: { nombre: true } },
        tickets: { select: CAMPOS_PAPEL },
      },
      take: 5000,
    });
    return armarReporte(
      filas.map((f) => ({ ...f, nombre: f.User?.nombre ?? null })),
      rango.desde,
      rango.hasta,
    );
  }

  async misTickets(sesion: Sesion, companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    return this.prisma.viaticoTicket.findMany({
      where: { usuarioId: actor.id, ...companyWhere(companyId) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async porFacturar(sesion: Sesion, companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    if (!esContadora(actor) && !esGestora(actor.roleKey, actor.isSuperAdmin)) {
      throw new ForbiddenException('Solo la contadora o la gestora ven la lista por facturar.');
    }
    const hoy = diaMexico(new Date());
    const items = await this.prisma.viaticoTicket.findMany({
      where: {
        ...companyWhere(companyId),
        estado: 'APROBADO',
        puedeFacturar: true,
      },
      include: {
        viatico: {
          select: {
            id: true,
            motivo: true,
            User: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
          },
        },
        respaldos: { where: { estado: 'RESPALDO' }, select: { id: true, fotoUrl: true } },
      },
      orderBy: [{ fechaLimiteFacturacion: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    });
    return {
      hoy,
      puedeFacturarTickets: esContadora(actor),
      items: items.map((t) => ({
        ...t,
        monto: this.num(t.monto),
        archivos: [t.fotoUrl, ...(t.respaldos ?? []).map((r) => r.fotoUrl)],
        venceHoy: venceHoy(t.fechaLimiteFacturacion, hoy),
      })),
    };
  }

  async revisarTicket(
    sesion: Sesion,
    companyIdRaw: number | null,
    id: number,
    /** `distinto`: quien revisa ya vio que no es el mismo gasto que otro ticket aprobado por el mismo importe. */
    body: { accion: 'aprobar' | 'rechazar'; motivo?: string; distinto?: boolean },
  ) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    if (!esGestora(actor.roleKey, actor.isSuperAdmin)) {
      throw new ForbiddenException('Solo la gestora de viáticos puede aprobar o rechazar tickets.');
    }
    if (!['aprobar', 'rechazar'].includes(body.accion)) throw new BadRequestException('Elige aprobar o rechazar.');
    const ticket = await this.prisma.viaticoTicket.findFirst({
      where: { id, ...companyWhere(companyId) },
      include: { viatico: { select: { id: true, usuarioId: true, motivo: true, ticketEvidenciaUrl: true, montoComprobado: true } } },
    });
    if (!ticket) throw new NotFoundException('No encontramos ese ticket.');
    // Nadie aprueba los comprobantes de su propio viático (auditoría 19-12); los de la gestora los revisa dirección.
    if (body.accion === 'aprobar' && Number(ticket.viatico?.usuarioId) === Number(actor.id) && actor.roleKey === 'coord_admin') {
      throw new ForbiddenException('No puedes aprobar los comprobantes de tu propio viático: los revisa dirección.');
    }
    const destino = body.accion === 'aprobar' ? 'APROBADO' : 'RECHAZADO';
    if (ticket.estado === destino) return ticket;
    if (ticket.estado !== 'PENDIENTE') {
      throw new BadRequestException(`Este ticket ya está en «${ticket.estado}».`);
    }
    if (body.accion === 'rechazar') {
      const motivo = String(body.motivo || '').trim();
      if (motivo.length < 3) throw new BadRequestException('Escribe el motivo del rechazo (mínimo 3 caracteres).');
      const resultado = await this.cambiarEstado(id, ticket.viaticoId, companyId, actor.id, 'PENDIENTE', 'RECHAZADO', {
          estado: 'RECHAZADO',
          motivoRechazo: motivo.slice(0, 400),
          revisadoPorId: actor.id,
          revisadoAt: new Date(),
      });
      const updated = resultado.ticket;
      if (!resultado.cambio) return updated;
      await this.avisar([ticket.viatico.usuarioId], {
        type: 'VIATICO_TICKET_RECHAZADO',
        title: 'Ticket de viático rechazado',
        message: `Tu ticket fue rechazado: ${motivo.slice(0, 120)}`,
        triggerUserId: actor.id,
        relatedEntityId: ticket.id,
        companyId,
        // El aviso abre ESE viático resaltado (web `?highlight=`, Android e iOS lo leen igual), no la lista.
        relatedUrl: `/erp/finance/viatics?highlight=${ticket.viaticoId}`,
      });
      return updated;
    }

    // Aparte y antes: si luego hay que preguntar «¿es el mismo gasto?», la foto de antes ya tiene que estar entre los tickets.
    if (ticket.viatico.ticketEvidenciaUrl && ticket.viatico.montoComprobado != null) {
      await this.prisma.$transaction(async (tx) => {
        await this.bloquearViatico(tx, ticket.viaticoId, companyId);
        await this.conservarLoDeAntes(tx, ticket.viaticoId, companyId);
      });
    }
    const resultado = await this.cambiarEstado(id, ticket.viaticoId, companyId, actor.id, 'PENDIENTE', 'APROBADO', {
      estado: 'APROBADO', revisadoPorId: actor.id, revisadoAt: new Date(), motivoRechazo: null,
    }, async (tx) => {
      // Dos tickets por el mismo importe no se aprueban los dos sin que alguien diga que son dos gastos.
      // Tampoco el que ya está en otro viático.
      const repetido = await this.repetidoAlAprobar(tx, companyId, ticket);
      this.exigirQueNoSeRepita(repetido, body.distinto === true);
      for (const reciente of new Set([...repetido.parejas, ...(repetido.enOtro ? [id] : [])])) {
        await tx.viaticoTicket.update({ where: { id: reciente, companyId }, data: { gastoDistinto: true } });
      }
    });
    if (!resultado.cambio) return resultado.ticket;
    const updated = await this.ligarSuFactura(companyId, resultado.ticket).catch((e) => {
      this.logger.warn(`No se buscó la factura del ticket ${id}: ${(e as Error).message}`);
      return resultado.ticket;
    });
    const yaFacturado = updated.estado === 'FACTURADO';
    if (ticket.puedeFacturar && !yaFacturado) {
      const contadoras = await this.idsContadora(companyId);
      await this.avisar(contadoras, {
        type: 'VIATICO_TICKET_POR_FACTURAR',
        title: 'Ticket por facturar',
        message: `Hay un ticket de $${this.num(ticket.monto).toFixed(2)} listo para facturar${venceHoy(ticket.fechaLimiteFacturacion) ? ' (vence hoy)' : ''}.`,
        triggerUserId: actor.id,
        relatedEntityId: ticket.id,
        companyId,
        relatedUrl: '/erp/gestion-viaticos?vista=por-facturar',
        priority: venceHoy(ticket.fechaLimiteFacturacion) ? 'high' : 'normal',
      });
    }
    await this.avisar([ticket.viatico.usuarioId], {
      type: 'VIATICO_TICKET_APROBADO',
      title: 'Ticket de viático aprobado',
      message: ticket.puedeFacturar && !yaFacturado ? 'Tu ticket fue aprobado y pasó a la contadora.' : 'Tu ticket fue aprobado como comprobante del gasto.',
      triggerUserId: actor.id,
      relatedEntityId: ticket.id,
      companyId,
      // El aviso abre ESE viático resaltado (web `?highlight=`, Android e iOS lo leen igual), no la lista.
      relatedUrl: `/erp/finance/viatics?highlight=${ticket.viaticoId}`,
    });
    return updated;
  }

  /**
   * La factura del SAT que llegó antes de aprobar el ticket quedó como deuda con el proveedor. Al aprobarlo se ligan: el
   * gasto ya se pagó con el viático. Solo si hay una, sin pagar ni contabilizar; con dos parecidas lo decide la contadora.
   */
  private async ligarSuFactura(companyId: number, ticket: Prisma.ViaticoTicketGetPayload<object>) {
    if (ticket.invoiceId || !ticket.fechaHora) return ticket;
    const rfc = ticket.rfcEmisor?.trim().toUpperCase() || null;
    const monto = this.num(ticket.monto);
    const DIA = 86_400_000;
    const sinPagar = {
      companyId, origenSat: true, type: 'ACCOUNTS_PAYABLE' as const, status: 'SENT' as const, isCancelled: false, deletedAt: null, paidAmount: 0,
      payments: { none: {} }, vinculos: { none: {} },
      OR: [{ polizaPropuesta: null }, { polizaPropuesta: { estado: { not: 'ACEPTADA' } } }],
    };
    const facturas = await this.prisma.invoice.findMany({
      where: {
        ...sinPagar,
        ...(rfc ? { emisorRfc: rfc } : {}),
        issueDate: { gte: new Date(ticket.fechaHora.getTime() - 8 * DIA), lte: new Date(ticket.fechaHora.getTime() + 8 * DIA) },
      },
      select: { id: true, totalAmount: true, issueDate: true, notes: true },
    });
    const suyas = facturas.filter((f) => {
      const total = this.num(f.totalAmount);
      const mismoImporte = rfc ? coincideImporte(monto, total) : Math.round(monto * 100) === Math.round(total * 100);
      return mismoImporte && dentroDeDias(diaMexico(ticket.fechaHora), f.issueDate.toISOString(), 7);
    });
    if (suyas.length !== 1) return ticket;
    const [factura] = suyas;
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.invoice.updateMany({
        where: { id: factura.id, ...sinPagar },
        data: { status: 'PAID', paidAmount: factura.totalAmount, notes: `${factura.notes ?? ''} · Pagado con el ticket de viático #${ticket.id}`.slice(0, 500) },
      });
      if (!count) return ticket;
      await tx.polizaPropuesta.updateMany({ where: { invoiceId: factura.id, estado: { in: ['PENDIENTE', 'CORREGIDA'] } }, data: { estado: 'DESCARTADA' } });
      return tx.viaticoTicket.update({
        where: { id: ticket.id, companyId },
        data: { invoiceId: factura.id, estado: 'FACTURADO', facturadoAt: new Date() },
      });
    });
  }

  /** Un ticket con su viático, para quien gastó o quien lo revisa. Todo lo demás es «no lo encontramos» o 403. */
  private async ticketPropioOPorRevisar(sesion: Sesion, companyIdRaw: number | null, id: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    const ticket = await this.prisma.viaticoTicket.findFirst({
      where: { id, ...companyWhere(companyId) },
      include: { viatico: { select: { id: true, usuarioId: true, deletedAt: true } } },
    });
    if (!ticket || ticket.viatico?.deletedAt) throw new NotFoundException('No encontramos ese ticket.');
    const dueno = Number(ticket.viatico.usuarioId) === Number(actor.id);
    const revisa = this.revisa(actor, Number(ticket.viatico.usuarioId));
    if (!dueno && !revisa) throw new ForbiddenException('Solo quien gastó y administración cambian los tickets de este viático.');
    return { companyId, actor, ticket, dueno, revisa };
  }

  /** Cambia un ticket con el viático bloqueado y contesta cómo quedó la comprobación. */
  private async cambiarTicket(
    sesion: Sesion, companyId: number, ticket: { id: number; viaticoId: number },
    cambio: (tx: Prisma.TransactionClient, actual: Prisma.ViaticoTicketGetPayload<object>) => Promise<void>,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.bloquearViatico(tx, ticket.viaticoId, companyId);
      const actual = await tx.viaticoTicket.findFirst({ where: { id: ticket.id, companyId } });
      if (!actual) throw new NotFoundException('No encontramos ese ticket.');
      await cambio(tx, actual);
    });
    return this.comprobacion(sesion, companyId, ticket.viaticoId);
  }

  private exigirSinRevisar(estado: string) {
    if (estado === 'PENDIENTE') return;
    throw new BadRequestException(
      estado === 'RESPALDO'
        ? 'Este papel es respaldo de otro ticket: cambia el ticket que sí suma.'
        : 'Este ticket ya lo revisó administración y no se puede cambiar.',
    );
  }

  /** Corregir el importe de un ticket que nadie ha revisado. Queda dicho en el ticket de cuánto a cuánto cambió. */
  async corregirTicket(sesion: Sesion, companyIdRaw: number | null, id: number, body: { monto?: unknown }) {
    const { companyId, ticket } = await this.ticketPropioOPorRevisar(sesion, companyIdRaw, id);
    const monto = body?.monto == null || body.monto === '' ? NaN : Number(body.monto);
    if (!Number.isFinite(monto) || monto <= 0 || monto > 99999999.99 || Math.abs(monto * 100 - Math.round(monto * 100)) > 0.00001) {
      throw new BadRequestException('Indica un monto mayor a cero, con un máximo de dos decimales.');
    }
    return this.cambiarTicket(sesion, companyId, ticket, async (tx, actual) => {
      this.exigirSinRevisar(actual.estado);
      if (this.num(actual.monto) === monto) return;
      const previas = dudasDeNotas(actual.notas);
      const nota = previas.length ? (actual.notas ?? '').split(' · ').slice(1).join(' · ') : actual.notas;
      await tx.viaticoTicket.update({
        where: { id, companyId },
        data: { monto, notas: notasConDudas([corregido(this.num(actual.monto), monto), ...previas], nota) },
      });
    });
  }

  /** Quien gastó quita un ticket que subió de más. No se borra: queda retirado y deja de sumar. */
  async quitarTicket(sesion: Sesion, companyIdRaw: number | null, id: number) {
    const { companyId, ticket, dueno } = await this.ticketPropioOPorRevisar(sesion, companyIdRaw, id);
    if (!dueno) throw new ForbiddenException('Solo quien subió el ticket lo quita. Tú puedes rechazarlo.');
    return this.cambiarTicket(sesion, companyId, ticket, async (tx, actual) => {
      if (actual.estado === 'RETIRADO') return;
      if (actual.estado !== 'RESPALDO') this.exigirSinRevisar(actual.estado);
      await tx.viaticoTicket.update({ where: { id, companyId }, data: { estado: 'RETIRADO', respaldoDeId: null } });
      await this.soltarRespaldos(tx, id, companyId);
      await this.soltarRepetidos(tx, companyId);
    });
  }

  /**
   * «Es el mismo gasto»: los dos papeles se conservan y solo uno suma. Lo ya aprobado se queda como el que suma. Sin
   * `otroId` (la mesa, que no enseña el otro ticket) es el que la API preguntó. Si el otro está en otro viático, este papel
   * sobra: quien revisa lo rechaza con el motivo ya escrito y quien lo subió lo quita.
   */
  async mismoGasto(sesion: Sesion, companyIdRaw: number | null, id: number, body: { otroId?: unknown }) {
    const { companyId, ticket, dueno } = await this.ticketPropioOPorRevisar(sesion, companyIdRaw, id);
    let otroId = Number(body?.otroId);
    if (body?.otroId == null) {
      const { papeles, entregado } = await this.papelesDe(ticket.viaticoId, companyId);
      const enOtro = (await this.enOtrosViaticos(this.prisma, companyId, [ticket])).get(id);
      const parejas = [...parejasPorPreguntar(papeles, entregado)];
      const pareja = parejas.find(([a, b]) => a === id || b === id);
      // Primero, el que sí suma: con uno ya aprobado, los demás se juntan con ese.
      const suma = repetidosSinConfirmar(papeles, entregado).get(id);
      if (suma) otroId = suma;
      else if (pareja) otroId = pareja[0] === id ? pareja[1] : pareja[0];
      else if (enOtro && dueno) return this.quitarTicket(sesion, companyIdRaw, id);
      else if (enOtro) {
        await this.revisarTicket(sesion, companyIdRaw, id, { accion: 'rechazar', motivo: enOtro.replace(/\.$/, '') });
        return this.comprobacion(sesion, companyId, ticket.viaticoId);
      }
    }
    if (!Number.isSafeInteger(otroId) || otroId <= 0 || otroId === id) throw new BadRequestException('Elige el otro ticket del mismo gasto.');
    return this.cambiarTicket(sesion, companyId, ticket, async (tx, actual) => {
      let otro = await tx.viaticoTicket.findFirst({ where: { id: otroId, viaticoId: ticket.viaticoId, companyId } });
      if (otro?.respaldoDeId) otro = await tx.viaticoTicket.findFirst({ where: { id: otro.respaldoDeId, viaticoId: ticket.viaticoId, companyId } });
      if (!otro) throw new NotFoundException('No encontramos el otro ticket en este viático.');
      if (actual.respaldoDeId === otro.id || otro.id === actual.id) return;
      if (Math.round(this.num(actual.monto) * 100) !== Math.round(this.num(otro.monto) * 100)) {
        throw new BadRequestException('Solo se juntan tickets por el mismo importe. Si uno se leyó mal, corrígelo primero.');
      }
      const [respaldo, principal] = actual.estado === 'PENDIENTE' ? [actual, otro] : [otro, actual];
      if (respaldo.estado !== 'PENDIENTE') throw new BadRequestException('Los dos tickets ya los revisó administración y no se pueden juntar.');
      if (!['PENDIENTE', 'APROBADO', 'FACTURADO', 'NO_FACTURABLE'].includes(principal.estado)) {
        throw new BadRequestException('Ese ticket ya no suma: no hay con qué juntarlo.');
      }
      await tx.viaticoTicket.update({
        where: { id: respaldo.id, companyId }, data: { estado: 'RESPALDO', respaldoDeId: principal.id, gastoDistinto: false },
      });
      await tx.viaticoTicket.updateMany({ where: { respaldoDeId: respaldo.id, companyId }, data: { respaldoDeId: principal.id } });
    });
  }

  /**
   * «Es otro gasto»: el papel deja de ser respaldo y vuelve a revisión como ticket. Si lo dice quien revisa, ya no se
   * vuelve a preguntar; si lo dice quien gastó, queda anotado y administración lo confirma al aprobar.
   */
  async otroGasto(sesion: Sesion, companyIdRaw: number | null, id: number) {
    const { companyId, ticket, revisa } = await this.ticketPropioOPorRevisar(sesion, companyIdRaw, id);
    return this.cambiarTicket(sesion, companyId, ticket, async (tx, actual) => {
      if (actual.estado !== 'RESPALDO') this.exigirSinRevisar(actual.estado);
      const nota = DICE_OTRO_GASTO;
      await tx.viaticoTicket.update({
        where: { id, companyId },
        data: {
          estado: 'PENDIENTE', respaldoDeId: null, gastoDistinto: revisa,
          ...(revisa || dudasDeNotas(actual.notas).includes(nota) ? {} : { notas: notasConDudas([nota, ...dudasDeNotas(actual.notas)]) }),
        },
      });
    });
  }

  async facturarTicket(
    sesion: Sesion,
    companyIdRaw: number | null,
    id: number,
    body: {
      accion: 'facturado' | 'no_facturable';
      notas?: string;
      facturaXmlUrl?: string;
      facturaPdfUrl?: string;
    },
  ) {
    const companyId = requireCompanyId(companyIdRaw);
    const actor = await this.actor(sesion, companyId);
    if (!esContadora(actor)) {
      throw new ForbiddenException('Solo la contadora puede marcar el ticket como facturado.');
    }
    if (!['facturado', 'no_facturable'].includes(body.accion)) throw new BadRequestException('Elige facturado o no facturable.');
    const ticket = await this.prisma.viaticoTicket.findFirst({
      where: { id, ...companyWhere(companyId) },
    });
    if (!ticket) throw new NotFoundException('No encontramos ese ticket.');
    const estado = body.accion === 'facturado' ? 'FACTURADO' : 'NO_FACTURABLE';
    if (ticket.estado === estado) return ticket;
    if (ticket.estado !== 'APROBADO') {
      throw new BadRequestException(`Este ticket está en «${ticket.estado}», no se puede facturar.`);
    }
    if (body.accion === 'facturado' && !body.facturaXmlUrl && !body.facturaPdfUrl) {
      throw new BadRequestException('Adjunta el XML o el PDF de la factura.');
    }
    const resultado = await this.cambiarEstado(id, ticket.viaticoId, companyId, actor.id, 'APROBADO', estado, {
        estado,
        facturadoPorId: actor.id,
        facturadoAt: new Date(),
        facturaXmlUrl: body.facturaXmlUrl?.slice(0, 500) || null,
        facturaPdfUrl: body.facturaPdfUrl?.slice(0, 500) || null,
        notas: body.notas?.trim().slice(0, 400) || ticket.notas,
    });
    return resultado.ticket;
  }

  async leerTicketIa(sesion: Sesion, companyIdRaw: number | null, buffer: Buffer | undefined) {
    const companyId = requireCompanyId(companyIdRaw);
    await this.actor(sesion, companyId);
    if (!this.lectura.disponible()) {
      return {
        disponible: false,
        mensaje: 'La lectura de fotos no está disponible: captura los datos a mano.',
        datos: null,
      };
    }
    const leido = await this.lectura.leerTicket(companyId, buffer);
    // El lector ya decide el tipo con reglas (litros, combustible, comercio, concepto); antes caía en GASOLINA (IA-04).
    const tipo: TipoTicket = normalizarTipo(leido.tipo);
    const portal = portalDeGasolinera(
      (leido as { comercio?: string | null }).comercio,
      (leido as { rfc?: string | null }).rfc,
    );
    return {
      disponible: true,
      mensaje: null,
      datos: {
        ...leido,
        tipo,
        estacionComercio: (leido as { comercio?: string | null }).comercio ?? null,
        rfcEmisor: (leido as { rfc?: string | null }).rfc ?? null,
        puedeFacturar: true,
        fechaLimiteFacturacion: plazoFacturacionPorOmision(tipo, new Date(), true)
          ?.toISOString()
          .slice(0, 10),
        portalFacturacion: portal
          ? {
              nombre: portal.nombre,
              url: portal.url,
              recordatorio: portal.recordatorio,
              datosACopiar: {
                rfc: (leido as { rfc?: string | null }).rfc ?? null,
                folio: (leido as { folio?: string | null }).folio ?? null,
                importe: (leido as { importe?: number | null }).importe ?? null,
                fecha: (leido as { fecha?: string | null }).fecha ?? null,
              },
            }
          : (leido as { webFacturacion?: string | null }).webFacturacion
            ? {
                nombre: 'Portal del ticket',
                url: (leido as { webFacturacion?: string | null }).webFacturacion!,
                recordatorio: tipo === 'GASOLINA' ? 'Gasolina: factura el mismo día del ticket.' : 'Factura dentro del plazo.',
                datosACopiar: {
                  rfc: (leido as { rfc?: string | null }).rfc ?? null,
                  folio: (leido as { folio?: string | null }).folio ?? null,
                  importe: (leido as { importe?: number | null }).importe ?? null,
                  fecha: (leido as { fecha?: string | null }).fecha ?? null,
                },
              }
            : null,
      },
    };
  }

  /** Recordatorio 15:00 MX: tickets cuyo plazo vence hoy y siguen por facturar. */
  async recordarTicketsHoy(): Promise<number> {
    const hoy = diaMexico(new Date());
    const tickets = await this.prisma.viaticoTicket.findMany({
      where: {
        estado: 'APROBADO',
        puedeFacturar: true,
        fechaLimiteFacturacion: { equals: new Date(`${hoy}T00:00:00.000Z`) },
      },
      select: { id: true, companyId: true, monto: true, tipo: true },
      take: 200,
      orderBy: { id: 'asc' },
    });
    let pagina = tickets;
    while (pagina.length === 200) {
      pagina = await this.prisma.viaticoTicket.findMany({
        where: { id: { gt: pagina[pagina.length - 1].id }, estado: 'APROBADO', puedeFacturar: true,
          fechaLimiteFacturacion: { equals: new Date(`${hoy}T00:00:00.000Z`) } },
        select: { id: true, companyId: true, monto: true, tipo: true },
        take: 200, orderBy: { id: 'asc' },
      });
      tickets.push(...pagina);
    }
    if (!tickets.length) return 0;
    const porEmpresa = new Map<number, typeof tickets>();
    for (const t of tickets) {
      const lista = porEmpresa.get(t.companyId) ?? [];
      lista.push(t);
      porEmpresa.set(t.companyId, lista);
    }
    let avisos = 0;
    for (const [companyId, lista] of porEmpresa) {
      const dest = [...(await this.idsContadora(companyId)), ...(await this.idsPorRol(companyId, ROLES.COORD_ADMIN))];
      for (const t of lista) {
        await this.avisar(dest, {
          type: 'VIATICO_TICKET_VENCE_HOY',
          title: 'Ticket vence hoy',
          message: `Queda un ticket de ${t.tipo.toLowerCase()} por $${this.num(t.monto).toFixed(2)} que hay que facturar hoy.`,
          relatedEntityId: t.id,
          companyId,
          relatedUrl: '/erp/gestion-viaticos?vista=por-facturar',
          priority: 'high',
        });
        avisos += 1;
      }
    }
    return avisos;
  }

  @Cron('0 15 * * *', { name: 'gestion-viaticos-tickets-hoy', timeZone: WORKDAY_TIMEZONE })
  async cronTicketsHoy() {
    await runScheduledJob('gestion-viaticos:tickets-hoy', this.logger, () => this.recordarTicketsHoy());
  }
}
