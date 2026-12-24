/**
 * Recibos de nómina firmados (docs/RECIBOS-NOMINA.md).
 *
 * - Emitir: quien paga la nómina (dirección). Se hace solo cuando la semana de la persona queda pagada completa desde «Pago
 *   semanal», al pagar un periodo, o a mano para lo ya pagado. Congela lo que ampara y genera el PDF con la firma de Christian,
 *   ya cargada, y su huella.
 * - Firmar: solo la persona dueña del recibo, con su trazo (PNG). Queda fecha, IP, equipo y la huella de lo firmado.
 * - Correos: al emitir y al firmar, por Brevo con el PDF adjunto; cada uno se guarda con su HTML y su rastro.
 * - Nada se borra: un recibo se anula con motivo (o solo, si su pago se anula en la lista).
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { resolveUploadsDir } from '../../common/uploads-path.js';
import { PLATFORM_OWNER_EMAIL, isCeoEquivalentEmail } from '../../common/platform-accounts.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { parseWorkDate, workDateColumn, WORKDAY_TIMEZONE } from '../../common/time/workday.js';
import { runScheduledJob } from '../../common/cron/run-scheduled-job.js';
import { importeConLetra } from '../../cotizaciones/importe-letra.js';
import { domingoDe, fechaValida } from '../control-nomina.js';
import { esContadoraNomina, esRhNomina } from '../nomina-alcance.js';
import { PERIODO_VIGENTE, columna } from '../periodos/dias-pagados.js';
import { NominaPagoService } from '../nomina-pago.service.js';
import { generarReciboPdf, firmaCeo } from './recibo-pdf.js';
import { pdfMoney } from '../../common/pdf/nexara-pdf-theme.js';
import { ReciboBrevoClient, correoEmitido, correoFirmado } from './recibo-correo.js';
import {
  ESTADO_CORREO,
  ESTADO_RECIBO,
  TIPO_CORREO,
  correoPorRevisar,
  destinoCorreo,
  estadoDeEventosBrevo,
  fechaHoraMx,
  folioRecibo,
  huellaCorta,
  huellaDe,
  modoCorreo,
  puedeEmitirRecibos,
  siguienteConsecutivo,
  validarFirma,
  textoConformidad,
  periodoLargo,
  delPeriodo,
  tituloPeriodo,
  type DatosRecibo,
  type TipoCorreo,
} from './recibo-reglas.js';

export type ViewerRecibo = {
  id: number;
  email?: string | null;
  roleKey?: string | null;
  isSuperAdmin?: boolean;
  permissions?: string[] | null;
};
type Acceso = { verMontos: boolean; puedeEditar: boolean };

const CARPETA = 'nomina-recibos';
const ARCHIVO = /^[0-9a-f-]{36}\.(pdf|png)$/;

type ReciboCompleto = Prisma.NominaReciboGetPayload<{ include: { correos: true; emitidoPor: { select: { nombre: true } } } }>;

@Injectable()
export class RecibosNominaService {
  private readonly logger = new Logger('RecibosNomina');

  constructor(
    private readonly prisma: PrismaService,
    private readonly pagos: NominaPagoService,
    private readonly brevo: ReciboBrevoClient,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: AuditService,
  ) {
    // Al terminar de pagar la semana de alguien, el recibo sale solo (sin ciclo de dependencias).
    this.pagos.alTerminarSemana = (a) => this.emitirAlPagar(a);
  }

  // ───────────────────────────────────────────────────────────────── permisos

  /** Dirección y contabilidad con montos también abren recibos ajenos; RH no (no ve sueldos). */
  private veTodos(v: ViewerRecibo): boolean {
    if (v.isSuperAdmin || isCeoEquivalentEmail(v.email)) return true;
    if (esRhNomina({ id: v.id, email: v.email ?? null, roleKey: v.roleKey ?? null })) return false;
    const p = v.permissions ?? [];
    return esContadoraNomina({ id: v.id, email: v.email ?? null, roleKey: v.roleKey ?? null }) || p.includes(PERMISSIONS.CONTABILIDAD_MANAGE);
  }

  private exigirDireccion(v: ViewerRecibo) {
    if (!puedeEmitirRecibos(v)) throw new ForbiddenException('Los recibos de nómina los emite y anula dirección');
  }

  // ───────────────────────────────────────────────────────────────── emitir

  /** Llamado por `NominaPagoService.registrar` cuando el pago dejó la semana en cero. No lanza. */
  private async emitirAlPagar(a: { viewer: ViewerRecibo; actorId: number; companyId: number; semana: string; userId: number; acceso: Acceso }) {
    if (!puedeEmitirRecibos(a.viewer)) return null;
    try {
      const r = await this.emitir(a.viewer, a.actorId, a.companyId, { semana: a.semana, userId: a.userId }, a.acceso);
      return r.id;
    } catch (e) {
      if (e instanceof ConflictException) return null;
      this.logger.warn(`Recibo no emitido (semana ${a.semana}, persona ${a.userId}): ${(e as Error)?.message ?? e}`);
      return null;
    }
  }

  async emitir(viewer: ViewerRecibo, actorId: number, companyId: number | null, body: { semana: string; userId: number }, acceso: Acceso) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const semana = String(body?.semana ?? '').slice(0, 10);
    const userId = Number(body?.userId);
    if (!fechaValida(semana) || !Number.isInteger(userId) || userId <= 0) throw new BadRequestException('Indica la semana y la persona');

    const det = await this.pagos.detalle(viewer, tenantId, { semana, userId }, acceso);
    if (det.pagadoEnPeriodo) throw new ConflictException('Esos días se pagaron por periodo; su recibo es el de ese pago');
    if (det.saldo.pagado <= 0) throw new ConflictException('A esa persona todavía no se le registra ningún pago de esa semana');
    if (det.saldo.saldo > 0.004) throw new ConflictException(`Aún faltan $${det.saldo.saldo.toFixed(2)} por pagar; el recibo sale al terminar de pagar`);

    const inicio = workDateColumn(parseWorkDate(det.semana));
    const semanaRow =
      (await this.prisma.nominaSemana.findFirst({ where: { companyId: tenantId, inicio }, select: { id: true } })) ??
      (await this.prisma.nominaSemana.create({
        data: { companyId: tenantId, inicio, fin: workDateColumn(parseWorkDate(domingoDe(det.semana))), estado: 'BORRADOR' },
        select: { id: true },
      }));
    const vigente = await this.prisma.nominaRecibo.findFirst({
      where: { companyId: tenantId, semanaId: semanaRow.id, userId, estado: { not: ESTADO_RECIBO.ANULADO } },
      select: { folio: true },
    });
    if (vigente) throw new ConflictException(`Ya existe el recibo ${vigente.folio} de esa semana`);

    const pagoLista = await this.prisma.employeePayment.findFirst({
      where: { companyId: tenantId, userId, deletedAt: null, status: 'Pagado', periodFrom: inicio, periodTo: workDateColumn(parseWorkDate(domingoDe(det.semana))) },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    const ajustes = det.movimientos.filter((m) => m.tipo === 'ajuste');
    return this.crear(viewer, actorId, tenantId, {
      userId,
      semanaId: semanaRow.id,
      employeePaymentId: pagoLista?.id ?? null,
      total: Math.round(det.saldo.pagado * 100) / 100,
      desde: det.semana,
      hasta: det.fin,
      asistencia: det.asistencia,
      renglones: [
        ...det.comoSeCalculo.map((r) => ({ concepto: r.titulo, detalle: r.detalle ?? null, importe: r.monto })),
        ...ajustes.map((a) => ({ concepto: a.monto >= 0 ? 'Ajuste a favor' : 'Ajuste', detalle: 'motivo' in a ? (a.motivo ?? null) : null, importe: a.monto })),
      ],
      pagos: det.movimientos
        .filter((m) => m.tipo === 'pago')
        .map((m) => ({
          fecha: 'fecha' in m ? String(m.fecha) : det.fin,
          monto: m.monto,
          forma: 'forma' in m ? String(m.forma) : 'otro',
          conComprobante: 'conComprobante' in m ? Boolean(m.conComprobante) : false,
          registroId: 'registroId' in m && m.registroId ? Number(m.registroId) : null,
        })),
    });
  }

  /** El recibo de un pago de cuándo a cuándo, con lo que ese pago congeló. */
  async emitirDePeriodo(viewer: ViewerRecibo, actorId: number, companyId: number | null, pagoPeriodoId: number) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const p = await this.prisma.nominaPagoPeriodo.findFirst({ where: { AND: [PERIODO_VIGENTE], id: Number(pagoPeriodoId) || 0, companyId: tenantId } });
    if (!p) throw new NotFoundException('Ese pago no existe o se anuló');
    const vigente = await this.prisma.nominaRecibo.findFirst({
      where: { companyId: tenantId, pagoPeriodoId: p.id, estado: { not: ESTADO_RECIBO.ANULADO } },
      select: { folio: true },
    });
    if (vigente) throw new ConflictException(`Ya existe el recibo ${vigente.folio} de ese pago`);
    const d = p.detalle as unknown as { renglones: DatosRecibo['renglones']; asistencia: DatosRecibo['asistencia'] };
    const total = Number(p.total);
    return this.crear(viewer, actorId, tenantId, {
      userId: p.userId,
      pagoPeriodoId: p.id,
      employeePaymentId: p.employeePaymentId,
      total,
      desde: p.desde.toISOString().slice(0, 10),
      hasta: p.hasta.toISOString().slice(0, 10),
      asistencia: d.asistencia ?? null,
      renglones: d.renglones,
      pagos: [{ fecha: p.fecha.toISOString().slice(0, 10), monto: total, forma: p.forma, conComprobante: Boolean(p.comprobanteUrl), registroId: null }],
    });
  }

  /** Congela los datos, genera el PDF con su folio, manda el correo y avisa a la persona. */
  private async crear(
    viewer: ViewerRecibo,
    actorId: number,
    tenantId: number,
    e: {
      userId: number;
      semanaId?: number;
      pagoPeriodoId?: number;
      employeePaymentId: number | null;
      total: number;
      desde: string;
      hasta: string;
      asistencia: DatosRecibo['asistencia'];
      renglones: DatosRecibo['renglones'];
      pagos: DatosRecibo['pagos'];
    },
  ) {
    const { userId, total } = e;
    const [persona, emisor, empresa] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: userId },
        select: { nombre: true, email: true, puesto: true, employeeNumber: true, department: { select: { nombre: true } } },
      }),
      // Firma siempre Christian, pague quien pague; quién registró el pago queda en `emitidoPorId`.
      this.prisma.user.findFirst({ where: { email: { equals: PLATFORM_OWNER_EMAIL, mode: 'insensitive' } }, select: { nombre: true, puesto: true } }),
      this.prisma.companyProfile.findFirst({
        where: { id: tenantId },
        select: { legalName: true, tradeName: true, rfc: true, fiscalAddress: true, fiscalPostalCode: true },
      }),
    ]);
    if (!persona) throw new NotFoundException('Esa persona ya no existe');

    const datos: DatosRecibo = {
      nombre: persona.nombre,
      puesto: persona.puesto ?? null,
      area: persona.department?.nombre ?? null,
      numeroEmpleado: persona.employeeNumber ?? null,
      correo: persona.email ?? null,
      semana: e.desde,
      fin: e.hasta,
      asistencia: e.asistencia ?? null,
      totalLetra: importeConLetra(total),
      renglones: e.renglones,
      pagos: e.pagos,
      emisor: { nombre: emisor?.nombre ?? 'Dirección General', puesto: emisor?.puesto || 'Director General' },
      empresa: {
        nombre: empresa?.tradeName || empresa?.legalName || 'NEXARA',
        rfc: empresa?.rfc ?? null,
        domicilio: [empresa?.fiscalAddress, empresa?.fiscalPostalCode ? `CP ${empresa.fiscalPostalCode}` : null].filter(Boolean).join(', ') || null,
      },
    };

    const emitidoAt = new Date();
    const recibo = await this.prisma.$transaction(async (tx) => {
      const anio = Number(e.hasta.slice(0, 4));
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`recibo-nomina-folio:${tenantId}:${anio}`}))`;
      const ultimo = await tx.nominaRecibo.findFirst({
        where: { companyId: tenantId, folio: { startsWith: `RN-${anio}-` } },
        orderBy: { folio: 'desc' },
        select: { folio: true },
      });
      const folio = folioRecibo(anio, siguienteConsecutivo(ultimo?.folio));
      const pdf = await generarReciboPdf({ folio, estado: ESTADO_RECIBO.PENDIENTE_FIRMA, total, datos, emitidoAt, firmaEmisor: firmaCeo() });
      const pdfEmitido = await this.guardar(tenantId, pdf, '.pdf');
      try {
        return await tx.nominaRecibo.create({
          data: {
            companyId: tenantId,
            userId,
            semanaId: e.semanaId ?? null,
            pagoPeriodoId: e.pagoPeriodoId ?? null,
            employeePaymentId: e.employeePaymentId,
            folio,
            estado: ESTADO_RECIBO.PENDIENTE_FIRMA,
            total: new Prisma.Decimal(total),
            datos: datos as unknown as Prisma.InputJsonValue,
            emitidoPorId: actorId || null,
            emitidoAt,
            huella: huellaDe(pdf),
            pdfEmitido,
          },
          include: { correos: true, emitidoPor: { select: { nombre: true } } },
        });
      } catch (err) {
        if ((err as { code?: string })?.code === 'P2002') throw new ConflictException('Ya existe un recibo vigente de ese pago');
        throw err;
      }
    });

    await this.audit?.log({ entityType: 'NominaRecibo', entityId: recibo.id, action: 'CREATE', changes: { folio: recibo.folio, userId, desde: e.desde, hasta: e.hasta, total }, companyId: tenantId }, actorId).catch(() => undefined);
    await this.mandarCorreo(recibo, TIPO_CORREO.EMITIDO);
    await this.avisar(userId, tenantId, actorId, {
      title: 'Firma tu recibo de nómina',
      message: `Te pagaron $${total.toFixed(2)} ${delPeriodo(e.desde, e.hasta)}. Revisa y firma tu recibo ${recibo.folio}.`,
      reciboId: recibo.id,
    });
    return this.dto(await this.cargar(tenantId, recibo.id), viewer);
  }

  // ───────────────────────────────────────────────────────────────── firmar

  async firmar(
    viewer: ViewerRecibo,
    companyId: number | null,
    id: number,
    p: { firma?: Buffer | null; acepto?: unknown; ip?: string | null; equipo?: string | null },
  ) {
    const tenantId = requireCompanyId(companyId);
    const r = await this.cargar(tenantId, id);
    if (r.userId !== viewer.id) throw new ForbiddenException('Solo la persona del recibo puede firmarlo');
    if (r.estado === ESTADO_RECIBO.FIRMADO) throw new ConflictException('Este recibo ya está firmado');
    if (r.estado === ESTADO_RECIBO.ANULADO) throw new ConflictException('Este recibo se anuló; ya no se firma');
    const v = validarFirma(p.firma, p.acepto);
    if (!v.ok) throw new BadRequestException(v.error);

    const firmadoAt = new Date();
    const ip = String(p.ip ?? '').slice(0, 64) || null;
    const equipo = String(p.equipo ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || null;
    const firmaArchivo = await this.guardar(tenantId, p.firma as Buffer, '.png');
    const pdf = await generarReciboPdf({
      folio: r.folio,
      estado: ESTADO_RECIBO.FIRMADO,
      total: Number(r.total),
      datos: r.datos as unknown as DatosRecibo,
      emitidoAt: r.emitidoAt,
      firmaEmisor: firmaCeo(),
      firmaEmpleado: p.firma as Buffer,
      firmadoAt,
      firmadoIp: ip,
      firmadoEquipo: equipo,
      huellaEmitido: r.huella,
    });
    const pdfFirmado = await this.guardar(tenantId, pdf, '.pdf');
    // Doble toque o dos pestañas: solo una firma pasa.
    const hecho = await this.prisma.nominaRecibo.updateMany({
      where: { id: r.id, companyId: tenantId, estado: ESTADO_RECIBO.PENDIENTE_FIRMA },
      data: { estado: ESTADO_RECIBO.FIRMADO, firmaArchivo, pdfFirmado, firmadoAt, firmadoIp: ip, firmadoEquipo: equipo },
    });
    if (!hecho.count) throw new ConflictException('Este recibo acaba de cambiar; actualiza la pantalla');

    await this.audit?.log({ entityType: 'NominaRecibo', entityId: r.id, action: 'UPDATE', changes: { firmado: true, ip, equipo }, companyId: tenantId }, viewer.id).catch(() => undefined);
    const firmado = await this.cargar(tenantId, r.id);
    await this.mandarCorreo(firmado, TIPO_CORREO.FIRMADO);
    if (r.emitidoPorId) {
      await this.avisar(r.emitidoPorId, tenantId, viewer.id, {
        title: 'Recibo de nómina firmado',
        message: `${(r.datos as unknown as DatosRecibo).nombre} firmó de conformidad su recibo ${r.folio}.`,
        reciboId: r.id,
        prioridad: 'normal',
      });
    }
    return this.dto(await this.cargar(tenantId, r.id), viewer);
  }

  // ───────────────────────────────────────────────────────────────── anular y reenviar

  async anular(viewer: ViewerRecibo, companyId: number | null, id: number, motivo: string) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const m = String(motivo ?? '').trim();
    if (m.length < 5) throw new BadRequestException('Escribe por qué se anula (al menos 5 letras)');
    const hecho = await this.prisma.nominaRecibo.updateMany({
      where: { id: Number(id) || 0, companyId: tenantId, estado: { not: ESTADO_RECIBO.ANULADO } },
      data: { estado: ESTADO_RECIBO.ANULADO, anuladoAt: new Date(), anuladoPorId: viewer.id, motivoAnulacion: m.slice(0, 500) },
    });
    if (!hecho.count) throw new ConflictException('Ese recibo no existe o ya estaba anulado');
    await this.audit?.log({ entityType: 'NominaRecibo', entityId: Number(id), action: 'UPDATE', changes: { anulado: true, motivo: m }, companyId: tenantId }, viewer.id).catch(() => undefined);
    return this.dto(await this.cargar(tenantId, Number(id)), viewer);
  }

  async reenviar(viewer: ViewerRecibo, companyId: number | null, id: number) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const r = await this.cargar(tenantId, Number(id));
    if (r.estado === ESTADO_RECIBO.ANULADO) throw new ConflictException('Un recibo anulado no se reenvía');
    await this.mandarCorreo(r, r.estado === ESTADO_RECIBO.FIRMADO ? TIPO_CORREO.FIRMADO : TIPO_CORREO.EMITIDO);
    return this.dto(await this.cargar(tenantId, r.id), viewer);
  }

  // ───────────────────────────────────────────────────────────────── consultas

  async mios(viewer: ViewerRecibo, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const filas = await this.prisma.nominaRecibo.findMany({
      where: { companyId: tenantId, userId: viewer.id },
      include: { correos: true, emitidoPor: { select: { nombre: true } } },
      orderBy: { emitidoAt: 'desc' },
      take: 200,
    });
    return {
      items: filas.map((r) => ({ ...this.dto(r, viewer), correos: [] })),
      pendientes: filas.filter((r) => r.estado === ESTADO_RECIBO.PENDIENTE_FIRMA).length,
    };
  }

  async deSemana(viewer: ViewerRecibo, companyId: number | null, semana: string, acceso: Acceso) {
    const tenantId = requireCompanyId(companyId);
    if (!acceso.verMontos || !this.veTodos(viewer)) throw new ForbiddenException('Los recibos de todos los ve dirección y contabilidad');
    if (!fechaValida(semana)) throw new BadRequestException('semana no válida');
    const filas = await this.prisma.nominaRecibo.findMany({
      where: {
        companyId: tenantId,
        // También los de un periodo que toca esa semana.
        OR: [
          { semana: { inicio: workDateColumn(parseWorkDate(semana)) } },
          { pagoPeriodo: { desde: { lte: columna(domingoDe(semana)) }, hasta: { gte: columna(semana) } } },
        ],
      },
      include: { correos: true, emitidoPor: { select: { nombre: true } } },
      orderBy: [{ estado: 'asc' }, { id: 'desc' }],
    });
    return { items: filas.map((r) => this.dto(r, viewer)), puedeEmitir: puedeEmitirRecibos(viewer) };
  }

  /** Detalle; de paso pregunta a Brevo por los correos que aún no se sabe si llegaron. */
  async ver(viewer: ViewerRecibo, companyId: number | null, id: number) {
    const tenantId = requireCompanyId(companyId);
    const r = await this.visible(viewer, tenantId, id);
    if (r.correos.some((c) => correoPorRevisar(c))) {
      await Promise.all(r.correos.filter((c) => correoPorRevisar(c)).map((c) => this.revisarCorreo(c)));
      return this.dto(await this.cargar(tenantId, r.id), viewer);
    }
    return this.dto(r, viewer);
  }

  async pdf(viewer: ViewerRecibo, companyId: number | null, id: number) {
    const tenantId = requireCompanyId(companyId);
    const r = await this.visible(viewer, tenantId, id);
    const nombre = `recibo-${r.folio}${r.estado === ESTADO_RECIBO.FIRMADO ? '-firmado' : ''}.pdf`;
    if (r.estado === ESTADO_RECIBO.ANULADO) {
      const firma = r.firmaArchivo ? await this.leer(tenantId, r.firmaArchivo).catch(() => null) : null;
      const pdf = await generarReciboPdf({
        folio: r.folio,
        estado: ESTADO_RECIBO.ANULADO,
        total: Number(r.total),
        datos: r.datos as unknown as DatosRecibo,
        emitidoAt: r.emitidoAt,
        firmaEmisor: firmaCeo(),
        firmaEmpleado: firma,
        firmadoAt: r.firmadoAt,
        firmadoIp: r.firmadoIp,
        firmadoEquipo: r.firmadoEquipo,
        huellaEmitido: r.firmadoAt ? r.huella : null,
        anuladoAt: r.anuladoAt,
        motivoAnulacion: r.motivoAnulacion,
      });
      return { buffer: pdf, nombre };
    }
    return { buffer: await this.leer(tenantId, r.pdfFirmado ?? r.pdfEmitido), nombre };
  }

  async firmaPng(viewer: ViewerRecibo, companyId: number | null, id: number) {
    const tenantId = requireCompanyId(companyId);
    const r = await this.visible(viewer, tenantId, id);
    if (!r.firmaArchivo) throw new NotFoundException('Este recibo aún no está firmado');
    return this.leer(tenantId, r.firmaArchivo);
  }

  async correoHtml(viewer: ViewerRecibo, companyId: number | null, id: number, correoId: number) {
    const tenantId = requireCompanyId(companyId);
    const r = await this.visible(viewer, tenantId, id);
    const c = r.correos.find((x) => x.id === Number(correoId));
    if (!c) throw new NotFoundException('Ese correo no es de este recibo');
    return c.html;
  }

  /** Cada hora: el estado de los correos de la última semana que aún no se sabe si llegaron. */
  @Cron('17 * * * *', { name: 'nomina-recibos-correos', timeZone: WORKDAY_TIMEZONE })
  async revisarPendientes() {
    await runScheduledJob('nomina-recibos:correos', this.logger, () => this.revisarCorreosPendientes());
  }

  async revisarCorreosPendientes() {
    try {
      const desde = new Date(Date.now() - 7 * 86_400_000);
      const correos = await this.prisma.nominaReciboCorreo.findMany({
        where: { estado: { in: [ESTADO_CORREO.ENVIADO, ESTADO_CORREO.ENTREGADO] }, messageId: { not: null }, enviadoAt: { gte: desde } },
        take: 100,
      });
      for (const c of correos.filter((x) => correoPorRevisar(x, new Date(), 30))) await this.revisarCorreo(c);
    } catch (e) {
      this.logger.warn(`Revisión de correos: ${(e as Error)?.message ?? e}`);
    }
  }

  // ───────────────────────────────────────────────────────────────── internos

  private async cargar(tenantId: number, id: number): Promise<ReciboCompleto> {
    const r = await this.prisma.nominaRecibo.findFirst({
      where: { id: Number(id) || 0, companyId: tenantId },
      include: { correos: { orderBy: { id: 'asc' } }, emitidoPor: { select: { nombre: true } } },
    });
    if (!r) throw new NotFoundException('Ese recibo no existe');
    return r;
  }

  private async visible(viewer: ViewerRecibo, tenantId: number, id: number) {
    const r = await this.cargar(tenantId, id);
    if (r.userId !== viewer.id && !this.veTodos(viewer)) throw new ForbiddenException('Ese recibo no es tuyo');
    return r;
  }

  private async mandarCorreo(r: ReciboCompleto, tipo: TipoCorreo) {
    const d = r.datos as unknown as DatosRecibo;
    const modo = modoCorreo();
    const destino = destinoCorreo(modo, d.correo, process.env.NOMINA_RECIBOS_CORREO_PRUEBA);
    const base = {
      nombre: d.nombre,
      folio: r.folio,
      total: Number(r.total),
      semana: d.semana,
      fin: d.fin,
      url: `${(process.env.WEB_PUBLIC_URL || 'https://app.nexara.com.mx').replace(/\/+$/, '')}/erp/recibos-nomina/${r.id}`,
      emisor: d.emisor.nombre,
    };
    const armado =
      tipo === TIPO_CORREO.FIRMADO ? correoFirmado({ ...base, firmadoEl: r.firmadoAt ? fechaHoraMx(r.firmadoAt) : fechaHoraMx(new Date()) }) : correoEmitido(base);
    const asunto = modo === 'prueba' ? `[PRUEBA · para ${d.nombre}] ${armado.asunto}` : armado.asunto;
    const correo = await this.prisma.nominaReciboCorreo.create({
      data: {
        reciboId: r.id,
        companyId: r.companyId,
        tipo,
        para: destino.para ?? d.correo ?? '—',
        destinatario: d.correo ?? null,
        asunto: asunto.slice(0, 300),
        html: armado.html,
        modo,
        estado: ESTADO_CORREO.NO_ENVIADO,
        error: destino.motivo,
      },
    });
    if (!destino.para) return;
    try {
      const pdf = await this.leer(r.companyId, r.pdfFirmado ?? r.pdfEmitido);
      const envio = await this.brevo.enviar({
        para: destino.para,
        nombre: d.nombre,
        asunto,
        html: armado.html,
        texto: armado.texto,
        adjunto: { nombre: `recibo-${r.folio}${tipo === TIPO_CORREO.FIRMADO ? '-firmado' : ''}.pdf`, pdf },
      });
      await this.prisma.nominaReciboCorreo.update({
        where: { id: correo.id },
        data: envio.ok
          ? { estado: ESTADO_CORREO.ENVIADO, enviadoAt: new Date(), messageId: envio.messageId, error: null }
          : { estado: ESTADO_CORREO.ERROR, error: envio.error.slice(0, 500) },
      });
    } catch (e) {
      await this.prisma.nominaReciboCorreo
        .update({ where: { id: correo.id }, data: { estado: ESTADO_CORREO.ERROR, error: String((e as Error)?.message ?? e).slice(0, 500) } })
        .catch(() => undefined);
    }
  }

  private async revisarCorreo(c: { id: number; estado: string; messageId: string | null }) {
    if (!c.messageId) return;
    const eventos = await this.brevo.eventos(c.messageId);
    if (eventos == null) return;
    const e = estadoDeEventosBrevo(c.estado, eventos);
    await this.prisma.nominaReciboCorreo
      .update({
        where: { id: c.id },
        data: {
          estado: e.estado,
          revisadoAt: new Date(),
          ...(e.entregadoAt ? { entregadoAt: e.entregadoAt } : {}),
          ...(e.abiertoAt ? { abiertoAt: e.abiertoAt } : {}),
          ...(e.error ? { error: e.error } : {}),
        },
      })
      .catch(() => undefined);
  }

  private async avisar(
    userId: number,
    companyId: number,
    triggerUserId: number,
    a: { title: string; message: string; reciboId: number; prioridad?: 'high' | 'normal' },
  ) {
    await this.notifications
      ?.createNotification({
        userId,
        type: 'PAYMENT_REGISTERED',
        category: 'nomina',
        title: a.title,
        message: a.message,
        triggerUserId,
        relatedEntityId: a.reciboId,
        entityType: 'NominaRecibo',
        relatedUrl: `/erp/recibos-nomina/${a.reciboId}`,
        priority: a.prioridad ?? 'high',
        companyId,
      })
      .catch(() => undefined);
  }

  private async guardar(companyId: number, b: Buffer, ext: '.pdf' | '.png'): Promise<string> {
    const carpeta = resolveUploadsDir(CARPETA, String(companyId));
    await mkdir(carpeta, { recursive: true });
    const nombre = `${randomUUID()}${ext}`;
    await writeFile(join(carpeta, nombre), b, { mode: 0o600 });
    return nombre;
  }

  private async leer(companyId: number, nombre: string): Promise<Buffer> {
    if (!ARCHIVO.test(nombre)) throw new NotFoundException('Archivo no disponible');
    const ruta = join(resolveUploadsDir(CARPETA, String(companyId)), nombre);
    await stat(ruta).catch(() => {
      throw new NotFoundException('Archivo no disponible');
    });
    return readFile(ruta);
  }


  private dto(r: ReciboCompleto, viewer: ViewerRecibo) {
    const d = r.datos as unknown as DatosRecibo;
    const ceo = puedeEmitirRecibos(viewer);
    return {
      id: r.id,
      folio: r.folio,
      estado: r.estado,
      userId: r.userId,
      nombre: d.nombre,
      puesto: d.puesto,
      semana: d.semana,
      fin: d.fin,
      /** «Semana del…» o «Del 1 al 15 de…»: así se titula en todas las pantallas. */
      periodo: tituloPeriodo(d.semana, d.fin),
      asistencia: d.asistencia ?? null,
      total: Number(r.total),
      totalLetra: d.totalLetra,
      moneda: 'MXN',
      empresa: d.empresa?.nombre ?? 'NEXARA',
      // El mismo texto que lleva el PDF: las apps y la web lo muestran tal cual al firmar.
      conformidad: textoConformidad({
        nombre: d.nombre,
        total: pdfMoney(Number(r.total)),
        totalLetra: d.totalLetra,
        periodo: periodoLargo(d.semana, d.fin),
        empresa: d.empresa?.nombre ?? 'NEXARA',
      }),
      renglones: d.renglones,
      pagos: d.pagos,
      emitidoAt: r.emitidoAt.toISOString(),
      emitidoPor: r.emitidoPor?.nombre ?? d.emisor.nombre,
      firmadoAt: r.firmadoAt?.toISOString() ?? null,
      firmaEmpleadoUrl: r.firmaArchivo ? `/api/me/recibos-nomina/${r.id}/firma` : null,
      anuladoAt: r.anuladoAt?.toISOString() ?? null,
      motivoAnulacion: r.motivoAnulacion,
      huella: huellaCorta(r.huella),
      correos: r.correos.map((c) => ({
        id: c.id,
        tipo: c.tipo,
        para: c.para,
        asunto: c.asunto,
        modo: c.modo,
        estado: c.estado,
        enviadoAt: c.enviadoAt?.toISOString() ?? null,
        entregadoAt: c.entregadoAt?.toISOString() ?? null,
        abiertoAt: c.abiertoAt?.toISOString() ?? null,
        error: c.error,
      })),
      puedeFirmar: r.userId === viewer.id && r.estado === ESTADO_RECIBO.PENDIENTE_FIRMA,
      puedeAnular: ceo && r.estado !== ESTADO_RECIBO.ANULADO,
      puedeReenviar: ceo && r.estado !== ESTADO_RECIBO.ANULADO,
    };
  }
}

export type ReciboNominaDto = ReturnType<RecibosNominaService['ver']> extends Promise<infer T> ? T : never;
