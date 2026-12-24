import { BadRequestException, ConflictException, Injectable, Optional } from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { resolveAccessScheduleKey } from '../integra/access-schedule-defaults.js';
import { Prisma } from '@prisma/client';
import { candadoPagoSemana } from './pago-candado.js';
import { fraseDePagado, periodosVigentes } from './periodos/dias-pagados.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { CreateEmployeePaymentDto } from './dto/create-employee-payment.dto.js';
import { UpdateEmployeePaymentDto } from './dto/update-employee-payment.dto.js';
import { PERMISSIONS } from '../common/permissions.js';
import { generateEmployeePaymentsReportPdf } from './employee-payments-report-pdf.js';
import { AccountingService } from '../accounting/accounting.service.js';
import { AuditService } from '../audit/audit.service.js';
import { KPI_MAX_DIAS, KpisEquipoService } from '../me/kpis-equipo.service.js';
import { diasDelRango, horarioDePersona } from '../me/kpis-equipo.js';
import { workDateKey, workDateKeyOf, WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { NOMINA_SETTING_KEY, parsearConfigNomina } from './nomina-calendario.js';
import { leerFestivos } from '../festivos/festivos-datos.js';
import { comoLeToca } from '../festivos/festivos-reglas.js';
import {
  divisorDeHorario,
  esClavePeriodo,
  filaSugerencia,
  formulaSugerencia,
  ordenaSugerencias,
  minutosEsperados,
  periodoDeClave,
  periodoManual,
  periodosCalculados,
  periodoSugerencia,
  totalesSugerencia,
  ventanaDeCalculo,
  type ClavePeriodo,
} from './sugerencia-nomina.js';
import {
  avisosDeFila,
  filaPreNomina,
  horas,
  minutosPagables,
  resumenPreNomina,
} from './pre-nomina.js';
import {
  assertCompanyAccess,
  companyWhere,
  requireCompanyId,
  resolveRequiredCompanyId,
} from '../common/tenant/tenant-scope.js';
import { calculatePrenominaAmount } from './prenomina-amount.js';
import { pdfFechaHora, pdfPeriodo } from '../common/pdf/nexara-pdf-theme.js';

const STATUS = {
  BORRADOR: 'Borrador',
  PAGADO: 'Pagado',
  ANULADO: 'Anulado',
} as const;

@Injectable()
export class EmployeePaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
    private readonly audit: AuditService,
    private readonly kpis: KpisEquipoService,
    /** Jornada de la empresa para quien no tiene horario propio. Sin él, la de fábrica (10:00–18:00). */
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  private toDecimal(value?: string | number | null) {
    if (value === undefined || value === null) return null;
    const parsed = typeof value === 'number' ? value : Number(value);
    if (Number.isNaN(parsed)) return null;
    return new Prisma.Decimal(parsed);
  }

  private toDate(value?: string | null) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date;
  }

  /**
   * Minutos del periodo de un empleado — insumo para `totalMinutes`/`amount` del pago,
   * en vez de capturarlo a mano. No fuerza el monto: sugiere.
   *
   * Antes esto sumaba `AttendanceDay.totalMinutes`, que es entrada → salida en bruto: la
   * comida iba dentro (una hora al día por persona que nadie trabajó) y una jornada sin
   * salida arrastraba lo que arrastrara. Ahora manda el mismo cálculo que ve el jefe en
   * los indicadores: horas netas de comida, y tiempo extra **solo si alguien lo aprobó**.
   *
   * `totalMinutes` es lo pagable (neto + extra aprobado). El resto del desglose viaja
   * aparte para que la pantalla pueda decir de dónde salió cada cosa y qué falta revisar.
   */
  async calculateFromAttendance(
    viewer: { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean },
    userId: number,
    from: string,
    to: string,
    companyId?: number | null,
  ) {
    const fromDate = this.toDate(from);
    const toDate = this.toDate(to);
    if (!fromDate || !toDate) throw new BadRequestException('Rango de fechas inválido');
    if (fromDate > toDate) throw new BadRequestException('La fecha "desde" no puede ser posterior a "hasta"');

    const tenantId = requireCompanyId(companyId);
    const rango = { desde: from.slice(0, 10), hasta: to.slice(0, 10) };
    const datos = await this.kpis.getEquipo(viewer, tenantId, rango, userId);
    const fila = datos.personas[0];
    if (!fila) throw new BadRequestException('Usuario fuera de tu alcance');
    const t = fila.totales;

    // El día por día se sigue leyendo de `AttendanceDay`: la pantalla de pre-nómina de
    // contabilidad nombra por su fecha las jornadas que nadie cerró, y un número suelto
    // no le sirve para eso.
    const days = await this.prisma.attendanceDay.findMany({
      where: { userId, date: { gte: fromDate, lte: toDate }, ...companyWhere(tenantId) },
      orderBy: { date: 'asc' },
      select: { date: true, totalMinutes: true, isOpen: true },
    });
    const openDays = days.filter((d) => d.isOpen).map((d) => d.date);

    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { sueldoSemanal: true },
    });
    // Solo minutos APROBADO cuentan hacia el preview de nómina, y ya vienen sumados del
    // mismo cálculo que ve el jefe en los indicadores.
    const approvedOvertimeMinutes = t.minutosExtraAprobados;

    const sueldoSemanal = profile?.sueldoSemanal != null ? Number(profile.sueldoSemanal) : null;
    // `minutosLaborados` es el tiempo neto de comida y ya lleva dentro el extra. Lo ordinario se topa
    // a lo que su horario esperaba (lo de más sin aprobar no se paga) y la extra aprobada va al doble
    // hasta 9 h por semana y al triple después.
    const divisor = divisorDeHorario(fila.horario);
    const esperados = minutosEsperados(divisor, rango.desde, rango.hasta);
    const suggested = calculatePrenominaAmount({
      sueldoSemanal,
      minutosLaborados: t.minutosLaborados,
      minutosExtraAprobados: approvedOvertimeMinutes,
      minutosEsperados: esperados,
      semanas: semanasDe(rango.desde, rango.hasta),
      // Mismo divisor que el control semanal: el minuto de quien trabaja 48 h no vale lo de 40 h.
      minutosSemanaOrdinaria: Math.round(divisor.horasSemanales * 60),
    });

    return {
      userId,
      from: rango.desde,
      to: rango.hasta,
      daysWithAttendance: t.diasConJornada,
      /** Lo pagable: lo ordinario hasta lo esperado + la extra aprobada (lo laborado ya la trae dentro). */
      totalMinutes: minutosPagables(t, esperados),
      totalHours: horas(minutosPagables(t, esperados)),
      minutosEsperados: esperados,
      /** El desglose, para que la pantalla no tenga que adivinar. */
      minutosLaborados: t.minutosLaborados,
      minutosProductivos: t.minutosProductivos,
      minutosInactivos: t.minutosInactivos,
      productividadPct: t.productividadPct,
      minutosExtraCalculados: t.minutosExtra,
      minutosExtraAprobados: t.minutosExtraAprobados,
      minutosExtraPendientes: t.minutosExtraPendientes,
      diasExtraPendientes: t.diasExtraPendientes,
      retardos: t.retardos,
      minutosTarde: t.minutosTarde,
      diasSinChecada: t.diasSinChecada,
      /** Jornadas que nadie cerró: sus horas son una estimación, no una medición. */
      openDays: openDays.map((d) => d.toISOString().slice(0, 10)),
      jornadasSinSalida: t.jornadasSinSalida,
      byDay: days.map((d) => ({
        date: d.date.toISOString().slice(0, 10),
        minutes: d.totalMinutes,
        isOpen: d.isOpen,
      })),
      approvedOvertimeMinutes,
      suggestedAmount: suggested.suggestedAmount,
      suggestedBreakdown: suggested,
      sueldoSemanal,
      avisos: avisosDeFila(t),
    };
  }

  /**
   * Pre-nómina del periodo: una fila por persona con lo que de verdad se trabajó.
   *
   * Es el paso que faltaba entre «el jefe mira los indicadores» y «alguien captura los
   * pagos»: las mismas horas de los KPI, el tiempo extra aprobado aparte del calculado, y
   * lo que ya esté capturado en `EmployeePayment` para ese periodo.
   */
  async preNomina(
    viewer: { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean },
    rango: { desde: string; hasta: string },
    companyId?: number | null,
    opciones: { verMontos?: boolean; conDias?: boolean } = {},
  ) {
    // Si la empresa dejó «Pagos a personal» para pocos roles, quien no lo ve tampoco ve aquí lo
    // capturado: ni se consulta. Las horas y los avisos no cambian.
    const verMontos = opciones.verMontos !== false;
    const datos = await this.kpis.getEquipo(viewer, companyId ?? null, rango, null, { conDias: opciones.conDias });
    const userIds = datos.personas.map((p) => p.persona.id);

    const [personas, pagos] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: userIds.length ? userIds : [-1] } },
        select: { id: true, employeeNumber: true },
      }),
      verMontos
        ? this.prisma.employeePayment.findMany({
            where: {
              userId: { in: userIds.length ? userIds : [-1] },
              deletedAt: null,
              periodFrom: { gte: this.toDate(rango.desde) ?? undefined },
              periodTo: { lte: this.toDate(rango.hasta) ?? undefined },
              ...companyWhere(companyId ?? null),
            },
            select: { userId: true, amount: true },
          })
        : Promise.resolve([] as Array<{ userId: number; amount: unknown }>),
    ]);

    const numeroPor = new Map(personas.map((p) => [p.id, p.employeeNumber]));
    const pagosPor = new Map<number, Array<{ amount: number }>>();
    for (const p of pagos) {
      const lista = pagosPor.get(p.userId) ?? [];
      lista.push({ amount: Number(p.amount) || 0 });
      pagosPor.set(p.userId, lista);
    }

    const filas = datos.personas.map((p) =>
      filaPreNomina({
        userId: p.persona.id,
        nombre: p.persona.nombre,
        puesto: p.persona.puesto,
        numeroEmpleado: numeroPor.get(p.persona.id) ?? null,
        horario: p.horario.etiqueta,
        totales: p.totales,
        pagos: pagosPor.get(p.persona.id) ?? [],
      }),
    );

    return {
      desde: rango.desde,
      hasta: rango.hasta,
      generadoAt: datos.generadoAt,
      scope: datos.scope,
      supuestos: datos.supuestos,
      filas,
      resumen: resumenPreNomina(filas),
      /** `true` cuando esta empresa reserva los montos de pagos y a quien consulta no le tocan. */
      montosOcultos: !verMontos,
      /** Solo con `conDias`: el día por día de cada persona, para las hojas diarias del Excel. */
      personasDias: opciones.conDias
        ? datos.personas.map((p) => ({
            userId: p.persona.id,
            nombre: p.persona.nombre,
            puesto: p.persona.puesto,
            numeroEmpleado: numeroPor.get(p.persona.id) ?? null,
            dias: p.dias ?? [],
          }))
        : undefined,
    };
  }

  /**
   * Sugerencia de nómina: horas laboradas contra productivas puestas en pesos, por persona.
   *
   * Solo lectura. Las horas son las de los KPI (mismo alcance que la pre-nómina, sin inactivos
   * ni cuentas que no son empleados); el sueldo es `UserProfile.sueldoSemanal`. Quien no tiene
   * sueldo o no checó sale igual, con el motivo. Las cuentas viven en `sugerencia-nomina.ts`.
   */
  async sugerenciaNomina(
    viewer: { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean },
    opciones: { desde?: string; hasta?: string; periodo?: 'vigente' | 'anterior' | ClavePeriodo },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const ahora = new Date();
    const hoy = workDateKey(ahora);
    // «A la fecha» incluye hoy cuando la jornada ya terminó (18:00 en Ciudad de México).
    const incluyeHoy = minutosDelDiaEnMexico(ahora) >= FIN_DE_JORNADA_MIN;

    const ajustes = await this.prisma.systemSetting.findMany({
      where: { key: NOMINA_SETTING_KEY, OR: [{ companyId: null }, { companyId: tenantId }] },
      select: { companyId: true, value: true },
    });
    const propio = ajustes.find((a) => a.companyId === tenantId) ?? ajustes.find((a) => a.companyId == null);
    const calendario = parsearConfigNomina(propio?.value);

    let periodo;
    if (opciones.desde && opciones.hasta) {
      if (diasDelRango(opciones.desde, opciones.hasta).length > KPI_MAX_DIAS) {
        throw new BadRequestException(`El rango máximo es de ${KPI_MAX_DIAS} días`);
      }
      periodo = periodoManual(opciones.desde, opciones.hasta);
    } else if (esClavePeriodo(opciones.periodo)) {
      periodo = periodoDeClave(hoy, opciones.periodo, calendario);
    } else {
      periodo = periodoSugerencia(hoy, calendario, opciones.periodo ?? 'vigente');
    }

    const rango = { desde: periodo.desde, hasta: periodo.hasta };
    const ventana = ventanaDeCalculo(rango, hoy, null, incluyeHoy);
    // Lo laborado se corta donde se corta lo esperado (09-11): hoy a media jornada sumaba horas contra
    // días que todavía no se exigían, y un lunes salía «Sugerido al 8 nov» de una semana que empieza el 9.
    const datos = await this.kpis.getEquipo(
      viewer,
      tenantId,
      ventana.dias > 0 ? { desde: rango.desde, hasta: ventana.hasta } : rango,
      null,
    );
    const userIds = datos.personas.map((p) => p.persona.id);
    const ids = userIds.length ? userIds : [-1];
    const festivos = await leerFestivos(this.prisma, tenantId, rango.desde, rango.hasta);

    const [usuarios, perfiles] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, employeeNumber: true, fechaIngreso: true },
      }),
      this.prisma.userProfile.findMany({
        where: { userId: { in: ids } },
        select: { userId: true, sueldoSemanal: true },
      }),
    ]);
    const usuarioPor = new Map(usuarios.map((u) => [u.id, u]));
    const sueldoPor = new Map(
      perfiles.map((p) => [p.userId, p.sueldoSemanal != null ? Number(p.sueldoSemanal) : null]),
    );

    const filas = ordenaSugerencias(
      datos.personas.map((p) => {
        const u = usuarioPor.get(p.persona.id);
        return filaSugerencia({
          userId: p.persona.id,
          nombre: p.persona.nombre,
          puesto: p.persona.puesto,
          numeroEmpleado: u?.employeeNumber ?? null,
          horario: p.horario,
          totales: ventana.dias > 0 ? p.totales : { ...p.totales, minutosLaborados: 0, minutosProductivos: 0 },
          sueldoSemanal: sueldoPor.get(p.persona.id) ?? null,
          periodo: rango,
          hoy,
          incluyeHoy,
          // Día de calendario: se lee tal cual, sin pasarlo por la hora de México (caía un día antes).
          fechaIngreso: u?.fechaIngreso ? workDateKeyOf(u.fechaIngreso) : null,
          diasSinExigir: festivos.filter((f) => !comoLeToca(f, { userId: p.persona.id }).trabaja).map((f) => f.fecha),
        });
      }),
    );

    return {
      // «A la fecha» corta en `calculadoHasta` (hoy después de las 18:00; si no, ayer); «periodo completo», en `hasta`.
      periodo: { ...periodo, enCurso: ventana.enCurso, calculadoHasta: ventana.hasta },
      // Lo que ofrece el selector, ya con sus fechas y su día de pago.
      periodos: periodosCalculados(hoy, calendario).map(({ clave, desde, hasta, etiqueta, pagoEl }) => ({
        clave,
        desde,
        hasta,
        etiqueta,
        pagoEl,
      })),
      generadoAt: datos.generadoAt,
      scope: datos.scope,
      formula: formulaSugerencia(),
      filas,
      totales: totalesSugerencia(filas),
    };
  }

  /**
   * Horario de una persona para la nómina: su plantilla, lo que alguien le escribió encima y la
   * jornada de su empresa (lo mismo que leen KPIs, comida y supervisión). Si algo falla, la
   * jornada de oficina de siempre (L–V, 8 h).
   */
  private async horarioParaNomina(userId: number): Promise<{ etiqueta?: string | null; jornadaOrdinariaMin: number | null; dias: readonly number[]; personalizado: boolean }> {
    const oficina = { jornadaOrdinariaMin: 480, dias: [1, 2, 3, 4, 5], personalizado: false };
    try {
      const u = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          isActive: true,
          roleKey: true,
          tipoContrato: true,
          role: { select: { orgRoleKey: true } },
          horario: { select: { horaEntrada: true, horaSalida: true, dias: true, graciaMin: true, jornadaOrdinariaMin: true } },
        },
      });
      if (!u) return oficina;
      const plantilla = resolveAccessScheduleKey({
        isActive: u.isActive ?? true,
        roleKey: u.roleKey,
        orgRoleKey: u.role?.orgRoleKey ?? null,
        tipoContrato: u.tipoContrato,
      });
      const jornadaEmpresa = (await this.parametros?.jornadaDeUsuario(userId).catch(() => null)) ?? null;
      const h = horarioDePersona(plantilla, u.horario ?? null, jornadaEmpresa);
      return { etiqueta: plantilla, jornadaOrdinariaMin: h.jornadaOrdinariaMin, dias: h.diasLaborables, personalizado: h.personalizado };
    } catch {
      return oficina;
    }
  }

  /**
   * El cálculo crudo de siempre: `AttendanceDay` entrada → salida, con la comida dentro.
   *
   * Sigue aquí porque `previewPeriod` recorre a toda la plantilla de la empresa, y el
   * cálculo bueno (`calculateFromAttendance`) pasa por el organigrama: quien lleva
   * contabilidad o RH no suele tener gente a su cargo, así que con el alcance de la
   * pizarra la vista se le quedaría vacía. Unificar los dos cálculos es el siguiente
   * paso, y toca la pantalla de contabilidad: no se hace a escondidas desde aquí.
   */
  private async calculoCrudoDePeriodo(
    userId: number,
    fromDate: Date,
    toDate: Date,
    tenantId: number,
  ) {
    const days = await this.prisma.attendanceDay.findMany({
      where: { userId, date: { gte: fromDate, lte: toDate }, ...companyWhere(tenantId) },
      orderBy: { date: 'asc' },
      select: { date: true, totalMinutes: true, isOpen: true },
    });

    const totalMinutes = days.reduce((sum, d) => sum + d.totalMinutes, 0);
    const openDays = days.filter((d) => d.isOpen).map((d) => d.date);

    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { sueldoSemanal: true },
    });
    const overtime = await this.prisma.overtimeApproval.findMany({
      where: {
        userId,
        estado: 'APROBADO',
        fecha: { gte: fromDate, lte: toDate },
        ...companyWhere(tenantId),
      },
      select: { minutos: true },
    });
    // Solo minutos APROBADO cuentan hacia el preview de nómina.
    const approvedOvertimeMinutes = overtime.reduce((s, r) => s + (r.minutos || 0), 0);

    const sueldoSemanal = profile?.sueldoSemanal != null ? Number(profile.sueldoSemanal) : null;
    // Lo esperado sale del horario de la persona (PAR-04), con el mismo divisor que la sugerencia
    // buena y el control semanal: antes se suponía la jornada de oficina (L–V, 8 h) para todos.
    const divisor = divisorDeHorario(await this.horarioParaNomina(userId));
    const desde = fromDate.toISOString().slice(0, 10);
    const hasta = toDate.toISOString().slice(0, 10);
    const suggested = calculatePrenominaAmount({
      sueldoSemanal,
      minutosLaborados: totalMinutes,
      minutosExtraAprobados: approvedOvertimeMinutes,
      minutosEsperados: minutosEsperados(divisor, desde, hasta),
      semanas: semanasDe(desde, hasta),
      minutosSemanaOrdinaria: Math.round(divisor.horasSemanales * 60),
    });

    return {
      userId,
      from: fromDate.toISOString().slice(0, 10),
      to: toDate.toISOString().slice(0, 10),
      daysWithAttendance: days.length,
      totalMinutes,
      totalHours: Math.round((totalMinutes / 60) * 100) / 100,
      openDays: openDays.map((d) => d.toISOString().slice(0, 10)),
      byDay: days.map((d) => ({
        date: d.date.toISOString().slice(0, 10),
        minutes: d.totalMinutes,
        isOpen: d.isOpen,
      })),
      approvedOvertimeMinutes,
      suggestedAmount: suggested.suggestedAmount,
      suggestedBreakdown: suggested,
      sueldoSemanal,
    };
  }

  /**
   * Vista de pre-nómina por periodo: minutos, extras APROBADOS y monto sugerido
   * por persona activa de la empresa.
   */
  async previewPeriod(from: string, to: string, companyId?: number | null, userIds?: number[]) {
    const tenantId = requireCompanyId(companyId);
    const fromDate = this.toDate(from);
    const toDate = this.toDate(to);
    if (!fromDate || !toDate || fromDate > toDate) {
      throw new BadRequestException('Rango de fechas inválido');
    }

    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId: tenantId } },
        ...(userIds?.length ? { id: { in: userIds } } : {}),
      },
      select: { id: true, nombre: true, email: true, puesto: true },
      orderBy: { nombre: 'asc' },
    });

    const rows = [];
    for (const u of users) {
      const calc = await this.calculoCrudoDePeriodo(u.id, fromDate, toDate, tenantId);
      rows.push({
        ...calc,
        nombre: u.nombre,
        email: u.email,
        puesto: u.puesto,
      });
    }

    return {
      from: fromDate.toISOString().slice(0, 10),
      to: toDate.toISOString().slice(0, 10),
      count: rows.length,
      rows,
    };
  }

  /** Crea un batch de EmployeePayment en estado Borrador a partir del preview. */
  async createBorradorBatch(
    currentUser: { id: number },
    from: string,
    to: string,
    companyId?: number | null,
    userIds?: number[],
  ) {
    const preview = await this.previewPeriod(from, to, companyId, userIds);
    const created: any[] = [];
    const skipped: Array<{ userId: number; reason: string }> = [];
    const tenantId = requireCompanyId(companyId);
    // FIN-06: un periodo que se encima con un pago que ya existe (no anulado) no se vuelve a generar;
    // antes la prenómina y el control semanal podían pagar la misma semana dos veces.
    const desde = new Date(`${preview.from}T00:00:00.000Z`);
    const hasta = new Date(`${preview.to}T23:59:59.999Z`);
    const encimados = await this.prisma.employeePayment.findMany({
      where: {
        companyId: tenantId,
        deletedAt: null,
        status: { not: STATUS.ANULADO },
        userId: { in: preview.rows.map((r) => r.userId) },
        periodFrom: { lte: hasta },
        periodTo: { gte: desde },
      },
      select: { userId: true, periodFrom: true, periodTo: true },
    });
    const conPago = new Map(encimados.map((e) => [e.userId, e]));

    for (const row of preview.rows) {
      if (row.suggestedAmount == null || row.suggestedAmount <= 0) {
        skipped.push({ userId: row.userId, reason: 'sin monto sugerido' });
        continue;
      }
      const ya = conPago.get(row.userId);
      if (ya) {
        skipped.push({
          userId: row.userId,
          reason: `ya tiene un pago del ${ya.periodFrom.toISOString().slice(0, 10)} al ${ya.periodTo.toISOString().slice(0, 10)}`,
        });
        continue;
      }
      const payment = await this.create(
        currentUser,
        {
          userId: row.userId,
          periodFrom: preview.from,
          periodTo: preview.to,
          amount: row.suggestedAmount,
          totalMinutes: row.totalMinutes,
          concepto: `Pre-nómina ${preview.from} → ${preview.to}`,
          note: `Extras aprobados: ${row.approvedOvertimeMinutes} min`,
          status: STATUS.BORRADOR,
        } as any,
        [],
        companyId,
      );
      created.push(payment);
    }

    return { from: preview.from, to: preview.to, created: created.length, skipped, payments: created };
  }

  private canViewAll(user: { isSuperAdmin?: boolean; permissions?: string[] }) {
    return Boolean(user?.isSuperAdmin || user?.permissions?.includes(PERMISSIONS.CONTABILIDAD_MANAGE));
  }

  private normalizeStatus(value?: string | null): string {
    const raw = String(value || STATUS.PAGADO).trim().toLowerCase();
    if (['borrador', 'draft', 'pendiente'].includes(raw)) return STATUS.BORRADOR;
    if (['anulado', 'cancelado', 'void'].includes(raw)) return STATUS.ANULADO;
    return STATUS.PAGADO;
  }

  async findAll(
    user: { id: number; departmentId: number; isSuperAdmin?: boolean; permissions?: string[] },
    filters: { from?: string; to?: string; userId?: number; status?: string },
    query?: PaginationQueryDto,
    companyId?: number | null,
  ) {
    const fromDate = this.toDate(filters.from);
    const toDate = this.toDate(filters.to);
    if ((filters.from && !fromDate) || (filters.to && !toDate)) {
      throw new BadRequestException('Rango de fechas no válido');
    }
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('Rango de fechas no válido');
    }

    const where: Prisma.EmployeePaymentWhereInput = {
      deletedAt: null,
      ...companyWhere(companyId ?? null),
    };
    if (fromDate || toDate) {
      where.periodFrom = fromDate ? { gte: fromDate } : undefined;
      where.periodTo = toDate ? { lte: toDate } : undefined;
    }
    if (filters.userId) where.userId = filters.userId;
    if (filters.status) where.status = this.normalizeStatus(filters.status);

    if (!this.canViewAll(user)) {
      where.user = { departmentId: user.departmentId };
    }

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.employeePayment.findMany({
          where,
          include: { user: true, createdBy: true },
          orderBy: { createdAt: 'desc' },
          skip: query.skip,
          take: query.take,
        }),
        this.prisma.employeePayment.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }

    return this.prisma.employeePayment.findMany({
      where,
      include: { user: true, createdBy: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(
    currentUser: { id: number },
    dto: CreateEmployeePaymentDto & { concepto?: string; status?: string },
    evidenceUrls: string[] = [],
    companyId?: number | null,
  ) {
    const userId = Number(dto.userId);
    if (!userId || Number.isNaN(userId)) {
      throw new BadRequestException('Empleado no válido');
    }
    const periodFrom = this.toDate(dto.periodFrom);
    const periodTo = this.toDate(dto.periodTo);
    if (!periodFrom || !periodTo || periodFrom > periodTo) {
      throw new BadRequestException('Rango de fechas no válido');
    }
    const amount = this.toDecimal(dto.amount);
    if (!amount || Number(amount) <= 0) {
      throw new BadRequestException('Monto no válido');
    }
    const totalMinutes =
      dto.totalMinutes && !Number.isNaN(dto.totalMinutes) ? Math.max(0, Math.round(dto.totalMinutes)) : 0;
    const status = this.normalizeStatus(dto.status || STATUS.PAGADO);
    const concepto =
      (dto as any).concepto?.trim() ||
      dto.note?.trim() ||
      'Pago a empleado';
    const wantsPaid = status === STATUS.PAGADO;
    const tenantId = await resolveRequiredCompanyId(this.prisma, companyId);
    // Antes de crearlo: si no, quedaría un Borrador que nadie pidió.
    if (wantsPaid) await this.exigirSinPagosParciales(this.prisma, tenantId, { userId, periodFrom, periodTo });

    const created = await this.prisma.employeePayment.create({
      data: {
        userId,
        periodFrom,
        periodTo,
        totalMinutes,
        amount,
        concepto: concepto.slice(0, 255),
        note: dto.note?.trim() || null,
        status: wantsPaid ? STATUS.BORRADOR : status,
        paidAt: null,
        contabilidadRef: null,
        companyId: tenantId,
        evidenceUrls,
        createdById: currentUser.id || null,
      },
      include: { user: true, createdBy: true },
    });

    if (wantsPaid && currentUser.id) {
      return this.markPagado(created.id, currentUser.id, tenantId);
    }

    await this.audit
      .log({ entityType: 'EmployeePayment', entityId: created.id, action: 'CREATE', changes: { status } }, currentUser.id)
      .catch(() => undefined);
    return created;
  }

  async update(
    id: number,
    dto: UpdateEmployeePaymentDto,
    evidenceUrls?: string[],
    actorId?: number,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.employeePayment.findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Pago');
    if (existing.status === STATUS.ANULADO) {
      throw new BadRequestException('No se puede editar un pago anulado');
    }

    const aPagado = dto.status !== undefined && this.normalizeStatus(dto.status) === STATUS.PAGADO;
    // Nació de la pestaña «Pago»: su importe es lo que de verdad se pagó. Se puede anotar o anular.
    if (dto.amount !== undefined || dto.userId !== undefined || dto.periodFrom !== undefined || dto.periodTo !== undefined || (dto.status !== undefined && this.normalizeStatus(dto.status) === STATUS.BORRADOR)) {
      const ligados = await this.prisma.nominaPagoRegistro.count({ where: { employeePaymentId: id, companyId: tenantId } });
      const cambia =
        (dto.amount !== undefined && Number(dto.amount) !== Number(existing.amount)) ||
        (dto.userId !== undefined && Number(dto.userId) !== existing.userId) ||
        (dto.periodFrom !== undefined && String(dto.periodFrom).slice(0, 10) !== existing.periodFrom.toISOString().slice(0, 10)) ||
        (dto.periodTo !== undefined && String(dto.periodTo).slice(0, 10) !== existing.periodTo.toISOString().slice(0, 10)) ||
        (dto.status !== undefined && existing.status === STATUS.PAGADO && this.normalizeStatus(dto.status) === STATUS.BORRADOR);
      const dePeriodo = cambia ? await this.prisma.nominaPagoPeriodo.count({ where: { employeePaymentId: id, companyId: tenantId, anuladoAt: null } }) : 0;
      if (dePeriodo) throw new ConflictException('Este pago viene de «Pagar un periodo»: no se cambia aquí. Si está mal, anúlalo y regístralo otra vez.');
      if (ligados && cambia) {
        throw new ConflictException('Este pago viene de la pestaña «Pago»: no se cambia aquí. Si está mal, anúlalo y regístralo otra vez.');
      }
    }

    // Ya tiene póliza: con otro importe o persona, la contabilidad diría una cosa y el pago otra.
    if (
      existing.status === STATUS.PAGADO &&
      existing.journalEntryId &&
      ((dto.amount !== undefined && Number(dto.amount) !== Number(existing.amount)) ||
        (dto.userId !== undefined && Number(dto.userId) !== existing.userId))
    ) {
      throw new ConflictException('Este pago ya está pagado y contabilizado: el importe y la persona no se cambian. Si está mal, anúlalo y regístralo otra vez.');
    }

    const data: Prisma.EmployeePaymentUpdateInput = {};
    if (dto.userId !== undefined) {
      const userId = Number(dto.userId);
      if (!userId || Number.isNaN(userId)) throw new BadRequestException('Empleado no válido');
      data.user = { connect: { id: userId } };
    }
    if (dto.periodFrom !== undefined || dto.periodTo !== undefined) {
      const periodFrom = this.toDate(dto.periodFrom ?? existing.periodFrom.toISOString().slice(0, 10));
      const periodTo = this.toDate(dto.periodTo ?? existing.periodTo.toISOString().slice(0, 10));
      if (!periodFrom || !periodTo || periodFrom > periodTo) {
        throw new BadRequestException('Rango de fechas no válido');
      }
      data.periodFrom = periodFrom;
      data.periodTo = periodTo;
    }
    if (dto.amount !== undefined) {
      const amount = this.toDecimal(dto.amount);
      if (!amount || Number(amount) <= 0) throw new BadRequestException('Monto no válido');
      data.amount = amount;
    }
    if (dto.totalMinutes !== undefined) {
      data.totalMinutes = Math.max(0, Math.round(Number(dto.totalMinutes) || 0));
    }
    if (dto.concepto !== undefined) data.concepto = dto.concepto.trim().slice(0, 255);
    if (dto.note !== undefined) data.note = dto.note?.trim() || null;
    if (dto.status !== undefined) {
      const status = this.normalizeStatus(dto.status);
      // «Pagado» lo pone `markPagado`, con su candado y su póliza.
      if (status !== STATUS.PAGADO) data.status = status;
      if (status === STATUS.ANULADO) {
        data.paidAt = null;
      }
    }
    if (evidenceUrls?.length) {
      data.evidenceUrls = [...(existing.evidenceUrls || []), ...evidenceUrls];
    }
    if (data.status === STATUS.ANULADO && existing.status !== STATUS.ANULADO) {
      await this.anularConPoliza(existing, actorId ?? null, tenantId);
    }

    const updated = await this.prisma.employeePayment.update({
      where: { id },
      data,
      include: { user: true, createdBy: true },
    });

    if (aPagado && (existing.status !== STATUS.PAGADO || !existing.journalEntryId)) {
      return this.markPagado(id, actorId, tenantId);
    }

    await this.audit
      .log({ entityType: 'EmployeePayment', entityId: id, action: 'UPDATE', changes: dto }, actorId)
      .catch(() => undefined);
    return updated;
  }

  async markPagado(id: number, actorId?: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.employeePayment.findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Pago');
    if (existing.status === STATUS.ANULADO) {
      throw new BadRequestException('No se puede pagar un registro anulado');
    }

    // Se aparta antes de la póliza: ni dos «Marcar pagado» a la vez ni la pestaña «Pago» pagan doble.
    const anterior = existing.status;
    if (anterior !== STATUS.PAGADO) {
      const apartado = await this.prisma.$transaction(async (tx) => {
        await candadoPagoSemana(tx, tenantId, existing.periodFrom.toISOString().slice(0, 10), existing.userId);
        await this.exigirSinPagosParciales(tx, tenantId, existing, id);
        return tx.employeePayment.updateMany({
          where: { id, companyId: tenantId, status: anterior, deletedAt: null },
          data: { status: STATUS.PAGADO, paidAt: existing.paidAt || new Date() },
        });
      });
      if (!apartado.count) throw new ConflictException('Ese pago acaba de cambiar; actualiza la lista');
    }

    let journalEntryId = existing.journalEntryId;
    let contabilidadRef = existing.contabilidadRef;
    if (!journalEntryId && actorId) {
      try {
        const entry = await this.accounting.postOperationalDisbursement({
          kind: 'payroll',
          entityId: id,
          amount: Number(existing.amount),
          date: existing.paidAt || existing.periodTo,
          description: `Pago a empleado #${id}: ${existing.concepto || existing.note || 'Pago'}`,
          userId: actorId,
          // Sin la empresa, la póliza automática fallaba con 403 al contabilizarse
          // y "marcar pagado" reventaba entero.
          companyId: tenantId,
        });
        journalEntryId = entry.id;
        contabilidadRef = entry.entryNumber;
      } catch (error) {
        if (anterior !== STATUS.PAGADO) {
          await this.prisma.employeePayment
            .updateMany({ where: { id, companyId: tenantId, journalEntryId: null }, data: { status: anterior, paidAt: existing.paidAt } })
            .catch(() => undefined);
        }
        throw error;
      }
    }

    const updated = await this.prisma.employeePayment.update({
      where: { id },
      data: {
        status: STATUS.PAGADO,
        paidAt: existing.paidAt || new Date(),
        journalEntryId: journalEntryId ?? undefined,
        contabilidadRef: contabilidadRef || `PAG-${id}-${workDateKey(new Date())}`,
      },
      include: { user: true, createdBy: true, journalEntry: true },
    });
    await this.audit
      .log(
        {
          entityType: 'EmployeePayment',
          entityId: id,
          action: 'MARK_PAID',
          changes: { journalEntryId, contabilidadRef },
        },
        actorId,
      )
      .catch(() => undefined);
    return updated;
  }

  /** Con un pago a medias en la pestaña «Pago», marcarlo aquí pagaría dos veces esa parte. */
  private async exigirSinPagosParciales(
    tx: Prisma.TransactionClient,
    companyId: number,
    pago: { userId: number; periodFrom: Date; periodTo: Date },
    propioId?: number,
  ) {
    const rango = { userIds: [pago.userId], desde: pago.periodFrom.toISOString().slice(0, 10), hasta: pago.periodTo.toISOString().slice(0, 10) };
    const [enPeriodo] = await periodosVigentes(tx, companyId, rango, propioId);
    if (enPeriodo) throw new ConflictException(`${fraseDePagado(enPeriodo)}, en un pago por periodo. No se paga dos veces.`);
    const sueltos = await tx.nominaPagoRegistro.findMany({
      where: { companyId, userId: pago.userId, employeePaymentId: null, semana: { inicio: pago.periodFrom, fin: pago.periodTo } },
      select: { monto: true },
    });
    if (!sueltos.length) return;
    const total = sueltos.reduce((s, r) => s + Number(r.monto), 0).toFixed(2);
    throw new ConflictException(`Ya hay $${total} pagados en la pestaña «Pago» de esa semana. Termina de pagarlo ahí.`);
  }

  /**
   * FIN-09: anular o borrar un pago ya contabilizado deja su salida de banco en el libro. Antes de
   * anularlo se revierte su póliza con contrapóliza; si no se puede (periodo cerrado), no se anula y
   * se dice por qué. Un pago sin póliza (borrador) pasa igual que antes.
   */
  /**
   * Anula primero (con candado sobre el estado y la póliza que se leyeron) y luego revierte la póliza.
   * Si la reversa falla, el pago regresa a como estaba: nunca queda «Pagado» con la póliza revertida
   * ni «Anulado» con la salida de banco viva. El candado también frena a un «Marcar pagado» que
   * estuviera asentando la póliza al mismo tiempo (revisión del 04-12).
   */
  private async anularConPoliza(
    existing: { id: number; status: string; paidAt: Date | null; deletedAt?: Date | null; journalEntryId: number | null; createdById?: number | null },
    actorId: number | null,
    tenantId: number,
    extra: { deletedAt?: Date } = {},
  ) {
    const apartado = await this.prisma.employeePayment.updateMany({
      where: { id: existing.id, companyId: tenantId, status: existing.status, journalEntryId: existing.journalEntryId },
      data: { status: STATUS.ANULADO, paidAt: null, ...extra },
    });
    if (!apartado.count) throw new ConflictException('Ese pago acaba de cambiar; actualiza la lista');
    try {
      await this.revertirPolizaDelPago(existing, actorId, tenantId);
    } catch (err) {
      await this.prisma.employeePayment
        .updateMany({
          where: { id: existing.id, companyId: tenantId, status: STATUS.ANULADO },
          data: { status: existing.status, paidAt: existing.paidAt, deletedAt: existing.deletedAt ?? null },
        })
        .catch(() => undefined);
      throw err;
    }
    // Sus recibos de nómina dejan de valer (no se borran: quedan anulados con motivo).
    await this.prisma.nominaRecibo
      .updateMany({
        where: { companyId: tenantId, employeePaymentId: existing.id, estado: { not: 'ANULADO' } },
        data: { estado: 'ANULADO', anuladoAt: new Date(), anuladoPorId: actorId, motivoAnulacion: 'Se anuló el pago en la lista de pagos' },
      })
      .catch(() => undefined);
  }

  private async revertirPolizaDelPago(
    existing: { id: number; journalEntryId: number | null; createdById?: number | null },
    actorId: number | null,
    tenantId: number,
  ) {
    if (!existing.journalEntryId) return;
    const poliza = await this.prisma.journalEntry.findFirst({
      where: { id: existing.journalEntryId, companyId: tenantId },
      select: { id: true, status: true },
    });
    if (!poliza || poliza.status !== 'POSTED') return;
    // La contrapóliza va a nombre de quien anula; sin sesión no se anula algo contabilizado.
    if (!actorId) throw new BadRequestException('Para anular un pago contabilizado hace falta saber quién lo anula');
    await this.accounting.reverseJournalEntry(poliza.id, actorId, tenantId);
  }

  async remove(id: number, actorId?: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.employeePayment.findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Pago');
    await this.anularConPoliza(existing, actorId ?? null, tenantId, { deletedAt: new Date() });
    const updated = await this.prisma.employeePayment.update({
      where: { id },
      data: { deletedAt: new Date(), status: STATUS.ANULADO },
      include: { user: true, createdBy: true },
    });
    await this.audit
      .log({ entityType: 'EmployeePayment', entityId: id, action: 'DELETE' }, actorId)
      .catch(() => undefined);
    return updated;
  }

  async analytics(
    user: { id: number; departmentId: number; isSuperAdmin?: boolean; permissions?: string[] },
    filters: { from?: string; to?: string; userId?: number },
    companyId?: number | null,
  ) {
    const rows = (await this.findAll(user, filters, undefined, companyId)) as Array<{
      id: number;
      amount: any;
      status: string;
      concepto: string | null;
      note: string | null;
      periodFrom: Date;
      periodTo: Date;
      user?: { nombre?: string | null } | null;
      userId: number;
    }>;

    const sum = (list: typeof rows) => list.reduce((acc, r) => acc + Number(r.amount || 0), 0);
    const pagados = rows.filter((r) => r.status === STATUS.PAGADO);
    const borradores = rows.filter((r) => r.status === STATUS.BORRADOR);
    const byEmployeeMap = new Map<string, { name: string; total: number; count: number }>();
    for (const row of pagados) {
      const name = row.user?.nombre || `Usuario #${row.userId}`;
      const entry = byEmployeeMap.get(name) || { name, total: 0, count: 0 };
      entry.total += Number(row.amount || 0);
      entry.count += 1;
      byEmployeeMap.set(name, entry);
    }

    return {
      periodLabel:
        filters.from || filters.to
          ? `${filters.from || 'inicio'} – ${filters.to || 'hoy'}`
          : 'todos los registros',
      totalPagado: sum(pagados),
      totalBorrador: sum(borradores),
      count: rows.length,
      employees: byEmployeeMap.size,
      byEmployee: [...byEmployeeMap.values()].sort((a, b) => b.total - a.total),
      rows: rows.slice(0, 200).map((r) => ({
        id: r.id,
        empleado: r.user?.nombre || `Usuario #${r.userId}`,
        concepto: r.concepto || r.note || '—',
        periodo: `${r.periodFrom.toISOString().slice(0, 10)} → ${r.periodTo.toISOString().slice(0, 10)}`,
        monto: Number(r.amount || 0),
        status: r.status,
      })),
    };
  }

  async reportPdf(
    user: { id: number; departmentId: number; isSuperAdmin?: boolean; permissions?: string[] },
    filters: { from?: string; to?: string; userId?: number },
    preparedBy?: string | null,
    companyId?: number | null,
  ) {
    const analytics = await this.analytics(user, filters, companyId);
    return generateEmployeePaymentsReportPdf({
      title: 'Pagos a empleados',
      periodLabel: pdfPeriodo(filters.from, filters.to),
      generatedAt: pdfFechaHora(new Date()),
      preparedBy: preparedBy || null,
      currency: 'MXN',
      totalPagado: analytics.totalPagado,
      totalBorrador: analytics.totalBorrador,
      count: analytics.count,
      byEmployee: analytics.byEmployee,
      // «2026-11-16 → 2026-11-22» se imprime como se lee: «16/11/2026 al 22/11/2026».
      rows: analytics.rows.map((r) => {
        const [desde, hasta] = r.periodo.split(' → ');
        return { ...r, periodo: pdfPeriodo(desde, hasta, '—') };
      }),
    });
  }
}

/** Fin de la jornada de oficina (18:00): desde ahí el día de hoy ya se puede juzgar. */
const FIN_DE_JORNADA_MIN = 18 * 60;

/** Minutos transcurridos del día en Ciudad de México (la zona de `workDateKey`). */
function minutosDelDiaEnMexico(instante: Date): number {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: WORKDAY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const n = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0);
  return n('hour') * 60 + n('minute');
}

/** Semanas del periodo (al menos una), para el tope de 9 h de extra al doble por semana. */
function semanasDe(desde: string, hasta: string): number {
  return Math.max(1, Math.ceil(diasDelRango(desde, hasta).length / 7));
}
