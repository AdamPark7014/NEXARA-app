import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { puedeGestionarActividades } from '../activities/puede-gestionar.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ProyectosProfesionalService } from '../projects/proyectos-profesional.service.js';
import { FUENTE_PROSPECTO } from '../projects/proyecto-flujo.js';
import { ServiciosService } from '../servicios/servicios.service.js';
import { nivelServicio } from '../servicios/servicios-reglas.js';
import type { ActorOperativo } from './operativo.service.js';
import {
  ESTADOS_ABIERTOS_PROSPECTO,
  clientesQueCoinciden,
  contactoDelProspecto,
  limpiarMandarProspecto,
  mensajeDelProspecto,
  type ClienteConocido,
} from './prospectos-reglas.js';

export type ActorProspectos = ActorOperativo & { orgRoleKey?: string | null };

const TOPE = 100;
const ABIERTOS = [...ESTADOS_ABIERTOS_PROSPECTO];

const hoyMx = () => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());

/**
 * Prospectos dentro de Operativo (punto 5.4). Adam: «Si hay un cliente que ya es real y que ya existe, se manda
 * directo a que… puedan meterlo como un proyecto o un servicio».
 *
 * El proyecto y el ticket los crean sus propios servicios, con sus reglas y permisos; aquí solo se decide a dónde va
 * el prospecto y se deja atendido.
 */
@Injectable()
export class ProspectosService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly proyectos?: ProyectosProfesionalService,
    @Optional() private readonly servicios?: ServiciosService,
  ) {}

  /** A qué puede mandar un prospecto quien mira: proyecto pide gestionar actividades; servicio, gestión de Servicios. */
  puedes(actor: ActorProspectos) {
    return { proyecto: puedeGestionarActividades(actor), servicio: nivelServicio(actor) === 'gestion' };
  }

  /** Clientes de proyecto (los que ya tienen un proyecto) y de servicio (los no archivados). */
  async clientesConocidos(company: number): Promise<ClienteConocido[]> {
    const [deProyecto, deServicio] = await Promise.all([
      this.prisma.serviceClient.findMany({
        where: { companyId: company, isActive: true, operationalProjects: { some: { deletedAt: null } } },
        select: { id: true, name: true, contactEmail: true, contactPhone: true },
      }),
      this.prisma.servicioCliente.findMany({
        where: { companyId: company, archivadoEn: null },
        select: { id: true, nombre: true, razonSocial: true, contactoCorreo: true, contactoTelefono: true },
      }),
    ]);
    return [
      ...deProyecto.map((c): ClienteConocido => ({ vertiente: 'proyecto', id: c.id, nombres: [c.name], correo: c.contactEmail, telefono: c.contactPhone })),
      ...deServicio.map(
        (c): ClienteConocido => ({ vertiente: 'servicio', id: c.id, nombres: [c.nombre, c.razonSocial], correo: c.contactoCorreo, telefono: c.contactoTelefono }),
      ),
    ];
  }

  /** Los prospectos que siguen esperando, cada uno con el cliente que ya existe si lo reconocemos. */
  async lista(actor: ActorProspectos, companyId: number | null) {
    const company = requireCompanyId(companyId);
    const prospectos = await this.prisma.salesLead.findMany({
      where: { companyId: company, status: { in: ABIERTOS } },
      orderBy: { createdAt: 'desc' },
      take: TOPE,
      select: {
        id: true,
        name: true,
        company: true,
        email: true,
        phone: true,
        source: true,
        status: true,
        notes: true,
        createdAt: true,
        owner: { select: { id: true, nombre: true } },
      },
    });
    const clientes = prospectos.length ? await this.clientesConocidos(company) : [];
    return {
      puedes: this.puedes(actor),
      filas: prospectos.map((p) => ({
        id: p.id,
        nombre: p.name?.trim() || null,
        empresa: p.company?.trim() || null,
        correo: p.email?.trim() || null,
        telefono: p.phone?.trim() || null,
        origen: p.source?.trim() || null,
        estado: p.status,
        mensaje: mensajeDelProspecto(p.notes),
        creado: p.createdAt,
        tomadoPor: p.owner ?? null,
        yaEsCliente: clientesQueCoinciden(p, clientes),
      })),
    };
  }

  /** Manda el prospecto a un proyecto o a un ticket de servicio de un cliente que ya existe. */
  async mandar(actor: ActorProspectos, companyId: number | null, id: number, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const r = limpiarMandarProspecto((cuerpo ?? {}) as Record<string, unknown>);
    if ('error' in r) throw new BadRequestException(r.error);
    const { destino, clienteId, titulo } = r.datos;

    const p = await this.prisma.salesLead.findFirst({
      where: { id, companyId: company },
      select: { id: true, name: true, company: true, email: true, phone: true, status: true, notes: true, ownerId: true },
    });
    if (!p) throw new NotFoundException('Prospecto no encontrado');
    if (!(ABIERTOS as string[]).includes(p.status)) throw new ConflictException('Ese prospecto ya se atendió.');

    if (destino === 'proyecto' && !puedeGestionarActividades(actor)) {
      throw new ForbiddenException('Para abrir un proyecto pide a quien gestiona actividades.');
    }
    const cliente = await this.clienteDe(company, destino, clienteId);

    // Se aparta primero: con doble toque, o dos personas a la vez, solo una petición lo gana.
    const { count } = await this.prisma.salesLead.updateMany({
      where: { id, companyId: company, status: { in: ABIERTOS } },
      data: { status: 'CONVERTED', ownerId: p.ownerId ?? actor.id },
    });
    if (!count) throw new ConflictException('Ese prospecto ya se atendió.');

    const mensaje = mensajeDelProspecto(p.notes);
    const contacto = contactoDelProspecto(p);
    const descripcion = [mensaje, contacto ? `Contacto: ${contacto}` : ''].filter(Boolean).join('\n\n');

    let creado: { id: number; folio: string | null };
    try {
      creado = destino === 'proyecto' ? await this.abrirProyecto(actor, company, clienteId, titulo, descripcion) : await this.levantarTicket(actor, company, clienteId, titulo, descripcion);
    } catch (e) {
      // No se creó nada: el prospecto vuelve a esperar tal como estaba.
      await this.prisma.salesLead
        .updateMany({ where: { id, companyId: company, status: 'CONVERTED' }, data: { status: p.status as never, ownerId: p.ownerId } })
        .catch(() => undefined);
      throw e;
    }

    // El proyecto guarda de qué prospecto nació: de ahí sale el primer paso de su flujo (punto 3.1).
    if (destino === 'proyecto') {
      await this.prisma.operationalProject
        .updateMany({ where: { id: creado.id, companyId: company }, data: { fuente: FUENTE_PROSPECTO, fuenteRef: String(id) } })
        .catch(() => undefined);
    }

    const rastro =
      destino === 'proyecto'
        ? `Mandado a proyecto: «${titulo}» de ${cliente} (${hoyMx()}).`
        : `Mandado a servicio: ticket ${creado.folio ?? creado.id} de ${cliente} (${hoyMx()}).`;
    await this.prisma.salesLead
      .update({ where: { id }, data: { notes: [String(p.notes ?? '').trim(), rastro].filter(Boolean).join('\n\n') } })
      .catch(() => undefined);

    return {
      destino,
      id: creado.id,
      folio: creado.folio,
      ruta: destino === 'proyecto' ? `/erp/proyectos/${creado.id}` : `/erp/servicios/tickets/${creado.id}`,
    };
  }

  /** El cliente tiene que existir, ser de la empresa y estar vigente. Devuelve su nombre. */
  private async clienteDe(company: number, destino: 'proyecto' | 'servicio', clienteId: number): Promise<string> {
    if (destino === 'proyecto') {
      const c = await this.prisma.serviceClient.findFirst({ where: { id: clienteId, companyId: company, isActive: true }, select: { id: true, name: true } });
      if (!c) throw new BadRequestException('Ese cliente no existe.');
      return c.name;
    }
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId: company }, select: { id: true, nombre: true, archivadoEn: true } });
    if (!c) throw new BadRequestException('Ese cliente no existe.');
    if (c.archivadoEn) throw new BadRequestException('Ese cliente está archivado.');
    return c.nombre;
  }

  private async abrirProyecto(actor: ActorProspectos, company: number, clientId: number, title: string, description: string) {
    if (!this.proyectos) throw new BadRequestException('Proyectos no está disponible.');
    const proyecto = await this.proyectos.crear(
      { title, clientId, description: description || undefined } as never,
      { id: actor.id, isSuperAdmin: Boolean(actor.isSuperAdmin) },
      company,
      { permitirIncompleto: true },
    );
    return { id: Number((proyecto as { id: number }).id), folio: null };
  }

  private async levantarTicket(actor: ActorProspectos, company: number, clienteId: number, titulo: string, descripcion: string) {
    if (!this.servicios) throw new BadRequestException('Servicios no está disponible.');
    const ticket = await this.servicios.crearTicketInterno(actor as never, company, { clienteId, titulo, descripcion });
    return { id: ticket.id, folio: ticket.folio };
  }
}
