/**
 * Lo común de asignar un recurso sin solicitud: a quién se le puede asignar y en qué anda. El préstamo, el viático, la
 * herramienta y el material se crean cada uno en su módulo; aquí solo se arma el formulario, igual para los cuatro.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { leerQuienDaDeAlta } from '../activities/quien-da-de-alta.js';
import { ESTATUS_CERRADOS } from '../activities/rellenar-tiempos.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { asignaAlgo, type PuedeAsignar } from './acceso-asignar.js';
import { filaDeHerramienta, filaDeMaterial, filaDeViatico, type RecursoAsignado } from './recursos-asignados.js';

export type PersonaAsignable = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };

export type ActividadAsignable = {
  id: number;
  folio: string;
  titulo: string;
  /** El día al que toca, en ISO; null si no lo tiene. */
  fecha: string | null;
  /** Proyecto o cliente, para distinguir dos actividades con el mismo título. */
  de: string | null;
  proyectoId: number | null;
  /** Quién la hace: solo al buscar entre todas, para reconocerla. */
  responsable?: string | null;
  terminada?: boolean;
};

/** Un gasto se captura después de terminar el trabajo: también se encuentra lo cerrado hace poco. */
export const DIAS_TERMINADAS_PARA_LIGAR = 45;
const TOPE_BUSQUEDA = 50;
const ESTATUS_SIN_TRABAJO = ['Cancelada', 'No cumplida'];

const CAMPOS_ACTIVIDAD = {
  id: true,
  anNumber: true,
  titulo: true,
  estatus: true,
  fechaMaxima: true,
  projectId: true,
  project: { select: { title: true } },
  client: { select: { name: true } },
  clienteFinal: { select: { nombre: true } },
} as const;

type FilaActividad = {
  id: number;
  anNumber: string;
  titulo: string;
  fechaMaxima: Date | null;
  projectId: number | null;
  project: { title: string } | null;
  client: { name: string } | null;
  clienteFinal?: { nombre: string } | null;
};

const aActividad = (a: FilaActividad): ActividadAsignable => ({
  id: a.id,
  folio: a.anNumber,
  titulo: a.titulo,
  fecha: a.fechaMaxima ? new Date(a.fechaMaxima).toISOString() : null,
  de: a.project?.title ?? a.client?.name ?? a.clienteFinal?.nombre ?? null,
  proyectoId: a.projectId,
});

@Injectable()
export class AsignacionesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Qué puede asignar quien pregunta y a quién. Sin nada que asignar no se manda la lista de personal. */
  async opciones(companyId: number | null, puede: PuedeAsignar, quienId?: number): Promise<{ puede: PuedeAsignar; personas: PersonaAsignable[]; solicitarA: { id: number; nombre: string } | null }> {
    const solicitarA = await this.aQuienSolicitar(companyId, quienId);
    if (!asignaAlgo(puede)) return { puede, personas: [], solicitarA };
    const cid = requireCompanyId(companyId);
    const personas = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId: cid } },
        OR: [{ roleKey: null }, { roleKey: { not: 'cliente' } }],
      },
      select: { id: true, nombre: true, puesto: true, avatarUrl: true },
      orderBy: { nombre: 'asc' },
      take: 500,
    });
    return { puede, personas, solicitarA };
  }

  /**
   * A quién se le pide la actividad que falta (Adam, 28-12-2026: «si no está, deben solicitárselas a sus superiores.
   * Normalmente quien genera actividades es David o Luis»). El mismo encargado que «Solicitar» de «Asignar con IA».
   */
  private async aQuienSolicitar(companyId: number | null, quienId?: number) {
    if (!quienId || !companyId) return null;
    try {
      return (await leerQuienDaDeAlta(this.prisma, quienId, companyId)).proyectos ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Todas las actividades de la empresa, solo para elegir a cuál se carga un viático o un vehículo (Adam, 28-12-2026:
   * «esas sí pueden ver todas para ligar la actividad correspondiente»). Va lo justo para reconocerla; nada de evidencias.
   * Con `soloDe`, solo las de esa persona: así elige un técnico, con el mismo buscador.
   */
  async buscarParaLigar(companyId: number | null, q: { buscar?: unknown; terminadas?: unknown }, soloDe?: number): Promise<ActividadAsignable[]> {
    const cid = requireCompanyId(companyId);
    const palabras = (typeof q.buscar === 'string' ? q.buscar : '').trim().slice(0, 80).split(/\s+/).filter(Boolean).slice(0, 6);
    const conTerminadas = q.terminadas === '1' || q.terminadas === 'true';
    const cerradas = [...ESTATUS_CERRADOS];
    const desde = new Date(Date.now() - DIAS_TERMINADAS_PARA_LIGAR * 86_400_000);
    const filas = await this.prisma.activity.findMany({
      where: {
        companyId: cid,
        deletedAt: null,
        AND: [
          conTerminadas
            ? { OR: [{ estatus: { notIn: cerradas } }, { estatus: { notIn: ESTATUS_SIN_TRABAJO }, fechaFinalizacion: { gte: desde } }] }
            : { estatus: { notIn: cerradas } },
          ...(soloDe ? [{ OR: [{ responsableId: soloDe }, { assignees: { some: { userId: soloDe, retiradoAt: null } } }] }] : []),
          ...palabras.map((p) => {
            const contiene = { contains: p, mode: 'insensitive' as const };
            return {
              OR: [
                { titulo: contiene },
                { anNumber: contiene },
                { project: { title: contiene } },
                { client: { name: contiene } },
                { clienteFinal: { nombre: contiene } },
                { responsable: { nombre: contiene } },
              ],
            };
          }),
        ],
      },
      select: { ...CAMPOS_ACTIVIDAD, responsable: { select: { nombre: true } } },
      orderBy: [{ fechaMaxima: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      take: TOPE_BUSQUEDA,
    });
    return filas.map((a) => ({
      ...aActividad(a),
      responsable: a.responsable?.nombre ?? null,
      terminada: cerradas.includes(a.estatus as never),
    }));
  }

  /**
   * Viáticos, herramienta y material que ya cuelgan de una actividad, para no asignar dos veces lo mismo. El vehículo no
   * viene: su bloque («Vehículo» en la actividad) ya dice la unidad, la salida y el regreso.
   */
  async recursosDe(companyId: number | null, actividadId: number, puede: PuedeAsignar): Promise<RecursoAsignado[]> {
    const cid = requireCompanyId(companyId);
    const persona = { select: { nombre: true } } as const;
    const [viaticos, herramientas, materiales] = await Promise.all([
      puede.viatico
        ? this.prisma.viatico.findMany({
            where: {
              companyId: cid,
              deletedAt: null,
              estatus: { notIn: ['Rechazado', 'Cancelado'] },
              OR: [{ actividadId }, { repartos: { some: { actividadId } } }],
            },
            select: {
              id: true, motivo: true, categoria: true, estatus: true, montoSolicitado: true, montoAprobado: true, montoComprobado: true, User: persona,
              repartos: { where: { actividadId }, select: { monto: true } },
            },
            orderBy: { id: 'desc' },
            take: TOPE_BUSQUEDA,
          })
        : [],
      puede.herramienta
        ? this.prisma.toolRequest.findMany({
            where: { companyId: cid, activityId: actividadId, status: { not: 'REJECTED' } },
            select: { id: true, toolName: true, status: true, usuario: persona },
            orderBy: { id: 'desc' },
            take: TOPE_BUSQUEDA,
          })
        : [],
      puede.material
        ? this.prisma.materialSolicitud.findMany({
            where: { companyId: cid, activityId: actividadId, estatus: { notIn: ['RECHAZADO', 'CANCELADO'] } },
            select: { id: true, estatus: true, usuario: persona, items: { select: { pedida: true, apartada: true, product: { select: { name: true } } } } },
            orderBy: { id: 'desc' },
            take: TOPE_BUSQUEDA,
          })
        : [],
    ]);
    return [...viaticos.map(filaDeViatico), ...herramientas.map(filaDeHerramienta), ...materiales.map(filaDeMaterial)];
  }

  /** Actividades abiertas de una persona, primero la que toca antes: a una de ellas se carga lo que se le asigna. */
  async actividadesDe(companyId: number | null, usuarioId: number): Promise<ActividadAsignable[]> {
    if (!(usuarioId > 0)) throw new BadRequestException('Elige a la persona');
    const cid = requireCompanyId(companyId);
    const filas = await this.prisma.activity.findMany({
      where: {
        companyId: cid,
        deletedAt: null,
        estatus: { notIn: [...ESTATUS_CERRADOS] },
        OR: [{ responsableId: usuarioId }, { assignees: { some: { userId: usuarioId, retiradoAt: null } } }],
      },
      select: CAMPOS_ACTIVIDAD,
      orderBy: [{ fechaMaxima: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
      take: 100,
    });
    return filas.map(aActividad);
  }
}
