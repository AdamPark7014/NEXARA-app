/**
 * Pago de nómina de cuándo a cuándo (Adam, 24-12-2026): una semana, 15 días, 30 o el rango que elija dirección.
 *
 * - Los importes salen de las mismas cuentas del control semanal, partidas por semana; nunca del cliente. Quien paga manda el
 *   total que vio y, si cambió mientras tanto, se le avisa en vez de pagar otra cosa.
 * - Un día ya pagado (por semana, por lista o por otro periodo) no se vuelve a pagar.
 * - Con el pago nacen su línea en «Pagos a empleados» (con póliza) y su recibo para firma.
 */
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { workDateKey } from '../../common/time/workday.js';
import { ControlNominaService, type FilaRespuesta } from '../control-nomina.service.js';
import { fechaValida, type AsistenciaNomina, type ViaticoNomina } from '../control-nomina.js';
import { EmployeePaymentsService } from '../employee-payments.service.js';
import { NominaPagoService, type ArchivoComprobante } from '../nomina-pago.service.js';
import { candadoPagoSemana } from '../pago-candado.js';
import { delPeriodo, periodoLargo, puedePagarNomina, tituloPeriodo } from '../recibos/recibo-reglas.js';
import { RecibosNominaService } from '../recibos/recibos-nomina.service.js';
import { PERIODO_VIGENTE, columna, diasPagados, fraseDePagado, type DiasPagados } from './dias-pagados.js';
import { FORMAS_PAGO_PERIODO, cuentaDePeriodo, horasTexto, partirEnSemanas, validarPeriodo, type FormaPagoPeriodo, type ParteDePeriodo, type Renglon } from './periodo-reglas.js';

type Viewer = { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean; permissions?: string[] | null };
type Actor = { id: number; nombre?: string | null };

/** Lo que se congela al pagar. `viaticosDetalle` lo lee `viaticos/pagado-por-nomina.ts` para no devolver dos veces un ticket. */
export type DetallePagoPeriodo = {
  renglones: Renglon[];
  asistencia: AsistenciaNomina | null;
  viaticosDetalle: ViaticoNomina[];
  descontados: string[];
  minutos: number;
};

export type PagarPeriodo = {
  userId: number;
  desde: string;
  hasta: string;
  forma: string;
  fecha?: string;
  /** El total que vio quien paga. */
  total: number;
  descontar?: string[];
  ajuste?: { monto: number; motivo: string } | null;
};

@Injectable()
export class PagosPeriodoService {
  private readonly logger = new Logger('PagosPeriodo');

  constructor(
    private readonly prisma: PrismaService,
    private readonly control: ControlNominaService,
    private readonly semanal: NominaPagoService,
    private readonly lista: EmployeePaymentsService,
    private readonly recibos: RecibosNominaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private exigirDireccion(viewer: Viewer) {
    if (!puedePagarNomina(viewer)) throw new ForbiddenException('La nómina la paga dirección');
  }

  private rango(desde: unknown, hasta: unknown): { desde: string; hasta: string; hoy: string; partes: ParteDePeriodo[] } {
    const hoy = workDateKey(new Date());
    const error = validarPeriodo(desde, hasta, hoy);
    if (error) throw new BadRequestException(error);
    return { desde: String(desde), hasta: String(hasta), hoy, partes: partirEnSemanas(String(desde), String(hasta)) };
  }

  /** Todo el equipo en el periodo: cuánto le toca a cada quien, cómo asistió y a quién ya se le pagó. */
  async equipo(viewer: Viewer, companyId: number | null, desde: string, hasta: string) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const r = this.rango(desde, hasta);
    const porPersona = await this.control.filasDePeriodo(viewer, tenantId, r.partes, null);
    const ids = [...porPersona.keys()];
    const [ajustes, pagados, hechos, fotos] = await Promise.all([
      this.ajustes(tenantId, r.partes, ids),
      diasPagados(this.prisma, tenantId, { userIds: ids, desde: r.desde, hasta: r.hasta }),
      this.hechos(tenantId, { userId: { in: ids }, desde: { lte: columna(r.hasta) }, hasta: { gte: columna(r.desde) } }),
      this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, avatarUrl: true } }),
    ]);
    const avatar = new Map(fotos.map((u) => [u.id, u.avatarUrl]));
    const filas = [...porPersona].map(([userId, partes]) => {
      const c = cuentaDePeriodo({ ...r, filas: partes, ajustes: ajustes.get(userId) ?? [] });
      const pagado = pagados.find((p) => p.userId === userId) ?? null;
      return {
        userId,
        nombre: partes[0].nombre,
        puesto: partes[0].puesto,
        area: partes[0].area,
        avatarUrl: avatar.get(userId) ?? null,
        total: c.total,
        sinSueldo: partes.every((f) => f.sueldo == null),
        asistencia: c.asistencia,
        sugeridos: c.sugeridos.length,
        pagado: this.pagadoDto(pagado),
        pago: hechos.find((h) => h.userId === userId) ?? null,
      };
    });
    filas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const pendientes = filas.filter((f) => !f.pagado && f.total > 0);
    return {
      desde: r.desde,
      hasta: r.hasta,
      titulo: tituloPeriodo(r.desde, r.hasta),
      hoy: r.hoy,
      filas,
      totales: {
        porPagar: Math.round(pendientes.reduce((s, f) => s + f.total, 0) * 100) / 100,
        personas: pendientes.length,
        pagado: Math.round(hechos.reduce((s, h) => s + h.total, 0) * 100) / 100,
        pagadas: filas.filter((f) => f.pagado).length,
      },
    };
  }

  /** Una persona: renglones, asistencia, día por día, lo que se puede descontar y sus últimos pagos por periodo. */
  async persona(viewer: Viewer, companyId: number | null, q: { userId: number; desde: string; hasta: string }) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const r = this.rango(q.desde, q.hasta);
    const { filas, ajustes } = await this.cuentas(viewer, tenantId, r.partes, q.userId);
    const c = cuentaDePeriodo({ ...r, filas, ajustes });
    const [pagados, historial] = await Promise.all([
      diasPagados(this.prisma, tenantId, { userIds: [q.userId], desde: r.desde, hasta: r.hasta }),
      this.hechos(tenantId, { userId: q.userId }, 12),
    ]);
    const adelantados = filas.flatMap((f) => f.dias).filter((d) => d.fecha >= r.hoy).length;
    const pendienteMin = c.asistencia?.minutosExtraPendientes ?? 0;
    const sinSueldo = filas.every((f) => f.sueldo == null);
    const avisos = [
      sinSueldo ? 'No tiene sueldo semanal capturado.' : null,
      pendienteMin > 0 ? `Tiene ${horasTexto(pendienteMin)} extra sin aprobar: se cuentan por día, aunque la semana no pase de su horario. Si no se aprueban antes de pagar, no entran.` : null,
      // Sin sueldo no se paga nada, así que tampoco va nada por adelantado.
      !sinSueldo && adelantados > 0
        ? `${adelantados === 1 ? 'Un día va' : `${adelantados} días van`} por adelantado. Si algo cambia en esos días, se corrige con un ajuste en el siguiente pago.`
        : null,
    ].filter((x): x is string => x != null);
    return {
      userId: q.userId,
      nombre: filas[0].nombre,
      puesto: filas[0].puesto,
      desde: r.desde,
      hasta: r.hasta,
      titulo: tituloPeriodo(r.desde, r.hasta),
      renglones: c.renglones,
      total: c.total,
      asistencia: c.asistencia,
      sugeridos: c.sugeridos,
      dias: filas.flatMap((f) => f.dias).map((d) => ({ fecha: d.fecha, lugar: d.lugar, entrada: d.entrada, salida: d.salida, horas: d.horas, festivo: d.festivo?.nombre ?? null })),
      avisos,
      pagado: this.pagadoDto(pagados[0] ?? null),
      formas: FORMAS_PAGO_PERIODO,
      historial,
    };
  }

  async pagar(viewer: Viewer, actor: Actor, companyId: number | null, b: PagarPeriodo, archivo?: ArchivoComprobante | null) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const r = this.rango(b.desde, b.hasta);
    if (!(FORMAS_PAGO_PERIODO as readonly string[]).includes(b.forma)) throw new BadRequestException('Elige transferencia, depósito o efectivo');
    const forma = b.forma as FormaPagoPeriodo;
    if (forma !== 'efectivo' && !archivo) throw new BadRequestException('Adjunta el comprobante de la transferencia o del depósito');
    const fecha = b.fecha ? String(b.fecha).slice(0, 10) : r.hoy;
    if (!fechaValida(fecha) || fecha > r.hoy) throw new BadRequestException('La fecha del pago no es válida');
    const ajuste = this.ajusteValido(b.ajuste);

    const { filas, ajustes } = await this.cuentas(viewer, tenantId, r.partes, b.userId);
    const c = cuentaDePeriodo({ ...r, filas, ajustes: ajuste ? [...ajustes, ajuste] : ajustes, descontar: b.descontar });
    const desconocido = (b.descontar ?? []).find((f) => !c.sugeridos.some((s) => s.fecha === f));
    if (desconocido) throw new ConflictException('Los descuentos cambiaron. Revisa el pago otra vez.');
    if (Math.abs(c.total - Number(b.total)) > 0.004) throw new ConflictException(`El total cambió: ahora son $${c.total.toFixed(2)}. Revísalo antes de pagar.`);
    if (c.total <= 0) throw new BadRequestException('No hay nada que pagar en ese periodo');

    const detalle: DetallePagoPeriodo = {
      renglones: c.renglones,
      asistencia: c.asistencia,
      viaticosDetalle: filas.flatMap((f) => f.viaticosDetalle ?? []),
      descontados: b.descontar ?? [],
      minutos: Math.round(filas.reduce((s, f) => s + f.horasNetasTotales * 60, 0)) + (c.asistencia?.minutosExtraAprobados ?? 0),
    };
    const comprobante = archivo ? await this.semanal.guardarComprobante(tenantId, archivo) : null;
    const paidAt = new Date(`${fecha}T18:00:00.000Z`);
    let hecho: { id: number; employeePaymentId: number };
    try {
      hecho = await this.prisma.$transaction(async (tx) => {
        // Los mismos candados que el pago semanal y la lista, en orden: nadie más paga estos días a la vez.
        for (const p of r.partes) await candadoPagoSemana(tx, tenantId, p.lunes, b.userId);
        const [ya] = await diasPagados(tx, tenantId, { userIds: [b.userId], desde: r.desde, hasta: r.hasta });
        if (ya) throw new ConflictException(`${fraseDePagado(ya)}. Elige otras fechas.`);
        // Los borradores que dejó el cierre de esas semanas quedan cubiertos por este pago.
        await tx.employeePayment.updateMany({
          where: { companyId: tenantId, userId: b.userId, deletedAt: null, status: 'Borrador', periodFrom: { gte: columna(r.desde) }, periodTo: { lte: columna(r.hasta) } },
          data: { status: 'Anulado' },
        });
        const pago = await tx.employeePayment.create({
          data: {
            userId: b.userId,
            companyId: tenantId,
            periodFrom: columna(r.desde),
            periodTo: columna(r.hasta),
            totalMinutes: detalle.minutos,
            amount: new Prisma.Decimal(c.total),
            concepto: `Nómina ${delPeriodo(r.desde, r.hasta)}`.slice(0, 255),
            status: 'Borrador',
            paidAt,
            createdById: actor.id || null,
          },
          select: { id: true },
        });
        const periodo = await tx.nominaPagoPeriodo.create({
          data: {
            companyId: tenantId,
            userId: b.userId,
            desde: columna(r.desde),
            hasta: columna(r.hasta),
            total: new Prisma.Decimal(c.total),
            forma,
            fecha: columna(fecha),
            comprobanteUrl: comprobante,
            detalle: detalle as unknown as Prisma.InputJsonValue,
            employeePaymentId: pago.id,
            creadoPorId: actor.id || null,
          },
          select: { id: true },
        });
        return { id: periodo.id, employeePaymentId: pago.id };
      });
    } catch (e) {
      if (comprobante) await this.semanal.borrarComprobante(tenantId, comprobante);
      throw e;
    }
    await this.auditar('CREATE', hecho.id, { userId: b.userId, desde: r.desde, hasta: r.hasta, total: c.total, forma, fecha, comprobante: Boolean(comprobante) }, actor.id, tenantId);

    let aviso: string | null = null;
    try {
      await this.lista.markPagado(hecho.employeePaymentId, actor.id, tenantId);
    } catch (e) {
      // El dinero ya salió y quedó registrado: no se deshace. La póliza se reintenta desde la lista.
      this.logger.warn(`Póliza pendiente del pago #${hecho.employeePaymentId}: ${(e as Error)?.message ?? e}`);
      aviso = `El pago quedó registrado, pero falta su póliza. Márcalo pagado en la lista (pago #${hecho.employeePaymentId}).`;
    }
    let reciboId: number | null = null;
    try {
      reciboId = (await this.recibos.emitirDePeriodo(viewer, actor.id, tenantId, hecho.id)).id;
    } catch (e) {
      this.logger.warn(`Recibo no emitido (periodo ${hecho.id}): ${(e as Error)?.message ?? e}`);
      aviso = [aviso, 'El recibo no salió. Vuelve a emitirlo desde el pago.'].filter(Boolean).join(' ');
    }
    return { ok: true, id: hecho.id, pagoId: hecho.employeePaymentId, reciboId, aviso };
  }

  /** Emite otra vez el recibo de un pago vivo (si no salió o si se anuló para corregirlo). */
  async emitirRecibo(viewer: Viewer, actor: Actor, companyId: number | null, id: number) {
    this.exigirDireccion(viewer);
    return this.recibos.emitirDePeriodo(viewer, actor.id, requireCompanyId(companyId), id);
  }

  /** Anula el pago con su póliza y su recibo. Esos días se pueden volver a pagar. */
  async anular(viewer: Viewer, actor: Actor, companyId: number | null, id: number, motivo: string) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const m = String(motivo ?? '').trim().slice(0, 500);
    if (m.length < 5) throw new BadRequestException('Escribe por qué se anula (al menos 5 letras)');
    const p = await this.prisma.nominaPagoPeriodo.findFirst({
      where: { id: Number(id) || 0, companyId: tenantId },
      select: { id: true, anuladoAt: true, employeePayment: { select: { id: true, status: true, deletedAt: true } } },
    });
    if (!p) throw new NotFoundException('Ese pago no existe');
    if (p.anuladoAt) throw new ConflictException('Ese pago ya estaba anulado');
    // Primero la lista: si la póliza no se puede revertir (periodo contable cerrado), aquí se detiene y nada cambia.
    if (p.employeePayment && !p.employeePayment.deletedAt && p.employeePayment.status !== 'Anulado') {
      await this.lista.update(p.employeePayment.id, { status: 'Anulado' }, undefined, actor.id, tenantId);
    }
    const cuando = { anuladoAt: new Date(), anuladoPorId: actor.id || null, motivoAnulacion: m };
    await this.prisma.nominaPagoPeriodo.updateMany({ where: { id: p.id, companyId: tenantId, anuladoAt: null }, data: cuando });
    await this.prisma.nominaRecibo.updateMany({ where: { companyId: tenantId, pagoPeriodoId: p.id, estado: { not: 'ANULADO' } }, data: { estado: 'ANULADO', ...cuando } });
    await this.auditar('ANULAR', p.id, { motivo: m }, actor.id, tenantId);
    return { ok: true };
  }

  async comprobante(viewer: Viewer, companyId: number | null, id: number) {
    this.exigirDireccion(viewer);
    const tenantId = requireCompanyId(companyId);
    const p = await this.prisma.nominaPagoPeriodo.findFirst({ where: { id: Number(id) || 0, companyId: tenantId }, select: { id: true, comprobanteUrl: true } });
    if (!p?.comprobanteUrl) throw new NotFoundException('Ese pago no tiene comprobante');
    return this.semanal.abrirComprobante(tenantId, p.comprobanteUrl, p.id);
  }

  // ───────────────────────────────────────────────────────────────── internos

  private async cuentas(viewer: Viewer, tenantId: number, partes: ParteDePeriodo[], userId: number): Promise<{ filas: FilaRespuesta[]; ajustes: Array<{ monto: number; motivo: string }> }> {
    if (!Number.isInteger(userId) || userId <= 0) throw new BadRequestException('Elige a la persona');
    const filas = (await this.control.filasDePeriodo(viewer, tenantId, partes, userId)).get(userId);
    if (!filas?.length) throw new NotFoundException('Esa persona no está en la nómina de ese periodo');
    return { filas, ajustes: (await this.ajustes(tenantId, partes, [userId])).get(userId) ?? [] };
  }

  /** Los ajustes hechos en «Pago semanal» van en el periodo que trae el domingo de su semana. */
  private async ajustes(companyId: number, partes: ParteDePeriodo[], userIds: number[]) {
    const lunes = partes.filter((p) => new Date(`${p.hasta}T00:00:00Z`).getUTCDay() === 0).map((p) => columna(p.lunes));
    const out = new Map<number, Array<{ monto: number; motivo: string }>>();
    if (!lunes.length || !userIds.length) return out;
    const filas = await this.prisma.nominaPagoAjuste.findMany({
      where: { companyId, userId: { in: userIds }, semana: { inicio: { in: lunes } } },
      select: { userId: true, monto: true, motivo: true },
      orderBy: { createdAt: 'asc' },
    });
    for (const a of filas) out.set(a.userId, [...(out.get(a.userId) ?? []), { monto: Number(a.monto), motivo: a.motivo }]);
    return out;
  }

  private ajusteValido(a: PagarPeriodo['ajuste']) {
    if (!a) return null;
    const monto = Math.round(Number(a.monto) * 100) / 100;
    if (!Number.isFinite(monto) || monto === 0) throw new BadRequestException('El ajuste debe ser distinto de cero');
    const motivo = String(a.motivo ?? '').trim().slice(0, 300);
    if (motivo.length < 5) throw new BadRequestException('Escribe el motivo del ajuste (al menos 5 letras)');
    return { monto, motivo };
  }

  private async hechos(companyId: number, where: Prisma.NominaPagoPeriodoWhereInput, take = 500) {
    const filas = await this.prisma.nominaPagoPeriodo.findMany({
      where: { AND: [PERIODO_VIGENTE, where], companyId },
      orderBy: { desde: 'desc' },
      take,
      include: {
        creadoPor: { select: { nombre: true } },
        recibos: { where: { estado: { not: 'ANULADO' } }, select: { id: true, folio: true, estado: true } },
      },
    });
    return filas.map((p) => {
      const desde = p.desde.toISOString().slice(0, 10);
      const hasta = p.hasta.toISOString().slice(0, 10);
      return {
        id: p.id,
        userId: p.userId,
        desde,
        hasta,
        titulo: tituloPeriodo(desde, hasta),
        total: Number(p.total),
        forma: p.forma,
        fecha: p.fecha.toISOString().slice(0, 10),
        conComprobante: Boolean(p.comprobanteUrl),
        pagadoPor: p.creadoPor?.nombre ?? null,
        recibo: p.recibos[0] ?? null,
      };
    });
  }

  private pagadoDto(p: DiasPagados | null) {
    return p ? { tipo: p.tipo, id: p.id, desde: p.desde, hasta: p.hasta, texto: `Pagado del ${periodoLargo(p.desde, p.hasta)}` } : null;
  }

  private async auditar(action: string, entityId: number, changes: Record<string, unknown>, actorId: number, companyId: number) {
    await this.audit?.log({ entityType: 'NominaPagoPeriodo', entityId, action, changes, companyId }, actorId).catch(() => undefined);
  }
}
