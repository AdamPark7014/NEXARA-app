/**
 * Vehículos como estatus simple (Adam, 13-12-2026): «que se quede nada más como estatus de ver cómo andan los
 * vehículos y ver en qué proyecto están, con qué persona encargada están». Más el préstamo por destino y la gasolina
 * con su ticket o la foto de la bomba.
 */
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { VehiculosMotorService } from '../costos/vehiculos/vehiculos-motor.service.js';
import { esDestino, type DestinoGasto } from '../viaticos/destino-gasto.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import { buildApprovalChain } from '../common/rbac/hierarchical-approval.js';
import type { TrailEntry } from '../common/rbac/hierarchical-approval.js';
import { ESTATUS_CERRADOS } from '../activities/rellenar-tiempos.js';
import { DanosVehiculoService } from './danos-vehiculo.service.js';
import {
  errorDeExtension,
  estaEnTaller,
  fechaHora,
  fechasDeAsignacion,
  firmaDe,
  lecturaDeSolicitud,
  seEnciman,
  type LecturaSolicitud,
} from './prestamos-reglas.js';

export type EstadoVehiculo = 'DISPONIBLE' | 'PRESTADO' | 'APARTADO' | 'INACTIVO';

export type FilaVehiculo = {
  id: number;
  nombre: string;
  placas: string | null;
  estado: EstadoVehiculo;
  /** Marca, modelo y año de su ficha; null si aún no la tiene. */
  modelo: string | null;
  /** `telefono` solo para quien gestiona vehículos: para llamarle desde la ficha. */
  conQuien: { id: number; nombre: string; avatarUrl: string | null; telefono: string | null } | null;
  destino: DestinoGasto | null;
  destinoNombre: string | null;
  prestamoId: number | null;
  desde: string | null;
  hasta: string | null;
  atrasado: boolean;
  /** En el taller: por una reparación abierta o por su estatus. Puede estar además prestado. */
  revision: { motivo: string; incidenciaId: number | null } | null;
  /** Quien lo trae pidió más tiempo y nadie le ha contestado. */
  extension: { hasta: string; motivo: string | null } | null;
  kmActual: number | null;
  /** «Póliza vencida el 12 ene» o «Verificación vence el 3 feb»: solo a quien lleva las unidades y dentro de 30 días. */
  papel?: { texto: string; vencido: boolean } | null;
  /** Costo por km de la ficha; null si no hay ficha o quien mira no ve costos. */
  porKm: number | null;
};

export type SolicitudVehiculo = {
  id: number;
  persona: { id: number; nombre: string; avatarUrl: string | null };
  vehiculo: string | null;
  vehicleId: number | null;
  destino: DestinoGasto | null;
  destinoNombre: string;
  desde: string | null;
  hasta: string | null;
  motivo: string | null;
  /** ¿Le toca firmar a quien mira? Quien ya firmó la sigue viendo, sin botones. */
  puedeDecidir: boolean;
  faltaDe: string | null;
  despues: string | null;
  lectura: LecturaSolicitud;
};

/** Lo que espera en «Revisión»: daños que vio la IA, incidencias sin cerrar y cobros por aprobar. */
export type PorRevisar = { danos: number; incidencias: number; cobros: number };

export type QuienMira = { id: number; roleKey: string | null; isSuperAdmin: boolean; gestiona: boolean };

/** Quien asigna, para el rastro y el aviso. */
export type QuienAsigna = { id: number; nombre: string | null; rol?: string | null };

const ABIERTO = { in: ['Pendiente', 'En uso'] };

function iso(d: Date | null | undefined) {
  return d ? new Date(d).toISOString() : null;
}

/** Último odómetro conocido: la devolución o salida más reciente, la última carga o el de alta. */
export function kmActualDe(candidatos: Array<{ km: number | null | undefined; en: Date | null | undefined }>): number | null {
  let mejor: { km: number; en: number } | null = null;
  for (const c of candidatos) {
    if (c.km == null || !Number.isFinite(c.km)) continue;
    const en = c.en ? new Date(c.en).getTime() : 0;
    if (!mejor || en > mejor.en || (en === mejor.en && c.km > mejor.km)) mejor = { km: c.km, en };
  }
  return mejor?.km ?? null;
}

const DIA_MS = 86_400_000;
const AVISO_PAPEL_DIAS = 30;

/**
 * El papel que hay que renovar primero. De cada tipo manda el más nuevo (una póliza ya renovada no avisa por la anterior), y el
 * día que vence todavía sirve.
 */
export function papelQueUrge(papeles: Array<{ tipo: string; venceEl: Date | null }>, ahora: number): { texto: string; vencido: boolean } | null {
  const urgen = ([['POLIZA', 'Póliza', 'vencida'], ['VERIFICACION', 'Verificación', 'vencida']] as const)
    .flatMap(([tipo, nombre, vencida]) => {
      const fechas = papeles.filter((p) => p.tipo === tipo && p.venceEl).map((p) => new Date(p.venceEl!).getTime());
      if (!fechas.length) return [];
      const vence = Math.max(...fechas);
      return vence - ahora > AVISO_PAPEL_DIAS * DIA_MS ? [] : [{ nombre, vencida, vence }];
    })
    .sort((a, b) => a.vence - b.vence);
  const uno = urgen[0];
  if (!uno) return null;
  const vencido = uno.vence + DIA_MS <= ahora;
  const dia = new Date(uno.vence).toLocaleDateString('es-MX', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  return { texto: vencido ? `${uno.nombre} ${uno.vencida} el ${dia}` : `${uno.nombre} vence el ${dia}`, vencido };
}

/** El préstamo que describe a la unidad hoy: el que está en uso; si ninguno, el que sale primero. */
function prestamoQueManda<T extends { estatusAprobacion: string; entregaEstatus: string; fechaInicioAprobada: Date | null }>(suyos: T[]): T | undefined {
  const abiertos = suyos.filter((c) => c.estatusAprobacion === 'Aprobado' && ABIERTO.in.includes(c.entregaEstatus));
  const sale = (c: T) => (c.fechaInicioAprobada ? new Date(c.fechaInicioAprobada).getTime() : 0);
  return abiertos.find((c) => c.entregaEstatus === 'En uso') ?? [...abiertos].sort((a, b) => sale(a) - sale(b))[0];
}

/** El motivo del último «pide más tiempo» que quedó en el rastro. */
function motivoDeExtension(rastro: unknown): string | null {
  const pedidos = (Array.isArray(rastro) ? rastro : []).filter((x: any) => x?.action === 'PIDE_EXTENSION');
  const nota = (pedidos[pedidos.length - 1] as { note?: unknown } | undefined)?.note;
  return typeof nota === 'string' && nota.trim() ? nota : null;
}

@Injectable()
export class VehiculosEstatusService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly danos?: DanosVehiculoService,
    /** Quién firma (tabla `reglas_aprobacion`). Sin él rige la cadena de fábrica. */
    @Optional() private readonly reglas?: ReglasAprobacionService,
  ) {}

  private async cadenaDe(companyId: number, fecha: Date | null) {
    const r = this.reglas ? await this.reglas.cadena('vehicles', 0, companyId, fecha).catch(() => null) : null;
    return r?.chain?.length ? r.chain : buildApprovalChain('vehicles', 0);
  }

  private async nombresDestino(companyId: number, controles: Array<{ destino: string | null; proyectoId: number | null }>) {
    const ids = [...new Set(controles.map((c) => c.proyectoId).filter((v): v is number => typeof v === 'number'))];
    const proyectos = ids.length
      ? await this.prisma.operationalProject.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, title: true } })
      : [];
    const titulo = new Map(proyectos.map((p) => [p.id, p.title]));
    return (c: { destino: string | null; proyectoId: number | null; actividad?: { project?: { title: string } | null } | null; servicioCliente?: { nombre: string } | null }) => {
      if (c.destino === 'PROYECTO') return { destino: 'PROYECTO' as const, nombre: titulo.get(c.proyectoId ?? 0) ?? 'Proyecto' };
      if (c.destino === 'SERVICIO') return { destino: 'SERVICIO' as const, nombre: c.servicioCliente?.nombre ?? 'Servicio' };
      if (c.destino === 'OPERATIVO') return { destino: 'OPERATIVO' as const, nombre: 'Operativo' };
      const t = c.actividad?.project?.title;
      return t ? { destino: 'PROYECTO' as const, nombre: t } : { destino: 'OPERATIVO' as const, nombre: 'Operativo' };
    };
  }

  async estatus(companyId: number | null, veCostos: boolean, quien?: QuienMira) {
    const cid = requireCompanyId(companyId);
    const gestiona = Boolean(quien?.gestiona);
    const persona = { select: { id: true, nombre: true, avatarUrl: true, perfil: { select: { telefono: true } } } } as const;
    const [vehiculos, controles, cargas, especs, motor, reparaciones, papeles] = await Promise.all([
      this.prisma.vehicleAsset.findMany({
        where: { companyId: cid },
        select: { id: true, nombre: true, placas: true, activo: true, estatus: true, assignedAt: true, assignedTo: persona },
        orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
      }),
      this.prisma.vehicleControl.findMany({
        where: { companyId: cid, vehicleId: { not: null } },
        orderBy: { id: 'desc' },
        take: 500,
        select: {
          id: true, vehicleId: true, destino: true, proyectoId: true, estatusAprobacion: true, entregaEstatus: true,
          fechaInicio: true, fechaInicioAprobada: true, fechaFinAprobada: true, fechaFin: true, fechaSolicitud: true,
          fechaInicioSolicitada: true, fechaFinSolicitada: true, renovacionEstatus: true, renovacionSolicitadaFin: true,
          approvalStep: true, approvalTrail: true, solicitanteId: true,
          odometroInicio: true, odometroFin: true, motivoUso: true, nombreVehiculo: true,
          solicitante: persona,
          encargado: persona,
          servicioCliente: { select: { nombre: true } },
          actividad: { select: { project: { select: { title: true } } } },
        },
      }),
      this.prisma.vehiculoCarga.findMany({
        where: { companyId: cid },
        select: { vehicleId: true, odometro: true, fecha: true },
        orderBy: { fecha: 'desc' },
        take: 300,
      }),
      this.prisma.vehiculoEspecificacion.findMany({ where: { companyId: cid }, select: { vehicleId: true, odometroAlta: true, createdAt: true, marca: true, modelo: true, anio: true } }),
      veCostos ? new VehiculosMotorService(this.prisma).motor(cid).catch(() => new Map()) : Promise.resolve(new Map()),
      this.prisma.vehicleIncident.findMany({
        where: { companyId: cid, estatus: 'EN_REPARACION', vehicleAssetId: { not: null } },
        select: { id: true, vehicleAssetId: true, descripcion: true },
        orderBy: { id: 'desc' },
        take: 200,
      }),
      this.prisma.vehiculoDocumento.findMany({
        where: { companyId: cid, tipo: { in: ['POLIZA', 'VERIFICACION'] }, venceEl: { not: null } },
        select: { vehicleId: true, tipo: true, venceEl: true },
        orderBy: { venceEl: 'desc' },
        take: 500,
      }),
    ]);
    const destinoDe = await this.nombresDestino(cid, controles);
    const ahora = Date.now();
    const filas: FilaVehiculo[] = vehiculos.map((v) => {
      const suyos = controles.filter((c) => c.vehicleId === v.id);
      const vivo = prestamoQueManda(suyos);
      const d = vivo ? destinoDe(vivo) : null;
      // Una salida directa de inventario sin actividad no deja préstamo: la unidad queda «Asignada» a la persona.
      // Aquí salía «Disponible» y se podía prestar otra vez.
      const directo = !vivo && v.estatus === 'Asignado' ? v.assignedTo : null;
      const trae = vivo ? (vivo.encargado ?? vivo.solicitante) : directo;
      const estado: EstadoVehiculo = !v.activo
        ? 'INACTIVO'
        : directo
          ? 'PRESTADO'
          : vivo
            ? vivo.entregaEstatus === 'En uso'
              ? 'PRESTADO'
              : 'APARTADO'
            : 'DISPONIBLE';
      const kmActual = kmActualDe([
        ...suyos.flatMap((c) => [
          { km: c.odometroFin, en: c.fechaFin },
          { km: c.odometroInicio, en: c.fechaInicio },
        ]),
        ...cargas.filter((c) => c.vehicleId === v.id).map((c) => ({ km: c.odometro, en: c.fecha })),
        ...especs.filter((e) => e.vehicleId === v.id).map((e) => ({ km: e.odometroAlta, en: e.createdAt })),
      ]);
      const hasta = vivo?.fechaFinAprobada ?? null;
      const ficha = especs.find((e) => e.vehicleId === v.id);
      const arreglo = reparaciones.find((i) => i.vehicleAssetId === v.id);
      const pideMas = vivo?.renovacionEstatus === 'Pendiente' ? vivo.renovacionSolicitadaFin : null;
      return {
        id: v.id,
        nombre: v.nombre,
        placas: v.placas,
        modelo: [ficha?.marca, ficha?.modelo, ficha?.anio].filter(Boolean).join(' ') || null,
        estado,
        conQuien: trae
          ? { id: trae.id, nombre: trae.nombre, avatarUrl: trae.avatarUrl ?? null, telefono: gestiona ? (trae.perfil?.telefono ?? null) : null }
          : null,
        destino: d?.destino ?? null,
        destinoNombre: d?.nombre ?? null,
        prestamoId: vivo?.id ?? null,
        desde: iso(vivo ? (vivo.fechaInicio ?? vivo.fechaInicioAprobada) : directo ? v.assignedAt : null),
        hasta: iso(hasta),
        atrasado: Boolean(vivo && vivo.entregaEstatus === 'En uso' && hasta && new Date(hasta).getTime() < ahora),
        revision: arreglo
          ? { motivo: arreglo.descripcion, incidenciaId: arreglo.id }
          : estaEnTaller(v.estatus)
            ? { motivo: v.estatus, incidenciaId: null }
            : null,
        extension: pideMas ? { hasta: iso(pideMas)!, motivo: motivoDeExtension(vivo?.approvalTrail) } : null,
        kmActual,
        ...(gestiona ? { papel: papelQueUrge(papeles.filter((x) => x.vehicleId === v.id), ahora) } : {}),
        porKm: veCostos ? (motor.get(v.id)?.tarifa.total ?? null) : null,
      };
    });
    const solicitudes: SolicitudVehiculo[] = await Promise.all(
      controles
        .filter((c) => c.estatusAprobacion === 'Pendiente')
        .map(async (c) => {
          const d = destinoDe(c);
          // Lo pedido está en las fechas solicitadas; las aprobadas nacen al firmar. Antes la solicitud salía sin fecha.
          const desde = c.fechaInicioSolicitada ?? c.fechaInicioAprobada;
          const hasta = c.fechaFinSolicitada ?? c.fechaFinAprobada;
          const unidad = vehiculos.find((v) => v.id === c.vehicleId);
          const fila = filas.find((f) => f.id === c.vehicleId);
          const choque = controles.find(
            (o) =>
              o.id !== c.id &&
              o.vehicleId === c.vehicleId &&
              o.estatusAprobacion === 'Aprobado' &&
              ABIERTO.in.includes(o.entregaEstatus) &&
              seEnciman({ desde, hasta }, { desde: o.fechaInicio ?? o.fechaInicioAprobada, hasta: o.fechaFinAprobada }),
          );
          const suyos = papeles.filter((x) => x.vehicleId === c.vehicleId);
          // Va del más nuevo al más viejo: el primero de cada tipo es el que manda.
          const vence = (tipo: string) => suyos.find((x) => x.tipo === tipo)?.venceEl ?? null;
          const limite = new Date(hasta ?? ahora).getTime();
          const vencido = (['POLIZA', 'VERIFICACION'] as const).find((t) => {
            const f = vence(t);
            return f != null && new Date(f).getTime() + 86_400_000 <= limite;
          });
          const firma = firmaDe(await this.cadenaDe(cid, c.fechaSolicitud ?? null), c.approvalStep ?? 0, c.solicitanteId, {
            id: quien?.id ?? 0,
            roleKey: quien?.roleKey ?? null,
            isSuperAdmin: Boolean(quien?.isSuperAdmin),
          });
          return {
            id: c.id,
            persona: { id: c.solicitante.id, nombre: c.solicitante.nombre, avatarUrl: c.solicitante.avatarUrl ?? null },
            vehiculo: c.nombreVehiculo ?? unidad?.nombre ?? null,
            vehicleId: c.vehicleId,
            destino: d.destino,
            destinoNombre: d.nombre,
            desde: iso(desde),
            hasta: iso(hasta),
            motivo: c.motivoUso,
            ...firma,
            puedeDecidir: gestiona && firma.puedeDecidir,
            lectura: lecturaDeSolicitud({
              tieneUnidad: Boolean(c.vehicleId),
              activa: unidad?.activo !== false,
              taller: fila?.revision?.motivo ?? null,
              choque: choque
                ? { persona: (choque.encargado ?? choque.solicitante).nombre, hasta: choque.fechaFinAprobada }
                : null,
              papelVencido: vencido ?? null,
              papelesConFecha: suyos.length,
            }),
          };
        }),
    );
    return { vehiculos: filas, solicitudes, porRevisar: gestiona ? await this.porRevisar(cid) : null };
  }

  private async porRevisar(companyId: number): Promise<PorRevisar> {
    const [danos, incidencias, cobros] = await Promise.all([
      this.prisma.vehicleDamageFinding.count({ where: { companyId, estatus: 'PROPUESTO' } }),
      this.prisma.vehicleIncident.count({ where: { companyId, estatus: { not: 'CERRADA' } } }),
      this.prisma.vehicleIncident.count({ where: { companyId, cobroEstatus: 'PENDIENTE' } }),
    ]);
    return { danos, incidencias, cobros };
  }

  /** El préstamo vivo con lo que hace falta para moverle el regreso. */
  private async prestamoVivo(companyId: number, id: number) {
    const c = await this.prisma.vehicleControl.findFirst({
      where: { id, companyId },
      select: {
        id: true, vehicleId: true, solicitanteId: true, encargadoId: true, estatusAprobacion: true, entregaEstatus: true,
        fechaInicio: true, fechaInicioAprobada: true, fechaFinAprobada: true, renovacionEstatus: true, renovacionSolicitadaFin: true,
        approvalTrail: true, nombreVehiculo: true, vehiculo: { select: { nombre: true } },
      },
    });
    if (!c) throw new BadRequestException('Préstamo no encontrado');
    if (c.estatusAprobacion !== 'Aprobado' || !ABIERTO.in.includes(c.entregaEstatus)) {
      throw new BadRequestException('Ese préstamo ya terminó o todavía no se aprueba');
    }
    return { ...c, unidad: c.vehiculo?.nombre ?? c.nombreVehiculo ?? 'el vehículo' };
  }

  private rastro(previo: unknown, entrada: Record<string, unknown>) {
    return [...(Array.isArray(previo) ? previo : []), { ...entrada, at: new Date().toISOString() }] as any;
  }

  /** Quien trae el vehículo pide más tiempo; le llega a quien gestiona. Antes el aviso «solicita renovación» no tenía dónde. */
  async pedirExtension(companyId: number | null, id: number, actor: { id: number; nombre: string | null }, d: { hasta?: unknown; motivo?: unknown }) {
    const cid = requireCompanyId(companyId);
    const c = await this.prestamoVivo(cid, id);
    if (c.solicitanteId !== actor.id && c.encargadoId !== actor.id) throw new ForbiddenException('Solo quien trae el vehículo pide más tiempo');
    const hasta = d.hasta ? new Date(String(d.hasta)) : null;
    const mal = errorDeExtension(hasta, c.fechaFinAprobada, new Date());
    if (mal) throw new BadRequestException(mal);
    const motivo = String(d.motivo ?? '').trim().slice(0, 300) || null;
    await this.prisma.vehicleControl.update({
      where: { id },
      data: {
        renovacionSolicitadaInicio: new Date(),
        renovacionSolicitadaFin: hasta,
        renovacionEstatus: 'Pendiente',
        approvalTrail: this.rastro(c.approvalTrail, { action: 'PIDE_EXTENSION', userId: actor.id, note: motivo, hasta: hasta!.toISOString() }),
      },
    });
    for (const g of (await this.danos?.gestoras(cid)) ?? []) {
      await this.notifications?.createNotification({
        userId: g.id,
        type: 'VEHICLE_RENEWAL_REQUESTED',
        category: 'vehicles',
        title: 'Piden más tiempo con un vehículo',
        message: `${actor.nombre ?? 'Quien lo trae'} pide ${c.unidad} hasta el ${fechaHora(hasta!)}${motivo ? `: ${motivo}` : ''}`,
        relatedEntityId: id,
        entityType: 'VehicleControl',
        relatedUrl: c.vehicleId ? `/erp/vehiculos?vehiculo=${c.vehicleId}` : '/erp/vehiculos',
        priority: 'high',
        companyId: cid,
      });
    }
    return { id, extension: { hasta: hasta!.toISOString(), motivo } };
  }

  /**
   * Quien gestiona mueve el regreso (con o sin que se lo pidan) o dice que no a lo pedido. Si otra persona ya tiene
   * apartada la unidad en ese tiempo, contesta 409 con quién y cuándo; `aunqueChoque` lo deja pasar a propósito.
   */
  async resolverExtension(
    companyId: number | null,
    id: number,
    actor: { id: number; nombre: string | null },
    d: { accion?: unknown; hasta?: unknown; nota?: unknown; aunqueChoque?: unknown },
  ) {
    const cid = requireCompanyId(companyId);
    const c = await this.prestamoVivo(cid, id);
    const nota = String(d.nota ?? '').trim().slice(0, 300) || null;
    const avisar = async (type: 'VEHICLE_RENEWAL_APPROVED' | 'VEHICLE_RENEWAL_REJECTED', title: string, message: string) => {
      const personaId = c.encargadoId ?? c.solicitanteId;
      if (personaId === actor.id) return;
      await this.notifications?.createNotification({
        userId: personaId, type, category: 'vehicles', title, message, relatedEntityId: id, entityType: 'VehicleControl',
        relatedUrl: '/erp/vehiculos/mis-vehiculos', priority: 'high', companyId: cid,
      });
    };

    if (d.accion === 'rechazar') {
      if (c.renovacionEstatus !== 'Pendiente') throw new BadRequestException('Nadie ha pedido más tiempo con este vehículo');
      await this.prisma.vehicleControl.update({
        where: { id },
        data: { renovacionEstatus: 'Rechazada', approvalTrail: this.rastro(c.approvalTrail, { action: 'NIEGA_EXTENSION', userId: actor.id, note: nota }) },
      });
      await avisar(
        'VEHICLE_RENEWAL_REJECTED',
        'No se extendió tu vehículo',
        `${c.unidad} se devuelve${c.fechaFinAprobada ? ` el ${fechaHora(c.fechaFinAprobada)}` : ' como estaba acordado'}${nota ? `: ${nota}` : '.'}`,
      );
      return { id, hasta: iso(c.fechaFinAprobada) };
    }

    const hasta = d.hasta ? new Date(String(d.hasta)) : c.renovacionEstatus === 'Pendiente' ? c.renovacionSolicitadaFin : null;
    const mal = errorDeExtension(hasta, c.fechaFinAprobada, new Date());
    if (mal) throw new BadRequestException(mal);
    if (c.vehicleId && d.aunqueChoque !== true) {
      const otros = await this.prisma.vehicleControl.findMany({
        where: { companyId: cid, vehicleId: c.vehicleId, id: { not: id }, estatusAprobacion: 'Aprobado', entregaEstatus: ABIERTO },
        select: { fechaInicio: true, fechaInicioAprobada: true, fechaFinAprobada: true, solicitante: { select: { nombre: true } }, encargado: { select: { nombre: true } } },
      });
      const choque = otros.find((o) =>
        seEnciman({ desde: c.fechaFinAprobada ?? new Date(), hasta }, { desde: o.fechaInicio ?? o.fechaInicioAprobada, hasta: o.fechaFinAprobada }),
      );
      if (choque) {
        const cuando = choque.fechaInicio ?? choque.fechaInicioAprobada;
        throw new ConflictException(`${(choque.encargado ?? choque.solicitante).nombre} ya lo tiene apartado${cuando ? ` desde el ${fechaHora(cuando)}` : ''}.`);
      }
    }
    await this.prisma.vehicleControl.update({
      where: { id },
      data: {
        fechaFinAprobada: hasta,
        // La pantalla de quien lo trae enseña `fechaFin`: es el regreso planeado hasta que se devuelve.
        fechaFin: hasta,
        renovacionEstatus: c.renovacionEstatus === 'Pendiente' ? 'Aprobada' : c.renovacionEstatus,
        // Con regreso nuevo, los avisos de retraso vuelven a empezar.
        avisosRetraso: 0,
        ultimoAvisoRetrasoEn: null,
        approvalTrail: this.rastro(c.approvalTrail, { action: 'EXTENDIDO', userId: actor.id, note: nota, hasta: hasta!.toISOString() }),
      },
    });
    await avisar('VEHICLE_RENEWAL_APPROVED', 'Tienes más tiempo con el vehículo', `${c.unidad} se devuelve ahora el ${fechaHora(hasta!)}${nota ? `. ${nota}` : ''}`);
    return { id, hasta: iso(hasta) };
  }

  /** Revisa una asignación y arma el préstamo ya aprobado con su rastro. No escribe nada. */
  async prepararAsignacion(companyId: number | null, d: Record<string, unknown>, actor: QuienAsigna) {
    const cid = requireCompanyId(companyId);
    const usuarioId = Number(d.usuarioId);
    const vehicleId = Number(d.vehicleId);
    if (!(usuarioId > 0)) throw new BadRequestException('Elige a quién se le asigna');
    if (!(vehicleId > 0)) throw new BadRequestException('Elige el vehículo');
    const fechas = fechasDeAsignacion(d);
    if ('error' in fechas) throw new BadRequestException(fechas.error);
    const { desde, hasta } = fechas;
    const persona = await this.prisma.user.findFirst({
      where: { id: usuarioId, isActive: true, companyMemberships: { some: { companyId: cid } } },
      select: { id: true },
    });
    if (!persona) throw new BadRequestException('Esa persona no está activa en la empresa');
    const actividadId = Number(d.actividadId) > 0 ? Number(d.actividadId) : null;
    if (actividadId) {
      const act = await this.prisma.activity.findFirst({ where: { id: actividadId, companyId: cid, deletedAt: null }, select: { estatus: true } });
      if (!act) throw new BadRequestException('Actividad no encontrada');
      if (ESTATUS_CERRADOS.includes(act.estatus)) throw new BadRequestException('Esa actividad ya está cerrada: elige otra');
    }
    const unidad = await this.exigirLibre(cid, vehicleId, hasta, desde);
    const motivo = d.motivo ? String(d.motivo).trim().slice(0, 500) || null : null;
    const rastro = {
      role: actor.rol ?? 'gestor',
      userId: actor.id,
      userName: actor.nombre ?? undefined,
      action: 'ASIGNADO',
      at: new Date().toISOString(),
      note: motivo ?? undefined,
    } as unknown as TrailEntry;
    return {
      rastro,
      datos: {
        actividadId,
        destino: d.destino,
        proyectoId: d.proyectoId,
        servicioClienteId: d.servicioClienteId,
        servicioTicketId: d.servicioTicketId,
        solicitanteId: usuarioId,
        encargadoId: d.encargadoId ?? null,
        vehicleId,
        nombreVehiculo: unidad.nombre,
        placasVehiculo: unidad.placas,
        motivoUso: motivo,
        estatusAprobacion: 'Aprobado',
        fechaSolicitud: new Date(),
        fechaInicioSolicitada: desde,
        fechaFinSolicitada: hasta,
        fechaInicioAprobada: desde,
        fechaFinAprobada: hasta,
      },
    };
  }

  /**
   * Dos personas (o un doble toque) pueden asignar la misma unidad en el mismo instante: gana la primera y la otra se
   * cancela con 409. Si quedó, se le avisa a quien la va a usar.
   */
  async confirmarAsignacion(companyId: number | null, id: number, actor: QuienAsigna) {
    const cid = requireCompanyId(companyId);
    const c = await this.prestamoVivo(cid, id);
    const antes = c.vehicleId
      ? await this.prisma.vehicleControl.findMany({
          where: { companyId: cid, vehicleId: c.vehicleId, id: { lt: id }, estatusAprobacion: 'Aprobado', entregaEstatus: ABIERTO },
          select: { fechaInicioAprobada: true, fechaFinAprobada: true, solicitante: { select: { nombre: true } }, encargado: { select: { nombre: true } } },
        })
      : [];
    const choque = antes.find((o) =>
      seEnciman({ desde: c.fechaInicioAprobada, hasta: c.fechaFinAprobada }, { desde: o.fechaInicioAprobada, hasta: o.fechaFinAprobada }),
    );
    if (choque) {
      await this.prisma.vehicleControl.updateMany({
        where: { id, companyId: cid, entregaEstatus: 'Pendiente' },
        data: { estatusAprobacion: 'Cancelado', approvalTrail: this.rastro(c.approvalTrail, { action: 'cancel', userId: actor.id, note: 'Se apartó al mismo tiempo para otra persona' }) },
      });
      throw new ConflictException(`${(choque.encargado ?? choque.solicitante).nombre} ya lo tiene apartado en ese tiempo.`);
    }
    const para = [...new Set([c.solicitanteId, c.encargadoId])].filter((x): x is number => typeof x === 'number' && x !== actor.id);
    const sale = c.fechaInicioAprobada && new Date(c.fechaInicioAprobada).getTime() > Date.now() + 60_000 ? c.fechaInicioAprobada : null;
    for (const userId of para) {
      await this.notifications?.createNotification({
        userId,
        type: 'VEHICLE_DELIVERY_APPROVED',
        category: 'vehicles',
        title: 'Te asignaron un vehículo',
        message:
          `${actor.nombre ?? 'Administración'} te asignó ${c.unidad}${sale ? ` desde el ${fechaHora(sale)}` : ''}` +
          `${c.fechaFinAprobada ? ` hasta el ${fechaHora(c.fechaFinAprobada)}` : ''}. Al tomarlo, registra la salida con sus fotos.`,
        relatedEntityId: id,
        entityType: 'VehicleControl',
        relatedUrl: '/erp/vehiculos/mis-vehiculos',
        priority: 'high',
        companyId: cid,
      });
    }
  }

  /** ¿Está libre la unidad en ese tiempo? Contesta 409 con quién la trae o la apartó. */
  async exigirLibre(companyId: number | null, vehicleId: number, hasta: Date, desde: Date = new Date()) {
    const cid = requireCompanyId(companyId);
    const unidad = await this.prisma.vehicleAsset.findFirst({
      where: { id: vehicleId, companyId: cid },
      select: { nombre: true, placas: true, activo: true, estatus: true, assignedTo: { select: { nombre: true } } },
    });
    if (!unidad?.activo) throw new BadRequestException('Vehículo no encontrado o desactivado');
    const abiertos = await this.prisma.vehicleControl.findMany({
      where: { companyId: cid, vehicleId, estatusAprobacion: 'Aprobado', entregaEstatus: ABIERTO },
      select: { entregaEstatus: true, fechaInicio: true, fechaInicioAprobada: true, fechaFinAprobada: true, solicitante: { select: { nombre: true } }, encargado: { select: { nombre: true } } },
    });
    // Apartada para después, no estorba quien la regresa antes de esa salida.
    const enUso = abiertos.find(
      (c) => c.entregaEstatus === 'En uso' && !(c.fechaFinAprobada && new Date(c.fechaFinAprobada) > new Date() && new Date(c.fechaFinAprobada) <= desde),
    );
    if (enUso) throw new ConflictException(`${(enUso.encargado ?? enUso.solicitante).nombre} trae ${unidad.nombre}: primero regístrale el regreso.`);
    if (unidad.estatus === 'Asignado') {
      throw new ConflictException(`${unidad.assignedTo?.nombre ?? 'Alguien'} trae ${unidad.nombre}: primero regístrale el regreso.`);
    }
    const choque = abiertos.find((c) => c.entregaEstatus !== 'En uso' && seEnciman({ desde, hasta }, { desde: c.fechaInicioAprobada, hasta: c.fechaFinAprobada }));
    if (choque) {
      const cuando = choque.fechaInicioAprobada;
      throw new ConflictException(`${(choque.encargado ?? choque.solicitante).nombre} ya lo tiene apartado${cuando ? ` desde el ${fechaHora(cuando)}` : ''}.`);
    }
    return { nombre: unidad.nombre, placas: unidad.placas };
  }

  /**
   * Un préstamo aprobado que nadie recogió: quien gestiona, o quien lo pidió, lo suelta. Sin esto la unidad se quedaba
   * «Por salir» para siempre y no se podía prestar a nadie más.
   */
  async liberar(companyId: number | null, id: number, actor: { id: number; nombre: string | null; gestiona: boolean }, d: { nota?: unknown }) {
    const cid = requireCompanyId(companyId);
    const c = await this.prestamoVivo(cid, id);
    const esSuyo = c.solicitanteId === actor.id || c.encargadoId === actor.id;
    if (!actor.gestiona && !esSuyo) throw new ForbiddenException('Solo quien lo pidió o quien gestiona vehículos lo cancela');
    if (c.entregaEstatus !== 'Pendiente') throw new BadRequestException('El vehículo ya salió: se cierra al registrar el regreso');
    const nota = String(d.nota ?? '').trim().slice(0, 300) || null;
    // Solo si sigue sin salir: quien registra la salida en este instante no se queda sin préstamo.
    const { count } = await this.prisma.vehicleControl.updateMany({
      where: { id, companyId: cid, estatusAprobacion: 'Aprobado', entregaEstatus: 'Pendiente' },
      data: { estatusAprobacion: 'Cancelado', approvalTrail: this.rastro(c.approvalTrail, { action: 'cancel', userId: actor.id, userName: actor.nombre ?? undefined, note: nota }) },
    });
    if (!count) throw new BadRequestException('El vehículo ya salió: se cierra al registrar el regreso');
    const personaId = c.encargadoId ?? c.solicitanteId;
    if (personaId !== actor.id) {
      await this.notifications?.createNotification({
        userId: personaId, type: 'VEHICLE_DELIVERY_REJECTED', category: 'vehicles', title: 'Se canceló tu préstamo de vehículo',
        message: `${c.unidad} ya no está apartado para ti${nota ? `: ${nota}` : '.'}`, relatedEntityId: id, entityType: 'VehicleControl',
        relatedUrl: '/erp/vehiculos/mis-vehiculos', priority: 'high', companyId: cid,
      });
    }
    return { id };
  }

  /**
   * Gasolina de un préstamo: con la foto del ticket o, si no hay ticket, la foto de la bomba donde marca lo cargado
   * (Adam, 13-12-2026). Cae en el proyecto, servicio u operativo del préstamo.
   */
  async gasolina(
    companyId: number | null,
    controlId: number,
    actor: { id: number; puedeGestionar: boolean },
    d: { odometro: unknown; litros: unknown; importe: unknown; tanqueLleno?: unknown; evidenciaTipo?: unknown; fotoUrl: string | null },
  ) {
    const cid = requireCompanyId(companyId);
    const control = await this.prisma.vehicleControl.findFirst({
      where: { id: controlId, companyId: cid },
      select: { id: true, vehicleId: true, solicitanteId: true, encargadoId: true, entregaEstatus: true, odometroInicio: true },
    });
    if (!control || !control.vehicleId) throw new BadRequestException('Préstamo no encontrado');
    const esSuyo = control.solicitanteId === actor.id || control.encargadoId === actor.id;
    if (!esSuyo && !actor.puedeGestionar) throw new ForbiddenException('Solo quien trae el vehículo registra su gasolina');
    if (control.entregaEstatus !== 'En uso') throw new BadRequestException('La gasolina se registra mientras traes el vehículo');
    if (!d.fotoUrl) throw new BadRequestException('Sube la foto del ticket o, si no hay, la de la bomba');
    const odometro = Math.round(Number(d.odometro));
    const litros = Number(d.litros);
    const importe = Number(d.importe);
    if (!Number.isFinite(odometro) || odometro <= 0) throw new BadRequestException('Escribe el kilometraje del tablero');
    if (control.odometroInicio != null && odometro < control.odometroInicio) {
      throw new BadRequestException(`El kilometraje no puede ser menor que el de salida (${control.odometroInicio})`);
    }
    if (!(litros > 0) || litros > 300) throw new BadRequestException('Escribe los litros cargados');
    if (!(importe > 0)) throw new BadRequestException('Escribe el importe');
    const evidenciaTipo = String(d.evidenciaTipo ?? 'TICKET').toUpperCase() === 'BOMBA' ? 'BOMBA' : 'TICKET';
    return this.prisma.vehiculoCarga.create({
      data: {
        companyId: cid,
        vehicleId: control.vehicleId,
        controlId: control.id,
        fecha: new Date(),
        odometro,
        litros,
        importe,
        tanqueLleno: !(d.tanqueLleno === false || d.tanqueLleno === 'false'),
        ticketUrl: d.fotoUrl,
        evidenciaTipo,
        registradoPorId: actor.id,
      },
    });
  }

  /** El préstamo vivo de una persona, para su pantalla y la app. */
  async mio(companyId: number | null, usuarioId: number) {
    const cid = requireCompanyId(companyId);
    const vivos = await this.prisma.vehicleControl.findMany({
      where: {
        companyId: cid,
        OR: [{ solicitanteId: usuarioId }, { encargadoId: usuarioId }],
        estatusAprobacion: { in: ['Pendiente', 'Aprobado'] },
        entregaEstatus: ABIERTO,
      },
      orderBy: { id: 'desc' },
      take: 20,
      select: {
        id: true, vehicleId: true, nombreVehiculo: true, placasVehiculo: true, destino: true, proyectoId: true,
        estatusAprobacion: true, entregaEstatus: true, fechaFinAprobada: true, odometroInicio: true,
        actividad: { select: { project: { select: { title: true } } } },
        servicioCliente: { select: { nombre: true } },
        cargas: { select: { id: true, fecha: true, litros: true, importe: true, evidenciaTipo: true }, orderBy: { fecha: 'desc' } },
      },
    });
    // El que trae ahora manda sobre el que pidió para después: si no, no podía cargarle gasolina.
    const c = vivos.find((x) => x.estatusAprobacion === 'Aprobado' && x.entregaEstatus === 'En uso') ?? vivos[0];
    if (!c) return { prestamo: null };
    const d = (await this.nombresDestino(cid, [c]))(c);
    return {
      prestamo: {
        id: c.id,
        vehicleId: c.vehicleId,
        vehiculo: c.nombreVehiculo,
        placas: c.placasVehiculo,
        destino: esDestino(d.destino) ? d.destino : null,
        destinoNombre: d.nombre,
        etapa: c.estatusAprobacion === 'Pendiente' ? 'POR_APROBAR' : c.entregaEstatus === 'En uso' ? 'EN_USO' : 'POR_SALIR',
        hasta: iso(c.fechaFinAprobada),
        odometroSalida: c.odometroInicio,
        cargas: c.cargas.map((g) => ({ id: g.id, fecha: iso(g.fecha), litros: Number(g.litros), importe: Number(g.importe), evidenciaTipo: g.evidenciaTipo })),
      },
    };
  }
}
