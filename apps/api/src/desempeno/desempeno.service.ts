import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { minutosTrabajados } from '../activities/sessions/sesiones-trabajo.js';
import { estimadoParaKpi, estatusNoCumplida, minutosPlanDe } from '../me/pizarra-kpi.js';
import { workDateKey, workDateKeyOf, parseWorkDate, parseWorkDateEnd } from '../common/time/workday.js';
import {
  GRUPOS,
  REGLAS_FABRICA,
  comoSeCalcula,
  grupoDeRol,
  gruposVisibles,
  lunesDe,
  medirActividad,
  miLugarDe,
  miLugarNoSeMide,
  ordenarRanking,
  periodoAnteriorDeLugar,
  periodoDeLugar,
  reglasDesde,
  resumir,
  seMide,
  sumarDias,
  veTodo,
  type ActividadMedida,
  type Grupo,
  type MiLugar,
  type PeriodoLugar,
  type ReglasDesempeno,
  type ResumenPersona,
  type Viewer,
} from './desempeno-reglas.js';

/** Un trimestre como máximo: más es un reporte, no un ranking. */
const MAX_DIAS = 93;
/** Solo las que ya se cerraron o esperan revisión cuentan: tienen su tiempo real completo. */
const ESTATUS_MEDIBLES = ['Finalizada', 'No cumplida', 'Por Validar', 'Completada', 'Aprobada'];

export type PersonaDesempeno = {
  id: number;
  nombre: string;
  puesto: string | null;
  avatarUrl: string | null;
  /**
   * Teléfono del perfil (`UserProfile.telefono`). Solo lo ve dirección o RH (`veTodo`) y la propia persona: el ranking
   * lo ven también los compañeros de su rango, y un número de contacto no es parte de «cómo va cada quien».
   * Para los demás va `null`.
   */
  telefono: string | null;
};

export type FilaDesempeno = { persona: PersonaDesempeno; lugar: number | null; resumen: ResumenPersona; soyYo: boolean };

export type RankingResponse = {
  desde: string;
  hasta: string;
  grupo: Grupo;
  grupos: Array<{ id: Grupo; titulo: string; quienes: string }>;
  minimoMedidas: number;
  /** ±% del plan que es «en tiempo» con las reglas que rigen hoy. */
  holguraPct: number;
  comoSeCalcula: string[];
  equipo: ResumenPersona;
  filas: FilaDesempeno[];
  generadoAt: string;
};

export type DetalleResponse = {
  desde: string;
  hasta: string;
  persona: PersonaDesempeno;
  resumen: ResumenPersona;
  actividades: ActividadMedida[];
};

type Rango = { desde: string; hasta: string };

type PersonaCruda = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null; perfil?: { telefono: string | null } | null };

/** La persona tal como la ve quien mira: con teléfono solo si es dirección, RH o ella misma. */
export function personaParaVer(viewer: Viewer, u: PersonaCruda): PersonaDesempeno {
  const puede = veTodo(viewer) || u.id === viewer.id;
  return {
    id: u.id,
    nombre: u.nombre,
    puesto: u.puesto,
    avatarUrl: u.avatarUrl,
    telefono: puede ? u.perfil?.telefono?.trim() || null : null,
  };
}

@Injectable()
export class DesempenoService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** Reglas de Parámetros › Desempeño; si no se pueden leer, rigen las de fábrica (el ranking no se cae). */
  private async reglas(companyId: number | null): Promise<ReglasDesempeno> {
    const crudas = await this.parametros?.desempenoRanking(companyId).catch(() => null);
    return crudas ? reglasDesde(crudas) : REGLAS_FABRICA;
  }

  /** Sin fechas: la semana en curso (lunes a domingo). */
  rango(desde?: string, hasta?: string): Rango {
    const ok = (s?: string) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
    if (!ok(desde) && !ok(hasta)) {
      const lunes = lunesDe(workDateKey(new Date()));
      return { desde: lunes, hasta: sumarDias(lunes, 6) };
    }
    const d = ok(desde) ? desde! : hasta!;
    const h = ok(hasta) ? hasta! : sumarDias(d, 6);
    if (h < d) throw new BadRequestException('La fecha final es anterior a la inicial.');
    const dias = (Date.parse(`${h}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86_400_000;
    if (dias > MAX_DIAS) throw new BadRequestException('Elige un periodo de máximo tres meses.');
    return { desde: d, hasta: h };
  }

  async ranking(viewer: Viewer, companyId: number | null, q: { desde?: string; hasta?: string; grupo?: string }): Promise<RankingResponse> {
    if (!companyId) throw new ForbiddenException('Sin empresa activa.');
    const r = this.rango(q.desde, q.hasta);
    const reglas = await this.reglas(companyId);
    const visibles = gruposVisibles(viewer, reglas);
    const pedido = (q.grupo === 'campo' || q.grupo === 'mandos' ? q.grupo : null) as Grupo | null;
    if (pedido && !visibles.includes(pedido)) throw new ForbiddenException('Solo puedes ver el ranking de tu rango.');
    const grupo: Grupo = pedido ?? (veTodo(viewer) ? 'campo' : visibles[0]);

    const usuarios = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, email: true, roleKey: true, puesto: true, avatarUrl: true, perfil: { select: { telefono: true } } },
    });
    const delGrupo = usuarios.filter((u) => seMide(u) && grupoDeRol(u.roleKey, reglas) === grupo);
    const porPersona = await this.medir(companyId, r, delGrupo.map((u) => u.id), reglas);

    const filas = ordenarRanking(
      delGrupo.map((u) => ({
        persona: personaParaVer(viewer, u),
        resumen: resumir(porPersona.get(u.id) ?? [], reglas),
      })),
      reglas,
    ).map((f) => ({ ...f, soyYo: f.persona.id === viewer.id }));

    return {
      ...r,
      grupo,
      grupos: visibles.map((id) => ({ id, ...GRUPOS[id] })),
      minimoMedidas: reglas.minimoMedidas,
      holguraPct: Math.round(reglas.holgura * 100),
      comoSeCalcula: comoSeCalcula(reglas),
      equipo: resumir([...porPersona.values()].flat(), reglas),
      filas,
      generadoAt: new Date().toISOString(),
    };
  }

  /**
   * «Tu lugar» del Inicio: la posición de quien pregunta entre los de su rango, su índice, el promedio y la tendencia.
   * Solo viaja lo propio y agregados (total, promedio, mejor índice); nunca el nombre ni el dato de otra persona.
   * Costo: 1 consulta de personas + 2 del rango (asignaciones y relojes) + 2 del periodo anterior solo de quien pregunta.
   * `ahora` es solo para pruebas; el controlador no lo pasa.
   */
  async miLugar(viewer: Viewer, companyId: number | null, q: { periodo?: string }, ahora: Date = new Date()): Promise<MiLugar> {
    if (!companyId) throw new ForbiddenException('Sin empresa activa.');
    const periodo: PeriodoLugar = q.periodo === 'mes' ? 'mes' : 'semana';
    const rango = periodoDeLugar(periodo, workDateKey(ahora));
    const reglas = await this.reglas(companyId);

    const usuarios = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, email: true, roleKey: true },
    });
    const yo = usuarios.find((u) => u.id === viewer.id);
    if (!yo || !seMide(yo)) return miLugarNoSeMide(periodo, rango, reglas);

    const grupo = grupoDeRol(yo.roleKey, reglas);
    const delGrupo = usuarios.filter((u) => seMide(u) && grupoDeRol(u.roleKey, reglas) === grupo);
    const [actual, previo] = await Promise.all([
      this.medir(companyId, rango, delGrupo.map((u) => u.id), reglas),
      this.medir(companyId, periodoAnteriorDeLugar(periodo, rango), [yo.id], reglas),
    ]);
    const filas = ordenarRanking(
      delGrupo.map((u) => ({ persona: { id: u.id, nombre: u.nombre }, resumen: resumir(actual.get(u.id) ?? [], reglas) })),
      reglas,
    );
    return miLugarDe({ periodo, rango, grupo, filas, yoId: yo.id, anterior: resumir(previo.get(yo.id) ?? [], reglas), reglas });
  }

  async detalle(viewer: Viewer, companyId: number | null, userId: number, q: { desde?: string; hasta?: string }): Promise<DetalleResponse> {
    if (!companyId) throw new ForbiddenException('Sin empresa activa.');
    const r = this.rango(q.desde, q.hasta);
    const u = await this.prisma.user.findFirst({
      where: { id: userId, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, email: true, roleKey: true, puesto: true, avatarUrl: true, perfil: { select: { telefono: true } } },
    });
    if (!u) throw new ForbiddenException('Esa persona no está en tu empresa.');
    const reglas = await this.reglas(companyId);
    if (u.id !== viewer.id && !gruposVisibles(viewer, reglas).includes(grupoDeRol(u.roleKey, reglas))) {
      throw new ForbiddenException('Solo puedes ver a las personas de tu rango.');
    }
    const acts = (await this.medir(companyId, r, [u.id], reglas)).get(u.id) ?? [];
    acts.sort((a, b) => b.dia.localeCompare(a.dia) || b.id - a.id);
    return {
      ...r,
      persona: personaParaVer(viewer, u),
      resumen: resumir(acts, reglas),
      actividades: acts,
    };
  }

  /**
   * Dos consultas: las asignaciones del periodo (con su actividad) y las sesiones de reloj de esas
   * actividades. El día de una actividad es su periodo; sin él, su inicio; sin él, cuando se asignó.
   */
  private async medir(companyId: number, r: Rango, userIds: number[], reglas: ReglasDesempeno): Promise<Map<number, ActividadMedida[]>> {
    const out = new Map<number, ActividadMedida[]>();
    if (!userIds.length) return out;
    const desde = parseWorkDate(r.desde);
    const hasta = parseWorkDateEnd(r.hasta);
    const diaDesde = new Date(`${r.desde}T00:00:00Z`);
    const diaHasta = new Date(`${r.hasta}T00:00:00Z`);

    const asignaciones = await this.prisma.activityAssignee.findMany({
      where: {
        userId: { in: userIds },
        retiradoAt: null,
        activity: {
          companyId,
          deletedAt: null,
          estatus: { in: ESTATUS_MEDIBLES },
          OR: [
            { periodoInicio: { gte: diaDesde, lte: diaHasta } },
            { periodoInicio: null, fechaInicio: { gte: desde, lte: hasta } },
            { periodoInicio: null, fechaInicio: null, fechaAsignacion: { gte: desde, lte: hasta } },
          ],
        },
      },
      select: {
        userId: true,
        horasPlan: true,
        inicioRealAt: true,
        finRealAt: true,
        activity: {
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            periodoInicio: true,
            fechaInicio: true,
            fechaAsignacion: true,
            fechaFinalizacion: true,
            tiempoEstimadoMin: true,
            estandarCambiadoMotivo: true,
          },
        },
      },
    });
    if (!asignaciones.length) return out;

    const sesiones = await this.prisma.activityWorkSession.findMany({
      where: { activityId: { in: [...new Set(asignaciones.map((a) => a.activity.id))] }, userId: { in: userIds } },
      select: { activityId: true, userId: true, startedAt: true, endedAt: true },
    });
    const sesionesDe = new Map<string, Array<{ startedAt: Date; endedAt: Date | null }>>();
    for (const s of sesiones) {
      const k = `${s.activityId}:${s.userId}`;
      const l = sesionesDe.get(k) ?? [];
      l.push({ startedAt: s.startedAt, endedAt: s.endedAt });
      sesionesDe.set(k, l);
    }

    const ahora = new Date();
    for (const as of asignaciones) {
      const a = as.activity;
      const planMin = minutosPlanDe(as.horasPlan != null ? Number(as.horasPlan) : null, estimadoParaKpi(a));
      // Estas actividades ya se cerraron: un reloj que quedó abierto se corta en el cierre, no sigue hasta hoy.
      const cierre = a.fechaFinalizacion ?? null;
      const realMin = minutosTrabajados({
        inicio: as.inicioRealAt,
        fin: as.finRealAt ?? cierre,
        sesiones: sesionesDe.get(`${a.id}:${as.userId}`) ?? null,
        ahora: cierre ?? ahora,
      });
      const dia = workDateKeyOf(a.periodoInicio ?? a.fechaInicio ?? a.fechaAsignacion);
      const medida = medirActividad(
        { id: a.id, folio: a.anNumber, titulo: a.titulo, dia, estatus: a.estatus, noCumplida: estatusNoCumplida(a.estatus), planMin, realMin },
        reglas,
      );
      const l = out.get(as.userId) ?? [];
      l.push(medida);
      out.set(as.userId, l);
    }
    return out;
  }
}
