import { Injectable, Optional } from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sinActividades } from '../common/platform-accounts.js';
import { parseWorkDate, workDateKey } from '../common/time/workday.js';
import { esTraslado } from '../activities/traslado-destino.js';
import { trayectoDto } from '../activities/trayectos/trayectos.js';
import { TeamBoardService } from './team-board.service.js';
import {
  estadoDeTraslado,
  ordenarTraslados,
  resumenDeTraslados,
  type TrasladoEquipo,
  type TrasladosDeHoy,
} from './traslados-equipo.js';

type Viewer = { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean };

/** Lo de fábrica si Parámetros no contesta (mismo que `TrayectosService`). */
const FABRICA = { desvioMetros: 300, tarifa: 8.5 };

/** Una actividad cerrada ya no está «por salir». */
const CERRADAS = ['Finalizada', 'Cancelada', 'Cancelado', 'Rechazada', 'No cumplida', 'Completada', 'Cerrada'];

const ACTIVIDAD = {
  select: { id: true, titulo: true, destino: true, project: { select: { title: true } }, client: { select: { name: true } } },
} as const;

type ActividadLeida = {
  id: number;
  titulo: string;
  destino: unknown;
  project: { title: string | null } | null;
  client: { name: string | null } | null;
};

function nombreDeDestino(destino: unknown): string | null {
  if (!destino || typeof destino !== 'object') return null;
  const d = destino as { nombre?: unknown; direccion?: unknown };
  const nombre = String(d.nombre ?? d.direccion ?? '').trim();
  return nombre || null;
}

/**
 * Operativo › Traslados (maqueta «Traslados en vivo», Tanda 3): quién va en camino, quién se salió de la ruta,
 * quién está por salir y cuánto se lleva de pasajes hoy. Mismo alcance que la pizarra (`resolveScope`): quien
 * dirige ve a su gente; dirección, a toda la empresa. Solo lee: el seguimiento lo hace `TrayectosService`.
 */
@Injectable()
export class TrasladosEquipoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamBoard: TeamBoardService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  async hoy(viewer: Viewer, companyId: number | null, ahora = new Date()): Promise<TrasladosDeHoy> {
    const { scoped } = await this.teamBoard.resolveScope(viewer, companyId);
    const gente = scoped.filter((u) => !sinActividades(u));
    const rango = this.teamBoard.resolveRange(null, null, ahora);
    const fecha = workDateKey(ahora);
    const reglas = await this.reglas(companyId);
    if (gente.length === 0) {
      return { fecha, resumen: resumenDeTraslados([], { aTiempo: 0, medidos: 0 }), traslados: [], reglas };
    }
    const ids = gente.map((u) => u.id);
    const persona = new Map(gente.map((u) => [u.id, { id: u.id, nombre: u.nombre, avatarUrl: u.avatarUrl ?? null }]));
    const empresa = companyId != null ? { companyId } : {};

    const tramosHoy = await this.prisma.activityTrayecto.findMany({
      where: { userId: { in: ids }, ...empresa, startedAt: { gte: rango.desde, lte: rango.hasta } },
      include: { activity: ACTIVIDAD },
      orderBy: { startedAt: 'asc' },
    });

    // Un renglón por persona y actividad: manda el último tramo (la ida y luego el regreso), los pasajes se suman.
    const grupos = new Map<string, typeof tramosHoy>();
    for (const t of tramosHoy) {
      const k = `${t.activityId}:${t.userId}`;
      grupos.set(k, [...(grupos.get(k) ?? []), t]);
    }
    const traslados: TrasladoEquipo[] = [];
    for (const tramos of grupos.values()) {
      const ultimo = tramos[tramos.length - 1];
      const quien = persona.get(ultimo.userId);
      if (!quien) continue;
      const dto = trayectoDto(ultimo, ahora);
      const pasajes = tramos.reduce((s, t) => s + (Number(t.pasaje) > 0 ? Number(t.pasaje) : 0), 0);
      traslados.push({
        ...this.deActividad(ultimo.activity as ActividadLeida),
        trayectoId: ultimo.id,
        persona: quien,
        tipo: dto.tipo,
        modo: dto.modo,
        estado: estadoDeTraslado(ultimo),
        salioAt: dto.startedAt,
        llegoAt: dto.endedAt,
        llegadaEstimadaAt:
          dto.estimadoMin != null ? new Date(ultimo.startedAt.getTime() + dto.estimadoMin * 60_000).toISOString() : null,
        estimadoMin: dto.estimadoMin,
        minutos: dto.minutos,
        aTiempo: dto.estado == null || !dto.endedAt ? null : dto.estado === 'en_tiempo',
        pasos: dto.pasos,
        km: dto.km,
        pasaje: pasajes > 0 ? Math.round(pasajes * 100) / 100 : null,
        desvioMaxM: dto.desvioMaxM,
      });
    }

    // Traslados de hoy que aún no salen. El título decide qué es traslado (misma regla que la pizarra).
    const conTramo = new Set(tramosHoy.map((t) => `${t.activityId}:${t.userId}`));
    const pendientes = await this.prisma.activity.findMany({
      where: {
        ...empresa,
        deletedAt: null,
        responsableId: { in: ids },
        estatus: { notIn: CERRADAS },
        titulo: { contains: 'traslado', mode: 'insensitive' },
        OR: [{ fechaInicio: { gte: rango.desde, lte: rango.hasta } }, { fechaMaxima: { gte: rango.desde, lte: rango.hasta } }],
      },
      select: { ...ACTIVIDAD.select, responsableId: true, fechaInicio: true },
      take: 200,
    });
    for (const a of pendientes) {
      if (!esTraslado(a.titulo) || conTramo.has(`${a.id}:${a.responsableId}`)) continue;
      const quien = persona.get(a.responsableId);
      if (!quien) continue;
      traslados.push({
        ...this.deActividad(a as ActividadLeida),
        trayectoId: null,
        persona: quien,
        tipo: null,
        modo: null,
        estado: 'por_salir',
        salioAt: null,
        llegoAt: null,
        llegadaEstimadaAt: null,
        estimadoMin: null,
        minutos: 0,
        aTiempo: null,
        pasos: [],
        km: null,
        pasaje: null,
        desvioMaxM: null,
      });
    }

    return { fecha, resumen: resumenDeTraslados(traslados, await this.mes(ids, companyId, fecha, ahora)), traslados: ordenarTraslados(traslados), reglas };
  }

  private deActividad(a: ActividadLeida) {
    return {
      activityId: a.id,
      titulo: a.titulo,
      destino: nombreDeDestino(a.destino),
      proyecto: a.project?.title?.trim() || null,
      cliente: a.client?.name?.trim() || null,
    };
  }

  /** Idas del mes que llegaron (marcó «Llegué» o inició la actividad) y tenían estimado: cuántas a tiempo. */
  private async mes(ids: number[], companyId: number | null, fecha: string, ahora: Date) {
    const desde = parseWorkDate(`${fecha.slice(0, 7)}-01`);
    const tramos = await this.prisma.activityTrayecto.findMany({
      where: {
        userId: { in: ids },
        ...(companyId != null ? { companyId } : {}),
        tipo: 'IDA',
        estimadoMin: { not: null },
        finMotivo: { in: ['LLEGADA', 'INICIO'] },
        endedAt: { gte: desde, lte: ahora },
      },
      take: 2000,
    });
    let aTiempo = 0;
    let medidos = 0;
    for (const t of tramos) {
      if (!t.endedAt || t.estimadoMin == null || (t.finMotivo !== 'LLEGADA' && t.finMotivo !== 'INICIO')) continue;
      medidos += 1;
      if (trayectoDto(t, ahora).estado === 'en_tiempo') aTiempo += 1;
    }
    return { aTiempo, medidos };
  }

  private async reglas(companyId: number | null): Promise<{ desvioMetros: number; tarifa: number }> {
    if (!this.parametros) return FABRICA;
    try {
      const [desvioMetros, tarifa] = await Promise.all([
        this.parametros.numero('traslados.desvio_metros', companyId),
        this.parametros.numero('traslados.pasaje_tarifa', companyId),
      ]);
      return { desvioMetros, tarifa };
    } catch {
      return FABRICA;
    }
  }
}
