import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChatService } from '../chat/chat.service.js';
import { SalaService } from '../servicios/sala.service.js';
import { slugDeSala } from '../servicios/sala-reglas.js';
import { EmailService } from '../common/email/email.service.js';
import { esDireccion } from '../me/equipo-alcance.js';
import { workDateColumn, workDateKey } from '../common/time/workday.js';
import { leerInvitados, MAX_INVITADOS } from '../meetings/invitados-externos.js';
import type { SesionPortal } from '../servicios/servicios-portal.service.js';
import { LlamadasService, type Actor } from './llamadas.service.js';
import {
  clienteDeSlug,
  correoDeInvitacion,
  cuandoEs,
  invitaATodos,
  ligaDeSala,
  mensajeDeInvitacion,
  puedeInvitarCliente,
} from './invitar-cliente.js';

const SIN_PERMISO = 'A este cliente lo invita quien ya lo atiende en su sala, quien lleva la cuenta o dirección.';
const ACTIVAS = ['RECEPCION', 'SONANDO', 'EN_CURSO'];

type Reunion = { id: number; titulo: string; fecha: Date; horaInicio: string | null; invitadosExternos: Prisma.JsonValue };

/**
 * «Invitar cliente» a una reunión o a una llamada en curso (Adam, 18-12-2026). Va a la cuenta principal del cliente:
 * el enlace le llega a su sala del chat (carril «Cliente directo», que ve en su portal) y a su correo, y en el portal
 * le sale «Entrar a la videollamada». Quién puede invitar: `invitar-cliente.ts`.
 */
@Injectable()
export class InvitarClienteService {
  private readonly logger = new Logger(InvitarClienteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly sala: SalaService,
    private readonly email: EmailService,
    private readonly llamadas: LlamadasService,
  ) {}

  /** Clientes a los que quien pregunta puede invitar (cuenta principal), con búsqueda por nombre. */
  async invitables(actor: Actor, companyId: number, q?: string) {
    const direccion = esDireccion(actor);
    const filtro: Prisma.ServicioClienteWhereInput = { companyId, archivadoEn: null };
    const busca = (q ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (busca) filtro.nombre = { contains: busca, mode: 'insensitive' };
    if (!invitaATodos({ direccion, actorId: actor.id })) {
      const deMiCarril = await this.clientesDeMisCarriles(actor.id, companyId);
      filtro.OR = [{ encargadoId: actor.id }, { id: { in: deMiCarril } }];
    }
    const clientes = await this.prisma.servicioCliente.findMany({
      where: filtro,
      orderBy: { nombre: 'asc' },
      take: 60,
      select: { id: true, nombre: true, contactoNombre: true, portalActivo: true, portalCorreo: true, contactoCorreo: true },
    });
    return clientes.map((c) => ({
      clienteId: c.id,
      nombre: c.nombre,
      contacto: c.contactoNombre ?? null,
      conPortal: c.portalActivo === true && !!c.portalCorreo,
      conCorreo: !!(c.portalCorreo || c.contactoCorreo),
    }));
  }

  /** Salas donde la persona está en el carril «Cliente directo». */
  private async clientesDeMisCarriles(userId: number, companyId: number): Promise<number[]> {
    const filas = await this.prisma.chatAudienciaMiembro.findMany({
      where: { userId, audiencia: { clave: 'cliente', channel: { companyId, slug: { startsWith: 'servicio-' } } } },
      select: { audiencia: { select: { channel: { select: { slug: true } } } } },
      take: 500,
    });
    return filas.map((f) => clienteDeSlug(f.audiencia.channel.slug)).filter((n): n is number => n != null);
  }

  private async clientePermitido(actor: Actor, companyId: number, clienteId: number) {
    const cliente = await this.prisma.servicioCliente.findFirst({
      where: { id: clienteId, companyId, archivadoEn: null },
      select: { id: true, nombre: true, encargadoId: true, contactoNombre: true, portalCorreo: true, contactoCorreo: true },
    });
    if (!cliente) throw new NotFoundException('Cliente no encontrado.');
    const direccion = esDireccion(actor);
    let enCarril = false;
    if (!invitaATodos({ direccion, actorId: actor.id }) && cliente.encargadoId !== actor.id) {
      enCarril = (await this.clientesDeMisCarriles(actor.id, companyId)).includes(clienteId);
    }
    if (!puedeInvitarCliente({ direccion, actorId: actor.id, encargadoId: cliente.encargadoId ?? null, enCarrilDelCliente: enCarril })) {
      throw new ForbiddenException(SIN_PERMISO);
    }
    return cliente;
  }

  private clienteId(valor: unknown): number {
    const id = Number(valor);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestException('Elige al cliente.');
    return id;
  }

  /** Desde Reuniones: quien conduce, quien está convocado o dirección. */
  async invitarAReunion(actor: Actor, companyId: number, meetingId: number, cuerpo: { clienteId?: unknown }) {
    const clienteId = this.clienteId(cuerpo.clienteId);
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, companyId },
      select: { id: true, titulo: true, fecha: true, horaInicio: true, estado: true, facilitadorId: true, invitadosExternos: true, asistentes: { select: { userId: true } } },
    });
    if (!r) throw new NotFoundException('Reunión no encontrada.');
    const convocado = r.facilitadorId === actor.id || r.asistentes.some((a) => a.userId === actor.id);
    if (!convocado && !esDireccion(actor)) throw new ForbiddenException('Invita a clientes quien está en la reunión.');
    if (r.estado === 'CANCELADA') throw new BadRequestException('La reunión está cancelada.');
    if (r.fecha.toISOString().slice(0, 10) < workDateKey(new Date())) throw new BadRequestException('Esa reunión ya pasó.');
    const cliente = await this.clientePermitido(actor, companyId, clienteId);
    return this.enviar(actor, companyId, r, cliente);
  }

  /** Durante una llamada: quien está dentro suma al cliente; le llega el enlace de esa llamada. */
  async invitarALlamada(actor: Actor, companyId: number, llamadaId: number, cuerpo: { clienteId?: unknown }) {
    const clienteId = this.clienteId(cuerpo.clienteId);
    const l = await this.prisma.llamada.findFirst({
      where: { id: llamadaId, companyId },
      select: { estado: true, meetingId: true, participantes: { where: { userId: actor.id }, select: { estado: true } } },
    });
    if (!l) throw new NotFoundException('Llamada no encontrada.');
    if (!l.participantes.some((p) => p.estado === 'DENTRO')) throw new ForbiddenException('Solo quien está en la llamada invita.');
    if (l.estado !== 'EN_CURSO' || !l.meetingId) throw new BadRequestException('Invita al cliente cuando alguien ya contestó.');
    const cliente = await this.clientePermitido(actor, companyId, clienteId);
    const r = await this.prisma.operationalMeeting.findUniqueOrThrow({
      where: { id: l.meetingId },
      select: { id: true, titulo: true, fecha: true, horaInicio: true, invitadosExternos: true },
    });
    return this.enviar(actor, companyId, r, cliente, true);
  }

  private async enviar(
    actor: Actor,
    companyId: number,
    r: Reunion,
    cliente: { id: number; nombre: string; contactoNombre: string | null; portalCorreo: string | null; contactoCorreo: string | null },
    yaEmpezo = false,
  ) {
    const codigo = await this.llamadas.codigoDeSala(companyId, r.id);
    const liga = ligaDeSala(codigo);
    const cuando = yaEmpezo ? 'ahora mismo' : cuandoEs(r.fecha, r.horaInicio, workDateKey(new Date()));

    // En la lista de invitados de fuera (asistentes, minuta, PDF), con el cliente ligado para su portal.
    const invitados = leerInvitados(r.invitadosExternos);
    if (!invitados.some((i) => i.clienteId === cliente.id)) {
      if (invitados.length >= MAX_INVITADOS) throw new BadRequestException(`Máximo ${MAX_INVITADOS} invitados de fuera.`);
      const contacto = cliente.contactoNombre?.trim();
      invitados.push({ nombre: (contacto || cliente.nombre).slice(0, 120), empresa: cliente.nombre.slice(0, 120), puesto: null, correo: null, clienteId: cliente.id });
      await this.prisma.operationalMeeting.update({ where: { id: r.id }, data: { invitadosExternos: invitados as unknown as Prisma.InputJsonValue } });
    }

    const enSala = await this.avisarEnSala(actor, companyId, cliente.id, r.titulo, cuando, liga);
    const correo = (cliente.portalCorreo || cliente.contactoCorreo || '').trim();
    let porCorreo = false;
    if (correo) {
      const c = correoDeInvitacion({ nombre: cliente.contactoNombre?.trim() || cliente.nombre, titulo: r.titulo, cuando, liga, invita: actor.nombre?.trim() || 'El equipo' });
      porCorreo = await this.email.send({ to: correo, ...c }).catch(() => false);
    }
    return { cliente: cliente.nombre, link: liga, codigo, enSala, porCorreo };
  }

  /**
   * El aviso en el carril «Cliente directo» de su sala, firmado por quien invita. Si el título trae algo que el guardia
   * no deja salir (un monto, «confidencial»), va sin título. Si no se puede, la invitación sigue por correo y portal.
   */
  private async avisarEnSala(actor: Actor, companyId: number, clienteId: number, titulo: string, cuando: string, liga: string) {
    try {
      const { channelId, audienciaId } = await this.sala.sumarAlCarril(companyId, clienteId, 'cliente', actor.id);
      try {
        await this.chat.postMessage(channelId, actor.id, { body: mensajeDeInvitacion({ titulo, cuando, liga }), audienciaId }, companyId);
      } catch (e) {
        if (!(e instanceof ConflictException)) throw e;
        await this.chat.postMessage(channelId, actor.id, { body: mensajeDeInvitacion({ titulo: null, cuando, liga }), audienciaId }, companyId);
      }
      return true;
    } catch (e) {
      this.logger.warn(`Invitación en la sala ${slugDeSala(clienteId)}: ${(e as Error).message}`);
      return false;
    }
  }

  // ── Portal del cliente ───────────────────────────────────────────────

  /** Videollamadas de hoy a las que está invitada la cuenta principal (las sucursales no). */
  async invitacionesPortal(s: SesionPortal) {
    if (s.tipo !== 'cliente') return [];
    try {
      const filas = await this.prisma.operationalMeeting.findMany({
        where: {
          companyId: s.companyId,
          videollamada: true,
          salaCodigo: { not: null },
          estado: { not: 'CANCELADA' },
          fecha: workDateColumn(new Date()),
          invitadosExternos: { array_contains: [{ clienteId: s.clienteId }] },
        },
        select: { titulo: true, horaInicio: true, salaCodigo: true, llamada: { select: { estado: true } } },
        orderBy: { horaInicio: 'asc' },
        take: 5,
      });
      return filas.map((f) => ({
        codigo: f.salaCodigo!,
        titulo: f.titulo,
        hora: f.horaInicio,
        empezo: !!f.llamada && ACTIVAS.includes(f.llamada.estado),
        termino: f.llamada?.estado === 'TERMINADA',
      }));
    } catch (e) {
      this.logger.warn(`Invitaciones del portal (cliente ${s.clienteId}): ${(e as Error).message}`);
      return [];
    }
  }

  /** Entrar desde el portal: la cuenta principal invitada pasa directo, sin sala de espera. */
  async entrarDesdePortal(s: SesionPortal, codigo: string) {
    if (s.tipo !== 'cliente') throw new ForbiddenException('Esta invitación es para la cuenta principal del cliente.');
    const c = String(codigo ?? '').toUpperCase().trim();
    if (!/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(c)) throw new NotFoundException('Esta invitación no es válida.');
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { companyId: s.companyId, salaCodigo: c, videollamada: true, estado: { not: 'CANCELADA' } },
      select: { fecha: true, invitadosExternos: true, llamada: { select: { id: true, estado: true } } },
    });
    const invitado = r ? leerInvitados(r.invitadosExternos).find((i) => i.clienteId === s.clienteId) : null;
    if (!r || !invitado) throw new NotFoundException('Esta invitación no es válida.');
    if (r.fecha.toISOString().slice(0, 10) !== workDateKey(new Date())) throw new BadRequestException('La invitación vale solo el día de la reunión.');
    if (!r.llamada || !ACTIVAS.includes(r.llamada.estado)) {
      throw new BadRequestException('La videollamada aún no empieza. El botón se enciende en cuanto alguien de NEXARA entre.');
    }
    const cliente = await this.prisma.servicioCliente.findFirst({ where: { id: s.clienteId, companyId: s.companyId }, select: { nombre: true } });
    const entrada = await this.llamadas.entrarClienteInvitado(r.llamada.id, invitado.nombre, cliente?.nombre ?? invitado.empresa ?? 'Cliente');
    return { ...entrada, codigo: c };
  }
}
