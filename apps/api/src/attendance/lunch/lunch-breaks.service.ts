import {
  rechazoComidaRegresoYaRegistrado,
  rechazoComidaSinSalida,
  rechazoComidaYaCompletada,
} from '../mensajes-checada';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { Injectable, BadRequestException, ForbiddenException, NotFoundException, Optional } from '@nestjs/common';
import type { LunchBreak } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationHierarchyService } from '../../notifications/notification-hierarchy.service.js';
import { CreateLunchBreakDto, RevisarComidaDto, UpdateLunchBreakDto, type FotoDeComida } from './dto/lunch-break.dto.js';
import { companyWhere, requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { parseWorkDate, workDateColumn, workDateKey, workDayAtClock } from '../../common/time/workday.js';
import { claveCitado, horarioCitado, leerCitados } from '../horario/citados.js';
import { soloSuAsistencia } from '../../common/rbac/solo-lo-suyo.js';
import { NON_EMPLOYEE_EMAILS, sinChecador } from '../../common/platform-accounts.js';
import { horaAviso } from '../../notifications/notification-push-meta.js';
import { resolveAccessScheduleKey } from '../../integra/access-schedule-defaults.js';
import { horarioDePersona } from '../../me/kpis-equipo.js';
import { minutoDelDia } from '../recordatorio-entrada.js';
import { DESFASE_MAX_MS, esRepetida, esSalidaRepetida } from '../checada-repetida.js';
import { ReglasNuevasService } from '../../common/reglas-nuevas/reglas-nuevas.service.js';
import {
  TOLERANCIA_REGRESO_MIN,
  aMinutos,
  regresoLimite,
  salidaATiempo,
  ultimaSalida,
  ventanaDeComida,
  type VentanaComida,
} from './ventana-comida.js';

/** Christian supervisa y developer es cuenta de plataforma: no registran comida. */
/** No registran comida ni salen como pendientes: quien no es empleado (ver platform-accounts). */
const SIN_COMIDA = new Set<string>(NON_EMPLOYEE_EMAILS);
const JUSTIFICACION_MIN = 5;

const norm = (email?: string | null) => (email || '').trim().toLowerCase();

/** Quien consulta o revisa comidas. */
export type LunchViewer = {
  id: number;
  email?: string | null;
  isSuperAdmin?: boolean;
  roleKey?: string | null;
  permissions?: string[] | null;
};

@Injectable()
export class LunchBreaksService {
  constructor(
    private prisma: PrismaService,
    private notificationHierarchy: NotificationHierarchyService,
    /** Regla en aprendizaje `idempotencia_comida`. Opcional: sin ella todo se porta como siempre. */
    @Optional() private readonly reglas?: ReglasNuevasService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** ¿La regla de repetidos actúa aquí? Sin el servicio, o si falla, no (comportamiento de siempre). */
  private async repetidoAplica(companyId: number, chocaria: boolean): Promise<boolean> {
    if (!this.reglas) return false;
    try {
      return (await this.reglas.decidir('idempotencia_comida', { companyId, chocaria })).aplicar;
    } catch {
      return false;
    }
  }

  /**
   * Día de comida listo para la columna `date`, que es `@db.Date`.
   *
   * Nunca `setHours(0,0,0,0)`: el contenedor corre en UTC, así que eso cortaba
   * el día seis horas antes que en México y la comida de la tarde caía en el
   * día siguiente. En los datos de producción 10 de 15 registros de asistencia
   * caían en el día equivocado por esta misma causa, y de aquí sale la nómina.
   */
  private dayColumn(instante: Date = new Date()) {
    return workDateColumn(instante);
  }

  /**
   * Extremo de un rango de consulta, normalizado al día laboral de la empresa.
   *
   * `AAAA-MM-DD` se ancla con `parseWorkDate` (mediodía UTC) para que no se
   * corra de día; un instante completo se traduce al día de México que lo
   * contiene. Sin esto, pedir "hoy" desde la tarde mexicana devolvía mañana.
   */
  private rangeDayColumn(valor?: Date | string | null) {
    if (valor === undefined || valor === null || valor === '') return undefined;
    if (typeof valor === 'string') return workDateColumn(parseWorkDate(valor));
    return workDateColumn(valor);
  }

  /**
   * La ventana de comida de una persona, según su horario (`ventana-comida.ts`). Si no se puede
   * leer su horario queda la de oficina, la de siempre: no saber no tumba la checada de comida.
   */
  private async ventanaDe(userId: number): Promise<VentanaComida> {
    let u: {
      roleKey: string | null;
      tipoContrato: string | null;
      role: { orgRoleKey: string | null } | null;
      horario: { horaEntrada: string | null; horaSalida: string | null; dias: number[]; graciaMin: number | null; jornadaOrdinariaMin: number | null } | null;
    } | null = null;
    try {
      u = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          roleKey: true,
          tipoContrato: true,
          role: { select: { orgRoleKey: true } },
          horario: { select: { horaEntrada: true, horaSalida: true, dias: true, graciaMin: true, jornadaOrdinariaMin: true } },
        },
      });
    } catch {
      u = null;
    }
    if (!u) return ventanaDeComida(null);
    const plantilla = resolveAccessScheduleKey({
      isActive: true,
      roleKey: u.roleKey,
      orgRoleKey: u.role?.orgRoleKey ?? null,
      tipoContrato: u.tipoContrato,
    });
    const jornadaEmpresa = (await this.parametros?.jornadaDeUsuario(userId).catch(() => null)) ?? null;
    const base = horarioDePersona(plantilla, u.horario ?? null, jornadaEmpresa);
    // A quien se citó a otra hora hoy, su comida se mide contra esa hora.
    const hoy = workDateKey(new Date());
    const citado = (await leerCitados(this.prisma, 'todas', [userId], hoy, hoy)).get(claveCitado(userId, hoy));
    return ventanaDeComida(citado ? { ...base, ...horarioCitado(base, citado) } : base);
  }

  /** Instante del día de `ref` a un minuto del día. */
  private aInstante(ref: Date, minutoDia: number): Date {
    return workDayAtClock(ref, Math.floor(minutoDia / 60), minutoDia % 60);
  }

  /**
   * Adam, 04-11: todos toman foto de su escritorio, y quien no está en oficina se toma la foto personal
   * diciendo por qué. No cuenta en KPI ni en nómina: lo ve quien revisa comidas.
   */
  private fotoDeComida(data: { fotoTipo?: FotoDeComida; motivoFuera?: string }) {
    const motivo = String(data.motivoFuera ?? '').trim();
    if (data.fotoTipo === 'personal' && motivo.length < 3) {
      throw new BadRequestException('Escribe por qué no estás en oficina');
    }
    return { tipo: data.fotoTipo ?? null, motivo: data.fotoTipo === 'personal' ? motivo : null };
  }

  async createCheckin(usuarioId: number, data: CreateLunchBreakDto, companyId?: number | null) {
    const foto = this.fotoDeComida(data);
    const tenantId = requireCompanyId(companyId);
    const now = new Date();
    const today = this.dayColumn(now);

    // Verificar si ya existe un registro de comida hoy
    const existingLunch = await this.prisma.lunchBreak.findFirst({
      where: {
        userId: usuarioId,
        date: today,
        ...companyWhere(tenantId),
      },
    });

    if (existingLunch && existingLunch.checkoutTime) {
      throw new BadRequestException(rechazoComidaYaCompletada());
    }

    const checkinTime = this.horaRegistro(data.checkinTime, now);
    // Oficina de 3 a 4 p.m.; la cuadrilla, una hora libre por la tarde (`ventana-comida.ts`).
    const ventana = await this.ventanaDe(usuarioId);
    const lunchStartHour = this.aInstante(now, aMinutos(ventana.desde));
    const lunchEndHour = this.aInstante(now, ultimaSalida(ventana));

    const isLate = !salidaATiempo(ventana, minutoDelDia(checkinTime));
    // Fuera de su ventana hay que decir por qué; queda pendiente de que un superior lo apruebe.
    const justificacion = (data.justificacion ?? '').trim();
    if (isLate && justificacion.length < JUSTIFICACION_MIN) {
      throw new BadRequestException(
        `Estás fuera del horario de comida (${ventana.texto}): escribe por qué sales a comer a esta hora.`,
      );
    }
    const revision = isLate
      ? { revisionEstado: 'PENDIENTE', revisionNotas: null, revisadoPorId: null, revisadoAt: null }
      : { revisionEstado: null, revisionNotas: null, revisadoPorId: null, revisadoAt: null };
    let notes = '';
    if (checkinTime < lunchStartHour) {
      notes = `Entraste a comida ${this.getMinutesDiff(checkinTime, lunchStartHour)} minutos antes`;
    } else if (checkinTime > lunchEndHour) {
      // Se mide contra la última hora para salir (16:00 en oficina), que es lo que se rebasó.
      // Antes se medía contra las 15:00 y se guardaba en `notes` un retraso
      // inflado en 60 minutos: un dato falso en la base.
      notes = `Entraste a comida ${this.getMinutesDiff(lunchEndHour, checkinTime)} minutos después del horario permitido (${horaAviso(lunchEndHour)})`;
    }

    let lunchBreak;

    // Reenvío del MISMO «salgo a comer»: ya está guardado y los jefes ya fueron avisados. Es el mismo si no trae nada
    // nuevo (misma foto, tipo, motivo y justificación; sin foto nueva también cuenta) y además:
    //  - trae la misma hora capturada que la guardada (±2 s), o
    //  - su hora capturada se aleja más de 10 min de la del servidor (lo que llega tarde de una cola sin conexión):
    //    el servidor guardó su propia hora y la guardada ya no puede coincidir, así que se mira si lo guardado se
    //    registró hace menos de 10 min.
    // Con la regla activa se devuelve tal cual, sin pisar la hora ni repetir el aviso. Otra foto, otro tipo o motivo,
    // otra justificación, o una hora capturada reciente y distinta, es una corrección y sigue actualizando como
    // siempre. Un duplicado desfasado que llega más de 10 min después de guardarse no se reconoce (haría falta
    // guardar la hora capturada), y actualiza como siempre.
    if (existingLunch && data.checkinTime) {
      const mismoContenido =
        (!data.checkinPhotoUrl || data.checkinPhotoUrl === existingLunch.checkinPhotoUrl) &&
        (foto.tipo == null || foto.tipo === existingLunch.checkinFotoTipo) &&
        (foto.motivo == null || foto.motivo === existingLunch.checkinMotivoFuera) &&
        // La justificación solo se guarda cuando sale fuera de su horario: a tiempo y sin nada guardado, el texto que
        // mande el teléfono no distingue un envío de otro.
        (!justificacion ||
          (!isLate && !existingLunch.checkinJustificacion) ||
          justificacion === (existingLunch.checkinJustificacion ?? '').trim());
      const mismo = esSalidaRepetida({
        horaCapturada: data.checkinTime,
        horaGuardada: existingLunch.checkinTime,
        guardadoAt: existingLunch.updatedAt,
        ahora: now,
        mismoContenido,
      });
      if ((await this.repetidoAplica(tenantId, mismo)) && mismo) {
        const guardado = await this.prisma.lunchBreak.findUnique({
          where: { id: existingLunch.id },
          include: { user: { select: { nombre: true, email: true, id: true, avatarUrl: true } } },
        });
        if (guardado) return guardado;
      }
    }

    if (existingLunch) {
      // Actualizar registro existente
      lunchBreak = await this.prisma.lunchBreak.update({
        where: { id: existingLunch.id },
        data: {
          checkinTime,
          checkinPhotoUrl: data.checkinPhotoUrl,
          isCheckinLate: isLate,
          checkinJustificacion: isLate ? justificacion : null,
          checkinFotoTipo: foto.tipo,
          checkinMotivoFuera: foto.motivo,
          ...revision,
          notes,
          status: 'IN_PROGRESS',
          updatedAt: new Date(),
        },
        include: { user: { select: { nombre: true, email: true, id: true, avatarUrl: true } } },
      });
    } else {
      // Crear nuevo registro
      lunchBreak = await this.prisma.lunchBreak.create({
        data: {
          userId: usuarioId,
          date: today,
          checkinTime,
          checkinPhotoUrl: data.checkinPhotoUrl,
          isCheckinLate: isLate,
          checkinJustificacion: isLate ? justificacion : null,
          checkinFotoTipo: foto.tipo,
          checkinMotivoFuera: foto.motivo,
          ...revision,
          notes,
          status: 'IN_PROGRESS',
          companyId: tenantId,
        },
        include: { user: { select: { nombre: true, email: true, id: true, avatarUrl: true } } },
      });
    }

    // Notify about lunch break checkin
    await this.notificationHierarchy.notifyLunchBreakChange(
      usuarioId,
      'LUNCH_CHECKIN',
      lunchBreak.user.nombre || 'Usuario',
    );
    if (isLate) {
      void this.notificationHierarchy.notifyLunchLate?.({
        userId: usuarioId,
        userName: lunchBreak.user.nombre || 'Usuario',
        momento: 'salida',
        hora: checkinTime,
        justificacion,
        lunchId: lunchBreak.id,
      });
    }

    return lunchBreak;
  }

  async createCheckout(usuarioId: number, data: UpdateLunchBreakDto, companyId?: number | null) {
    const foto = this.fotoDeComida(data);
    const tenantId = requireCompanyId(companyId);
    const now = new Date();
    const today = this.dayColumn(now);

    const lunch = await this.prisma.lunchBreak.findFirst({
      where: {
        userId: usuarioId,
        date: today,
        ...companyWhere(tenantId),
      },
    });

    if (!lunch) {
      throw new BadRequestException(rechazoComidaSinSalida());
    }

    if (lunch.checkoutTime) {
      // Doble toque o reenvío de la cola: el regreso ya está. Con la regla activa se responde con lo guardado,
      // sin escribir ni volver a avisar; en aprendizaje solo se cuenta y se rechaza como siempre.
      const repetido = esRepetida({
        horaCapturada: data.checkoutTime,
        horaGuardada: lunch.checkoutTime,
        guardadoAt: lunch.updatedAt,
        ahora: now,
      });
      if ((await this.repetidoAplica(tenantId, repetido)) && repetido) {
        const guardado = await this.prisma.lunchBreak.findUnique({
          where: { id: lunch.id },
          include: { user: { select: { nombre: true, email: true, avatarUrl: true } } },
        });
        if (guardado) return guardado;
      }
      throw new BadRequestException(rechazoComidaRegresoYaRegistrado());
    }

    const checkoutTime = this.horaRegistro(data.checkoutTime, now);
    // Oficina: 16:05. Cuadrilla: una hora después de salir (más la tolerancia), sin pasar de su salida.
    const ventana = await this.ventanaDe(usuarioId);
    const limite = regresoLimite(ventana, lunch.checkinTime ? minutoDelDia(lunch.checkinTime) : null);
    const lunchEndHour = this.aInstante(now, limite);

    const isLate = checkoutTime > lunchEndHour;
    const justificacion = (data.justificacion ?? '').trim();
    if (isLate && justificacion.length < JUSTIFICACION_MIN) {
      throw new BadRequestException(
        `Ya pasó la hora de regreso de comida (${horaAviso(this.aInstante(now, limite - TOLERANCIA_REGRESO_MIN))}): escribe por qué regresas a esta hora.`,
      );
    }
    // `lunch.notes` es nullable: sin el `?? ''`, concatenar dejaba en la base
    // notas que empezaban literalmente por "null".
    let notes = lunch.notes ?? '';

    if (isLate) {
      notes += `\nVolviste del almuerzo ${this.getMinutesDiff(lunchEndHour, checkoutTime)} minutos después de lo esperado`;
    } else {
      notes += `\nVolviste del almuerzo a horario`;
    }

    const lunchBreak = await this.prisma.lunchBreak.update({
      where: { id: lunch.id },
      data: {
        checkoutTime,
        checkoutPhotoUrl: data.checkoutPhotoUrl,
        isCheckoutLate: isLate,
        checkoutJustificacion: isLate ? justificacion : null,
        checkoutFotoTipo: foto.tipo,
        checkoutMotivoFuera: foto.motivo,
        // Regreso tarde: vuelve a pendiente aunque la salida ya se hubiera aprobado.
        ...(isLate ? { revisionEstado: 'PENDIENTE', revisionNotas: null, revisadoPorId: null, revisadoAt: null } : {}),
        notes,
        status: 'COMPLETED',
        updatedAt: new Date(),
      },
      include: { user: { select: { nombre: true, email: true, avatarUrl: true } } },
    });

    // Notify about lunch break checkout
    await this.notificationHierarchy.notifyLunchBreakChange(
      usuarioId,
      'LUNCH_CHECKOUT',
      lunchBreak.user.nombre || 'Usuario',
    );
    if (isLate) {
      void this.notificationHierarchy.notifyLunchLate?.({
        userId: usuarioId,
        userName: lunchBreak.user.nombre || 'Usuario',
        momento: 'regreso',
        hora: checkoutTime,
        justificacion,
        lunchId: lunchBreak.id,
      });
    }

    return lunchBreak;
  }

  /**
   * Corregir una comida mal registrada (24-12-2026). Quién puede lo decide `correcciones/modulos/comida.ts`; aquí van los
   * datos: la fila de antes queda en `audit_logs` y a destiempo se vuelve a medir contra su ventana.
   * - `no-sali`: se quita el registro. - `no-regrese`: vuelve a estar en comida. - `hora-salida` / `hora-regreso`: cambia la
   *   hora (el regreso también se pone si faltó).
   */
  async corregir(
    p: { lunchId: number; que: 'no-sali' | 'no-regrese' | 'hora-salida' | 'hora-regreso'; at?: Date; motivo: string; porId: number },
    companyId?: number | null,
  ): Promise<void> {
    const tenantId = requireCompanyId(companyId);
    const comida = await this.prisma.lunchBreak.findFirst({ where: { id: p.lunchId, ...companyWhere(tenantId) } });
    if (!comida) throw new NotFoundException('Esa comida ya no está registrada');
    const bitacora = {
      entityType: 'lunch_break',
      entityId: comida.id,
      previousData: JSON.parse(JSON.stringify(comida)),
      userId: p.porId,
      companyId: tenantId,
      source: 'correccion',
    };
    if (p.que === 'no-sali') {
      if (comida.checkoutTime) throw new BadRequestException('Ya está registrado su regreso: primero quita el regreso.');
      await this.prisma.$transaction([
        this.prisma.auditLog.create({ data: { ...bitacora, action: 'comida_quitada', changes: { motivo: p.motivo } } }),
        this.prisma.lunchBreak.delete({ where: { id: comida.id } }),
      ]);
      return;
    }

    const salida = p.que === 'hora-salida' ? p.at! : comida.checkinTime;
    const regreso = p.que === 'no-regrese' ? null : p.que === 'hora-regreso' ? p.at! : comida.checkoutTime;
    if (p.que === 'no-regrese' && !comida.checkoutTime) throw new BadRequestException('Todavía no hay regreso registrado');
    if (regreso && regreso.getTime() <= salida.getTime()) {
      throw new BadRequestException('El regreso va después de la salida a comer');
    }
    // El límite se mide en el día de esa comida, no en el de hoy.
    const ventana = await this.ventanaDe(comida.userId);
    const salidaTarde = !salidaATiempo(ventana, minutoDelDia(salida));
    const regresoTarde = Boolean(regreso && regreso > this.aInstante(salida, regresoLimite(ventana, minutoDelDia(salida))));
    const data = {
      checkinTime: salida,
      isCheckinLate: salidaTarde,
      checkoutTime: regreso,
      isCheckoutLate: regresoTarde,
      status: regreso ? 'COMPLETED' : 'IN_PROGRESS',
      ...(p.que === 'no-regrese'
        ? { checkoutPhotoUrl: null, checkoutJustificacion: null, checkoutFotoTipo: null, checkoutMotivoFuera: null }
        : {}),
      // Ya nada va a destiempo: no hay qué revisar. Si algo quedó a destiempo por esta corrección, quien la hizo ya lo vio.
      ...(!salidaTarde && !regresoTarde
        ? { revisionEstado: null, revisionNotas: null, revisadoPorId: null, revisadoAt: null }
        : {}),
    };
    await this.prisma.$transaction([
      this.prisma.auditLog.create({
        data: {
          ...bitacora,
          action: p.que === 'no-regrese' ? 'regreso_deshecho' : 'hora_corregida',
          changes: { motivo: p.motivo, que: p.que, salida: salida.toISOString(), regreso: regreso?.toISOString() ?? null },
        },
      }),
      this.prisma.lunchBreak.update({ where: { id: comida.id }, data }),
    ]);
  }

  /**
   * Una comida que nunca se registró (24-12-2026): la pone el jefe, o la aprueba si la pidió la persona. Va sin foto y con
   * su motivo; si fue a destiempo queda aprobada por quien la puso, porque ya la vio.
   */
  async poner(
    p: { userId: number; dia: string; salida: Date; regreso: Date; motivo: string; porId: number },
    companyId?: number | null,
  ): Promise<void> {
    const tenantId = requireCompanyId(companyId);
    const ventana = await this.ventanaDe(p.userId);
    const salidaTarde = !salidaATiempo(ventana, minutoDelDia(p.salida));
    const regresoTarde = p.regreso > this.aInstante(p.salida, regresoLimite(ventana, minutoDelDia(p.salida)));
    const tarde = salidaTarde || regresoTarde;
    try {
      await this.prisma.$transaction(async (tx) => {
        const comida = await tx.lunchBreak.create({
          data: {
            userId: p.userId,
            companyId: tenantId,
            date: workDateColumn(parseWorkDate(p.dia)),
            checkinTime: p.salida,
            checkoutTime: p.regreso,
            checkinPhotoUrl: '',
            status: 'COMPLETED',
            isCheckinLate: salidaTarde,
            isCheckoutLate: regresoTarde,
            checkinJustificacion: salidaTarde ? p.motivo : null,
            checkoutJustificacion: regresoTarde ? p.motivo : null,
            notes: `Puesta después, sin foto: ${p.motivo}`,
            ...(tarde ? { revisionEstado: 'APROBADA', revisadoPorId: p.porId, revisadoAt: new Date() } : {}),
          },
        });
        await tx.auditLog.create({
          data: {
            entityType: 'lunch_break',
            entityId: comida.id,
            action: 'comida_puesta',
            changes: { motivo: p.motivo, salida: p.salida.toISOString(), regreso: p.regreso.toISOString() },
            userId: p.porId,
            companyId: tenantId,
            source: 'correccion',
          },
        });
      });
    } catch (e) {
      // La registró (o la puso alguien más) mientras tanto.
      if ((e as { code?: string })?.code === 'P2002') throw new BadRequestException('Ese día ya tiene comida registrada: actualiza la pantalla.');
      throw e;
    }
  }

  /** Mi comida de hoy: qué sigue (salir o regresar), si ya es a destiempo y mi registro. */
  async miDia(viewer: LunchViewer, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const now = new Date();
    const debeRegistrar = this.debeRegistrar(viewer);
    const registro = debeRegistrar
      ? await this.prisma.lunchBreak.findFirst({
          where: { userId: viewer.id, date: this.dayColumn(now), ...companyWhere(tenantId) },
        })
      : null;
    // Su ventana: `fin` es la última hora para salir y el regreso depende de a qué hora salió.
    const ventana = await this.ventanaDe(viewer.id);
    const inicio = this.aInstante(now, aMinutos(ventana.desde));
    const fin = this.aInstante(now, ultimaSalida(ventana));
    const limiteRegreso = this.aInstante(now, regresoLimite(ventana, registro ? minutoDelDia(registro.checkinTime) : null));
    const siguiente = !debeRegistrar
      ? 'no_aplica'
      : !registro
        ? 'salida'
        : !registro.checkoutTime
          ? 'regreso'
          : 'listo';
    const [mapped] = registro ? await this.mapRegistros([registro]) : [null];
    return {
      debeRegistrar,
      ahora: now,
      ventana: { inicio, fin, regresoLimite: limiteRegreso, texto: ventana.texto, tipo: ventana.tipo },
      salidaADestiempo: now < inicio || now > fin,
      regresoADestiempo: now > limiteRegreso,
      siguiente,
      registro: mapped,
    };
  }

  /**
   * Comidas del día de mi gente. Christian (y plataforma) ve a todos; cada jefe ve su organigrama
   * (managerId hacia abajo). Incluye a quien no ha registrado y quién puede aprobar cada una.
   */
  async equipo(viewer: LunchViewer, fecha: string | undefined, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const dia = fecha ? workDateColumn(parseWorkDate(fecha)) : this.dayColumn();
    const usuarios = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId: tenantId } } },
      select: { id: true, nombre: true, email: true, roleKey: true, avatarUrl: true, puesto: true, managerId: true },
      orderBy: { nombre: 'asc' },
    });
    const decideTodo = this.esSupervisorGeneral(viewer);
    // Tere (RH) supervisa a todos «tipo Christian» (Adam, 18-12-2026), pero solo decide sobre quien le reporta.
    const todo = decideTodo || viewer.roleKey === 'rh';
    const jefes = this.cadenaJefes(usuarios);
    const visibles = usuarios.filter(
      (u) =>
        u.id !== viewer.id &&
        !soloSuAsistencia(viewer) &&
        !SIN_COMIDA.has(norm(u.email)) &&
        // Las externas (Tere, Liz) no registran comida: no salen como «sin registrar».
        !sinChecador(u) &&
        (todo || Boolean(jefes.get(u.id)?.has(viewer.id))),
    );
    const registros = visibles.length
      ? await this.prisma.lunchBreak.findMany({
          where: { date: dia, userId: { in: visibles.map((u) => u.id) }, ...companyWhere(tenantId) },
        })
      : [];
    const mapped = await this.mapRegistros(registros);
    const porUsuario = new Map(mapped.map((r) => [r.userId, r]));
    const peso = (r: (typeof mapped)[number] | null) =>
      !r ? 2 : r.revisionEstado === 'PENDIENTE' ? 0 : !r.checkoutTime ? 1 : 3;
    const filas = visibles
      .map((u) => {
        const registro = porUsuario.get(u.id) ?? null;
        return {
          userId: u.id,
          nombre: u.nombre,
          puesto: u.puesto,
          avatarUrl: u.avatarUrl,
          registro,
          // Revisa lo que fue a destiempo quien decide sobre todos (Christian) o es su jefe.
          puedoRevisar: Boolean(registro?.revisionEstado) && (decideTodo || Boolean(jefes.get(u.id)?.has(viewer.id))),
        };
      })
      .sort((a, b) => peso(a.registro) - peso(b.registro) || a.nombre.localeCompare(b.nombre));
    return {
      fecha: dia,
      alcance: todo ? 'todo' : filas.length ? 'equipo' : 'propio',
      // Si aprueba o rechaza lo que fue a destiempo (Christian, o jefe de alguien de la lista); Tere solo mira.
      decide: decideTodo || visibles.some((u) => Boolean(jefes.get(u.id)?.has(viewer.id))),
      filas,
      resumen: {
        total: filas.length,
        registraron: filas.filter((f) => f.registro).length,
        enComida: filas.filter((f) => f.registro && !f.registro.checkoutTime).length,
        aDestiempo: filas.filter((f) => f.registro?.revisionEstado).length,
        pendientes: filas.filter((f) => f.registro?.revisionEstado === 'PENDIENTE').length,
      },
    };
  }

  /** Superior (jefe por organigrama o Christian) aprueba o rechaza una comida a destiempo. */
  async revisar(viewer: LunchViewer, lunchId: number, dto: RevisarComidaDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const row = await this.prisma.lunchBreak.findFirst({ where: { id: lunchId, ...companyWhere(tenantId) } });
    if (!row) throw new NotFoundException('Registro de comida no encontrado');
    if (!row.revisionEstado) {
      throw new BadRequestException('Esta comida fue a tiempo: no requiere aprobación');
    }
    if (row.userId === viewer.id) {
      throw new ForbiddenException('No puedes aprobar tu propia comida');
    }
    if (soloSuAsistencia(viewer) || (!this.esSupervisorGeneral(viewer) && !(await this.esJefeDe(viewer.id, row.userId)))) {
      throw new ForbiddenException('Solo sus superiores pueden aprobar o rechazar esta comida');
    }
    const aprobada = dto.decision === 'aprobar';
    const notas = (dto.notas ?? '').trim();
    if (!aprobada && notas.length < JUSTIFICACION_MIN) {
      throw new BadRequestException('Escribe por qué rechazas la justificación');
    }
    const updated = await this.prisma.lunchBreak.update({
      where: { id: row.id },
      data: {
        revisionEstado: aprobada ? 'APROBADA' : 'RECHAZADA',
        revisionNotas: notas || null,
        revisadoPorId: viewer.id,
        revisadoAt: new Date(),
      },
    });
    void this.notificationHierarchy.notifyLunchReviewed?.({
      userId: row.userId,
      reviewerId: viewer.id,
      aprobada,
      notas: notas || null,
      lunchId: row.id,
    });
    const [mapped] = await this.mapRegistros([updated]);
    return mapped;
  }

  private debeRegistrar(viewer: LunchViewer) {
    return (
      !viewer.isSuperAdmin && viewer.roleKey !== 'ceo' && !SIN_COMIDA.has(norm(viewer.email)) && !sinChecador(viewer)
    );
  }

  /** Christian y cuentas de plataforma supervisan a toda la empresa. */
  private esSupervisorGeneral(viewer: LunchViewer) {
    if (soloSuAsistencia(viewer)) return false;
    return (
      Boolean(viewer.isSuperAdmin) ||
      viewer.roleKey === 'ceo' ||
      SIN_COMIDA.has(norm(viewer.email)) ||
      (viewer.permissions ?? []).includes('console.admin')
    );
  }

  private cadenaJefes(users: Array<{ id: number; managerId: number | null }>) {
    const jefeDe = new Map(users.map((u) => [u.id, u.managerId]));
    const out = new Map<number, Set<number>>();
    for (const u of users) {
      const jefes = new Set<number>();
      let cur = u.managerId;
      while (cur != null && cur !== u.id && !jefes.has(cur)) {
        jefes.add(cur);
        cur = jefeDe.get(cur) ?? null;
      }
      out.set(u.id, jefes);
    }
    return out;
  }

  private async esJefeDe(jefeId: number, userId: number) {
    const vistos = new Set<number>([userId]);
    let cur = (await this.prisma.user.findUnique({ where: { id: userId }, select: { managerId: true } }))?.managerId;
    while (cur != null && !vistos.has(cur)) {
      if (cur === jefeId) return true;
      vistos.add(cur);
      cur = (await this.prisma.user.findUnique({ where: { id: cur }, select: { managerId: true } }))?.managerId;
    }
    return false;
  }

  /** Hora del registro: la del teléfono si no se aleja más de 10 min de la del servidor. */
  private horaRegistro(valor: string, now: Date): Date {
    const t = new Date(valor);
    if (Number.isNaN(t.getTime())) return now;
    return Math.abs(t.getTime() - now.getTime()) <= DESFASE_MAX_MS ? t : now;
  }

  private async mapRegistros(rows: LunchBreak[]) {
    const ids = [...new Set(rows.map((r) => r.revisadoPorId).filter((v): v is number => v != null))];
    const revisores = ids.length
      ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })
      : [];
    const nombre = new Map(revisores.map((u) => [u.id, u.nombre]));
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      date: r.date,
      status: r.status,
      checkinTime: r.checkinTime,
      checkoutTime: r.checkoutTime,
      checkinPhotoUrl: r.checkinPhotoUrl,
      checkoutPhotoUrl: r.checkoutPhotoUrl,
      isCheckinLate: r.isCheckinLate,
      isCheckoutLate: r.isCheckoutLate,
      checkinJustificacion: r.checkinJustificacion,
      checkoutJustificacion: r.checkoutJustificacion,
      checkinFotoTipo: r.checkinFotoTipo,
      checkoutFotoTipo: r.checkoutFotoTipo,
      checkinMotivoFuera: r.checkinMotivoFuera,
      checkoutMotivoFuera: r.checkoutMotivoFuera,
      revisionEstado: r.revisionEstado,
      revisionNotas: r.revisionNotas,
      revisadoPor: r.revisadoPorId != null ? (nombre.get(r.revisadoPorId) ?? null) : null,
      revisadoAt: r.revisadoAt,
      minutos: r.checkoutTime ? this.getMinutesDiff(r.checkinTime, r.checkoutTime) : null,
    }));
  }

  async getUserLunchBreaks(
    usuarioId: number,
    startDate?: Date | string,
    endDate?: Date | string,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { userId: usuarioId, ...companyWhere(tenantId) };

    const start = this.rangeDayColumn(startDate);
    const end = this.rangeDayColumn(endDate);
    if (start && end) {
      where.date = { gte: start, lte: end };
    }

    return await this.prisma.lunchBreak.findMany({
      where,
      include: { user: { select: { id: true, nombre: true, email: true, avatarUrl: true } } },
      orderBy: { date: 'desc' },
    });
  }

  async getAllLunchBreaks(
    startDate?: Date | string,
    endDate?: Date | string,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };

    const start = this.rangeDayColumn(startDate);
    const end = this.rangeDayColumn(endDate);
    if (start && end) {
      where.date = { gte: start, lte: end };
    }

    return await this.prisma.lunchBreak.findMany({
      where,
      include: { user: { select: { id: true, nombre: true, email: true, department: true, role: true, avatarUrl: true } } },
      orderBy: [{ date: 'desc' }, { checkinTime: 'desc' }],
    });
  }

  async getTodayLunchBreaks(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    // "Hoy" es hoy en México. Con `setHours(0,0,0,0)` sobre la hora del
    // contenedor —UTC— el panel de comidas se vaciaba a las 18:00 de México y
    // mostraba ya las del día siguiente.
    const today = this.dayColumn();

    return await this.prisma.lunchBreak.findMany({
      where: { date: today, ...companyWhere(tenantId) },
      include: { user: { select: { id: true, nombre: true, email: true, role: true, avatarUrl: true } } },
      orderBy: { checkinTime: 'desc' },
    });
  }

  private getMinutesDiff(from: Date, to: Date): number {
    return Math.round((to.getTime() - from.getTime()) / (1000 * 60));
  }
}
