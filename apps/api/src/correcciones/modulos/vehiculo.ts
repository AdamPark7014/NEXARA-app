import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PERMISSIONS } from '../../common/permissions.js';
import type { TrailEntry } from '../../common/rbac/hierarchical-approval.js';
import { esDireccion } from '../../me/equipo-alcance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { VehiclesService } from '../../vehicles/vehicles.service.js';
import { esReciente, type ActorCorreccion, type AplicarCorreccion, type ModuloCorregible, type OpcionInterna } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

/** Un préstamo de vehículo (`registro` = id de la solicitud). Lo corrige quien revisa vehículos; quien la trae, lo pide. */
@Injectable()
export class VehiculoCorregible implements ModuloCorregible {
  readonly modulo = 'vehiculo';

  constructor(
    private readonly prisma: PrismaService,
    private readonly vehiculos: VehiclesService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  private async prestamo(registro: string, companyId: number) {
    const id = Number(registro);
    const p = Number.isInteger(id) && id > 0 ? await this.prisma.vehicleControl.findFirst({ where: { id, companyId } }) : null;
    if (!p) throw new NotFoundException('Solicitud de vehículo no encontrada');
    return p;
  }

  private revisa(actor: ActorCorreccion) {
    return esDireccion(actor) || Boolean(actor.permissions?.includes(PERMISSIONS.VEHICLES_REVIEW));
  }

  private ultimoRechazo(trail: unknown): TrailEntry | null {
    return (Array.isArray(trail) ? (trail as TrailEntry[]) : []).filter((t) => t?.action === 'reject').at(-1) ?? null;
  }

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const p = await this.prestamo(registro, companyId);
    const suyo = p.solicitanteId === actor.id || p.encargadoId === actor.id;
    if (!suyo && !this.revisa(actor)) throw new NotFoundException('Solicitud de vehículo no encontrada');
    const ahora = new Date();
    const gente = await this.personas.activas(companyId);
    // Nadie corrige lo suyo, salvo dirección.
    const directo = this.revisa(actor) && (!suyo || esDireccion(actor));
    const unidad = p.nombreVehiculo || 'el vehículo';
    const revisores = this.personas.conRol(['coord_admin'], gente, actor.id);
    const una = (o: { clave: string; titulo: string; detalle: string; boton: string; bandeja: string; cuando: Date | null; decidenIds?: number[] }) => {
      const base = { clave: o.clave, titulo: o.titulo, detalle: o.detalle };
      if (directo) return [this.personas.directa({ ...base, boton: o.boton })];
      if (o.cuando && !esReciente(o.cuando, ahora)) return [];
      return [this.personas.pedida({ ...base, tituloParaQuienDecide: o.bandeja, decidenIds: o.decidenIds ?? revisores }, gente)];
    };

    const opciones: OpcionInterna[] = [];
    if (p.fotosDevolucion || p.entregaEstatus === 'Devuelto') {
      opciones.push(
        ...una({
          clave: 'deshacer-regreso',
          titulo: 'El regreso se registró por error',
          detalle: 'La unidad sigue en uso y el regreso se vuelve a capturar.',
          boton: 'Quitar regreso',
          bandeja: `Quitar el regreso de ${unidad}`,
          cuando: p.fechaFin,
        }),
      );
    } else if (p.fotosSalida) {
      opciones.push(
        ...una({
          clave: 'deshacer-salida',
          titulo: 'La salida se registró por error',
          detalle: 'La salida se vuelve a capturar con sus fotos y kilometraje.',
          boton: 'Quitar salida',
          bandeja: `Quitar la salida de ${unidad}`,
          cuando: p.fechaInicio,
        }),
      );
    }
    if (p.estatusAprobacion === 'Rechazado') {
      const rechazo = this.ultimoRechazo(p.approvalTrail);
      const quien = rechazo && rechazo.userId !== actor.id && gente.some((g) => g.id === rechazo.userId) ? [rechazo.userId] : revisores;
      opciones.push(
        ...una({
          clave: 'reabrir-rechazada',
          titulo: 'Se rechazó por error',
          detalle: 'La solicitud vuelve a esperar respuesta.',
          boton: 'Reabrir solicitud',
          bandeja: `Reabrir su solicitud de ${unidad}`,
          cuando: rechazo ? new Date(rechazo.at) : p.fechaSolicitud,
          decidenIds: quien,
        }),
      );
    }
    return { titulo: p.nombreVehiculo || 'Vehículo', personaId: p.solicitanteId, opciones };
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    const p = await this.prestamo(registro, companyId);
    if (!this.revisa(actor)) throw new ForbiddenException('Solo quien revisa vehículos o dirección lo puede corregir');
    if (clave === 'reabrir-rechazada') {
      await this.vehiculos.reabrirRechazada(p.id, actor, datos.motivo, companyId);
      return 'Solicitud reabierta';
    }
    const momento = clave === 'deshacer-regreso' ? 'devolucion' : clave === 'deshacer-salida' ? 'salida' : null;
    if (!momento) throw new BadRequestException('Esa corrección no existe');
    await this.vehiculos.deshacerCaptura(
      p.id,
      { id: actor.id, nombre: actor.nombre ?? null, isSuperAdmin: Boolean(actor.isSuperAdmin), puedeRevisar: true },
      { momento, motivo: datos.motivo },
      companyId,
    );
    return momento === 'salida' ? 'Salida quitada' : 'Regreso quitado: la unidad sigue en uso';
  }
}
