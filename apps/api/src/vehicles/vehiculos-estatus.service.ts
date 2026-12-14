/**
 * Vehículos como estatus simple (Adam, 13-12-2026): «que se quede nada más como estatus de ver cómo andan los
 * vehículos y ver en qué proyecto están, con qué persona encargada están». Más el préstamo por destino y la gasolina
 * con su ticket o la foto de la bomba.
 */
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { VehiculosMotorService } from '../costos/vehiculos/vehiculos-motor.service.js';
import { esDestino, type DestinoGasto } from '../viaticos/destino-gasto.js';

export type EstadoVehiculo = 'DISPONIBLE' | 'PRESTADO' | 'APARTADO' | 'INACTIVO';

export type FilaVehiculo = {
  id: number;
  nombre: string;
  placas: string | null;
  estado: EstadoVehiculo;
  conQuien: { id: number; nombre: string } | null;
  destino: DestinoGasto | null;
  destinoNombre: string | null;
  prestamoId: number | null;
  desde: string | null;
  hasta: string | null;
  atrasado: boolean;
  kmActual: number | null;
  /** Costo por km de la ficha; null si no hay ficha o quien mira no ve costos. */
  porKm: number | null;
};

export type SolicitudVehiculo = {
  id: number;
  persona: { id: number; nombre: string };
  vehiculo: string | null;
  vehicleId: number | null;
  destino: DestinoGasto | null;
  destinoNombre: string;
  desde: string | null;
  hasta: string | null;
  motivo: string | null;
};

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

@Injectable()
export class VehiculosEstatusService {
  constructor(private readonly prisma: PrismaService) {}

  private async nombresDestino(companyId: number, controles: Array<{ destino: string | null; proyectoId: number | null }>) {
    const ids = [...new Set(controles.map((c) => c.proyectoId).filter((v): v is number => typeof v === 'number'))];
    const proyectos = ids.length
      ? await this.prisma.operationalProject.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, title: true } })
      : [];
    const titulo = new Map(proyectos.map((p) => [p.id, p.title]));
    return (c: { destino: string | null; proyectoId: number | null; actividad?: { project?: { title: string } | null } | null }) => {
      if (c.destino === 'PROYECTO') return { destino: 'PROYECTO' as const, nombre: titulo.get(c.proyectoId ?? 0) ?? 'Proyecto' };
      if (c.destino === 'SERVICIO') return { destino: 'SERVICIO' as const, nombre: 'Servicio' };
      if (c.destino === 'OPERATIVO') return { destino: 'OPERATIVO' as const, nombre: 'Operativo' };
      const t = c.actividad?.project?.title;
      return t ? { destino: 'PROYECTO' as const, nombre: t } : { destino: 'OPERATIVO' as const, nombre: 'Operativo' };
    };
  }

  async estatus(companyId: number | null, veCostos: boolean) {
    const cid = requireCompanyId(companyId);
    const [vehiculos, controles, cargas, especs, motor] = await Promise.all([
      this.prisma.vehicleAsset.findMany({
        where: { companyId: cid },
        select: { id: true, nombre: true, placas: true, activo: true, estatus: true },
        orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
      }),
      this.prisma.vehicleControl.findMany({
        where: { companyId: cid, vehicleId: { not: null } },
        orderBy: { id: 'desc' },
        take: 500,
        select: {
          id: true, vehicleId: true, destino: true, proyectoId: true, estatusAprobacion: true, entregaEstatus: true,
          fechaInicio: true, fechaInicioAprobada: true, fechaFinAprobada: true, fechaFin: true, fechaSolicitud: true,
          odometroInicio: true, odometroFin: true, motivoUso: true, nombreVehiculo: true,
          solicitante: { select: { id: true, nombre: true } },
          encargado: { select: { id: true, nombre: true } },
          actividad: { select: { project: { select: { title: true } } } },
        },
      }),
      this.prisma.vehiculoCarga.findMany({
        where: { companyId: cid },
        select: { vehicleId: true, odometro: true, fecha: true },
        orderBy: { fecha: 'desc' },
        take: 300,
      }),
      this.prisma.vehiculoEspecificacion.findMany({ where: { companyId: cid }, select: { vehicleId: true, odometroAlta: true, createdAt: true } }),
      veCostos ? new VehiculosMotorService(this.prisma).motor(cid).catch(() => new Map()) : Promise.resolve(new Map()),
    ]);
    const destinoDe = await this.nombresDestino(cid, controles);
    const ahora = Date.now();
    const filas: FilaVehiculo[] = vehiculos.map((v) => {
      const suyos = controles.filter((c) => c.vehicleId === v.id);
      const vivo = suyos.find((c) => c.estatusAprobacion === 'Aprobado' && ABIERTO.in.includes(c.entregaEstatus));
      const d = vivo ? destinoDe(vivo) : null;
      const persona = vivo ? (vivo.encargado ?? vivo.solicitante) : null;
      const estado: EstadoVehiculo = !v.activo
        ? 'INACTIVO'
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
      return {
        id: v.id,
        nombre: v.nombre,
        placas: v.placas,
        estado,
        conQuien: persona ? { id: persona.id, nombre: persona.nombre } : null,
        destino: d?.destino ?? null,
        destinoNombre: d?.nombre ?? null,
        prestamoId: vivo?.id ?? null,
        desde: iso(vivo?.fechaInicio ?? vivo?.fechaInicioAprobada),
        hasta: iso(hasta),
        atrasado: Boolean(vivo && vivo.entregaEstatus === 'En uso' && hasta && new Date(hasta).getTime() < ahora),
        kmActual,
        porKm: veCostos ? (motor.get(v.id)?.tarifa.total ?? null) : null,
      };
    });
    const solicitudes: SolicitudVehiculo[] = controles
      .filter((c) => c.estatusAprobacion === 'Pendiente')
      .map((c) => {
        const d = destinoDe(c);
        return {
          id: c.id,
          persona: { id: c.solicitante.id, nombre: c.solicitante.nombre },
          vehiculo: c.nombreVehiculo,
          vehicleId: c.vehicleId,
          destino: d.destino,
          destinoNombre: d.nombre,
          desde: iso(c.fechaInicioAprobada),
          hasta: iso(c.fechaFinAprobada),
          motivo: c.motivoUso,
        };
      });
    return { vehiculos: filas, solicitudes };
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
    const c = await this.prisma.vehicleControl.findFirst({
      where: {
        companyId: cid,
        OR: [{ solicitanteId: usuarioId }, { encargadoId: usuarioId }],
        estatusAprobacion: { in: ['Pendiente', 'Aprobado'] },
        entregaEstatus: ABIERTO,
      },
      orderBy: { id: 'desc' },
      select: {
        id: true, vehicleId: true, nombreVehiculo: true, placasVehiculo: true, destino: true, proyectoId: true,
        estatusAprobacion: true, entregaEstatus: true, fechaFinAprobada: true, odometroInicio: true,
        actividad: { select: { project: { select: { title: true } } } },
        cargas: { select: { id: true, fecha: true, litros: true, importe: true, evidenciaTipo: true }, orderBy: { fecha: 'desc' } },
      },
    });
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
