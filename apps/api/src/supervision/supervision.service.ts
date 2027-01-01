import { diasSinLaborar } from '../festivos/festivos-datos.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException, Optional} from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { Cron } from '@nestjs/schedule';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { claveCitado, horarioCitado, leerCitados } from '../attendance/horario/citados.js';
import { WORKDAY_TIMEZONE, workClock, workDateKey, workDayAtClock } from '../common/time/workday.js';
import { resolveAccessScheduleKey } from '../integra/access-schedule-defaults.js';
import { sinActividades } from '../common/platform-accounts.js';
import { esDeTodaLaEmpresa, esDireccion, esJefe, extrasDeAsignacion, puedeAsignarA, subarbolIds } from '../me/equipo-alcance.js';
import { horarioDePersona, retardoDeEntrada, type HorarioKpi } from '../me/kpis-equipo.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import {
  actividadCubreFecha,
  clasificarEstatusActividad,
  esCuentaRealParaAviso,
  mandaPlan,
  mananaIso,
  parseFechaIso,
  tocaAvisoALas,
} from './supervision-helpers.js';
import {
  indicadoresDeRenglones,
  normalizarRenglones,
  renglonesDesdeTextoLibre,
  textoResumenDeRenglones,
  type PlanRenglon,
} from './plan-renglones.js';
import { choqueDe, diaEnPalabras, horaDe, minutosEntre, porQueNoSeMueve, type Choque, type OcupacionDelDia, type ProyectoDelPlan } from './plan-choques.js';
import { CONFIG_PLAN, peticionPlan, renglonesDeIa, renglonesPorLineas, type CatalogoPlan, type SalidaPlanIa } from './plan-ia.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { EN_SERVICIOS } from '../servicios/clientes-de-servicios.js';
import type { Prisma } from '@prisma/client';

/** Horas de los recordatorios mientras la empresa no guarde otras en Parámetros › Avisos. */
const HORA_DE_FABRICA = { 'avisos.plan_hora': '17:00', 'avisos.cierre_hora': '18:30' } as const;

export type SupervisionActor = {
  id: number;
  email: string;
  nombre: string;
  roleKey: string | null;
  isActive: boolean;
  managerId: number | null;
  puesto: string | null;
  isSuperAdmin?: boolean;
};

type Sesion = {
  id?: number | string | null;
  isClient?: boolean;
  isBranchUser?: boolean;
  isSuperAdmin?: boolean;
};

type UsuarioOrg = {
  id: number;
  nombre: string;
  email: string;
  roleKey: string | null;
  managerId: number | null;
  puesto: string | null;
  isActive: boolean;
  avatarUrl?: string | null;
  tipoContrato?: string | null;
  orgRoleKey?: string | null;
  horario?: {
    horaEntrada: string | null;
    horaSalida: string | null;
    dias: number[];
    graciaMin: number | null;
  } | null;
};


type Db = Prisma.TransactionClient | PrismaService;

const cuantos = (n: number) => (n === 1 ? '1 renglón' : `${n} renglones`);

/** La decisión de mover a alguien vale para esa persona en ese proyecto: si cambia cualquiera de los dos, se vuelve a preguntar. */
function decisionQueSigue(r: PlanRenglon, antes: readonly PlanRenglon[]) {
  const estaba = antes.find((x) => x.id === r.id);
  return estaba && estaba.personaId === r.personaId && estaba.proyectoId === r.proyectoId ? estaba.mover : null;
}

function cambioMientras(error: { code?: string }): never {
  if (error?.code === 'P2025') throw new ConflictException('El plan cambió mientras lo veías. Actualiza la pantalla.');
  throw error;
}

/** Lo que pudo tocar ese día (hora de México): `actividadCubreFecha` decide después, pero ya sin traer todo el historial. */
function queTocanElDia(fechaCol: Date): Prisma.ActivityWhereInput[] {
  const enElDia = { gte: fechaCol, lt: new Date(fechaCol.getTime() + 48 * 3_600_000) };
  return [
    { periodoInicio: { lte: fechaCol }, periodoFin: { gte: fechaCol } },
    { periodoInicio: fechaCol, periodoFin: null },
    { periodoInicio: null, periodoFin: fechaCol },
    { periodoInicio: null, periodoFin: null, OR: [{ fechaInicio: enElDia }, { fechaMaxima: enElDia }, { fechaAsignacion: enElDia }] },
  ];
}

type PersonaDelCierre = {
  userId: number;
  nombre: string;
  puesto: string | null;
  avatarUrl: string | null;
  programadas: number;
  terminadas: number;
  en_revision: number;
  no_cumplidas: number;
  sin_empezar: number;
  en_curso: number;
  /** De las programadas, las que se crearon ese mismo día sin venir de un plan. */
  fuera_de_plan: number;
  checo: boolean;
  retardo: boolean;
  minutosTarde: number;
  falta: boolean;
  /** Vacaciones, permiso o falta justificada. */
  justificado: boolean;
  actividades: Array<{ id: number; titulo: string; estatus: string; bucket: string; fuera: boolean }>;
};

/** Hoy nadie faltó hasta que pasa su hora de entrada con todo y tolerancia; de un día que no llega, tampoco. */
export function yaDebiaLlegar(fechaIso: string, horario: Pick<HorarioKpi, 'entrada' | 'graciaMin'>, ahora: Date): boolean {
  const hoy = workDateKey(ahora);
  if (fechaIso !== hoy) return fechaIso < hoy;
  const [hh, mm] = (horario.entrada ?? '').split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return true;
  return ahora.getTime() > workDayAtClock(ahora, hh, mm).getTime() + horario.graciaMin * 60_000;
}

const SIN_TOTALES = {
  programadas: 0,
  terminadas: 0,
  en_revision: 0,
  no_cumplidas: 0,
  sin_empezar: 0,
  en_curso: 0,
  fuera_de_plan: 0,
  checadas: 0,
  retardos: 0,
  faltas: 0,
};

@Injectable()
export class SupervisionService {
  private readonly logger = new Logger(SupervisionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly activities: ActivitiesService,
    @Optional() private readonly parametros?: ParametrosService,
    @Optional() private readonly claude?: ClaudeService,
  ) {}

  async resolveActor(sesion: Sesion, companyId: number): Promise<SupervisionActor> {
    requireCompanyId(companyId);
    const id = Number(sesion?.id);
    if (!Number.isFinite(id) || id <= 0 || sesion?.isClient || sesion?.isBranchUser) {
      throw new ForbiddenException('Solo el personal interno puede usar supervisión.');
    }
    const actor = await this.prisma.user.findFirst({
      where: { id, companyMemberships: { some: { companyId } } },
      select: {
        id: true,
        email: true,
        nombre: true,
        roleKey: true,
        isActive: true,
        managerId: true,
        puesto: true,
      },
    });
    if (!actor || actor.isActive === false) {
      throw new ForbiddenException('Tu usuario no está activo.');
    }
    return { ...actor, isSuperAdmin: Boolean(sesion?.isSuperAdmin) };
  }

  private async usuariosEmpresa(companyId: number): Promise<UsuarioOrg[]> {
    const rows = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      select: {
        id: true,
        nombre: true,
        email: true,
        roleKey: true,
        managerId: true,
        puesto: true,
        isActive: true,
        avatarUrl: true,
        tipoContrato: true,
        role: { select: { orgRoleKey: true } },
        horario: { select: { horaEntrada: true, horaSalida: true, dias: true, graciaMin: true } },
      },
      orderBy: { nombre: 'asc' },
    });
    return rows.map((u) => ({
      ...u,
      orgRoleKey: u.role?.orgRoleKey ?? null,
      horario: u.horario,
    }));
  }

  puedeMandarPlan(
    actor: { id: number; roleKey?: string | null },
    users: Array<{ id: number; managerId: number | null }>,
  ): boolean {
    return mandaPlan(actor.roleKey, esJefe(actor.id, users));
  }

  async resolverSupervisorId(
    actor: { id: number; managerId: number | null; roleKey?: string | null },
    companyId: number,
  ): Promise<number> {
    // El supervisor general es quien programa: el plan de su gente directa no tiene que subir a dirección y regresar.
    if (actor.roleKey === ROLES.DIR_OPERACIONES) return actor.id;
    if (actor.managerId != null && actor.managerId !== actor.id) {
      const jefe = await this.prisma.user.findFirst({
        where: { id: actor.managerId, isActive: true, companyMemberships: { some: { companyId } } },
        select: { id: true },
      });
      if (jefe) return jefe.id;
    }
    const luis = await this.prisma.user.findFirst({
      where: {
        isActive: true,
        roleKey: ROLES.DIR_OPERACIONES,
        id: { not: actor.id },
        companyMemberships: { some: { companyId } },
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    if (!luis) throw new BadRequestException('No hay supervisor general configurado.');
    return luis.id;
  }

  private esperadosDelSupervisor(supervisorId: number, users: UsuarioOrg[]): UsuarioOrg[] {
    return users.filter(
      (u) =>
        u.managerId === supervisorId &&
        !sinActividades(u) &&
        this.puedeMandarPlan(u, users),
    );
  }

  private async avisar(
    userId: number,
    payload: {
      type: string;
      title: string;
      message: string;
      triggerUserId: number;
      relatedEntityId: number;
      companyId: number;
      relatedUrl?: string;
      entityType: string;
    },
  ): Promise<boolean> {
    const destino = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, companyMemberships: { some: { companyId: payload.companyId } } },
      select: { email: true, puesto: true },
    });
    if (!destino || !esCuentaRealParaAviso(destino)) return false;
    return this.notifications
      .createNotification({
        userId,
        type: payload.type,
        category: 'supervision',
        title: payload.title,
        message: payload.message,
        triggerUserId: payload.triggerUserId,
        relatedEntityId: payload.relatedEntityId,
        entityType: payload.entityType,
        relatedUrl: payload.relatedUrl ?? '/erp/supervision',
        priority: 'high',
        companyId: payload.companyId,
        dedupeSeconds: 120,
        excludeActor: false,
      })
      .then(() => true)
      .catch((err) => {
        this.logger.warn(`Aviso supervisión falló: ${err instanceof Error ? err.message : String(err)}`);
        return false;
      });
  }

  /** Dirección y RH ven y programan los planes de todos (RH mueve las actividades de todos); los demás, los que les mandan. */
  private veTodo(actor: SupervisionActor): boolean {
    return actor.roleKey === ROLES.CEO || esDeTodaLaEmpresa(actor);
  }

  /** Sacar a alguien de otro proyecto lo decide su responsable; dirección también puede, RH no. */
  private esDeDireccion(actor: SupervisionActor): boolean {
    return actor.roleKey === ROLES.CEO || esDireccion(actor);
  }

  /** A quién puede planear alguien: él, su organigrama y a quien ya le puede asignar trabajo (`puedeAsignarA`). */
  private alcanceDe(persona: { id: number; email: string; roleKey: string | null }, users: UsuarioOrg[], todos = true): Set<number> {
    const ids = subarbolIds(persona.id, users);
    for (const u of users) {
      if (todos ? puedeAsignarA(persona, users, u.id) : extrasDeAsignacion(persona.email).includes(u.email.toLowerCase())) ids.add(u.id);
    }
    for (const u of users) if (sinActividades(u)) ids.delete(u.id);
    return ids;
  }

  async enviarPlan(
    sesion: Sesion,
    companyId: number | null,
    body: { fecha?: string; texto?: string; renglones?: unknown; pegarTexto?: string; autorId?: number | null },
  ) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    let renglones = normalizarRenglones(body?.renglones);
    if (!renglones.length && body?.pegarTexto) {
      renglones = renglonesDesdeTextoLibre(String(body.pegarTexto));
    }
    const textoLibre = String(body?.texto ?? '').trim();
    if (!renglones.length && textoLibre) {
      renglones = renglonesDesdeTextoLibre(textoLibre);
    }
    renglones = normalizarRenglones(renglones);
    const texto = renglones.length ? textoResumenDeRenglones(renglones) : textoLibre;
    if (texto.length < 3) {
      throw new BadRequestException('Agrega al menos un renglón con qué hará tu gente (mínimo 3 caracteres).');
    }
    const fecha = body?.fecha?.trim() || (await this.mananaHabil(tenantId));
    const fechaCol = parseFechaIso(fecha);
    const users = await this.usuariosEmpresa(tenantId);
    const autor = await this.autorDelPlan(actor, body?.autorId, users, tenantId);
    const supervisorId = await this.resolverSupervisorId(autor, tenantId);
    await this.validarReferenciasRenglones(renglones, [autor.id, actor.id], tenantId);
    const previo = await this.prisma.planDiario.findFirst({ where: { autorId: autor.id, fecha: fechaCol, companyId: tenantId } });
    const antes = previo ? await this.soltarCanceladas(normalizarRenglones(previo.renglonesJson), tenantId) : [];
    if (antes.some((r) => r.actividadCreadaId)) {
      throw new BadRequestException('El plan ya tiene programación. Solicita al supervisor los cambios para conservar las actividades ligadas.');
    }
    // El vínculo y la decisión de mover a alguien se originan en el servidor, nunca en la petición del autor.
    renglones = renglones.map((r) => ({ ...r, actividadCreadaId: null, mover: decisionQueSigue(r, antes) }));
    const plan = await this.prisma.planDiario.upsert({
      where: { autorId_fecha: { autorId: autor.id, fecha: fechaCol }, companyId: tenantId, ...(previo ? { updatedAt: previo.updatedAt } : {}) },
      create: {
        companyId: tenantId,
        autorId: autor.id,
        supervisorId,
        fecha: fechaCol,
        texto,
        renglonesJson: renglones as unknown as Prisma.InputJsonValue,
        estado: 'ENVIADO',
        notaSupervisor: null,
      },
      update: {
        texto,
        renglonesJson: renglones as unknown as Prisma.InputJsonValue,
        estado: 'ENVIADO',
        notaSupervisor: null,
        supervisorId,
      },
    }).catch(error => {
      if (error?.code === 'P2002' || error?.code === 'P2025') throw new BadRequestException('El plan cambió mientras lo escribías o pertenece a otra empresa. Actualiza la pantalla.');
      throw error;
    });
    const relatedUrl = `/erp/supervision?fecha=${fecha}`;
    if (autor.id !== actor.id) {
      await this.avisar(autor.id, {
        type: 'WORKFLOW_PENDING',
        title: 'Anotaron tu plan',
        message: `${actor.nombre} anotó tu plan del ${diaEnPalabras(fecha)} (${cuantos(renglones.length)}). Revísalo y corrígelo si algo falta.`,
        triggerUserId: actor.id,
        relatedEntityId: plan.id,
        companyId: tenantId,
        entityType: 'PlanDiario',
        relatedUrl,
      });
    } else if (supervisorId !== actor.id) {
      await this.avisar(supervisorId, {
        type: 'WORKFLOW_PENDING',
        title: 'Plan del día',
        message: `${autor.nombre} mandó el plan del ${fecha} (${cuantos(renglones.length)}).`,
        triggerUserId: actor.id,
        relatedEntityId: plan.id,
        companyId: tenantId,
        entityType: 'PlanDiario',
        relatedUrl,
      });
    }
    await this.pedirQueDecidan(plan.id, autor, actor, fecha, renglones, users, tenantId);
    return { ...plan, fecha, renglones, autor: { id: autor.id, nombre: autor.nombre } };
  }

  /** Quien firma el plan: el que lo manda o, si llegó por WhatsApp, el coordinador que su supervisor (o dirección) elija. */
  private async autorDelPlan(actor: SupervisionActor, autorId: number | null | undefined, users: UsuarioOrg[], companyId: number): Promise<SupervisionActor> {
    const otro = Number(autorId) > 0 && Number(autorId) !== actor.id ? users.find((u) => u.id === Number(autorId)) : null;
    if (Number(autorId) > 0 && Number(autorId) !== actor.id) {
      const suyos = otro ? this.coordinadoresDe(actor, users) : [];
      if (!otro || !suyos.some((u) => u.id === otro.id)) throw new ForbiddenException('Solo puedes anotar el plan de quien te lo manda a ti.');
      return this.resolveActor({ id: otro.id }, companyId);
    }
    if (this.veTodo(actor) || !this.puedeMandarPlan(actor, users)) {
      throw new ForbiddenException('Solo quien tiene gente a cargo o es encargado de área puede mandar el plan del día.');
    }
    return actor;
  }

  /** Quiénes le mandan plan a esta persona. A dirección le salen los del supervisor general. */
  private coordinadoresDe(actor: SupervisionActor, users: UsuarioOrg[]): UsuarioOrg[] {
    const supervisores = this.veTodo(actor) ? users.filter((u) => u.roleKey === ROLES.DIR_OPERACIONES).map((u) => u.id) : [actor.id];
    return users.filter((u) => supervisores.some((s) => this.esperadosDelSupervisor(s, users).some((x) => x.id === u.id)));
  }

  async listarPlanes(sesion: Sesion, companyId: number | null, fecha?: string) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const fechaIso = fecha?.trim() || (await this.mananaHabil(tenantId));
    const fechaCol = parseFechaIso(fechaIso);
    const users = await this.usuariosEmpresa(tenantId);
    const direccion = this.veTodo(actor);
    const puedeEnviar = !direccion && this.puedeMandarPlan(actor, users);
    const esSupervisor = direccion || actor.roleKey === ROLES.DIR_OPERACIONES || users.some((u) => u.managerId === actor.id);
    const [delDia, horaPlan, horaCierre] = await Promise.all([
      this.prisma.planDiario.findMany({
        where: { companyId: tenantId, fecha: fechaCol },
        include: {
          autor: { select: { id: true, nombre: true, email: true, avatarUrl: true, puesto: true } },
          supervisor: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.horaDeAviso('avisos.plan_hora', tenantId),
      this.horaDeAviso('avisos.cierre_hora', tenantId),
    ]);
    const vistos = await this.verPlanes(delDia, { actor, users, companyId: tenantId, fechaIso });
    // El del supervisor general lo programa él mismo: va con los que recibe, no con los que espera que le programen.
    const recibidos = vistos.filter((p) => direccion || p.supervisorId === actor.id);
    const propios = vistos.filter((p) => p.autorId === actor.id && !recibidos.includes(p));
    // El responsable de un proyecto decide aunque el plan no sea suyo ni se lo manden.
    const porDecidir = vistos.flatMap((p) =>
      p.renglones
        .filter((r) => !r.actividadCreadaId && r.choque && (!r.choque.resuelto || r.choque.decidio) && r.choque.deciden.some((d) => d.id === actor.id))
        .map((r) => ({ planId: p.id, autor: p.autor?.nombre ?? '', renglon: r })),
    );
    // Quien reporta a dirección puede mandar plan, pero nadie se lo espera: reclamárselo contradecía la lista de «Faltan por mandar».
    const jefe = users.find((u) => u.id === actor.managerId);
    const seEspera = puedeEnviar && Boolean(jefe && this.coordinadoresDe(jefe, users).some((u) => u.id === actor.id));
    const comun = { fecha: fechaIso, horaPlan, horaCierre, puedeEnviar, seEspera, porDecidir, direccion };

    if (esSupervisor) {
      const enviados = new Set(recibidos.map((p) => p.autorId));
      const esperados = this.coordinadoresDe(actor, users);
      const sinMandar = esperados.filter((u) => !enviados.has(u.id));
      const avisados = await this.ultimoRecordatorio(sinMandar.map((u) => u.id), fechaIso, tenantId);
      const equipoIds = [...(direccion ? new Set(users.filter((u) => !sinActividades(u)).map((u) => u.id)) : subarbolIds(actor.id, users))].filter((id) => id !== actor.id);
      const coordinadores = [
        ...recibidos.map((p) => ({
          id: p.autorId,
          nombre: p.autor?.nombre ?? 'Coordinador',
          puesto: users.find((u) => u.id === p.autorId)?.puesto ?? null,
          avatarUrl: p.autor?.avatarUrl ?? null,
          estado: p.estado as string,
          planId: p.id as number | null,
          renglones: p.renglones.length,
          programados: p.renglones.filter((r) => r.actividadCreadaId).length,
          llegoAt: p.createdAt as Date | null,
          programadoAt: p.estado === 'PROGRAMADO' ? p.updatedAt : null,
          recordadoAt: null as Date | null,
        })),
        ...sinMandar.map((u) => ({
          id: u.id,
          nombre: u.nombre,
          puesto: u.puesto,
          avatarUrl: u.avatarUrl ?? null,
          estado: 'FALTA',
          planId: null,
          renglones: 0,
          programados: 0,
          llegoAt: null,
          programadoAt: null,
          recordadoAt: avisados.get(u.id) ?? null,
        })),
      ];
      return {
        ...comun,
        rol: 'supervisor' as const,
        propios,
        puedeCerrar: direccion || actor.roleKey === ROLES.DIR_OPERACIONES,
        planes: recibidos,
        coordinadores,
        faltantes: sinMandar.map((u) => ({ id: u.id, nombre: u.nombre, email: u.email, puesto: u.puesto, avatarUrl: u.avatarUrl ?? null })),
        indicadores: indicadoresDeRenglones(
          recibidos.map((p) => ({ renglones: p.renglones, autorId: p.autorId, autorNombre: p.autor?.nombre })),
          equipoIds,
        ),
      };
    }

    return {
      ...comun,
      rol: 'autor' as const,
      puedeCerrar: false,
      planes: propios,
      propios,
      coordinadores: [],
      faltantes: [] as Array<{ id: number; nombre: string; email: string }>,
      indicadores: null,
    };
  }

  private async horaDeAviso(clave: 'avisos.plan_hora' | 'avisos.cierre_hora', companyId: number): Promise<string> {
    return (await this.parametros?.texto(clave, companyId).catch(() => null)) || HORA_DE_FABRICA[clave];
  }

  /** Cuándo se le recordó por última vez su plan de ese día, por persona. */
  private async ultimoRecordatorio(ids: number[], fechaIso: string, companyId: number): Promise<Map<number, Date>> {
    if (!ids.length) return new Map();
    const avisos = await this.prisma.notification.findMany({
      where: { companyId, userId: { in: ids }, entityType: 'PlanDiario', relatedEntityId: Number(fechaIso.replace(/-/g, '')) },
      select: { userId: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    return new Map(avisos.map((n) => [n.userId, n.createdAt]));
  }

  /**
   * Quita el vínculo con una actividad que ya no existe o se canceló: ese renglón se puede volver a programar. Sin esto,
   * un renglón programado por error quedaba «programado» para siempre aunque su actividad se cancelara.
   */
  private async soltarCanceladas(rows: PlanRenglon[], companyId: number, db: Db = this.prisma): Promise<PlanRenglon[]> {
    const ids = rows.map((r) => r.actividadCreadaId).filter((id): id is number => id != null);
    if (!ids.length) return rows;
    const vivas = await db.activity.findMany({
      where: { companyId, id: { in: ids }, deletedAt: null, cancelledAt: null, estatus: { not: { equals: 'Cancelada' } } },
      select: { id: true },
    });
    const siguen = new Set(vivas.map((a) => a.id));
    return rows.map((r) => (r.actividadCreadaId && !siguen.has(r.actividadCreadaId) ? { ...r, actividadCreadaId: null } : r));
  }

  /** Lo que ya hay ese día en otros proyectos para la gente de estos renglones, y quién lleva cada proyecto. */
  private async agendaDe(rows: PlanRenglon[], companyId: number, fechaIso: string, db: Db = this.prisma): Promise<{ proyectos: Map<number, ProyectoDelPlan>; ocupaciones: OcupacionDelDia[] }> {
    const personas = [...new Set(rows.filter((r) => r.proyectoId && r.personaId).map((r) => r.personaId!))];
    const proyectos = new Map<number, ProyectoDelPlan>();
    const ocupaciones: OcupacionDelDia[] = [];
    if (personas.length) {
      const fechaCol = parseFechaIso(fechaIso);
      const [actividades, planes] = await Promise.all([
        db.activity.findMany({
          where: {
            companyId,
            deletedAt: null,
            cancelledAt: null,
            projectId: { not: null },
            estatus: { notIn: ['Cancelada', 'No cumplida'] },
            AND: [
              { OR: [{ responsableId: { in: personas } }, { assignees: { some: { userId: { in: personas }, retiradoAt: null, companyId } } }] },
              { OR: queTocanElDia(fechaCol) },
            ],
          },
          select: {
            id: true, titulo: true, projectId: true, responsableId: true,
            periodoInicio: true, periodoFin: true, fechaInicio: true, fechaMaxima: true, fechaAsignacion: true,
            assignees: { where: { retiradoAt: null, companyId }, select: { userId: true } },
          },
        }),
        db.planDiario.findMany({ where: { companyId, fecha: fechaCol, estado: { not: 'DEVUELTO' } }, select: { id: true, renglonesJson: true } }),
      ]);
      for (const a of actividades) {
        if (!a.projectId || !actividadCubreFecha(a, fechaIso)) continue;
        for (const personaId of new Set([a.responsableId, ...(a.assignees ?? []).map((x) => x.userId)])) {
          if (personas.includes(personaId)) ocupaciones.push({ personaId, proyectoId: a.projectId, titulo: a.titulo, actividadId: a.id });
        }
      }
      for (const p of planes) {
        for (const r of normalizarRenglones(p.renglonesJson)) {
          if (r.personaId && r.proyectoId && !r.actividadCreadaId && personas.includes(r.personaId)) {
            ocupaciones.push({ personaId: r.personaId, proyectoId: r.proyectoId, titulo: r.actividad, actividadId: null, planId: p.id });
          }
        }
      }
    }
    const ids = [...new Set([...rows.map((r) => r.proyectoId), ...ocupaciones.map((o) => o.proyectoId)])].filter((id): id is number => id != null);
    if (ids.length) {
      const filas = await db.operationalProject.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, title: true, responsableId: true } });
      for (const f of filas) proyectos.set(f.id, { id: f.id, nombre: f.title, responsableId: f.responsableId });
    }
    return { proyectos, ocupaciones };
  }

  /** Los planes como se enseñan: cada renglón con su persona, si choca, si falta ese día y lo que quien mira puede hacer. */
  private async verPlanes<P extends { id: number; autorId: number; supervisorId: number; estado: string; renglonesJson?: unknown }>(
    planes: P[],
    ctx: { actor: SupervisionActor; users: UsuarioOrg[]; companyId: number; fechaIso: string },
  ) {
    const crudos = planes.map((p) => normalizarRenglones(p.renglonesJson));
    const sueltos = await this.soltarCanceladas(crudos.flat(), ctx.companyId);
    const agenda = await this.agendaDe(sueltos, ctx.companyId, ctx.fechaIso);
    const personas = [...new Set(sueltos.map((r) => r.personaId).filter((id): id is number => id != null))];
    const ausentes = personas.length ? await this.diasJustificados(personas, ctx.companyId, parseFechaIso(ctx.fechaIso)) : new Set<number>();
    const porId = new Map(ctx.users.map((u) => [u.id, u]));
    const nombres = new Map(ctx.users.map((u) => [u.id, u.nombre]));
    const direccion = this.esDeDireccion(ctx.actor);
    const todo = this.veTodo(ctx.actor);
    let n = 0;
    return planes.map((p, i) => {
      const renglones = crudos[i].map((crudo) => {
        const r = sueltos[n++];
        const choque = r.actividadCreadaId ? null : choqueDe(r, { planId: p.id, autorId: p.autorId, nombres, ...agenda });
        const puedoDecidir = Boolean(choque && (direccion || choque.deciden.some((d) => d.id === ctx.actor.id)));
        return {
          ...r,
          proyectoNombre: (r.proyectoId && agenda.proyectos.get(r.proyectoId)?.nombre) || r.proyectoNombre,
          personaAvatar: (r.personaId && porId.get(r.personaId)?.avatarUrl) || null,
          /** Se programó y después se canceló su actividad: se puede volver a programar. */
          seCancelo: Boolean(crudo.actividadCreadaId && !r.actividadCreadaId),
          /** Ese día tiene permiso, vacaciones o falta justificada. */
          ausente: r.personaId ? ausentes.has(r.personaId) : false,
          choque: choque ? { ...choque, puedoDecidir } : null,
        };
      });
      const programados = renglones.filter((r) => r.actividadCreadaId).length;
      const estado = p.estado !== 'DEVUELTO' && renglones.length ? (programados === renglones.length ? 'PROGRAMADO' : 'ENVIADO') : p.estado;
      const manda = todo || p.supervisorId === ctx.actor.id;
      const suyo = p.autorId === ctx.actor.id;
      return {
        ...p,
        estado: estado as P['estado'],
        renglones,
        acceso: {
          programar: manda && estado === 'ENVIADO',
          devolver: manda && !suyo && estado === 'ENVIADO' && !programados,
          retomar: manda && estado === 'DEVUELTO',
          editar: (manda || suyo) && estado !== 'DEVUELTO',
          reenviar: suyo && !programados,
        },
      };
    });
  }

  /** A los responsables que tienen que decidir si alguien se mueve: un aviso por proyecto, al llegar el plan. */
  private async pedirQueDecidan(planId: number, autor: SupervisionActor, actor: SupervisionActor, fechaIso: string, rows: PlanRenglon[], users: UsuarioOrg[], companyId: number) {
    const pendientes = rows.filter((r) => r.proyectoId && r.personaId && !r.actividadCreadaId && !r.mover);
    if (!pendientes.length) return;
    const agenda = await this.agendaDe(pendientes, companyId, fechaIso);
    const nombres = new Map(users.map((u) => [u.id, u.nombre]));
    const porQuien = new Map<number, string[]>();
    for (const r of pendientes) {
      const choque = choqueDe(r, { planId, autorId: autor.id, nombres, ...agenda });
      if (!choque || choque.resuelto) continue;
      const suyo = agenda.proyectos.get(r.proyectoId!)?.nombre ?? r.proyectoNombre;
      for (const d of choque.deciden) {
        if (d.id === actor.id) continue;
        porQuien.set(d.id, [...(porQuien.get(d.id) ?? []), `${r.personaNombre || nombres.get(r.personaId!)}: está en «${choque.proyecto}» y lo piden en «${suyo}»`]);
      }
    }
    for (const [userId, casos] of porQuien) {
      await this.avisar(userId, {
        type: 'WORKFLOW_PENDING',
        title: casos.length > 1 ? `Decide si se mueven ${casos.length} personas` : 'Decide si se mueve de proyecto',
        message: `${diaEnPalabras(fechaIso)}. ${casos.join('. ')}.`,
        triggerUserId: actor.id,
        relatedEntityId: planId,
        companyId,
        entityType: 'PlanDiario',
        relatedUrl: `/erp/supervision?fecha=${fechaIso}`,
      });
    }
  }

  private async planDelSupervisor(id: number, actor: SupervisionActor, companyId: number) {
    const plan = await this.prisma.planDiario.findFirst({ where: { id, companyId } });
    if (!plan) throw new NotFoundException('No encontré ese plan.');
    if (plan.supervisorId !== actor.id && !this.veTodo(actor)) {
      throw new ForbiddenException('Solo el supervisor de ese plan puede cambiarlo.');
    }
    return plan;
  }

  async programarPlan(sesion: Sesion, companyId: number | null, id: number) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const plan = await this.planDelSupervisor(id, actor, tenantId);
    if ((await this.soltarCanceladas(normalizarRenglones(plan.renglonesJson), tenantId)).some(r => !r.actividadCreadaId)) {
      throw new BadRequestException('Usa Programar o Programar todo para crear las actividades antes de marcar el plan como programado.');
    }
    return this.prisma.planDiario.update({
      where: { id, companyId: tenantId },
      data: { estado: 'PROGRAMADO', notaSupervisor: null },
    });
  }

  async devolverPlan(sesion: Sesion, companyId: number | null, id: number, nota?: string) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const plan = await this.planDelSupervisor(id, actor, tenantId);
    if ((await this.soltarCanceladas(normalizarRenglones(plan.renglonesJson), tenantId)).some(r => r.actividadCreadaId)) {
      throw new BadRequestException('El plan tiene actividades programadas. Ajusta esas actividades antes de devolverlo.');
    }
    const notaSupervisor = String(nota ?? '').trim() || null;
    const updated = await this.prisma.planDiario.update({
      where: { id, companyId: tenantId, estado: plan.estado, updatedAt: plan.updatedAt },
      data: { estado: 'DEVUELTO', notaSupervisor },
    }).catch(cambioMientras);
    await this.avisar(plan.autorId, {
      type: 'WORKFLOW_PENDING',
      title: 'Plan del día devuelto',
      message: notaSupervisor
        ? `${actor.nombre} devolvió tu plan: ${notaSupervisor}`
        : `${actor.nombre} devolvió tu plan del ${diaEnPalabras(plan.fecha.toISOString().slice(0, 10))}. Revísalo y vuelve a mandarlo.`,
      triggerUserId: actor.id,
      relatedEntityId: plan.id,
      companyId: tenantId,
      entityType: 'PlanDiario',
      relatedUrl: `/erp/supervision?fecha=${plan.fecha.toISOString().slice(0, 10)}`,
    });
    return updated;
  }

  /** Lo devolvió por error: el plan vuelve a estar por programar, tal como llegó. */
  async retomarPlan(sesion: Sesion, companyId: number | null, id: number) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const plan = await this.planDelSupervisor(id, actor, tenantId);
    if (plan.estado !== 'DEVUELTO') throw new BadRequestException('Ese plan no está devuelto.');
    const updated = await this.prisma.planDiario.update({
      where: { id, companyId: tenantId, estado: 'DEVUELTO', updatedAt: plan.updatedAt },
      data: { estado: 'ENVIADO', notaSupervisor: null },
    }).catch(cambioMientras);
    await this.avisar(plan.autorId, {
      type: 'WORKFLOW_PENDING',
      title: 'Tu plan ya no está devuelto',
      message: `${actor.nombre} lo retomó como lo mandaste: no tienes que volver a mandarlo.`,
      triggerUserId: actor.id,
      relatedEntityId: plan.id,
      companyId: tenantId,
      entityType: 'PlanDiario',
      relatedUrl: `/erp/supervision?fecha=${plan.fecha.toISOString().slice(0, 10)}`,
    });
    return updated;
  }

  /** Cambia los renglones de un plan sin pisar a quien lo esté cambiando a la vez: bloquea la fila y vuelve a leer. */
  private async cambiarRenglones(
    planId: number,
    actor: SupervisionActor,
    companyId: number,
    cambio: (rows: PlanRenglon[], plan: { autorId: number; supervisorId: number; fecha: Date }, tx: Prisma.TransactionClient) => Promise<PlanRenglon[]> | PlanRenglon[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.planDiario.updateMany({ where: { id: planId, companyId }, data: { updatedAt: new Date() } });
      const plan = await tx.planDiario.findFirst({ where: { id: planId, companyId } });
      if (!plan) throw new NotFoundException('No encontré ese plan.');
      const antes = await this.soltarCanceladas(this.renglonesDePlan(plan), companyId, tx);
      const renglones = await cambio(antes, plan, tx);
      const estado = renglones.length && renglones.every((r) => r.actividadCreadaId) ? 'PROGRAMADO' : plan.estado === 'DEVUELTO' ? 'DEVUELTO' : 'ENVIADO';
      return tx.planDiario.update({
        where: { id: plan.id, companyId },
        data: { renglonesJson: renglones as unknown as Prisma.InputJsonValue, texto: textoResumenDeRenglones(renglones), estado },
      });
    });
  }

  /** Agrega un renglón a un plan que ya llegó, o corrige uno que falta programar. Lo hace quien lo mandó o quien lo programa. */
  async guardarRenglon(sesion: Sesion, companyId: number | null, planId: number, crudo: unknown) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const [nuevo] = normalizarRenglones([crudo ?? {}]);
    if (!nuevo || nuevo.actividad.length < 3) throw new BadRequestException('Escribe qué se va a hacer.');
    let autorId = actor.id;
    const plan = await this.cambiarRenglones(planId, actor, tenantId, async (rows, p, tx) => {
      autorId = p.autorId;
      this.puedeTocarPlan(actor, p);
      const estaba = rows.find((r) => r.id === nuevo.id);
      if (estaba?.actividadCreadaId) throw new BadRequestException('Ese renglón ya está programado: cámbialo en su actividad.');
      if (!estaba && rows.length >= 200) throw new BadRequestException('El plan admite hasta 200 renglones.');
      await this.validarReferenciasRenglones([nuevo], [p.autorId, actor.id], tenantId, tx);
      const listo = { ...nuevo, actividadCreadaId: null, mover: decisionQueSigue(nuevo, rows) };
      return estaba ? rows.map((r) => (r.id === listo.id ? listo : r)) : [...rows, listo];
    });
    if (plan.estado === 'DEVUELTO') return { ok: true };
    const fechaIso = plan.fecha.toISOString().slice(0, 10);
    const users = await this.usuariosEmpresa(tenantId);
    const autor = await this.resolveActor({ id: autorId }, tenantId).catch(() => actor);
    if (autorId === actor.id && plan.supervisorId !== actor.id) {
      await this.avisar(plan.supervisorId, {
        type: 'WORKFLOW_PENDING',
        title: 'Cambió un plan',
        message: `${actor.nombre} ajustó su plan del ${diaEnPalabras(fechaIso)}: ${nuevo.actividad}.`,
        triggerUserId: actor.id,
        relatedEntityId: plan.id,
        companyId: tenantId,
        entityType: 'PlanDiario',
        relatedUrl: `/erp/supervision?fecha=${fechaIso}`,
      });
    }
    await this.pedirQueDecidan(plan.id, autor, actor, fechaIso, this.renglonesDePlan(plan).filter((r) => r.id === nuevo.id), users, tenantId);
    return { ok: true };
  }

  async quitarRenglon(sesion: Sesion, companyId: number | null, planId: number, renglonId: string) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    await this.cambiarRenglones(planId, actor, tenantId, (rows, p) => {
      this.puedeTocarPlan(actor, p);
      const r = rows.find((x) => x.id === renglonId);
      if (!r) throw new NotFoundException('No encontré ese renglón: quizá ya lo quitaron.');
      if (r.actividadCreadaId) throw new BadRequestException('Ese renglón ya está programado: cancela su actividad.');
      if (rows.length === 1) throw new BadRequestException('Es el único renglón del plan. Cámbialo, o devuelve el plan.');
      return rows.filter((x) => x.id !== renglonId);
    });
    return { ok: true };
  }

  private puedeTocarPlan(actor: SupervisionActor, plan: { autorId: number; supervisorId: number }) {
    if (plan.autorId !== actor.id && plan.supervisorId !== actor.id && !this.veTodo(actor)) {
      throw new ForbiddenException('Solo quien mandó este plan o quien lo programa puede cambiarlo.');
    }
  }

  /** El responsable de uno de los dos proyectos dice si la persona se mueve. Se puede cambiar mientras no se programe. */
  async decidirMover(sesion: Sesion, companyId: number | null, planId: number, renglonId: string, si: boolean) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const users = await this.usuariosEmpresa(tenantId);
    const nombres = new Map(users.map((u) => [u.id, u.nombre]));
    let caso: { r: PlanRenglon; choque: Choque } | null = null;
    const plan = await this.cambiarRenglones(planId, actor, tenantId, async (rows, p, tx) => {
      const r = rows.find((x) => x.id === renglonId);
      if (!r) throw new NotFoundException('No encontré ese renglón: quizá ya lo cambiaron.');
      if (r.actividadCreadaId) throw new BadRequestException('Ya está programado: cámbialo en su actividad.');
      const agenda = await this.agendaDe([r], tenantId, p.fecha.toISOString().slice(0, 10), tx);
      const choque = choqueDe(r, { planId, autorId: p.autorId, nombres, ...agenda });
      if (!choque) throw new BadRequestException('Ya no choca con otro proyecto: no hay nada que decidir.');
      if (!this.esDeDireccion(actor) && !choque.deciden.some((d) => d.id === actor.id)) {
        throw new ForbiddenException('Solo lo deciden los responsables de los dos proyectos.');
      }
      caso = { r, choque };
      return rows.map((x) => (x.id === renglonId ? { ...x, mover: { si, porId: actor.id, por: actor.nombre, en: new Date().toISOString() } } : x));
    });
    const { r, choque } = caso!;
    const fechaIso = plan.fecha.toISOString().slice(0, 10);
    const quien = r.personaNombre || nombres.get(r.personaId!) || 'La persona';
    const interesados = new Set([plan.autorId, plan.supervisorId, ...choque.deciden.map((d) => d.id)]);
    interesados.delete(actor.id);
    for (const userId of interesados) {
      await this.avisar(userId, {
        type: 'WORKFLOW_PENDING',
        title: si ? `${quien} sí se mueve` : `${quien} no se mueve`,
        message: si
          ? `${actor.nombre} aceptó que el ${diaEnPalabras(fechaIso)} vaya a «${r.actividad}». Ya se puede programar.`
          : `${actor.nombre} pidió que el ${diaEnPalabras(fechaIso)} se quede en «${choque.proyecto}». Hay que poner a otra persona en «${r.actividad}».`,
        triggerUserId: actor.id,
        relatedEntityId: plan.id,
        companyId: tenantId,
        entityType: 'PlanDiario',
        relatedUrl: `/erp/supervision?fecha=${fechaIso}`,
      });
    }
    return { ok: true };
  }

  /** «Recordar» a quien no ha mandado su plan. Si se le avisó hace menos de diez minutos no se repite. */
  async recordarPlan(sesion: Sesion, companyId: number | null, body: { autorId?: number; fecha?: string }) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const fechaIso = body?.fecha?.trim() || (await this.mananaHabil(tenantId));
    const fechaCol = parseFechaIso(fechaIso);
    const users = await this.usuariosEmpresa(tenantId);
    const destino = this.coordinadoresDe(actor, users).find((u) => u.id === Number(body?.autorId));
    if (!destino) throw new ForbiddenException('Solo puedes recordarle el plan a quien te lo manda a ti.');
    const ya = await this.prisma.planDiario.findFirst({ where: { companyId: tenantId, autorId: destino.id, fecha: fechaCol } });
    if (ya) throw new BadRequestException(`${destino.nombre} ya mandó su plan. Actualiza la pantalla.`);
    const ultimo = (await this.ultimoRecordatorio([destino.id], fechaIso, tenantId)).get(destino.id);
    if (ultimo && Date.now() - ultimo.getTime() < 10 * 60_000) return { recordadoAt: ultimo, yaEstaba: true };
    const llego = await this.avisar(destino.id, {
      type: 'WORKFLOW_PENDING',
      title: 'Falta tu plan del día',
      message: `${actor.nombre} espera saber qué hará tu gente el ${diaEnPalabras(fechaIso)}.`,
      triggerUserId: actor.id,
      relatedEntityId: Number(fechaIso.replace(/-/g, '')),
      companyId: tenantId,
      entityType: 'PlanDiario',
      relatedUrl: `/erp/supervision?fecha=${fechaIso}`,
    });
    if (!llego) throw new BadRequestException(`No le pudimos avisar a ${destino.nombre}. Dile por el chat.`);
    return { recordadoAt: new Date(), yaEstaba: false };
  }

  /** «Separar en renglones»: propone, no guarda. Sin IA parte por líneas y busca los nombres. */
  async separarTexto(sesion: Sesion, companyId: number | null, body: { texto?: string; autorId?: number | null }) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const texto = String(body?.texto ?? '').trim();
    if (texto.length < 3) throw new BadRequestException('Pega o dicta el plan primero.');
    if (texto.length > 6000) throw new BadRequestException('Es mucho texto para un solo plan: pégalo por partes.');
    const users = await this.usuariosEmpresa(tenantId);
    if (!this.veTodo(actor) && !this.puedeMandarPlan(actor, users)) {
      throw new ForbiddenException('Solo quien tiene gente a cargo o es encargado de área puede armar el plan.');
    }
    const autor = users.find((u) => u.id === Number(body?.autorId)) ?? actor;
    const alcance = new Set([...this.alcanceDe(autor, users), ...this.alcanceDe(actor, users)]);
    const catalogo: CatalogoPlan = {
      personas: users.filter((u) => alcance.has(u.id)).map((u) => ({ id: u.id, nombre: u.nombre, puesto: u.puesto })),
      ...(await this.deQuePuedeSer(tenantId)),
    };
    try {
      if (!this.claude?.disponible()) throw new Error('IA no disponible');
      const { datos } = await this.claude.json<SalidaPlanIa>({
        ...peticionPlan(texto, catalogo),
        proceso: 'supervision-plan',
        companyId: tenantId,
        registro: { dicho: texto },
        modelo: process.env.ANTHROPIC_PLAN_MODEL || CONFIG_PLAN.modelo,
      });
      const renglones = renglonesDeIa(datos, catalogo);
      if (renglones.length) return { conIa: true, renglones };
    } catch (error) {
      this.logger.warn(`[supervision-plan] sin IA, se parte por líneas: ${error instanceof Error ? error.message : 'error'}`);
    }
    return { conIa: false, renglones: renglonesPorLineas(texto, catalogo) };
  }

  /** Proyectos y clientes de servicio de los que puede ser un renglón. Solo nombres: lo elige quien planea, tenga o no ese módulo. */
  private async deQuePuedeSer(companyId: number): Promise<Pick<CatalogoPlan, 'proyectos' | 'clientes'>> {
    const [proyectos, clientes] = await Promise.all([
      this.prisma.operationalProject.findMany({
        where: { companyId, deletedAt: null, status: { in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] } },
        select: { id: true, title: true, client: { select: { name: true } } },
        orderBy: { title: 'asc' },
        take: 200,
      }),
      this.prisma.serviceClient.findMany({ where: { companyId, isActive: true, ...EN_SERVICIOS }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
    ]);
    return {
      proyectos: proyectos.map((p) => ({ id: p.id, nombre: p.title, cliente: p.client?.name ?? null })),
      clientes: clientes.map((c) => ({ id: c.id, nombre: c.name })),
    };
  }

  private async diasJustificados(ids: number[], companyId: number, fecha: Date): Promise<Set<number>> {
    try {
      const [faltas, permisos] = await Promise.all([
        this.prisma.attendanceJustification.findMany({ where: { companyId, userId: { in: ids }, date: fecha }, select: { userId: true } }),
        this.prisma.leaveRequest.findMany({
          where: { companyId, userId: { in: ids }, status: 'APPROVED', horaDesde: null, startDate: { lte: fecha }, endDate: { gte: fecha } },
          select: { userId: true },
        }),
      ]);
      return new Set([...faltas, ...permisos].map((x) => x.userId));
    } catch {
      return new Set();
    }
  }

  private async armarResumenPersonas(supervisorId: number, companyId: number, fechaIso: string) {
    const jornadaEmpresa = (await this.parametros?.jornada(companyId).catch(() => null)) ?? null;
    const ahora = new Date();
    const fechaCol = parseFechaIso(fechaIso);
    const users = await this.usuariosEmpresa(companyId);
    const arbol = subarbolIds(supervisorId, users);
    arbol.delete(supervisorId);
    // Sin actividades (RH/dirección): no entran al cierre por cumplimiento de actividades.
    for (const u of users) {
      if (sinActividades(u)) arbol.delete(u.id);
    }
    const ids = [...arbol];
    if (!ids.length) return { personas: [] as PersonaDelCierre[], totales: { ...SIN_TOTALES } };

    const actividades = await this.prisma.activity.findMany({
      where: {
        companyId,
        deletedAt: null,
        cancelledAt: null,
        estatus: { not: { equals: 'Cancelada' } },
        AND: [
          { OR: [{ responsableId: { in: ids } }, { assignees: { some: { userId: { in: ids }, retiradoAt: null, companyId } } }] },
          { OR: queTocanElDia(fechaCol) },
        ],
      },
      select: {
        id: true,
        titulo: true,
        estatus: true,
        responsableId: true,
        periodoInicio: true,
        periodoFin: true,
        fechaInicio: true,
        fechaMaxima: true,
        fechaAsignacion: true,
        assignees: { where: { retiradoAt: null, companyId }, select: { userId: true, inicioRealAt: true } },
        activityEvidences: { where: { companyId }, select: { userId: true, status: true, reviewStatus: true } },
      },
    });
    const delDia = actividades.filter((a) => actividadCubreFecha(a, fechaIso));
    const planeadas = await this.actividadesDePlanes(companyId, fechaCol);

    const entradas = await this.prisma.attendance.findMany({
      where: { companyId, userId: { in: ids }, workDate: fechaCol, type: 'entrada' },
      select: { userId: true, timestamp: true },
      orderBy: { timestamp: 'desc' },
    });
    const citados = await leerCitados(this.prisma, companyId, ids, fechaIso, fechaIso);
    // Vacaciones, permisos de día completo y faltas justificadas: ese día no es falta.
    const justificados = await this.diasJustificados(ids, companyId, fechaCol);
    const entradaPorUser = new Map(entradas.map((e) => [e.userId, e.timestamp]));

    const porPersona = new Map<number, PersonaDelCierre>();

    for (const id of ids) {
      const u = users.find((x) => x.id === id);
      if (!u) continue;
      porPersona.set(id, {
        userId: id,
        nombre: u.nombre,
        puesto: u.puesto,
        avatarUrl: u.avatarUrl ?? null,
        programadas: 0,
        terminadas: 0,
        en_revision: 0,
        no_cumplidas: 0,
        sin_empezar: 0,
        en_curso: 0,
        fuera_de_plan: 0,
        checo: false,
        retardo: false,
        minutosTarde: 0,
        falta: false,
        justificado: justificados.has(id),
        actividades: [],
      });
    }

    for (const a of delDia) {
      const participantes = new Set([a.responsableId, ...(a.assignees ?? []).map((x) => x.userId)]);
      for (const userId of participantes) {
      const row = porPersona.get(userId);
      if (!row) continue;
      row.programadas += 1;
      const evidencia = a.activityEvidences?.find((e) => e.userId === userId);
      const asignado = a.assignees?.find((x) => x.userId === userId);
      const bucket = clasificarEstatusActividad(a.estatus, evidencia, asignado?.inicioRealAt);
      const fuera = !planeadas.has(a.id) && Boolean(a.fechaAsignacion) && workDateKey(a.fechaAsignacion) === fechaIso;
      if (fuera) row.fuera_de_plan += 1;
      row.actividades.push({ id: a.id, titulo: a.titulo, estatus: a.estatus, bucket, fuera });
      if (bucket === 'terminada') row.terminadas += 1;
      else if (bucket === 'en_revision') row.en_revision += 1;
      else if (bucket === 'no_cumplida') row.no_cumplidas += 1;
      else if (bucket === 'sin_empezar') row.sin_empezar += 1;
      else row.en_curso += 1;
      }
    }

    for (const id of ids) {
      const u = users.find((x) => x.id === id);
      const row = porPersona.get(id);
      if (!u || !row) continue;
      const plantilla = resolveAccessScheduleKey({
        isActive: true,
        roleKey: u.roleKey,
        orgRoleKey: u.orgRoleKey ?? null,
        tipoContrato: u.tipoContrato,
      });
      const citado = citados.get(claveCitado(id, fechaIso));
      const deSiempre = horarioDePersona(plantilla, u.horario ?? null, jornadaEmpresa);
      const horario = citado
        ? { ...deSiempre, ...horarioCitado(deSiempre, citado), graciaMin: citado.graciaMin ?? deSiempre.graciaMin }
        : deSiempre;
      const entrada = entradaPorUser.get(id);
      row.checo = Boolean(entrada);
      if (entrada && horario.entrada) {
        const r = retardoDeEntrada(entrada, horario);
        row.retardo = r.retardo;
        row.minutosTarde = r.minutosTarde;
      }
      const diaSemana = parseFechaIso(fechaIso).getUTCDay();
      const laborable = citado?.programado || !horario.diasLaborables?.length || horario.diasLaborables.includes(diaSemana);
      row.falta = Boolean(laborable && horario.entrada && !entrada && !justificados.has(id) && yaDebiaLlegar(fechaIso, horario, ahora));
    }

    const personas = [...porPersona.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const totales = personas.reduce(
      (acc, p) => {
        acc.programadas += p.programadas;
        acc.terminadas += p.terminadas;
        acc.en_revision += p.en_revision;
        acc.no_cumplidas += p.no_cumplidas;
        acc.sin_empezar += p.sin_empezar;
        acc.en_curso += p.en_curso;
        acc.fuera_de_plan += p.fuera_de_plan;
        if (p.checo) acc.checadas += 1;
        if (p.retardo) acc.retardos += 1;
        if (p.falta) acc.faltas += 1;
        return acc;
      },
      { ...SIN_TOTALES },
    );
    return { personas, totales };
  }

  /** Las actividades que salieron de un plan de ese día. */
  private async actividadesDePlanes(companyId: number, fechaCol: Date): Promise<Set<number>> {
    const planes = await this.prisma.planDiario.findMany({ where: { companyId, fecha: fechaCol }, select: { renglonesJson: true } });
    return new Set(planes.flatMap((p) => normalizarRenglones(p.renglonesJson).map((r) => r.actividadCreadaId)).filter((id): id is number => id != null));
  }

  async resumenCierre(sesion: Sesion, companyId: number | null, fecha?: string) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const fechaIso = fecha?.trim() || workDateKey(new Date());
    const fechaCol = parseFechaIso(fechaIso);
    const horaCierre = await this.horaDeAviso('avisos.cierre_hora', tenantId);
    const users = await this.usuariosEmpresa(tenantId);

    if (this.veTodo(actor)) {
      const cierres = await this.prisma.cierreDiario.findMany({
        where: { companyId: tenantId, fecha: fechaCol },
        include: { supervisor: { select: { id: true, nombre: true, email: true, avatarUrl: true } } },
        orderBy: { createdAt: 'desc' },
      });
      // Lo que falta por entregar se ve como va, para no esperar a la noche.
      const entregaron = new Set(cierres.map((c) => c.supervisorId));
      const pendientes = [];
      for (const s of users.filter((u) => u.roleKey === ROLES.DIR_OPERACIONES && !entregaron.has(u.id))) {
        const { personas, totales } = await this.armarResumenPersonas(s.id, tenantId, fechaIso);
        pendientes.push({ supervisor: { id: s.id, nombre: s.nombre, avatarUrl: s.avatarUrl ?? null }, personas, totales });
      }
      return { rol: 'direccion' as const, fecha: fechaIso, horaCierre, cierres, pendientes };
    }

    const entrega = actor.roleKey === ROLES.DIR_OPERACIONES;
    if (!entrega && !esJefe(actor.id, users)) {
      throw new ForbiddenException('El cierre del día lo ve quien tiene gente a cargo.');
    }

    // El cierre dice quién llegó, quién tarde y quién faltó.
    if (soloSuAsistencia(actor)) throw new ForbiddenException('El cierre del día trae la asistencia de los demás y no está en tu perfil.');

    const { personas, totales } = await this.armarResumenPersonas(actor.id, tenantId, fechaIso);
    const cierre = entrega
      ? await this.prisma.cierreDiario.findFirst({ where: { companyId: tenantId, supervisorId: actor.id, fecha: fechaCol } })
      : null;
    const planVsReal = await this.compararPlanVsReal(actor.id, tenantId, fechaIso, personas);
    return {
      rol: 'supervisor' as const,
      fecha: fechaIso,
      horaCierre,
      personas,
      totales,
      planVsReal,
      cierre,
      /** Un encargado ve cómo cerró su gente; el cierre a dirección lo entrega el supervisor general. */
      soloLectura: !entrega,
      puedeEntregar: entrega && !cierre,
      /** Ya entregado: se puede corregir el comentario y volver a entregarlo. */
      puedeCorregir: entrega && Boolean(cierre),
    };
  }

  async entregarCierre(
    sesion: Sesion,
    companyId: number | null,
    body: { fecha?: string; comentario?: string },
  ) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    if (actor.roleKey !== ROLES.DIR_OPERACIONES) {
      throw new ForbiddenException('Solo el supervisor puede entregar el cierre a dirección.');
    }
    const fechaIso = body?.fecha?.trim() || workDateKey(new Date());
    const fechaCol = parseFechaIso(fechaIso);
    if (fechaIso > workDateKey(new Date())) throw new BadRequestException('Ese día todavía no llega.');
    const { personas, totales } = await this.armarResumenPersonas(actor.id, tenantId, fechaIso);
    const comentario = String(body?.comentario ?? '').trim() || null;
    const resumenJson = { personas, totales };
    const previo = await this.prisma.cierreDiario.findFirst({ where: { companyId: tenantId, supervisorId: actor.id, fecha: fechaCol } });
    const cierre = await this.prisma.cierreDiario.upsert({
      where: { companyId: tenantId, supervisorId_fecha: { supervisorId: actor.id, fecha: fechaCol } },
      create: {
        companyId: tenantId,
        supervisorId: actor.id,
        fecha: fechaCol,
        comentario,
        resumenJson,
      },
      update: { comentario, resumenJson },
    });

    const direccion = await this.prisma.user.findMany({
      where: {
        roleKey: ROLES.CEO,
        isActive: true,
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: { id: true, email: true, puesto: true },
    });
    for (const ceo of direccion.filter(esCuentaRealParaAviso)) {
      await this.avisar(ceo.id, {
        type: 'WORKFLOW_PENDING',
        title: previo ? 'Cierre del día corregido' : 'Cierre del día',
        message: `${actor.nombre} ${previo ? 'corrigió' : 'entregó'} el cierre del ${fechaIso}.`,
        triggerUserId: actor.id,
        relatedEntityId: cierre.id,
        companyId: tenantId,
        entityType: 'CierreDiario',
        relatedUrl: `/erp/supervision?vista=cierre&fecha=${fechaIso}`,
      });
    }
    return { ...cierre, fecha: fechaIso, resumen: resumenJson };
  }

  // Dan vuelta cada 5 minutos y cada empresa recibe el aviso a su hora (Parámetros › Avisos; de fábrica 17:00 y 18:30).
  @Cron('*/5 * * * 1-5', { name: 'supervision-plan-manana', timeZone: WORKDAY_TIMEZONE })
  async cronRecordarPlanes() {
    await runScheduledJob('supervision:plan-manana', this.logger, () => this.recordarPlanesManana(new Date(), { soloALaHora: true }));
  }

  @Cron('*/5 * * * 1-5', { name: 'supervision-cierre-dia', timeZone: WORKDAY_TIMEZONE })
  async cronRecordarCierre() {
    await runScheduledJob('supervision:cierre-dia', this.logger, () => this.recordarCierreDia(new Date(), { soloALaHora: true }));
  }

  /** ¿Esta vuelta es la de la hora que eligió la empresa? Sin Parámetros, o si falla, la hora de fábrica. */
  private async tocaALaHora(clave: 'avisos.plan_hora' | 'avisos.cierre_hora', companyId: number, ahora: Date): Promise<boolean> {
    const guardada = await this.parametros?.texto(clave, companyId).catch(() => null);
    return tocaAvisoALas(guardada || HORA_DE_FABRICA[clave], ahora);
  }

  /** Siguiente día hábil de la empresa: sin fines de semana ni festivos en que no se trabaja. */
  private async mananaHabil(companyId: number | null, desdeIso?: string): Promise<string> {
    const desde = desdeIso?.trim() || workDateKey(new Date());
    return mananaIso(desde, await diasSinLaborar(this.prisma, companyId, desde));
  }

  /** Expuesto para pruebas. Con `soloALaHora` (la tarea programada) solo avisa a las empresas cuya hora cae en esta vuelta. */
  async recordarPlanesManana(ahora = new Date(), opciones: { soloALaHora?: boolean } = {}): Promise<number> {
    if ([0, 6].includes(workClock(ahora).weekday)) return 0;
    const supervisores = await this.prisma.user.findMany({
      where: { isActive: true, roleKey: ROLES.DIR_OPERACIONES },
      select: { id: true, companyMemberships: { select: { companyId: true, isDefault: true } } },
    });
    let avisos = 0;
    for (const s of supervisores) {
      const companyId =
        s.companyMemberships.find((m) => m.isDefault)?.companyId ?? s.companyMemberships[0]?.companyId;
      if (!companyId) continue;
      if (opciones.soloALaHora && !(await this.tocaALaHora('avisos.plan_hora', companyId, ahora))) continue;
      // «Mañana» es el siguiente día hábil de su empresa: el viernes pide el plan del lunes y la
      // víspera de un festivo en que no se trabaja, el del día siguiente.
      const manana = await this.mananaHabil(companyId, workDateKey(ahora));
      const fechaCol = parseFechaIso(manana);
      const users = await this.usuariosEmpresa(companyId);
      const esperados = this.esperadosDelSupervisor(s.id, users);
      if (!esperados.length) continue;
      const planes = await this.prisma.planDiario.findMany({
        where: {
          companyId,
          supervisorId: s.id,
          fecha: fechaCol,
          autorId: { in: esperados.map((u) => u.id) },
        },
        select: { autorId: true },
      });
      const enviados = new Set(planes.map((p) => p.autorId));
      for (const u of esperados.filter((x) => !enviados.has(x.id))) {
        await this.avisar(u.id, {
          type: 'WORKFLOW_PENDING',
          title: 'Falta tu plan del día',
          message: `Antes de las 18:00 manda a tu supervisor qué hará tu gente el ${diaEnPalabras(manana)}.`,
          triggerUserId: s.id,
          relatedEntityId: Number(manana.replace(/-/g, '')),
          companyId,
          entityType: 'PlanDiario',
          relatedUrl: `/erp/supervision?fecha=${manana}`,
        });
        avisos += 1;
      }
    }
    return avisos;
  }

  /** Expuesto para pruebas. Con `soloALaHora` (la tarea programada) solo avisa a las empresas cuya hora cae en esta vuelta. */
  async recordarCierreDia(ahora = new Date(), opciones: { soloALaHora?: boolean } = {}): Promise<number> {
    if ([0, 6].includes(workClock(ahora).weekday)) return 0;
    const hoy = workDateKey(ahora);
    const fechaCol = parseFechaIso(hoy);
    const supervisores = await this.prisma.user.findMany({
      where: { isActive: true, roleKey: ROLES.DIR_OPERACIONES },
      select: {
        id: true,
        nombre: true,
        companyMemberships: { select: { companyId: true, isDefault: true } },
      },
    });
    let avisos = 0;
    for (const s of supervisores) {
      const companyId =
        s.companyMemberships.find((m) => m.isDefault)?.companyId ?? s.companyMemberships[0]?.companyId;
      if (!companyId) continue;
      if (opciones.soloALaHora && !(await this.tocaALaHora('avisos.cierre_hora', companyId, ahora))) continue;
      const ya = await this.prisma.cierreDiario.findFirst({
        where: { companyId, supervisorId: s.id, fecha: fechaCol },
        select: { id: true },
      });
      if (ya) continue;
      await this.avisar(s.id, {
        type: 'WORKFLOW_PENDING',
        title: 'Falta el cierre del día',
        message: `Entrega a dirección el resumen del ${hoy}.`,
        triggerUserId: s.id,
        relatedEntityId: Number(hoy.replace(/-/g, '')),
        companyId,
        entityType: 'CierreDiario',
        relatedUrl: `/erp/supervision?vista=cierre&fecha=${hoy}`,
      });
      avisos += 1;
    }
    return avisos;
  }

  private async compararPlanVsReal(
    supervisorId: number,
    companyId: number,
    fechaIso: string,
    personas: Array<{ userId: number; actividades?: Array<{ id: number; bucket: string }> }>,
  ) {
    const fechaCol = parseFechaIso(fechaIso);
    const users = await this.usuariosEmpresa(companyId);
    const arbol = subarbolIds(supervisorId, users);
    const planes = await this.prisma.planDiario.findMany({
      where: { companyId, fecha: fechaCol, autorId: { in: [...arbol] } },
      select: { id: true, autorId: true, renglonesJson: true, estado: true },
    });
    const porActividad = new Map<string, string>();
    for (const p of personas) {
      for (const a of p.actividades ?? []) porActividad.set(`${p.userId}:${a.id}`, a.bucket);
    }
    let planificados = 0;
    let conActividad = 0;
    let cumplidos = 0;
    const detalle: Array<{
      planId: number;
      renglonId: string;
      personaNombre: string;
      actividad: string;
      actividadCreadaId: number | null;
      bucket: string | null;
    }> = [];
    for (const plan of planes) {
      for (const r of normalizarRenglones(plan.renglonesJson)) {
        planificados += 1;
        const actId = r.actividadCreadaId ?? null;
        const bucket = actId != null ? porActividad.get(`${r.personaId}:${actId}`) ?? null : null;
        if (actId) conActividad += 1;
        if (bucket === 'terminada') cumplidos += 1;
        detalle.push({
          planId: plan.id,
          renglonId: r.id,
          personaNombre: r.personaNombre || '',
          actividad: r.actividad || '',
          actividadCreadaId: actId,
          bucket,
        });
      }
    }
    return { planificados, conActividad, cumplidos, sinProgramar: Math.max(0, planificados - conActividad), detalle: detalle.slice(0, 200) };
  }

  private renglonesDePlan(plan: { renglonesJson?: unknown; texto?: string }): PlanRenglon[] {
    const rows = normalizarRenglones(plan.renglonesJson);
    if (rows.length) return rows;
    return renglonesDesdeTextoLibre(String(plan.texto ?? ''));
  }

  async programarRenglon(
    sesion: Sesion,
    companyId: number | null,
    planId: number,
    renglonId: string,
  ) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const direccion = this.esDeDireccion(actor);
    const users = await this.usuariosEmpresa(tenantId);
    const nombres = new Map(users.map((u) => [u.id, u.nombre]));
    const resultado = await this.prisma.$transaction(async tx => {
      // Bloquea la fila y vuelve a leer: dos solicitudes no pueden crear la misma actividad.
      const bloqueado = await tx.planDiario.updateMany({
        where: { id: planId, companyId: tenantId, ...(this.veTodo(actor) ? {} : { supervisorId: actor.id }), estado: { not: 'DEVUELTO' } },
        data: { updatedAt: new Date() },
      });
      if (bloqueado.count !== 1) throw new ForbiddenException('No puedes programar este plan o fue devuelto.');
      const plan = await tx.planDiario.findFirst({ where: { id: planId, companyId: tenantId } });
      if (!plan) throw new NotFoundException('No encontré ese plan.');
      const renglones = await this.soltarCanceladas(this.renglonesDePlan(plan), tenantId, tx);
      const idx = renglones.findIndex((r) => r.id === renglonId);
      if (idx < 0) throw new NotFoundException('No encontré ese renglón.');
      const r = renglones[idx];
      if (!r.actividad.trim()) throw new BadRequestException('El renglón no tiene actividad.');
      if (!r.personaId) throw new BadRequestException('Asigna una persona al renglón antes de programar.');
      if (r.actividadCreadaId) {
        return { actividadId: r.actividadCreadaId, renglon: r, yaExistia: true };
      }
      await this.validarReferenciasRenglones([r], [plan.autorId, plan.supervisorId, actor.id], tenantId, tx);
      const fechaIso = plan.fecha.toISOString().slice(0, 10);
      // Ya está ese día en otro proyecto: solo pasa si lo decidió un responsable de los dos, o lo programa él (o dirección).
      const agenda = await this.agendaDe([r], tenantId, fechaIso, tx);
      const choque = choqueDe(r, { planId, autorId: plan.autorId, nombres, ...agenda });
      if (choque && !choque.resuelto && !direccion && !choque.deciden.some((d) => d.id === actor.id)) {
        throw new ConflictException(porQueNoSeMueve(r.personaNombre || nombres.get(r.personaId) || '', choque, fechaIso));
      }
      const desde = horaDe(r.horarioEstimado);
      const horario = r.horarioFin && desde ? `${desde} a ${r.horarioFin}` : r.horarioEstimado;
      const minutos = minutosEntre(desde, horaDe(r.horarioFin));
      const indicaciones = [
        r.como ? `Cómo/alcance: ${r.como}` : '',
        r.porque ? `Por qué/objetivo: ${r.porque}` : '',
        horario ? `Horario estimado: ${horario}` : '',
        r.clienteNombre ? `Cliente: ${r.clienteNombre}` : '',
        r.proyectoNombre ? `Proyecto: ${r.proyectoNombre}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const prioridad =
        r.prioridad === 'alta' ? 'ALTA' : r.prioridad === 'baja' ? 'BAJA' : 'MEDIA';
      const creada = await this.activities.create(
        {
          titulo: r.actividad.slice(0, 200),
          indicaciones: indicaciones || undefined,
          descripcion: r.porque || undefined,
          responsableId: r.personaId,
          creadoPorId: actor.id,
          clientId: r.clienteId ?? undefined,
          projectId: r.proyectoId ?? undefined,
          // La hora del renglón; antes todas nacían a las 9:00 aunque el plan dijera otra.
          fechaInicio: `${fechaIso}T${desde ?? '09:00'}:00-06:00`,
          periodoInicio: fechaIso,
          periodoFin: fechaIso,
          ...(minutos ? { tiempoEstimadoMin: Math.min(minutos, 720) } : {}),
          prioridad,
          estatus: 'Pendiente',
        } as any,
        tenantId,
        { sinAviso: true, tx },
      );
      renglones[idx] = { ...r, actividadCreadaId: creada.id };
      await tx.planDiario.update({
        where: { id: plan.id, companyId: tenantId },
        data: {
          renglonesJson: renglones as unknown as Prisma.InputJsonValue,
          texto: textoResumenDeRenglones(renglones),
          // «Programado» es el plan completo: con un solo renglón listo se daba por terminado y los demás se perdían de vista.
          estado: renglones.every((x) => x.actividadCreadaId) ? 'PROGRAMADO' : 'ENVIADO',
        },
      });
      const otro = choque ? agenda.proyectos.get(choque.proyectoId)?.responsableId ?? null : null;
      const avisarA = otro && otro !== actor.id && otro !== plan.autorId && otro !== r.mover?.porId ? otro : null;
      return { actividadId: creada.id, renglon: renglones[idx], yaExistia: false, creada, choque, avisarA, fechaIso };
    }, { timeout: 30000 });
    if ('creada' in resultado && resultado.creada) {
      await this.activities.publicarActividadCreada(resultado.creada, tenantId).catch(e => this.logger.warn(`No se pudo avisar la actividad: ${String(e)}`));
      const { choque, avisarA, renglon, fechaIso } = resultado;
      if (choque && avisarA && fechaIso) {
        const quien = renglon.personaNombre || nombres.get(renglon.personaId!) || 'Una persona de tu proyecto';
        await this.avisar(avisarA, {
          type: 'WORKFLOW_PENDING',
          title: `${quien} también va a otro proyecto`,
          message: `El ${diaEnPalabras(fechaIso)} va a «${renglon.actividad}». Ese día tiene «${choque.titulo}» en «${choque.proyecto}»: si no le da tiempo, cámbiala de día o de persona.`,
          triggerUserId: actor.id,
          relatedEntityId: choque.actividadId ?? resultado.actividadId,
          companyId: tenantId,
          entityType: 'Activity',
          relatedUrl: choque.actividadId ? `/erp/actividades/${choque.actividadId}` : `/erp/supervision?fecha=${fechaIso}`,
        });
      }
    }
    return { actividadId: resultado.actividadId, renglon: resultado.renglon, yaExistia: resultado.yaExistia };
  }

  private async validarReferenciasRenglones(rows: PlanRenglon[], quienes: number[], companyId: number, db: Db = this.prisma) {
    const users = await this.usuariosEmpresa(companyId);
    const equipo = new Set(users.filter((u) => quienes.includes(u.id)).flatMap((u) => [...this.alcanceDe(u, users)]));
    for (const r of rows) {
      if (r.personaId && !equipo.has(r.personaId)) throw new BadRequestException('La persona del renglón debe estar activa en el equipo del autor y en esta empresa.');
      if (r.clienteId && !await db.serviceClient.findFirst({ where: { id: r.clienteId, companyId }, select: { id: true } })) throw new BadRequestException('El cliente no está disponible en esta empresa.');
      if (r.proyectoId) {
        const proyecto = await db.operationalProject.findFirst({ where: { id: r.proyectoId, companyId, deletedAt: null }, select: { clientId: true } });
        if (!proyecto || (r.clienteId && proyecto.clientId !== r.clienteId)) throw new BadRequestException('El proyecto debe pertenecer a este cliente y empresa.');
      }
      if (r.actividadId && !await db.activity.findFirst({ where: { id: r.actividadId, companyId, deletedAt: null }, select: { id: true } })) throw new BadRequestException('La actividad no está disponible en esta empresa.');
    }
  }

  async programarTodo(sesion: Sesion, companyId: number | null, planId: number) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const plan = await this.planDelSupervisor(planId, actor, tenantId);
    const renglones = await this.soltarCanceladas(this.renglonesDePlan(plan), tenantId);
    const resultados: Array<{ renglonId: string; actividadId?: number; error?: string }> = [];
    for (const r of renglones) {
      if (!r.actividad || !r.personaId) {
        resultados.push({ renglonId: r.id, error: 'Falta persona o actividad' });
        continue;
      }
      try {
        const out = await this.programarRenglon(sesion, companyId, planId, r.id);
        resultados.push({ renglonId: r.id, actividadId: out.actividadId });
      } catch (e) {
        resultados.push({
          renglonId: r.id,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    return { resultados };
  }

  /** Lo que su gente ya tiene programado ese día, para no planear encima. */
  private async loQueYaTienen(ids: number[], companyId: number, fechaIso: string) {
    if (!ids.length) return [];
    const actividades = await this.prisma.activity.findMany({
      where: {
        companyId,
        deletedAt: null,
        cancelledAt: null,
        // Lo ya entregado no ocupa el día: contarlo decía «Todos tienen algo» de quien mañana está libre.
        estatus: { notIn: ['Cancelada', 'Por Validar', 'Finalizada'] },
        AND: [
          { OR: [{ responsableId: { in: ids } }, { assignees: { some: { userId: { in: ids }, retiradoAt: null, companyId } } }] },
          { OR: queTocanElDia(parseFechaIso(fechaIso)) },
        ],
      },
      select: {
        id: true, titulo: true, responsableId: true, periodoInicio: true, periodoFin: true, fechaInicio: true, fechaMaxima: true, fechaAsignacion: true,
        assignees: { where: { retiradoAt: null, companyId }, select: { userId: true } },
      },
      orderBy: { fechaInicio: 'asc' },
    });
    return actividades
      .filter((a) => actividadCubreFecha(a, fechaIso))
      .flatMap((a) =>
        [...new Set([a.responsableId, ...(a.assignees ?? []).map((x) => x.userId)])]
          .filter((personaId) => ids.includes(personaId))
          .map((personaId) => ({ personaId, id: a.id, titulo: a.titulo, inicio: a.fechaInicio })),
      );
  }

  async equipoParaPlan(sesion: Sesion, companyId: number | null, fecha?: string) {
    const tenantId = requireCompanyId(companyId);
    const actor = await this.resolveActor(sesion, tenantId);
    const users = await this.usuariosEmpresa(tenantId);
    // Todo su organigrama, no solo sus reportes directos: el servidor ya aceptaba a los demás, pero no se ofrecían.
    const suyos = this.alcanceDe(actor, users, false);
    const alcance = this.alcanceDe(actor, users);
    const ver = (u: UsuarioOrg) => ({ id: u.id, nombre: u.nombre, email: u.email, roleKey: u.roleKey, puesto: u.puesto, avatarUrl: u.avatarUrl ?? null });
    const equipo = users.filter((u) => suyos.has(u.id)).map(ver);
    /** De otras áreas, a quienes también les puede asignar. */
    const otros = users.filter((u) => alcance.has(u.id) && !suyos.has(u.id)).map(ver);
    const fechaIso = fecha?.trim() || null;
    const [deQue, yaTienen] = await Promise.all([
      this.deQuePuedeSer(tenantId),
      fechaIso ? this.loQueYaTienen(equipo.map((u) => u.id), tenantId, fechaIso) : [],
    ]);
    return { equipo, otros, yaTienen, ...deQue };
  }

}
