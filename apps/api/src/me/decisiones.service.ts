import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { PERMISSIONS } from '../common/permissions.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { motivoParaNoAutorizar } from '../expenses/autorizacion-gasto.js';
import { canManageTools } from '../tool-requests/tools-access.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { buildApprovalChain, canActOnStep } from '../common/rbac/hierarchical-approval.js';
import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import { workDateColumn } from '../common/time/workday.js';
import { PLATFORM_OWNER_EMAIL } from '../common/platform-accounts.js';
import { esDireccion as esDireccionDeBajas } from '../users/user-creation-policy.js';
import { firmaDe, type MemoriaDeFirmas } from '../viaticos/firma-viatico.js';
import { montoQueVa } from '../viaticos/autorizan-viaticos.js';
import { esGestora } from '../gestion-viaticos/gestion-viaticos.helpers.js';
import { TICKETS_DE_LIQUIDACION } from '../viaticos/viatico-reparto.js';
import { WorkflowService } from '../workflow/workflow.service.js';
import { claveCitado, leerCitados } from '../attendance/horario/citados.js';
import { esSabadoODomingo } from '../guardias/guardias-reglas.js';
import { vacacionesPorAntiguedad } from '../costos/calculos/salario-real.js';
import { PERMISOS_DECIDIR_FLUJO } from '../workflow/delegacion-aprobaciones.js';
import { esDireccion as esDireccionQueDecide } from './equipo-alcance.js';
import { pasaRuta } from '../common/rbac/pasa-ruta.js';
import { puedeAsignar } from '../asignaciones/acceso-asignar.js';
import { papelEnIncidencias } from '../hr/incidencias/incidencias-reglas.js';
import { fechaHora, seEnciman } from '../vehicles/prestamos-reglas.js';
import { MyActivitiesService } from './my-activities.service.js';
import {
  COMO_SE_DECIDE,
  diaEnMexico,
  diasDePrestamo,
  rubro,
  horarioDeVehiculo,
  alAprobarVencida,
  salidaVencida,
  juntar,
  paraQueTrabajo,
  deBajas,
  deCargos,
  deIncidencias,
  deEvidencias,
  deFirmas,
  deMateriales,
  deMotivos,
  deMultas,
  deOrdenesCompra,
  correccionesParaDecidir,
  deAltas,
  deCorrecciones,
  deRenovaciones,
  deRequisiciones,
  datosDe,
  deRh,
  deSolicitudes,
  deTicketsDeViaticos,
  deViaticos,
  type ComoSeDecide,
  type DatoDecision,
  type GrupoExtra,
  quien as quienPide,
  anioDeTrabajo,
} from './decisiones-extra.js';

/**
 * «Lo que me toca decidir» (plan a 10, 20-12-2026): gastos, préstamos de vehículo, herramientas y cotizaciones que
 * esperan a quien abre la bandeja, con lo necesario para decidir de un toque. Desde el 21-12-2026 también viáticos,
 * multas, firmas, RH, bajas y lo demás que se aprueba (`decisiones-extra.ts`): es lo que enseña «Te toca decidir». Cada grupo sale solo si la persona puede decidirlo: la misma
 * regla de la ruta que decide (nadie decide lo suyo; gastos grandes, dirección). Decidir usa las rutas de siempre.
 */
export type ElementoDecision = {
  id: number;
  titulo: string;
  detalle: string;
  /** Lo que cambia la decisión (ocupado, ya pasó, fin de semana sin turno). También va dentro de `detalle`, para las apps que no la leen. */
  alerta?: string;
  /** El mismo detalle con el nombre de cada dato, sin la alerta: las versiones que lo leen lo pintan en renglones. */
  datos?: DatoDecision[];
  /** Quién lo pidió. */
  persona: string | null;
  /** Su foto, si tiene. */
  avatarUrl?: string;
  monto: number | null;
  fecha: string | null;
  href: string;
  /** Se puede aprobar aquí mismo (si no, solo se abre). */
  aprobable: boolean;
  /** Por qué no se puede aprobar aquí (p. ej. «los gastos de más de… los autoriza dirección»). */
  motivoNo?: string | null;
  /** Lo que pasa al aprobar, cuando hay que confirmarlo antes (una baja cierra la cuenta). */
  confirmar?: string;
  /** La foto o el PDF del ticket: se mira antes de aprobar. */
  comprobante?: string;
};

export type GrupoDecision = {
  clave:
    | 'gastos'
    | 'vehiculos'
    | 'herramientas'
    | 'materiales'
    | 'cotizaciones'
    | 'viaticos'
    | 'ticketsViaticos'
    | 'multas'
    | 'firmas'
    | 'rhSolicitudes'
    | 'bajas'
    | 'solicitudes'
    | 'renovaciones'
    | 'requisiciones'
    | 'ordenesCompra'
    | 'motivos'
    | 'correcciones'
    | 'altas'
    | 'evidencias'
    | 'cargos'
    // A RH, las que faltan por decidir; a dirección, los descuentos propuestos. Los sugeridos por la nómina son otra cosa.
    | 'incidencias';
  titulo: string;
  cantidad: number;
  importe: number | null;
  href: string;
  /** El verbo del botón que aprueba. */
  accion?: string;
  /** Con qué ruta se aprueba y se rechaza. Sin ella, los elementos solo se abren. */
  decision?: ComoSeDecide;
  elementos: ElementoDecision[];
};

/** Lo que esta respuesta ya junta: quien también lo lee de su módulo (la bandeja) sabe que no debe sumarlo otra vez. */
export const CUBRE: ReadonlyArray<GrupoDecision['clave']> = [
  'gastos', 'vehiculos', 'herramientas', 'materiales', 'cotizaciones', 'viaticos', 'ticketsViaticos', 'multas', 'firmas', 'rhSolicitudes', 'bajas',
  'solicitudes', 'renovaciones', 'requisiciones', 'ordenesCompra', 'motivos', 'correcciones', 'altas', 'evidencias', 'cargos', 'incidencias',
];

const MAX = 20;
// User solo tiene `nombre` (nombre completo); pedir apellidoPaterno hacía que Prisma respondiera 400.
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function esDireccionDecide(actor: any): boolean {
  return Boolean(actor?.isSuperAdmin || actor?.roleKey === 'ceo' || isCeoEquivalentEmail(actor?.email));
}

/** El permiso y, además, que la matriz de rutas deje pasar la ruta que decide: «Te toca decidir» no ofrece un 403. */
export function puedeDecidir(actor: any) {
  const p: string[] = actor?.permissions ?? [];
  const sa = Boolean(actor?.isSuperAdmin);
  return {
    gastos: sa || (p.includes(PERMISSIONS.CONTABILIDAD_MANAGE) && pasaRuta(actor, '/api/expenses/1/approve', 'PATCH')),
    vehiculos: sa || (p.includes(PERMISSIONS.VEHICLES_REVIEW) && pasaRuta(actor, '/api/vehicles/1/approve', 'PATCH')),
    // La ruta de aprobar exige tools.manage y además ser dirección o Iván.
    herramientas: (sa || p.includes(PERMISSIONS.TOOLS_MANAGE)) && canManageTools(actor?.email),
    cotizaciones: sa || p.includes(PERMISSIONS.COTIZACIONES_ACCESS),
  };
}

/** Lo mismo para lo que se sumó el 21-12-2026: el permiso o el rol que pide la ruta que decide cada cosa. */
export function puedeDecidirExtra(actor: any) {
  const p: string[] = actor?.permissions ?? [];
  const sa = Boolean(actor?.isSuperAdmin);
  const alguno = (...lista: string[]) => sa || lista.some((x) => p.includes(x));
  const externo = Boolean(actor?.isClient || actor?.isBranchUser);
  const rol = actor?.roleKey ?? null;
  return {
    viaticos: !externo && alguno(PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN) && pasaRuta(actor, '/api/viatics/1/approve', 'PATCH'),
    // La misma regla de `revisarTicket`: administración y dirección.
    ticketsViaticos: !externo && esGestora(rol, sa),
    multas: !externo && alguno(PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.ACTIVITIES_MANAGE) && pasaRuta(actor, '/api/fines/1/approve', 'PATCH'),
    firmas: !externo && alguno(...PERMISOS_DECIDIR_FLUJO),
    renovaciones: !externo && alguno(PERMISSIONS.TOOLS_MANAGE) && canManageTools(actor?.email),
    // Quien puede asignar material es quien lo aprueba: mismo permiso y misma puerta.
    materiales: !externo && puedeAsignar(actor).material,
    requisiciones: !externo && alguno(PERMISSIONS.PROCUREMENT_APPROVE) && pasaRuta(actor, '/api/procurement/requisitions/1/approve', 'PATCH'),
    bajas: !externo && esDireccionDeBajas(actor, PLATFORM_OWNER_EMAIL),
    // `assertRhActor(..., true)` mira el rol guardado, no `isSuperAdmin`.
    cargos: !externo && ['ceo', 'dir_admin', 'super_admin'].includes(String(rol)),
    incidencias: externo ? null : papelEnIncidencias(actor ?? {}),
    // Permisos, motivos, peticiones y evidencias no dependen de un permiso: le tocan a quien es jefe o destinatario.
    interno: !externo,
  };
}

@Injectable()
export class DecisionesService {
  private readonly logger = new Logger(DecisionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    /** Quién firma cada paso (igual que la ruta que decide). Sin él, la cadena de fábrica. */
    @Optional() private readonly reglasAprobacion?: ReglasAprobacionService,
    @Optional() private readonly workflow?: WorkflowService,
    @Optional() private readonly misActividades?: MyActivitiesService,
  ) {}

  /** Una fuente caída no deja al Inicio sin las demás: se anota y sale vacía. */
  private async leer<T>(que: string, fn: () => Promise<T[]>): Promise<T[]> {
    try {
      return (await fn()) ?? [];
    } catch (error) {
      this.logger.warn(`Te toca decidir: no se pudo leer ${que} (${String(error)})`);
      return [];
    }
  }

  /** A cada préstamo por aprobar le dice si la unidad ya es de alguien en esas fechas. */
  private async conDisponibilidad(vehiculos: any[], empresa: Record<string, unknown>): Promise<void> {
    const unidades = [...new Set(vehiculos.map((v) => v.vehicleId).filter(Boolean))];
    if (!unidades.length) return;
    let leido = false;
    const prestamos = await this.leer('los vehículos ocupados', async () => {
      const filas = await (this.prisma as any).vehicleControl.findMany({
        where: { ...empresa, vehicleId: { in: unidades }, estatusAprobacion: 'Aprobado', entregaEstatus: { in: ['Pendiente', 'En uso'] } },
        orderBy: { fechaInicioAprobada: 'asc' },
        take: 500,
        select: { id: true, vehicleId: true, fechaInicio: true, fechaInicioAprobada: true, fechaFinAprobada: true, solicitante: { select: { nombre: true } }, encargado: { select: { nombre: true } } },
      });
      leido = true;
      return filas;
    });
    // Sin poder leerlos no se afirma que está libre.
    if (leido) for (const v of vehiculos) Object.assign(v, disponibilidadDeVehiculo(v, prestamos));
  }

  /** Solo los viáticos que esta persona autoriza AHORA, con la cadena de cada uno (`autorizan-viaticos.ts`). */
  private async viaticosMios(actor: any, yo: number, companyId: number): Promise<any[]> {
    const filas: any[] = await (this.prisma as any).viatico.findMany({
      where: { ...companyWhere(companyId), estatus: 'Pendiente', deletedAt: null, NOT: { usuarioId: yo } },
      orderBy: { fechaSolicitud: 'asc' },
      take: 200,
      select: {
        id: true, usuarioId: true, companyId: true, motivo: true, categoria: true, montoSolicitado: true, fechaSolicitud: true,
        estatus: true, approvalStep: true, approvalTrail: true, origen: true, asignadoPorId: true,
        destino: true, proyectoId: true, actividadId: true,
        User: { select: { nombre: true, avatarUrl: true, roleKey: true } },
        asignadoPor: { select: { roleKey: true } },
        proyecto: { select: { title: true } },
        Activity: { select: { titulo: true, project: { select: { title: true } }, client: { select: { name: true } } } },
      },
    });
    const memoria: MemoriaDeFirmas = new Map();
    const puede = await Promise.all(filas.map((v) => firmaDe(this.prisma, this.reglasAprobacion, v, actor, companyId, memoria)));
    return filas.filter((_, i) => puede[i]!.aprobar).map((v) => ({ ...v, monto: montoQueVa(Number(v.montoSolicitado) || 0, v.approvalTrail) }));
  }

  /** El criterio de `FinesService.approveOrReject`: su paso, no la suya y no la que puso. */
  private async multasMias(actor: any, yo: number, companyId: number): Promise<any[]> {
    const filas: any[] = await (this.prisma as any).fine.findMany({
      where: { ...companyWhere(companyId), estatusAprobacion: 'Pendiente', NOT: { usuarioId: yo } },
      orderBy: { fechaCreacion: 'asc' },
      take: 200,
      select: { id: true, razon: true, descripcion: true, monto: true, fechaCreacion: true, approvalStep: true, creadoPorId: true, usuario: { select: { nombre: true, avatarUrl: true } } },
    });
    if (actor?.isSuperAdmin) return filas;
    const rol = actor?.roleKey ?? actor?.role?.orgRoleKey ?? null;
    const mias: any[] = [];
    for (const m of filas) {
      if (rol !== 'ceo' && Number(m.creadoPorId) === yo) continue;
      const chain = this.reglasAprobacion
        ? (await this.reglasAprobacion.cadena('multas', Number(m.monto) || 0, companyId, m.fechaCreacion ?? null)).chain
        : buildApprovalChain('multas', Number(m.monto) || 0);
      if (canActOnStep(rol, m.approvalStep ?? 0, chain)) mias.push(m);
    }
    return mias;
  }

  /** El criterio de `SolicitudAprobacionService.decidir`: dirección, todas las suyas; el jefe, los de su gente; RH, todos los permisos y vacaciones. */
  private async rhMias(actor: any, yo: number, companyId: number): Promise<any[]> {
    const direccion = ['ceo', 'super_admin'].includes(String(actor?.roleKey));
    const rh = String(actor?.roleKey) === 'rh';
    const filas: any[] = await (this.prisma as any).solicitudAprobacionRh.findMany({
      where: {
        companyId,
        estado: 'PENDIENTE',
        ...(direccion
          ? { OR: [{ aprobadorActualId: yo }, { aprobadorActualId: null }, { tipo: { in: ['CAMBIO_PUESTO', 'CAMBIO_JEFE', 'AJUSTE_SUELDO'] } }] }
          : { ...(rh ? {} : { aprobadorActualId: yo }), tipo: { in: ['VACACIONES', 'PERMISO'] }, NOT: [{ userId: yo }, { solicitadoPorId: yo }] }),
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: { id: true, tipo: true, payload: true, createdAt: true, userId: true, user: { select: { nombre: true, avatarUrl: true, managerId: true, fechaIngreso: true } } },
    });
    return this.conAusencias(filas, companyId);
  }

  /** A cada permiso o vacaciones, quién más de su equipo falta esos días y lo que ya tomó. Si falla, se decide sin ese dato. */
  private async conAusencias(filas: any[], companyId: number): Promise<any[]> {
    const dias = filas
      .filter((f) => ['VACACIONES', 'PERMISO'].includes(f.tipo) && f.userId && f.payload?.startDate)
      .map((f) => ({ f, desde: new Date(f.payload.startDate), hasta: new Date(f.payload.endDate ?? f.payload.startDate) }))
      .filter((d) => !Number.isNaN(d.desde.getTime()) && !Number.isNaN(d.hasta.getTime()));
    if (!dias.length) return filas;
    const desde = Math.min(...dias.map((d) => Date.UTC(d.desde.getUTCFullYear() - 1, 0, 1))); // el aniversario puede caer el año anterior
    const hasta = Math.max(...dias.map((d) => Math.max(d.hasta.getTime(), Date.UTC(d.desde.getUTCFullYear(), 11, 31))));
    let ausencias: any[];
    try {
      ausencias = await (this.prisma as any).leaveRequest.findMany({
        where: { companyId, status: 'APPROVED', startDate: { lte: new Date(hasta) }, endDate: { gte: new Date(desde) } },
        take: 2000,
        select: { userId: true, type: true, startDate: true, endDate: true, days: true, user: { select: { nombre: true, managerId: true } } },
      });
    } catch {
      return filas;
    }
    const deUnDia = dias.filter((d) => d.desde.getTime() === d.hasta.getTime());
    const clave = (d: Date) => d.toISOString().slice(0, 10);
    const fechas = deUnDia.map((d) => clave(d.desde)).sort();
    // Sábado y domingo se descansa salvo guardia o turno puesto (19-12-2026): se avisa, decide la persona.
    const citados = fechas.length ? await leerCitados(this.prisma, companyId, deUnDia.map((d) => Number(d.f.userId)), fechas[0], fechas[fechas.length - 1]) : new Map();
    const finDeSemana = (f: any, a: Date, b: Date) => {
      if (a.getTime() !== b.getTime()) return false;
      return esSabadoODomingo(clave(a)) && !citados.get(claveCitado(Number(f.userId), clave(a)))?.programado;
    };
    const deLey = (f: any, a: Date) => {
      const anio = f.tipo === 'VACACIONES' && f.user?.fechaIngreso ? anioDeTrabajo(new Date(f.user.fechaIngreso), a) : null;
      if (!anio) return null;
      const suyas = ausencias.filter((x) => x.userId === f.userId && x.type === 'VACATION' && new Date(x.startDate) >= anio.desde && new Date(x.startDate) < a);
      return { dias: anio.cumplidos ? vacacionesPorAntiguedad(anio.cumplidos) : 0, tomadas: suyas.reduce((n, x) => n + (Number(x.days) || 0), 0) };
    };
    const porFila = new Map(dias.map(({ f, desde: a, hasta: b }) => {
      const suyas = ausencias.filter((x) => x.userId === f.userId && x.type === 'VACATION' && new Date(x.startDate).getUTCFullYear() === a.getUTCFullYear());
      const otros = ausencias.filter((x) => x.userId !== f.userId && f.user?.managerId && x.user?.managerId === f.user.managerId && new Date(x.startDate) <= b && new Date(x.endDate) >= a);
      return [f, { tomadas: suyas.reduce((n, x) => n + (Number(x.days) || 0), 0), choques: f.user?.managerId ? [...new Set(otros.map((x) => x.user?.nombre).filter(Boolean))] : null, finDeSemana: finDeSemana(f, a, b), ley: deLey(f, a) }] as const;
    }));
    return filas.map((f) => ({ ...f, ...porFila.get(f) }));
  }

  /** Lo mismo que `MotivosAvisoService.porDecidir`: su gente directa; dirección, toda la empresa. */
  private async motivosMios(actor: any, yo: number, companyId: number): Promise<any[]> {
    if (soloSuAsistencia(actor)) return [];
    const db = this.prisma as any;
    const direccion = esDireccionQueDecide({ id: yo, email: actor?.email ?? null, roleKey: actor?.roleKey ?? null, isSuperAdmin: Boolean(actor?.isSuperAdmin) });
    const gente: Array<{ id: number }> | null = direccion ? null : await db.user.findMany({ where: { managerId: yo, isActive: true }, select: { id: true } });
    if (gente && !gente.length) return [];
    const filas: any[] = await db.motivoAviso.findMany({
      where: {
        companyId,
        estado: 'pendiente',
        fecha: { gte: workDateColumn(new Date(Date.now() - 7 * 86_400_000)) },
        userId: gente ? { in: gente.map((g) => g.id) } : { not: yo },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: { id: true, userId: true, aviso: true, categoria: true, detalle: true, createdAt: true },
    });
    if (!filas.length) return [];
    const personas: Array<{ id: number; nombre: string; avatarUrl: string | null }> = await db.user.findMany({
      where: { id: { in: [...new Set(filas.map((f) => f.userId))] } },
      select: { id: true, nombre: true, avatarUrl: true },
    });
    const porId = new Map(personas.map((u) => [u.id, u]));
    return filas.map((f) => ({ ...f, ...quienPide(porId.get(f.userId)) }));
  }

  /** A RH, las que nadie ha decidido y no van por un cargo por pérdida; a dirección, los descuentos propuestos. */
  private async incidenciasMias(papel: 'DIRECCION' | 'RH', yo: number, companyId: number): Promise<any[]> {
    const db = this.prisma as any;
    const filas = await db.incidenciaPersonal.findMany({
      where: {
        companyId,
        estado: 'REGISTRADA',
        ...(papel === 'DIRECCION' ? { decision: 'DESCUENTO', direccion: 'PENDIENTE' } : { decision: null }),
        NOT: { userId: yo },
      },
      orderBy: { fecha: 'asc' },
      take: 50,
      select: {
        id: true, concepto: true, fecha: true, causaDescuento: true, montoPropuesto: true, decisionNota: true, decididaAt: true,
        version: true, versionPedidaAt: true, createdAt: true, user: { select: { nombre: true, avatarUrl: true } },
      },
    });
    if (papel === 'DIRECCION' || !filas.length) return filas;
    const cargos = await db.cargoPorPerdida.findMany({
      where: { companyId, incidenciaId: { in: filas.map((f: any) => f.id) }, estado: { not: 'RECHAZADO' } },
      select: { incidenciaId: true },
    });
    const conCargo = new Set(cargos.map((c: any) => c.incidenciaId));
    return filas.filter((f: any) => !conCargo.has(f.id));
  }

  /** Lo que su gente le pide corregir (`correcciones/`), con el nombre de quien lo pide. */
  private async correccionesMias(actor: any, yo: number, companyId: number): Promise<any[]> {
    const db = this.prisma as any;
    const filas: any[] = await db.solicitudCorreccion.findMany({
      where: { companyId, estado: 'PENDIENTE', NOT: { personaId: yo } },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    const mias = correccionesParaDecidir(
      { id: yo, email: actor?.email ?? null, roleKey: actor?.roleKey ?? null, isSuperAdmin: Boolean(actor?.isSuperAdmin) },
      filas ?? [],
    );
    if (!mias.length) return [];
    const personas: Array<{ id: number; nombre: string; avatarUrl: string | null }> = await db.user.findMany({
      where: { id: { in: [...new Set(mias.map((f) => f.personaId))] } },
      select: { id: true, nombre: true, avatarUrl: true },
    });
    const porId = new Map(personas.map((u) => [u.id, u]));
    return mias.map((f) => ({ ...f, ...quienPide(porId.get(f.personaId)) }));
  }

  /** Todo lo que se sumó al Inicio el 21-12-2026. Cada fuente con su permiso, y ninguna tumba a las otras. */
  private async extras(actor: any, yo: number, companyId: number): Promise<GrupoExtra[]> {
    if (!yo) return [];
    const puede = puedeDecidirExtra(actor);
    if (!puede.interno) return [];
    const db = this.prisma as any;
    const empresa = companyWhere(companyId);
    const usuario = { select: { nombre: true, avatarUrl: true } };
    const si = <T>(cuando: boolean, que: string, fn: () => Promise<T[]>) => (cuando ? this.leer(que, fn) : Promise.resolve([] as T[]));

    const [viaticos, tickets, rh, multas, firmas, requisiciones, ordenes, materiales, renovaciones, bajas, cargos, incidencias, motivos, correcciones, solicitudes, evidencias] = await Promise.all([
      si(puede.viaticos, 'viáticos', () => this.viaticosMios(actor, yo, companyId)),
      si(puede.ticketsViaticos, 'tickets de viáticos', () =>
        db.viatico.findMany({
          // Administración no revisa los de su propio viático: esos los ve dirección.
          where: { ...empresa, deletedAt: null, tickets: { some: { estado: 'PENDIENTE' } }, ...(actor?.roleKey === 'coord_admin' ? { NOT: { usuarioId: yo } } : {}) },
          orderBy: { fechaSolicitud: 'asc' },
          take: 100,
          select: { id: true, motivo: true, montoSolicitado: true, montoAprobado: true, montoComprobado: true, fechaSolicitud: true, User: usuario, Activity: { select: { titulo: true, project: { select: { title: true } }, client: { select: { name: true } } } }, proyecto: { select: { title: true } }, tickets: TICKETS_DE_LIQUIDACION },
        }),
      ),
      si(true, 'permisos y cambios de personal', () => this.rhMias(actor, yo, companyId)),
      si(puede.multas, 'multas', () => this.multasMias(actor, yo, companyId)),
      si(puede.firmas && Boolean(this.workflow), 'firmas de flujo', () => this.workflow!.listMyPending(yo, companyId) as Promise<any[]>),
      si(puede.requisiciones, 'requisiciones', () =>
        db.purchaseRequisition.findMany({
          // Las anteriores al 24-12 quedaron en DRAFT sin que nadie pudiera enviarlas: también esperan respuesta.
          where: { ...empresa, status: { in: ['DRAFT', 'SUBMITTED'] }, NOT: { requestedById: yo } },
          orderBy: { createdAt: 'asc' },
          take: 100,
          select: {
            id: true,
            reqNumber: true,
            title: true,
            description: true,
            requiredDate: true,
            createdAt: true,
            requestedBy: usuario,
            items: { orderBy: { id: 'asc' }, select: {
                description: true,
                quantity: true,
                estimatedCost: true,
                product: {
                  select: {
                    stockLevels: { where: { companyId }, select: { quantity: true, reservedQty: true } },
                    purchaseOrderItems: {
                      where: { purchaseOrder: { companyId, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] } } },
                      orderBy: { id: 'desc' },
                      take: 1,
                      select: { unitPrice: true },
                    },
                  },
                },
              } },
            _count: { select: { items: true } },
          },
        }),
      ),
      si(puede.requisiciones, 'órdenes de compra', () =>
        db.purchaseOrder.findMany({
          // Nace en DRAFT, que es «por aprobar»: aprobarla la deja CONFIRMED.
          where: { ...empresa, deletedAt: null, status: 'DRAFT', approvedAt: null, OR: [{ createdById: null }, { createdById: { not: yo } }] },
          orderBy: { createdAt: 'asc' },
          take: 100,
          select: { id: true, poNumber: true, notes: true, totalAmount: true, createdAt: true, supplier: { select: { name: true } }, createdBy: usuario, _count: { select: { items: true } } },
        }),
      ),
      si(puede.materiales, 'material de almacén', () =>
        db.materialSolicitud.findMany({
          where: { ...empresa, estatus: 'PENDIENTE', NOT: { usuarioId: yo } },
          orderBy: { createdAt: 'asc' },
          take: 100,
          select: { id: true, createdAt: true, nota: true, usuario, paraCuando: true, activity: { select: { titulo: true } }, proyecto: { select: { title: true } }, servicioCliente: { select: { nombre: true } }, items: {
              select: {
                pedida: true,
                product: { select: { name: true, tipoArticulo: true, unitName: true, stockLevels: { where: { companyId }, select: { warehouseId: true, quantity: true, reservedQty: true } } } },
              },
            },
          },
        }),
      ),
      si(puede.renovaciones, 'renovaciones de herramienta', () =>
        db.toolRenewal.findMany({
          where: { ...empresa, status: 'PENDING', toolRequest: { NOT: { usuarioId: yo } } },
          orderBy: { requestDate: 'asc' },
          take: 100,
          select: { id: true, newReturnDate: true, renewalReason: true, requestDate: true, toolRequest: { select: { toolName: true, usuario } } },
        }),
      ),
      si(puede.bajas, 'bajas', () =>
        db.userDeactivationRequest.findMany({
          where: { companyId, estado: 'PENDIENTE', NOT: { userId: yo } },
          orderBy: { createdAt: 'asc' },
          take: 50,
          select: { id: true, motivo: true, comentario: true, createdAt: true, user: usuario, solicitadoPor: usuario },
        }),
      ),
      si(puede.cargos, 'cargos por pérdida', () =>
        db.cargoPorPerdida.findMany({
          where: { companyId, estado: 'PENDIENTE_DIRECCION', NOT: { userId: yo } },
          orderBy: { createdAt: 'asc' },
          take: 50,
          select: { id: true, hechos: true, montoTotal: true, createdAt: true, user: usuario },
        }),
      ),
      si(puede.incidencias != null, 'incidencias', () => this.incidenciasMias(puede.incidencias!, yo, companyId)),
      si(true, 'motivos de asistencia', () => this.motivosMios(actor, yo, companyId)),
      si(true, 'correcciones', () => this.correccionesMias(actor, yo, companyId)),
      si(true, 'peticiones de compañeros', () =>
        db.activityPeerRequest.findMany({
          where: { companyId, toUserId: yo, status: 'PENDING' },
          orderBy: { createdAt: 'asc' },
          take: 50,
          select: { id: true, title: true, description: true, createdAt: true, fromUser: usuario },
        }),
      ),
      si(Boolean(this.misActividades), 'evidencias', async () => {
        const quien = { id: yo, email: actor?.email ?? null, roleKey: actor?.roleKey ?? null, isSuperAdmin: Boolean(actor?.isSuperAdmin), permissions: Array.isArray(actor?.permissions) ? actor.permissions : [] };
        const r = await this.misActividades!.pendingReviews(quien, companyId);
        return r.pendientes.filter((p) => p.paraTi);
      }),
    ]);

    return [
      // Primero: reabrir una salida solo sirve el mismo día.
      deAltas(correcciones),
      deCorrecciones(correcciones),
      deViaticos(viaticos),
      deTicketsDeViaticos(tickets as any[]),
      deRh(rh),
      deMultas(multas),
      deFirmas(firmas as any[]),
      deRequisiciones(requisiciones as any[]),
      deOrdenesCompra(ordenes as any[]),
      deMateriales(materiales as any[]),
      deRenovaciones(renovaciones as any[]),
      deBajas(bajas as any[]),
      deCargos(cargos as any[]),
      deIncidencias(incidencias as any[], puede.incidencias),
      deMotivos(motivos),
      deSolicitudes(solicitudes as any[]),
      deEvidencias(evidencias),
    ];
  }

  /** El mismo criterio de `VehiclesService.approveOrReject`: solo lo que esta persona firma en el paso actual. */
  private async vehiculoEsMio(v: any, actor: any, companyId: number): Promise<boolean> {
    if (actor?.isSuperAdmin) return true;
    const rol = actor?.roleKey ?? actor?.role?.orgRoleKey ?? null;
    const chain = this.reglasAprobacion
      ? (await this.reglasAprobacion.cadena('vehicles', 0, companyId, v.fechaSolicitud ?? null)).chain
      : buildApprovalChain('vehicles', 0);
    const step = v.approvalStep ?? 0;
    return canActOnStep(rol, step, chain) || (rol === 'ceo' && step < chain.length);
  }

  async misDecisiones(actor: any, companyId: number | null): Promise<{ grupos: GrupoDecision[]; total: number; cubre: ReadonlyArray<GrupoDecision['clave']> }> {
    const yo = Number(actor?.id) || 0;
    const puede = puedeDecidir(actor);
    // Siempre dentro de la empresa de la sesión (sin empresa no hay bandeja: nunca «todas»).
    const tenantId = requireCompanyId(companyId);
    const empresa = companyWhere(tenantId);
    const db = this.prisma as any;
    const usuario = { select: { nombre: true, avatarUrl: true } };

    const [gastos, vehiculos, herramientas, cotizaciones, extras] = await Promise.all([
      puede.gastos
        ? db.expense.findMany({
            where: { ...empresa, deletedAt: null, isAdministrative: true, estatusPago: 'Pendiente', NOT: [{ usuarioId: yo }, { createdById: yo }] },
            orderBy: { fechaSolicitud: 'asc' },
            take: 200,
            select: { id: true, concepto: true, categoria: true, montoSolicitado: true, fechaSolicitud: true, fechaGasto: true, ticketEvidenciaUrl: true, usuarioId: true, createdById: true, usuario },
          })
        : [],
      puede.vehiculos
        ? db.vehicleControl.findMany({
            where: { ...empresa, estatusAprobacion: 'Pendiente', NOT: { solicitanteId: yo } },
            orderBy: { fechaSolicitud: 'asc' },
            take: 200,
            select: { id: true, vehicleId: true, nombreVehiculo: true, placasVehiculo: true, motivoUso: true, fechaSolicitud: true, fechaInicioSolicitada: true, fechaFinSolicitada: true, approvalStep: true, solicitante: usuario, actividad: { select: { titulo: true } }, proyecto: { select: { title: true } }, servicioCliente: { select: { nombre: true } } },
          })
        : [],
      puede.herramientas
        ? db.toolRequest.findMany({
            where: { ...empresa, status: 'PENDING', NOT: { usuarioId: yo } },
            orderBy: { requestDate: 'asc' },
            take: 200,
            select: {
              id: true,
              toolName: true,
              reason: true,
              startDate: true,
              expectedReturnDate: true,
              requestDate: true,
              usuario,
              activity: { select: { titulo: true } },
              proyecto: { select: { title: true } },
              servicioCliente: { select: { nombre: true } },
            },
          })
        : [],
      puede.cotizaciones && yo
        ? db.cotizacion.findMany({
            where: {
              ...empresa,
              deletedAt: null,
              status: 'DRAFT',
              participantes: { some: { userId: yo, rol: 'REVISION_PEDIDA' }, none: { userId: yo, rol: 'REVISO' } },
            },
            orderBy: { updatedAt: 'asc' },
            take: 200,
            select: { id: true, quoteNumber: true, folioEnviado: true, projectName: true, clientName: true, clientCompany: true, total: true, updatedAt: true, createdBy: usuario },
          })
        : [],
      this.extras(actor, yo, tenantId),
    ]);

    const vehiculosMios: any[] = [];
    for (const v of vehiculos) if (await this.vehiculoEsMio(v, actor, tenantId)) vehiculosMios.push(v);
    await this.conDisponibilidad(vehiculosMios, empresa);
    const ahora = new Date();
    for (const v of vehiculosMios) v.vencida = salidaVencida(v.fechaInicioSolicitada, v.fechaFinSolicitada, ahora);

    return { ...armarDecisiones({ actor, gastos, vehiculos: vehiculosMios, herramientas, cotizaciones, extras, ahora }), cubre: CUBRE };
  }
}

/** ¿La unidad está libre en las fechas que piden? Sin unidad o sin fechas no se dice nada. */
export function disponibilidadDeVehiculo(v: any, prestamos: any[]): { choque: string | null; libre: string | null } {
  if (!v.vehicleId || !v.fechaInicioSolicitada || !v.fechaFinSolicitada) return { choque: null, libre: null };
  const pide = { desde: v.fechaInicioSolicitada, hasta: v.fechaFinSolicitada };
  const otro = prestamos.find((o) => o.id !== v.id && o.vehicleId === v.vehicleId && seEnciman(pide, { desde: o.fechaInicio ?? o.fechaInicioAprobada, hasta: o.fechaFinAprobada }));
  if (!otro) return { choque: null, libre: 'Libre en esas fechas' };
  const persona = (otro.encargado ?? otro.solicitante)?.nombre ?? 'otra persona';
  return { choque: `Ocupado: lo tiene ${persona}${otro.fechaFinAprobada ? ` hasta el ${fechaHora(otro.fechaFinAprobada)}` : ''}`, libre: null };
}

/** Sin base de datos: lo que las pruebas revisan. */
export function armarDecisiones(d: { actor: any; gastos: any[]; vehiculos: any[]; herramientas: any[]; cotizaciones: any[]; extras?: GrupoExtra[]; ahora?: Date }): { grupos: GrupoDecision[]; total: number } {
  const quien = { id: Number(d.actor?.id) || null, esDireccion: esDireccionDecide(d.actor) };
  const grupos: GrupoDecision[] = [];
  const push = (g: Omit<GrupoDecision, 'cantidad' | 'elementos'>, todos: ElementoDecision[]) => {
    if (!todos.length) return;
    const { accion, ...decision } = COMO_SE_DECIDE[g.clave] ?? {};
    grupos.push({
      ...g,
      ...(accion ? { accion, decision: decision as ComoSeDecide } : {}),
      cantidad: todos.length,
      elementos: todos.slice(0, MAX),
    });
  };

  const gastos = d.gastos.map((g): ElementoDecision => {
    const motivoNo = motivoParaNoAutorizar(g, quien);
    return {
      id: g.id,
      titulo: g.concepto || g.categoria || `Gasto ${g.id}`,
      // De cuándo es: un gasto del mes pasado no se decide igual que uno de hoy.
      detalle: juntar(g.categoria && g.concepto ? rubro(g.categoria) : null, g.fechaGasto ? `Del ${diaEnMexico(g.fechaGasto)}` : null, g.ticketEvidenciaUrl ? null : 'Sin comprobante'),
      ...datosDe(
        ['Tipo', g.categoria && g.concepto ? rubro(g.categoria) : null],
        ['Fecha', g.fechaGasto ? diaEnMexico(g.fechaGasto) : null],
        ['Comprobante', g.ticketEvidenciaUrl ? null : 'Sin comprobante'],
      ),
      ...(g.ticketEvidenciaUrl ? { comprobante: g.ticketEvidenciaUrl } : {}),
      ...quienPide(g.usuario),
      monto: num(g.montoSolicitado),
      fecha: g.fechaSolicitud ? new Date(g.fechaSolicitud).toISOString() : null,
      href: '/erp/finance/expenses',
      aprobable: !motivoNo,
      motivoNo,
    };
  });
  push(
    { clave: 'gastos', titulo: 'Gastos por autorizar', importe: gastos.reduce((s, x) => s + (x.monto ?? 0), 0), href: '/erp/finance/expenses' },
    gastos,
  );

  push(
    { clave: 'vehiculos', titulo: 'Préstamos de vehículo', importe: null, href: '/erp/vehiculos' },
    d.vehiculos.map((v) => ({
      id: v.id,
      titulo: [v.nombreVehiculo, v.placasVehiculo].filter(Boolean).join(' · ') || `Solicitud ${v.id}`,
      // El choque va primero: es lo único que cambia la decisión.
      detalle: juntar(v.choque ?? v.vencida, (v.approvalStep ?? 0) > 0 ? 'Falta la firma final' : null, horarioDeVehiculo(v.fechaInicioSolicitada, v.fechaFinSolicitada, d.ahora), paraQueTrabajo(v, v.motivoUso), v.motivoUso, v.vencida ? null : v.libre),
      ...datosDe(
        ['Cuándo', horarioDeVehiculo(v.fechaInicioSolicitada, v.fechaFinSolicitada, d.ahora)],
        ['Para qué', paraQueTrabajo(v, v.motivoUso)],
        ['Motivo', v.motivoUso],
        ['La unidad', v.vencida ? null : v.libre],
        ['Firma', (v.approvalStep ?? 0) > 0 ? 'Falta la firma final' : null],
      ),
      ...(v.choque || v.vencida ? { alerta: v.choque ?? v.vencida } : {}),
      ...(v.vencida ? { confirmar: alAprobarVencida(v.fechaFinSolicitada, v.vencida) } : {}),
      ...quienPide(v.solicitante),
      monto: null,
      fecha: (v.fechaInicioSolicitada ?? v.fechaSolicitud) ? new Date(v.fechaInicioSolicitada ?? v.fechaSolicitud).toISOString() : null,
      href: `/erp/vehiculos?solicitud=${v.id}`,
      aprobable: true,
    })),
  );

  push(
    { clave: 'herramientas', titulo: 'Herramienta por aprobar', importe: null, href: '/erp/almacen/herramientas' },
    d.herramientas.map((h) => ({
      id: h.id,
      titulo: h.toolName || `Solicitud ${h.id}`,
      detalle: juntar(diasDePrestamo(h.startDate, h.expectedReturnDate), paraQueTrabajo(h, h.reason), h.reason),
      ...datosDe(['Cuándo', diasDePrestamo(h.startDate, h.expectedReturnDate)], ['Para qué', paraQueTrabajo(h, h.reason)], ['Motivo', h.reason]),
      ...quienPide(h.usuario),
      monto: null,
      fecha: h.requestDate ? new Date(h.requestDate).toISOString() : null,
      href: '/erp/almacen/herramientas',
      aprobable: true,
    })),
  );

  push(
    { clave: 'cotizaciones', titulo: 'Cotizaciones por revisar', importe: null, href: '/erp/cotizaciones' },
    d.cotizaciones.map((c) => ({
      id: c.id,
      titulo: [c.folioEnviado || c.quoteNumber, c.clientCompany || c.clientName].filter(Boolean).join(' · ') || `Cotización ${c.id}`,
      detalle: c.projectName || '',
      ...quienPide(c.createdBy),
      monto: num(c.total),
      fecha: c.updatedAt ? new Date(c.updatedAt).toISOString() : null,
      href: `/erp/cotizaciones/${c.id}`,
      // Revisar es abrirla y leerla: no se marca «revisada» sin verla.
      aprobable: false,
    })),
  );

  // Un gasto grande está como gasto y como firma de su flujo: sale una sola vez, donde se puede decidir.
  const gastosAqui = new Set(gastos.filter((g) => g.aprobable).map((g) => g.id));
  for (const [grupo, elementos] of d.extras ?? []) {
    push(grupo, grupo.clave === 'firmas' ? elementos.filter((e) => !(e.gastoId && gastosAqui.has(e.gastoId))).map(({ gastoId: _g, ...e }) => e) : elementos);
  }

  return { grupos, total: grupos.reduce((s, g) => s + g.cantidad, 0) };
}
