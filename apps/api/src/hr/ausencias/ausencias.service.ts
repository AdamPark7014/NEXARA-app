import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import type { LeaveType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { motivoParaNoRegresarRh, SolicitudAprobacionService } from '../../common/aprobaciones/solicitud-aprobacion.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { isNonEmployeeEmail } from '../../common/platform-accounts.js';
import { parseWorkDate, workDateColumn, workDateKey } from '../../common/time/workday.js';
import { esJefeOSuperior } from '../../attendance/horario/permisos-horario.js';
import { sumaDias } from '../../attendance/horario/horario-de.js';
import { leerFestivos } from '../../festivos/festivos-datos.js';
import { HrService } from '../hr.service.js';
import {
  ETIQUETA_AUSENCIA,
  MAX_DIAS_AUSENCIA,
  TIPOS_AUSENCIA,
  administraAusencias,
  chocan,
  diasQueCuentan,
  esFechaReal,
  fechasDeRango,
  horasDePermiso,
  puedeConAusenciaDe,
  rangosDeFechas,
  type ActorAusencias,
  type TipoAusencia,
} from './ausencias-reglas.js';

const LUN_VIE = [1, 2, 3, 4, 5];
const col = (f: string) => workDateColumn(parseWorkDate(f));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const corta = (f: string) => `${Number(f.slice(8))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
const tramo = (desde: string, hasta: string) => (desde === hasta ? `el ${corta(desde)}` : `del ${corta(desde)} al ${corta(hasta)}`);

export type AusenciaVista = {
  id: number;
  userId: number;
  tipo: TipoAusencia;
  etiqueta: string;
  estado: string;
  desde: string;
  hasta: string;
  dias: number;
  horaDesde: string | null;
  horaHasta: string | null;
  motivo: string | null;
  motivoRechazo: string | null;
  decidio: string | null;
  /** Quien mira puede aprobarla o rechazarla. */
  puedeDecidir: boolean;
};

export type AsignarAusencias = {
  tipo?: string;
  asignaciones?: Array<{ userId: number; fechas: string[] }>;
  horaDesde?: string | null;
  horaHasta?: string | null;
  motivo?: string | null;
};

export type SolicitarAusencia = { tipo?: string; desde?: string; hasta?: string; horaDesde?: string | null; horaHasta?: string | null; motivo?: string | null };

@Injectable()
export class AusenciasService {
  private readonly logger = new Logger(AusenciasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hr: HrService,
    private readonly aprobaciones: SolicitudAprobacionService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private personas(companyId: number) {
    return this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      select: {
        id: true,
        nombre: true,
        puesto: true,
        email: true,
        roleKey: true,
        avatarUrl: true,
        managerId: true,
        horario: { select: { dias: true } },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  private vista(
    f: Prisma.LeaveRequestGetPayload<{ include: { approvedBy: { select: { nombre: true } } } }>,
    puedeDecidir: boolean,
  ): AusenciaVista {
    const tipo = f.type as TipoAusencia;
    return {
      id: f.id,
      userId: f.userId,
      tipo,
      etiqueta: ETIQUETA_AUSENCIA[tipo] ?? 'Permiso',
      estado: f.status,
      desde: iso(f.startDate),
      hasta: iso(f.endDate),
      dias: f.days,
      horaDesde: f.horaDesde,
      horaHasta: f.horaHasta,
      motivo: f.reason,
      motivoRechazo: f.rejectionReason,
      decidio: f.approvedBy?.nombre ?? null,
      puedeDecidir: puedeDecidir && f.status === 'PENDING',
    };
  }

  private rango(desde: unknown, hasta: unknown): { desde: string; hasta: string } {
    if (!esFechaReal(desde) || !esFechaReal(hasta) || hasta < desde) throw new BadRequestException('Rango de fechas no válido (AAAA-MM-DD).');
    if (sumaDias(desde, 92) < hasta) throw new BadRequestException('El calendario muestra hasta tres meses a la vez.');
    return { desde, hasta };
  }

  /** Todos (perfiles altos y RH) o el equipo de quien mira, con sus ausencias del rango y lo que falta por decidir. */
  async calendario(actor: ActorAusencias, q: { desde?: string; hasta?: string }, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const { desde, hasta } = this.rango(q.desde, q.hasta);
    const todas = (await this.personas(tenantId)).filter((p) => !isNonEmployeeEmail(p.email));
    const administra = administraAusencias(actor);
    const visibles = todas.filter((p) => administra || esJefeOSuperior(actor.id, p.id, todas));
    if (!administra && !visibles.length) throw new ForbiddenException('Aquí solo entra quien tiene equipo a su cargo.');
    const ids = visibles.map((p) => p.id);
    const [filas, festivos, solicitudes, decididas] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        where: {
          companyId: tenantId,
          userId: { in: ids },
          OR: [
            { status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: col(hasta) }, endDate: { gte: col(desde) } },
            { status: 'PENDING' },
          ],
        },
        include: { approvedBy: { select: { nombre: true } } },
        orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
      }),
      leerFestivos(this.prisma, tenantId, desde, hasta),
      this.prisma.solicitudAprobacionRh.findMany({
        where: { companyId: tenantId, estado: 'PENDIENTE', aprobadorActualId: actor.id, leaveRequestId: { not: null } },
        select: { leaveRequestId: true },
      }),
      // Lo contestado en la última semana que quien mira todavía puede regresar a pendiente.
      this.prisma.solicitudAprobacionRh.findMany({
        where: {
          companyId: tenantId,
          userId: { in: ids },
          estado: { in: ['APROBADA', 'RECHAZADA'] },
          leaveRequestId: { not: null },
          decididoAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
        },
        orderBy: { decididoAt: 'desc' },
        take: 20,
      }),
    ]);
    const ahora = new Date();
    const regresables = decididas.filter((s) => !motivoParaNoRegresarRh(s, actor, ahora)).map((s) => s.leaveRequestId!);
    const filasDecididas = regresables.length
      ? await this.prisma.leaveRequest.findMany({
          where: { companyId: tenantId, id: { in: regresables }, status: { in: ['APPROVED', 'REJECTED'] } },
          include: { approvedBy: { select: { nombre: true } } },
        })
      : [];
    filasDecididas.sort((a, b) => regresables.indexOf(a.id) - regresables.indexOf(b.id));
    const mias = new Set(solicitudes.map((s) => s.leaveRequestId));
    const vistas = filas.map((f) => this.vista(f, puedeConAusenciaDe(actor, f.userId) || (f.userId !== actor.id && mias.has(f.id))));
    return {
      desde,
      hasta,
      hoy: workDateKey(new Date()),
      administra,
      festivos: festivos.map((f) => ({ fecha: f.fecha, nombre: f.nombre })),
      personas: visibles.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        puesto: p.puesto ?? null,
        avatarUrl: p.avatarUrl ?? null,
        diasLaborables: p.horario?.dias?.length ? p.horario.dias : LUN_VIE,
        puedeAsignar: puedeConAusenciaDe(actor, p.id),
      })),
      ausencias: vistas,
      decididas: filasDecididas.map((f) => this.vista(f, false)),
      pendientes: vistas.filter((v) => v.puedeDecidir).length,
    };
  }

  /** Lo propio: solicitudes y días autorizados, lo más próximo primero. */
  async mias(actor: ActorAusencias, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const hoy = workDateKey(new Date());
    const filas = await this.prisma.leaveRequest.findMany({
      where: { companyId: tenantId, userId: actor.id, status: { not: 'CANCELLED' } },
      include: { approvedBy: { select: { nombre: true } } },
      orderBy: { startDate: 'desc' },
      take: 60,
    });
    const vistas = filas.map((f) => this.vista(f, false));
    const anio = hoy.slice(0, 4);
    return {
      hoy,
      vacacionesDelAnio: vistas.filter((v) => v.tipo === 'VACATION' && v.estado === 'APPROVED' && v.desde.startsWith(anio)).reduce((a, v) => a + v.dias, 0),
      proximas: vistas.filter((v) => v.hasta >= hoy && v.estado !== 'REJECTED').reverse(),
      anteriores: vistas.filter((v) => v.hasta < hoy || v.estado === 'REJECTED'),
    };
  }

  async solicitar(actor: ActorAusencias, dto: SolicitarAusencia, companyId: number | null) {
    const motivo = String(dto.motivo ?? '').trim();
    const tipo = this.tipo(dto.tipo);
    if (tipo !== 'VACATION' && motivo.length < 3) throw new BadRequestException('Escribe el motivo del permiso.');
    const leave = await this.hr.createLeave(
      { type: tipo, startDate: String(dto.desde ?? ''), endDate: String(dto.hasta || dto.desde || ''), reason: motivo, horaDesde: dto.horaDesde, horaHasta: dto.horaHasta },
      actor.id,
      companyId,
    );
    return { id: leave.id, estado: leave.status };
  }

  cancelar(actor: ActorAusencias, id: number, companyId: number | null) {
    return this.hr.cancelLeave(id, actor.id, companyId);
  }

  async decidir(actor: ActorAusencias, id: number, dto: { aprobar?: boolean; motivo?: string }, companyId: number | null) {
    if (typeof dto?.aprobar !== 'boolean') throw new BadRequestException('Indica si se aprueba o se rechaza.');
    const leave = dto.aprobar
      ? await this.hr.approveLeave(id, actor.id, companyId)
      : await this.hr.rejectLeave(id, actor.id, dto.motivo, companyId);
    return { id: leave.id, estado: leave.status };
  }

  private tipo(valor: unknown): TipoAusencia {
    const t = String(valor || 'VACATION').toUpperCase() as TipoAusencia;
    if (!TIPOS_AUSENCIA.includes(t)) throw new BadRequestException('Tipo de ausencia no válido.');
    return t;
  }

  /**
   * Poner los días directamente, a varias personas a la vez y a cada una los suyos. Quedan autorizados. Lo que ya
   * tenía ausencia o ya se checó no se toca: se devuelve en `omitidos` para que quien asigna lo vea.
   */
  async asignar(actor: ActorAusencias, dto: AsignarAusencias, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    if (!administraAusencias(actor)) throw new ForbiddenException('Las vacaciones y permisos los asignan dirección y Recursos Humanos.');
    const tipo = this.tipo(dto?.tipo);
    const { horas, error } = horasDePermiso(dto?.horaDesde, dto?.horaHasta);
    if (error) throw new BadRequestException(error);
    if (horas && tipo === 'VACATION') throw new BadRequestException('Las vacaciones son de día completo. Para unas horas usa un permiso.');
    const porPersona = new Map<number, Set<string>>();
    for (const a of Array.isArray(dto?.asignaciones) ? dto.asignaciones : []) {
      const uid = Number(a?.userId);
      if (!Number.isSafeInteger(uid) || uid <= 0 || !Array.isArray(a.fechas)) throw new BadRequestException('Revisa las personas y sus días.');
      const set = porPersona.get(uid) ?? new Set<string>();
      for (const f of a.fechas) {
        if (!esFechaReal(f)) throw new BadRequestException('Hay una fecha no válida (AAAA-MM-DD).');
        set.add(f);
      }
      if (set.size > MAX_DIAS_AUSENCIA) throw new BadRequestException(`No se pueden asignar más de ${MAX_DIAS_AUSENCIA} días a una persona de una vez.`);
      if (set.size) porPersona.set(uid, set);
    }
    if (!porPersona.size) throw new BadRequestException('Elige al menos una persona y un día.');
    const personas = new Map((await this.personas(tenantId)).map((p) => [p.id, p]));
    for (const uid of porPersona.keys()) {
      if (!personas.has(uid)) throw new BadRequestException('Una de las personas no está activa en esta empresa.');
      if (!puedeConAusenciaDe(actor, uid)) throw new ForbiddenException('Tus propias vacaciones o permisos los autoriza dirección.');
    }
    const motivo = String(dto?.motivo ?? '').trim().slice(0, 500) || null;
    const todas = [...porPersona.values()].flatMap((s) => [...s]).sort();
    const festivos = new Set((await leerFestivos(this.prisma, tenantId, todas[0], todas[todas.length - 1])).map((f) => f.fecha));

    const creadas: Array<{ userId: number; id: number; desde: string; hasta: string }> = [];
    const omitidos: Array<{ userId: number; nombre: string; fecha: string; motivo: string }> = [];
    for (const [uid, set] of porPersona) {
      const persona = personas.get(uid)!;
      const fechas = [...set].sort();
      const nuevas = await this.prisma.$transaction(async (tx) => {
        // El mismo candado que usan las solicitudes: dos capturas a la vez no dejan días dobles.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${tenantId}::int, ${uid}::int)`;
        const rango = { gte: col(fechas[0]), lte: col(fechas[fechas.length - 1]) };
        const [previas, checadas] = await Promise.all([
          tx.leaveRequest.findMany({
            where: { companyId: tenantId, userId: uid, status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: rango.lte }, endDate: { gte: rango.gte } },
          }),
          tx.attendanceDay.findMany({ where: { companyId: tenantId, userId: uid, date: rango }, select: { date: true } }),
        ]);
        const conChecada = new Set(checadas.map((c) => iso(c.date)));
        const libres = fechas.filter((f) => {
          const choca = previas.find((p) => iso(p.startDate) <= f && iso(p.endDate) >= f && chocan(p, { horaDesde: horas?.desde, horaHasta: horas?.hasta }));
          const por = choca
            ? choca.status === 'PENDING'
              ? 'Tiene una solicitud por decidir'
              : `Ya tiene ${(ETIQUETA_AUSENCIA[choca.type as TipoAusencia] ?? 'permiso').toLowerCase()}`
            : !horas && conChecada.has(f)
              ? 'Ese día ya checó entrada'
              : null;
          if (por) omitidos.push({ userId: uid, nombre: persona.nombre, fecha: f, motivo: por });
          return !por;
        });
        const laborables = persona.horario?.dias?.length ? persona.horario.dias : LUN_VIE;
        const tramos = horas ? libres.map((f) => ({ desde: f, hasta: f })) : rangosDeFechas(libres);
        const out: Array<{ id: number; desde: string; hasta: string }> = [];
        for (const t of tramos) {
          const fila = await tx.leaveRequest.create({
            data: {
              companyId: tenantId,
              userId: uid,
              type: tipo as LeaveType,
              status: 'APPROVED',
              startDate: col(t.desde),
              endDate: col(t.hasta),
              days: horas ? 0 : diasQueCuentan(fechasDeRango(t), laborables, festivos),
              horaDesde: horas?.desde ?? null,
              horaHasta: horas?.hasta ?? null,
              reason: motivo,
              approvedById: actor.id,
              approvedAt: new Date(),
            },
          });
          out.push({ id: fila.id, ...t });
        }
        if (out.length) {
          await tx.auditLog.create({
            data: {
              entityType: 'LeaveRequest',
              entityId: out[0].id,
              action: 'AUSENCIA_ASIGNADA',
              changes: { userId: uid, tipo, tramos: out, horas, motivo },
              userId: actor.id,
              companyId: tenantId,
              source: 'ausencias',
            },
          });
        }
        return out;
      });
      creadas.push(...nuevas.map((n) => ({ userId: uid, ...n })));
      if (nuevas.length) {
        const cuando = nuevas.map((n) => tramo(n.desde, n.hasta)).join(', ');
        await this.avisar(uid, actor.id, tenantId, nuevas[0].id, `${ETIQUETA_AUSENCIA[tipo]}: ${cuando}`, horas ? `De ${horas.desde} a ${horas.hasta}. Ya está autorizado.` : 'Ya están autorizados: esos días no tienes que checar.');
      }
    }
    return { creadas, omitidos };
  }

  /** Quitar días ya puestos (o uno de en medio): lo demás se queda igual. */
  async quitar(actor: ActorAusencias, dto: { userId?: number; fechas?: string[]; motivo?: string }, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const uid = Number(dto?.userId);
    if (!Number.isSafeInteger(uid) || uid <= 0) throw new BadRequestException('Indica a quién se le quitan los días.');
    if (!administraAusencias(actor) || !puedeConAusenciaDe(actor, uid)) throw new ForbiddenException('Los días los quitan dirección o Recursos Humanos.');
    const fechas = [...new Set(dto?.fechas ?? [])].sort();
    if (!fechas.length || fechas.length > MAX_DIAS_AUSENCIA || !fechas.every(esFechaReal)) throw new BadRequestException('Elige los días que se quitan.');
    const quita = new Set(fechas);
    const persona = await this.prisma.user.findFirst({
      where: { id: uid, companyMemberships: { some: { companyId: tenantId } } },
      select: { horario: { select: { dias: true } } },
    });
    if (!persona) throw new NotFoundException('No encontramos a esa persona en la empresa.');
    const laborables = persona.horario?.dias?.length ? persona.horario.dias : LUN_VIE;

    const quitadas = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${tenantId}::int, ${uid}::int)`;
      const filas = await tx.leaveRequest.findMany({
        where: { companyId: tenantId, userId: uid, status: 'APPROVED', startDate: { lte: col(fechas[fechas.length - 1]) }, endDate: { gte: col(fechas[0]) } },
      });
      const out: string[] = [];
      for (const f of filas) {
        const suyas = fechasDeRango({ desde: iso(f.startDate), hasta: iso(f.endDate) });
        const fuera = suyas.filter((d) => quita.has(d));
        if (!fuera.length) continue;
        out.push(...fuera);
        const quedan = rangosDeFechas(suyas.filter((d) => !quita.has(d)));
        const festivos = new Set((await leerFestivos(this.prisma, tenantId, suyas[0], suyas[suyas.length - 1])).map((x) => x.fecha));
        const datos = (r: { desde: string; hasta: string }) => ({ startDate: col(r.desde), endDate: col(r.hasta), days: diasQueCuentan(fechasDeRango(r), laborables, festivos) });
        if (!quedan.length) await tx.leaveRequest.update({ where: { id: f.id }, data: { status: 'CANCELLED' } });
        else {
          await tx.leaveRequest.update({ where: { id: f.id }, data: datos(quedan[0]) });
          for (const r of quedan.slice(1)) {
            await tx.leaveRequest.create({
              data: { companyId: tenantId, userId: uid, type: f.type, status: 'APPROVED', reason: f.reason, approvedById: actor.id, approvedAt: new Date(), ...datos(r) },
            });
          }
        }
        await tx.auditLog.create({
          data: {
            entityType: 'LeaveRequest',
            entityId: f.id,
            action: 'AUSENCIA_QUITADA',
            previousData: { tipo: f.type, desde: suyas[0], hasta: suyas[suyas.length - 1] },
            changes: { userId: uid, fechas: fuera, quedan, motivo: String(dto?.motivo ?? '').trim() || null },
            userId: actor.id,
            companyId: tenantId,
            source: 'ausencias',
          },
        });
      }
      return [...new Set(out)].sort();
    });
    if (!quitadas.length) throw new BadRequestException('Esa persona no tiene días autorizados en esas fechas.');
    const cuando = rangosDeFechas(quitadas).map((r) => tramo(r.desde, r.hasta)).join(', ');
    await this.avisar(uid, actor.id, tenantId, uid, `Se quitaron tus días: ${cuando}`, 'Esos días vuelven a tu horario de siempre.');
    return { quitadas };
  }

  private async avisar(userId: number, actorId: number, companyId: number, id: number, title: string, message: string) {
    if (userId === actorId) return;
    await Promise.resolve(
      this.notifications?.createNotification({
        userId,
        type: 'RH_SOLICITUD_APROBADA',
        category: 'hr',
        title,
        message,
        triggerUserId: actorId,
        relatedEntityId: id,
        entityType: 'LeaveRequest',
        relatedUrl: '/erp/ausencias',
        priority: 'high',
        companyId,
        dedupeSeconds: 0,
      }),
    ).catch((e) => this.logger.warn(`Aviso de ausencia u${userId}: ${String(e?.message ?? e)}`));
  }
}
