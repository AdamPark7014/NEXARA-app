import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { turnoDe } from '../viaticos/firma-viatico.js';
import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { DOMAIN_EVENTS, type SalidaDeJornada } from '../domain-events/domain-event.types.js';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { peticionResolucion, resolucionParaCliente } from './resolucion-ia.js';
import { BovedaService } from './boveda.service.js';
import { completarClientesDeServicios } from './clientes-de-servicios.js';
import {
  CATEGORIAS,
  ESTADOS_ABIERTOS,
  PRIORIDADES,
  accionPermitida,
  administraAccesos,
  categoriaPorReglas,
  contrasenaValida,
  correoValido,
  faltaParaResolver,
  folioTexto,
  minutosEntre,
  montoPorPersona,
  nivelServicio,
  normalizarPrefijo,
  prioridadPorReglas,
  type AccionTicket,
  type Categoria,
  type EstadoTicket,
  type Prioridad,
  type UsuarioServicio,
  DIAS_CIERRE_MEDIO,
  NOTA_SALIDA_SOLA,
  cierreMedioMin,
  limiteDeTicket,
  ticketVenceHoy,
  ticketVencido,
  ubicacionDeVisita,
} from './servicios-reglas.js';

type Usuario = UsuarioServicio & { id: number; nombre?: string | null };

export type Autor = { id: number | null; nombre: string; tipo: 'INTERNO' | 'PORTAL_CLIENTE' | 'PORTAL_SUCURSAL' };

const texto = (v: unknown, max: number): string | null => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const decimal = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** El evento de la salida que cerró el sistema se escribe al procesarla: puede ir minutos después de la hora registrada. */
const mismaSalida = (evento: Date, salida: Date) => Math.abs(evento.getTime() - salida.getTime()) < 12 * 3_600_000;

const ESQUEMA_IA = {
  type: 'object',
  additionalProperties: false,
  required: ['categoria', 'prioridad', 'resumen'],
  properties: {
    categoria: { type: 'string', enum: [...CATEGORIAS] },
    prioridad: { type: 'string', enum: [...PRIORIDADES] },
    resumen: { type: 'string' },
  },
};

const PROMPT_IA = `Clasificas tickets de servicio de NEXARA (soporte de campo a cadenas con sucursales: puntos de venta, cámaras, redes, cómputo, control de acceso y eléctrico). Recibes título y descripción.
- categoria: POS (caja, terminal, impresora de tickets), CCTV, RED (internet, cableado, switch), COMPUTO (PC, disco, formateo), ACCESO, ELECTRICO, OTRO.
- prioridad: URGENTE si no pueden vender u operar; ALTA si algo dejó de funcionar; BAJA si es preventivo o sin prisa; NORMAL en lo demás.
- resumen: una frase de máximo 140 caracteres para el técnico, en español, sin inventar datos.`;

@Injectable()
export class ServiciosService implements OnModuleInit {
  private readonly log = new Logger(ServiciosService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly claude?: ClaudeService,
    @Optional() private readonly boveda?: BovedaService,
    @Optional() private readonly domainEvents?: DomainEventBusService,
    @Optional() private readonly avisos?: NotificationHierarchyService,
    @Optional() private readonly reglasAprobacion?: ReglasAprobacionService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /**
   * Viáticos de Servicios por la misma puerta que los demás (auditoría 19-12): quien recibe se entera, el primer
   * paso de la cadena recibe el aviso y se pide la aprobación automática. Quien lo asigna nunca es a quien se avisa.
   * Un aviso caído no tumba lo creado.
   */
  private async avisarViaticos(user: Usuario, viaticos: Array<{ id: number; usuarioId: number; monto: number; motivo: string; asignado: boolean }>, companyId: number) {
    const quien = user.nombre?.trim() || 'Servicios';
    for (const v of viaticos) {
      try {
        if (v.asignado) await this.avisos?.notifyViaticAssignedToUser(v.usuarioId, v.id, quien, v.monto, v.motivo);
        const primero = await turnoDe(this.prisma, this.reglasAprobacion, {
          usuarioId: v.usuarioId,
          companyId,
          montoSolicitado: v.monto,
          fechaSolicitud: new Date(),
          ...(v.asignado ? { origen: 'ASIGNACION', asignadoPorId: Number(user.id), asignadoPor: { roleKey: (user as any).roleKey ?? null } } : {}),
        });
        await this.avisos?.notifyViaticRequested(v.usuarioId, v.id, v.asignado ? `asignado por ${quien}` : quien, v.monto, primero?.rol ?? 'coord_operaciones');
        this.domainEvents?.requestAutoApproval({
          entityType: 'VIATIC',
          entityId: v.id,
          userId: v.usuarioId,
          companyId,
          payload: { amount: v.monto, outOfPolicy: false, origen: v.asignado ? 'ASIGNACION' : 'SOLICITUD' },
        });
      } catch {
        // silencioso: el viático ya quedó pendiente
      }
    }
  }

  onModuleInit() {
    // Quien checa la salida de su jornada ya no está en ningún ticket.
    this.domainEvents?.subscribe<SalidaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKOUT, async (salida) => {
      await this.cerrarVisitasAbiertas({ userId: salida.userId, companyId: salida.companyId, at: new Date(salida.at) });
    });
  }

  /**
   * Punto 4.6: la salida de un ticket que se olvidó registrar se cierra con la salida de la jornada, a esa hora.
   * Sin esto la visita quedaba abierta: al otro día no dejaba entrar a ningún otro ticket y el tiempo en sitio
   * salía de días. El ticket que seguía «En sitio» vuelve a «Asignado»; la bitácora dice que se cerró sola.
   */
  async cerrarVisitasAbiertas(p: { userId: number; companyId: number; at: Date }): Promise<number> {
    const abiertas = await this.prisma.servicioVisita.findMany({
      where: { usuarioId: p.userId, companyId: p.companyId, salidaEn: null },
      select: { id: true, ticketId: true, nota: true, ticket: { select: { estado: true } } },
    });
    if (!abiertas.length) return 0;
    const detalle = NOTA_SALIDA_SOLA;
    const nombre = (await this.nombresDe([p.userId])).get(p.userId) ?? 'Nexara';
    for (const v of abiertas) {
      await this.prisma.$transaction([
        this.prisma.servicioVisita.update({ where: { id: v.id }, data: { salidaEn: p.at, nota: v.nota?.trim() ? v.nota : detalle } }),
        ...(v.ticket?.estado === 'EN_SITIO' ? [this.prisma.servicioTicket.update({ where: { id: v.ticketId }, data: { estado: 'ASIGNADO' } })] : []),
      ]);
      await this.evento(v.ticketId, 'SALIDA', { id: p.userId, nombre, tipo: 'INTERNO' }, detalle);
    }
    return abiertas.length;
  }

  // ── Acceso ──────────────────────────────────────────────────────────────────

  private empresa(companyId: number | null): number {
    if (!companyId) throw new BadRequestException('Empresa requerida');
    return companyId;
  }

  private exigirNivel(user: Usuario, ...permitidos: Array<'gestion' | 'tecnico'>) {
    const nivel = nivelServicio(user);
    if (nivel === 'ninguno' || !permitidos.includes(nivel)) {
      throw new ForbiddenException('No tienes acceso a esta parte de Servicios.');
    }
    return nivel;
  }

  private exigirAdminAccesos(user: Usuario) {
    if (!administraAccesos(user)) {
      throw new ForbiddenException('Solo Christian, Luis o David pueden hacer esto.');
    }
  }

  private async nombresDe(ids: Array<number | null | undefined>): Promise<Map<number, string>> {
    const unicos = [...new Set(ids.filter((x): x is number => typeof x === 'number'))];
    if (!unicos.length) return new Map();
    const filas = await this.prisma.user.findMany({ where: { id: { in: unicos } }, select: { id: true, nombre: true } });
    return new Map(filas.map((f) => [f.id, f.nombre]));
  }

  /** Nombre y foto de cada quien, para las pantallas del personal (el portal del cliente solo lleva el nombre). */
  private async personasDe(ids: Array<number | null | undefined>): Promise<Map<number, { id: number; nombre: string; avatarUrl: string | null }>> {
    const unicos = [...new Set(ids.filter((x): x is number => typeof x === 'number'))];
    if (!unicos.length) return new Map();
    const filas = await this.prisma.user.findMany({ where: { id: { in: unicos } }, select: { id: true, nombre: true, avatarUrl: true } });
    return new Map(filas.map((f) => [f.id, { id: f.id, nombre: f.nombre, avatarUrl: f.avatarUrl ?? null }]));
  }

  private async autorInterno(user: Usuario): Promise<Autor> {
    const nombres = await this.nombresDe([user.id]);
    return { id: user.id, nombre: nombres.get(user.id) ?? 'Nexara', tipo: 'INTERNO' };
  }

  // ── Panel: clientes con sus cifras ──────────────────────────────────────────

  async panel(user: Usuario, companyId: number | null) {
    const empresa = this.empresa(companyId);
    const nivel = this.exigirNivel(user, 'gestion', 'tecnico');
    const clientes = await this.prisma.servicioCliente.findMany({
      where: { companyId: empresa, archivadoEn: null },
      orderBy: { nombre: 'asc' },
      include: { _count: { select: { sucursales: true, tickets: true } } },
    });
    const abiertos = await this.prisma.servicioTicket.groupBy({
      by: ['clienteId'],
      where: { companyId: empresa, estado: { in: [...ESTADOS_ABIERTOS] } },
      _count: { _all: true },
    });
    const urgentes = await this.prisma.servicioTicket.groupBy({
      by: ['clienteId'],
      where: { companyId: empresa, estado: { in: [...ESTADOS_ABIERTOS] }, prioridad: 'URGENTE' },
      _count: { _all: true },
    });
    const abiertosDe = new Map(abiertos.map((a) => [a.clienteId, a._count._all]));
    const urgentesDe = new Map(urgentes.map((a) => [a.clienteId, a._count._all]));
    const nombres = await this.nombresDe(clientes.map((c) => c.encargadoId));
    const archivados = await this.prisma.servicioCliente.count({ where: { companyId: empresa, archivadoEn: { not: null } } });

    const misTickets = await this.ticketsDe(empresa, { atiendeId: user.id, estados: [...ESTADOS_ABIERTOS], conFoto: true });

    return {
      nivel,
      administraAccesos: administraAccesos(user),
      archivados,
      clientes:
        nivel === 'gestion'
          ? clientes.map((c) => ({
              id: c.id,
              nombre: c.nombre,
              prefijo: c.prefijo,
              encargado: c.encargadoId ? { id: c.encargadoId, nombre: nombres.get(c.encargadoId) ?? '' } : null,
              sucursales: c._count.sucursales,
              tickets: c._count.tickets,
              abiertos: abiertosDe.get(c.id) ?? 0,
              urgentes: urgentesDe.get(c.id) ?? 0,
              conAcceso: Boolean(c.portalCorreo && c.portalHash),
            }))
          : [],
      misTickets,
    };
  }

  /** Para selectores de otros módulos (cotizaciones, documentos, viáticos): solo lo activo. */
  async opciones(user: Usuario, companyId: number | null) {
    const empresa = this.empresa(companyId);
    if (nivelServicio(user) === 'ninguno' && !user?.id) throw new ForbiddenException();
    const [clientes, tickets] = await Promise.all([
      this.prisma.servicioCliente.findMany({
        where: { companyId: empresa, archivadoEn: null },
        orderBy: { nombre: 'asc' },
        select: { id: true, nombre: true, prefijo: true },
      }),
      this.prisma.servicioTicket.findMany({
        where: { companyId: empresa, estado: { in: [...ESTADOS_ABIERTOS, 'RESUELTO'] } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { id: true, folioTexto: true, titulo: true, clienteId: true },
      }),
    ]);
    return { clientes, tickets: tickets.map((t) => ({ id: t.id, folio: t.folioTexto, titulo: t.titulo, clienteId: t.clienteId })) };
  }

  async archivados(user: Usuario, companyId: number | null) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const filas = await this.prisma.servicioCliente.findMany({
      where: { companyId: empresa, archivadoEn: { not: null } },
      orderBy: { archivadoEn: 'desc' },
      include: { _count: { select: { tickets: true } } },
    });
    return filas.map((c) => ({ id: c.id, nombre: c.nombre, prefijo: c.prefijo, archivadoEn: c.archivadoEn, tickets: c._count.tickets }));
  }

  // ── Clientes ────────────────────────────────────────────────────────────────

  async crearCliente(user: Usuario, companyId: number | null, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const nombre = texto(body?.nombre, 160);
    if (!nombre) throw new BadRequestException('Escribe el nombre del cliente.');
    const prefijo = normalizarPrefijo(body?.prefijo, nombre);
    const repetido = await this.prisma.servicioCliente.findFirst({
      where: { companyId: empresa, OR: [{ prefijo }, { nombre: { equals: nombre, mode: 'insensitive' } }] },
      select: { nombre: true, prefijo: true },
    });
    if (repetido) {
      throw new ConflictException(
        repetido.prefijo === prefijo
          ? `El prefijo ${prefijo} ya es de ${repetido.nombre}. Usa otro.`
          : `${repetido.nombre} ya existe en Servicios.`,
      );
    }
    const encargadoId = decimal(body?.encargadoId) ?? user.id;
    const c = await this.prisma.servicioCliente.create({
      data: {
        companyId: empresa,
        nombre,
        prefijo,
        razonSocial: texto(body?.razonSocial, 220),
        rfc: texto(body?.rfc, 13)?.toUpperCase() ?? null,
        contactoNombre: texto(body?.contactoNombre, 160),
        contactoCorreo: texto(body?.contactoCorreo, 200)?.toLowerCase() ?? null,
        contactoTelefono: texto(body?.contactoTelefono, 40),
        encargadoId,
        creadoPorId: user.id,
      },
    });
    // Ya se puede elegir en una actividad de servicio. Si algo falla aquí, se completa la primera vez que se pida la lista.
    await completarClientesDeServicios(this.prisma, empresa);
    return { id: c.id, prefijo: c.prefijo };
  }

  async cliente(user: Usuario, companyId: number | null, id: number) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const c = await this.prisma.servicioCliente.findFirst({
      where: { id, companyId: empresa },
      include: { sucursales: { orderBy: [{ activa: 'desc' }, { nombre: 'asc' }] } },
    });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');

    const porSucursal = await this.prisma.servicioTicket.groupBy({
      by: ['sucursalId'],
      where: { clienteId: id, estado: { in: [...ESTADOS_ABIERTOS] } },
      _count: { _all: true },
    });
    const abiertosSuc = new Map(porSucursal.map((p) => [p.sucursalId, p._count._all]));
    const totalesSuc = await this.prisma.servicioTicket.groupBy({ by: ['sucursalId'], where: { clienteId: id }, _count: { _all: true } });
    const totalSuc = new Map(totalesSuc.map((p) => [p.sucursalId, p._count._all]));
    const porEstado = await this.prisma.servicioTicket.groupBy({ by: ['estado'], where: { clienteId: id }, _count: { _all: true } });
    const nombres = await this.nombresDe([c.encargadoId]);
    const viaticos = await this.prisma.viatico.aggregate({
      where: { servicioClienteId: id, deletedAt: null, estatus: { notIn: ['Rechazado', 'Cancelado'] } },
      _sum: { montoSolicitado: true, montoAprobado: true },
      _count: { _all: true },
    });

    return {
      id: c.id,
      nombre: c.nombre,
      prefijo: c.prefijo,
      razonSocial: c.razonSocial,
      rfc: c.rfc,
      contactoNombre: c.contactoNombre,
      contactoCorreo: c.contactoCorreo,
      contactoTelefono: c.contactoTelefono,
      encargado: c.encargadoId ? { id: c.encargadoId, nombre: nombres.get(c.encargadoId) ?? '' } : null,
      archivadoEn: c.archivadoEn,
      ultimoFolio: c.ultimoFolio,
      acceso: { correo: c.portalCorreo, activo: Boolean(c.portalCorreo && c.portalHash && c.portalActivo), ultimoAcceso: c.portalUltimoAcceso },
      administraAccesos: administraAccesos(user),
      tickets: Object.fromEntries(porEstado.map((p) => [p.estado, p._count._all])) as Partial<Record<EstadoTicket, number>>,
      viaticos: {
        cuantos: viaticos._count._all,
        solicitado: Number(viaticos._sum.montoSolicitado ?? 0),
        aprobado: Number(viaticos._sum.montoAprobado ?? 0),
      },
      sucursales: c.sucursales.map((s) => ({
        id: s.id,
        clave: s.clave,
        nombre: s.nombre,
        direccion: s.direccion,
        ciudad: s.ciudad,
        estado: s.estado,
        contactoNombre: s.contactoNombre,
        contactoTelefono: s.contactoTelefono,
        activa: s.activa,
        acceso: { correo: s.portalCorreo, activo: Boolean(s.portalCorreo && s.portalHash && s.portalActivo), ultimoAcceso: s.portalUltimoAcceso },
        abiertos: abiertosSuc.get(s.id) ?? 0,
        tickets: totalSuc.get(s.id) ?? 0,
      })),
    };
  }

  async editarCliente(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id, companyId: empresa } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    const data: Prisma.ServicioClienteUpdateInput = {};
    if (body?.nombre !== undefined) {
      const n = texto(body.nombre, 160);
      if (!n) throw new BadRequestException('El nombre no puede quedar vacío.');
      data.nombre = n;
    }
    for (const [campo, max] of [
      ['razonSocial', 220],
      ['contactoNombre', 160],
      ['contactoTelefono', 40],
    ] as const) {
      if (body?.[campo] !== undefined) (data as any)[campo] = texto(body[campo], max);
    }
    if (body?.rfc !== undefined) data.rfc = texto(body.rfc, 13)?.toUpperCase() ?? null;
    if (body?.contactoCorreo !== undefined) data.contactoCorreo = texto(body.contactoCorreo, 200)?.toLowerCase() ?? null;
    if (body?.encargadoId !== undefined) data.encargadoId = decimal(body.encargadoId);
    // El prefijo no cambia si ya hay tickets: el folio impreso en ellos dejaría de cuadrar.
    if (body?.prefijo !== undefined) {
      const p = normalizarPrefijo(body.prefijo, c.nombre);
      if (p !== c.prefijo) {
        if (c.ultimoFolio > 0) throw new BadRequestException('El prefijo ya está en tickets; no se puede cambiar.');
        const otro = await this.prisma.servicioCliente.findFirst({ where: { companyId: empresa, prefijo: p, id: { not: id } } });
        if (otro) throw new ConflictException(`El prefijo ${p} ya es de ${otro.nombre}.`);
        data.prefijo = p;
      }
    }
    await this.prisma.servicioCliente.update({ where: { id }, data });
    return { ok: true };
  }

  async archivarCliente(user: Usuario, companyId: number | null, id: number, archivar: boolean) {
    const empresa = this.empresa(companyId);
    this.exigirAdminAccesos(user);
    const c = await this.prisma.servicioCliente.findFirst({ where: { id, companyId: empresa } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    if (archivar) {
      const abiertos = await this.prisma.servicioTicket.count({ where: { clienteId: id, estado: { in: [...ESTADOS_ABIERTOS] } } });
      if (abiertos) throw new BadRequestException(`Tiene ${abiertos} ticket(s) abiertos: ciérralos o cancélalos antes de archivar.`);
    }
    await this.prisma.servicioCliente.update({
      where: { id },
      data: archivar
        ? { archivadoEn: new Date(), archivadoPorId: user.id, portalHash: null }
        : { archivadoEn: null, archivadoPorId: null },
    });
    if (archivar) {
      // Al archivar, ninguna sucursal puede seguir entrando.
      await this.prisma.servicioSucursal.updateMany({ where: { clienteId: id }, data: { portalHash: null } });
    }
    return { ok: true };
  }

  async borrarCliente(user: Usuario, companyId: number | null, id: number) {
    const empresa = this.empresa(companyId);
    this.exigirAdminAccesos(user);
    const c = await this.prisma.servicioCliente.findFirst({
      where: { id, companyId: empresa },
      include: { _count: { select: { tickets: true, estancias: true, viaticos: true } } },
    });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    if (c._count.tickets || c._count.estancias || c._count.viaticos) {
      throw new BadRequestException('Tiene tickets o viáticos: archívalo en lugar de borrarlo, así se conserva su historial.');
    }
    await this.prisma.servicioCliente.delete({ where: { id } });
    return { ok: true };
  }

  /** Credenciales del portal del cliente. Solo Christian, Luis y David. */
  async accesoCliente(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirAdminAccesos(user);
    const c = await this.prisma.servicioCliente.findFirst({ where: { id, companyId: empresa } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    if (c.archivadoEn) throw new BadRequestException('El cliente está archivado.');
    if (body?.quitar) {
      await this.prisma.servicioCliente.update({ where: { id }, data: { portalHash: null } });
      await this.boveda?.olvidarPortal(empresa, id, null);
      return { ok: true, activo: false };
    }
    const datos = await this.validarAcceso(empresa, body, { clienteId: id });
    await this.prisma.servicioCliente.update({ where: { id }, data: datos });
    await this.copiarACaja(user, empresa, id, null, datos.portalCorreo, body.contrasena);
    return { ok: true, activo: true, correo: datos.portalCorreo };
  }

  /** Nexara sigue viendo la contraseña vigente: copia cifrada en la caja fuerte del cliente (si falta la llave, no frena). */
  private async copiarACaja(user: Usuario, empresa: number, clienteId: number, sucursalId: number | null, correo: string, plano: string) {
    if (!this.boveda) return;
    const autor = await this.autorInterno(user);
    await this.boveda.guardarPortalSinFallar(empresa, clienteId, sucursalId, correo, String(plano), { tipo: 'NEXARA', id: user.id, nombre: autor.nombre });
  }

  private async validarAcceso(empresa: number, body: any, propio: { clienteId?: number; sucursalId?: number }) {
    const correo = String(body?.correo ?? '').trim().toLowerCase();
    if (!correoValido(correo)) throw new BadRequestException('Escribe un correo válido.');
    const error = contrasenaValida(body?.contrasena);
    if (error) throw new BadRequestException(error);
    // Un correo entra a un solo lugar: o a un cliente o a una sucursal.
    const [cli, suc] = await Promise.all([
      this.prisma.servicioCliente.findFirst({ where: { companyId: empresa, portalCorreo: correo, NOT: { id: propio.clienteId ?? -1 } } }),
      this.prisma.servicioSucursal.findFirst({ where: { companyId: empresa, portalCorreo: correo, NOT: { id: propio.sucursalId ?? -1 } } }),
    ]);
    if (cli || suc) throw new ConflictException('Ese correo ya entra a otro cliente o sucursal.');
    return { portalCorreo: correo, portalHash: await bcrypt.hash(String(body.contrasena), 10) };
  }

  // ── Sucursales ──────────────────────────────────────────────────────────────

  async crearSucursal(autor: Autor, companyId: number, clienteId: number, body: any) {
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    if (c.archivadoEn) throw new BadRequestException('El cliente está archivado.');
    const nombre = texto(body?.nombre, 160);
    if (!nombre) throw new BadRequestException('Escribe el nombre de la sucursal.');
    const clave = texto(body?.clave, 40);
    if (clave) {
      const otra = await this.prisma.servicioSucursal.findFirst({ where: { clienteId, clave } });
      if (otra) throw new ConflictException(`La clave ${clave} ya es de ${otra.nombre}.`);
    }
    const s = await this.prisma.servicioSucursal.create({
      data: {
        companyId,
        clienteId,
        clave,
        nombre,
        direccion: texto(body?.direccion, 260),
        ciudad: texto(body?.ciudad, 120),
        estado: texto(body?.estado, 80),
        latitud: decimal(body?.latitud),
        longitud: decimal(body?.longitud),
        contactoNombre: texto(body?.contactoNombre, 160),
        contactoTelefono: texto(body?.contactoTelefono, 40),
      },
    });
    this.log.log(`Sucursal ${s.id} de ${c.prefijo} dada de alta por ${autor.tipo} ${autor.nombre}`);
    return { id: s.id };
  }

  async crearSucursalInterna(user: Usuario, companyId: number | null, clienteId: number, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    return this.crearSucursal(await this.autorInterno(user), empresa, clienteId, body);
  }

  async editarSucursal(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const s = await this.prisma.servicioSucursal.findFirst({ where: { id, companyId: empresa } });
    if (!s) throw new NotFoundException('Sucursal no encontrada');
    const data: Prisma.ServicioSucursalUpdateInput = {};
    if (body?.nombre !== undefined) {
      const n = texto(body.nombre, 160);
      if (!n) throw new BadRequestException('El nombre no puede quedar vacío.');
      data.nombre = n;
    }
    for (const [campo, max] of [
      ['clave', 40],
      ['direccion', 260],
      ['ciudad', 120],
      ['estado', 80],
      ['contactoNombre', 160],
      ['contactoTelefono', 40],
    ] as const) {
      if (body?.[campo] !== undefined) (data as any)[campo] = texto(body[campo], max);
    }
    if (body?.activa !== undefined) {
      data.activa = Boolean(body.activa);
      if (!body.activa) data.portalHash = null;
    }
    if (typeof data.clave === 'string' && data.clave !== s.clave) {
      const otra = await this.prisma.servicioSucursal.findFirst({ where: { clienteId: s.clienteId, clave: data.clave, id: { not: id } } });
      if (otra) throw new ConflictException(`La clave ${data.clave} ya es de ${otra.nombre}.`);
    }
    await this.prisma.servicioSucursal.update({ where: { id }, data });
    return { ok: true };
  }

  async accesoSucursal(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirAdminAccesos(user);
    const s = await this.prisma.servicioSucursal.findFirst({ where: { id, companyId: empresa }, include: { cliente: true } });
    if (!s) throw new NotFoundException('Sucursal no encontrada');
    if (s.cliente.archivadoEn) throw new BadRequestException('El cliente está archivado.');
    if (body?.quitar) {
      await this.prisma.servicioSucursal.update({ where: { id }, data: { portalHash: null } });
      await this.boveda?.olvidarPortal(empresa, s.clienteId, id);
      return { ok: true, activo: false };
    }
    if (!s.activa) throw new BadRequestException('La sucursal está dada de baja.');
    const datos = await this.validarAcceso(empresa, body, { sucursalId: id });
    await this.prisma.servicioSucursal.update({ where: { id }, data: datos });
    await this.copiarACaja(user, empresa, s.clienteId, id, datos.portalCorreo, body.contrasena);
    return { ok: true, activo: true, correo: datos.portalCorreo };
  }

  // ── Tickets ─────────────────────────────────────────────────────────────────

  private async clasificar(titulo: string, descripcion: string | null): Promise<{ categoria: Categoria; prioridad: Prioridad; ia: boolean }> {
    const categoria = categoriaPorReglas(titulo, descripcion);
    const prioridad = prioridadPorReglas(titulo, descripcion);
    // La IA solo entra cuando las reglas no reconocen nada (barato: Haiku, esfuerzo bajo).
    if (categoria !== 'OTRO' || !this.claude?.disponible?.()) return { categoria, prioridad, ia: false };
    try {
      const { datos } = await this.claude.json<{ categoria: string; prioridad: string; resumen: string }>({
        sistema: [PROMPT_IA],
        usuario: `Título: ${titulo}\nDescripción: ${descripcion ?? '(sin descripción)'}`,
        esquema: ESQUEMA_IA,
        modelo: 'claude-haiku-5-5',
        esfuerzo: 'low',
        pensar: false,
        maxTokens: 300,
        timeoutMs: 10_000,
        proceso: 'servicio-ticket',
      } as any);
      const cat = (CATEGORIAS as readonly string[]).includes(datos?.categoria) ? (datos.categoria as Categoria) : categoria;
      const pri = (PRIORIDADES as readonly string[]).includes(datos?.prioridad) ? (datos.prioridad as Prioridad) : prioridad;
      return { categoria: cat, prioridad: pri, ia: cat !== categoria || pri !== prioridad };
    } catch {
      return { categoria, prioridad, ia: false };
    }
  }

  /** Alta de ticket: el folio sale del contador del cliente dentro de la misma transacción. */
  async crearTicket(
    autor: Autor,
    companyId: number,
    clienteId: number,
    body: any,
  ): Promise<{ id: number; folio: string }> {
    const titulo = texto(body?.titulo, 200);
    if (!titulo) throw new BadRequestException('Escribe qué pasa.');
    const descripcion = texto(body?.descripcion, 4000);
    const sucursalId = decimal(body?.sucursalId);
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    if (c.archivadoEn) throw new BadRequestException('El cliente está archivado.');
    if (sucursalId) {
      const s = await this.prisma.servicioSucursal.findFirst({ where: { id: sucursalId, clienteId } });
      if (!s) throw new BadRequestException('La sucursal no es de este cliente.');
      if (!s.activa) throw new BadRequestException('La sucursal está dada de baja.');
    }
    const auto = await this.clasificar(titulo, descripcion);
    const categoria = (CATEGORIAS as readonly string[]).includes(body?.categoria) ? (body.categoria as Categoria) : auto.categoria;
    const prioridad = (PRIORIDADES as readonly string[]).includes(body?.prioridad) ? (body.prioridad as Prioridad) : auto.prioridad;
    const atiendeId = autor.tipo === 'INTERNO' ? decimal(body?.atiendeId) : null;

    const t = await this.prisma.$transaction(async (tx) => {
      const { ultimoFolio, prefijo } = await tx.servicioCliente.update({
        where: { id: clienteId },
        data: { ultimoFolio: { increment: 1 } },
        select: { ultimoFolio: true, prefijo: true },
      });
      const ticket = await tx.servicioTicket.create({
        data: {
          companyId,
          clienteId,
          sucursalId: sucursalId ?? null,
          folio: ultimoFolio,
          folioTexto: folioTexto(prefijo, ultimoFolio),
          titulo,
          descripcion,
          categoria,
          prioridad,
          origen: autor.tipo,
          levantadoPorId: autor.id,
          levantadoPorNombre: autor.nombre,
          atiendeId,
          estado: atiendeId ? 'ASIGNADO' : 'ABIERTO',
          asignadoEn: atiendeId ? new Date() : null,
        },
      });
      await tx.servicioTicketEvento.create({
        data: {
          ticketId: ticket.id,
          tipo: 'LEVANTADO',
          detalle: auto.ia ? 'Clasificado con IA' : null,
          autorId: autor.id,
          autorNombre: autor.nombre,
        },
      });
      if (atiendeId) {
        const n = await this.nombresDe([atiendeId]);
        await tx.servicioTicketEvento.create({
          data: { ticketId: ticket.id, tipo: 'ASIGNADO', detalle: n.get(atiendeId) ?? null, autorId: autor.id, autorNombre: autor.nombre },
        });
      }
      return ticket;
    });
    return { id: t.id, folio: t.folioTexto };
  }

  async crearTicketInterno(user: Usuario, companyId: number | null, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const clienteId = decimal(body?.clienteId);
    if (!clienteId) throw new BadRequestException('Elige el cliente.');
    const creado = await this.crearTicket(await this.autorInterno(user), empresa, clienteId, body);
    const atiendeId = decimal(body?.atiendeId);
    if (atiendeId) await this.avisarAsignado(user, empresa, creado.id, atiendeId);
    return creado;
  }

  /** Lista para la gestión, para el técnico (solo los suyos) y para el portal (lo filtra quien llama). */
  async ticketsDe(
    companyId: number,
    f: { clienteId?: number; sucursalId?: number; atiendeId?: number; estados?: EstadoTicket[]; buscar?: string; limite?: number; conFoto?: boolean },
  ) {
    const where: Prisma.ServicioTicketWhereInput = { companyId };
    if (f.clienteId) where.clienteId = f.clienteId;
    if (f.sucursalId) where.sucursalId = f.sucursalId;
    if (f.atiendeId) where.atiendeId = f.atiendeId;
    if (f.estados?.length) where.estado = { in: f.estados };
    if (f.buscar) {
      where.OR = [
        { folioTexto: { contains: f.buscar, mode: 'insensitive' } },
        { titulo: { contains: f.buscar, mode: 'insensitive' } },
        { sucursal: { nombre: { contains: f.buscar, mode: 'insensitive' } } },
      ];
    }
    const filas = await this.prisma.servicioTicket.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      take: Math.min(Math.max(f.limite ?? 100, 1), 300),
      include: {
        cliente: { select: { id: true, nombre: true } },
        sucursal: { select: { id: true, nombre: true, clave: true, ciudad: true } },
        _count: { select: { evidencias: true } },
      },
    });
    const personas = await this.personasDe(filas.map((t) => t.atiendeId));
    const ahora = new Date();
    return filas.map((t) => ({
      id: t.id,
      folio: t.folioTexto,
      titulo: t.titulo,
      categoria: t.categoria,
      prioridad: t.prioridad,
      estado: t.estado,
      origen: t.origen,
      cliente: t.cliente,
      sucursal: t.sucursal,
      atiende: t.atiendeId
        ? {
            id: t.atiendeId,
            nombre: personas.get(t.atiendeId)?.nombre ?? '',
            ...(f.conFoto ? { avatarUrl: personas.get(t.atiendeId)?.avatarUrl ?? null } : {}),
          }
        : null,
      fotos: t._count.evidencias,
      creado: t.createdAt,
      resueltoEn: t.resueltoEn,
      // Tiempo límite por prioridad (19-12): la lista y el portal enseñan cuándo vence y si ya va tarde.
      limite: limiteDeTicket(t),
      vencido: ticketVencido(t, ahora),
      venceHoy: ticketVenceHoy(t, ahora),
    }));
  }

  /** Las cifras de arriba en «Servicios y tickets»; el técnico ve las suyas. */
  async resumenTickets(user: Usuario, companyId: number | null) {
    const empresa = this.empresa(companyId);
    const nivel = this.exigirNivel(user, 'gestion', 'tecnico');
    const ahora = new Date();
    const mios = nivel === 'tecnico' ? { atiendeId: user.id } : {};
    const [abiertos, resueltos, porCerrar] = await Promise.all([
      this.prisma.servicioTicket.findMany({
        where: { companyId: empresa, ...mios, estado: { in: [...ESTADOS_ABIERTOS] } },
        select: { estado: true, prioridad: true, createdAt: true },
      }),
      this.prisma.servicioTicket.findMany({
        where: {
          companyId: empresa,
          ...mios,
          estado: { in: ['RESUELTO', 'CERRADO'] },
          resueltoEn: { gte: new Date(ahora.getTime() - DIAS_CIERRE_MEDIO * 86_400_000) },
        },
        select: { createdAt: true, resueltoEn: true },
      }),
      this.prisma.servicioTicket.count({ where: { companyId: empresa, ...mios, estado: 'RESUELTO' } }),
    ]);
    return {
      abiertos: abiertos.length,
      vencenHoy: abiertos.filter((t) => ticketVenceHoy(t, ahora)).length,
      vencidos: abiertos.filter((t) => ticketVencido(t, ahora)).length,
      sinAsignar: abiertos.filter((t) => t.estado === 'ABIERTO').length,
      enSitio: abiertos.filter((t) => t.estado === 'EN_SITIO').length,
      porCerrar,
      cierreMedioMin: cierreMedioMin(resueltos),
      resueltos: resueltos.length,
      diasCierreMedio: DIAS_CIERRE_MEDIO,
    };
  }

  async listarTickets(user: Usuario, companyId: number | null, q: any) {
    const empresa = this.empresa(companyId);
    const nivel = this.exigirNivel(user, 'gestion', 'tecnico');
    const vista = String(q?.vista ?? 'abiertos');
    const estados: EstadoTicket[] | undefined =
      vista === 'abiertos'
        ? [...ESTADOS_ABIERTOS]
        : vista === 'resueltos'
          ? ['RESUELTO']
          : vista === 'cerrados'
            ? ['CERRADO', 'CANCELADO']
            : vista === 'terminados'
              ? // Lo que ya no se atiende: lo resuelto espera su visto bueno.
                ['RESUELTO', 'CERRADO', 'CANCELADO']
              : undefined;
    return this.ticketsDe(empresa, {
      clienteId: decimal(q?.clienteId) ?? undefined,
      sucursalId: decimal(q?.sucursalId) ?? undefined,
      atiendeId: nivel === 'tecnico' || q?.mios === '1' ? user.id : undefined,
      estados,
      buscar: texto(q?.buscar, 80) ?? undefined,
      limite: 300,
      conFoto: true,
    });
  }

  private async ticketVisible(user: Usuario, empresa: number, id: number) {
    const nivel = this.exigirNivel(user, 'gestion', 'tecnico');
    const t = await this.prisma.servicioTicket.findFirst({ where: { id, companyId: empresa } });
    if (!t) throw new NotFoundException('Ticket no encontrado');
    if (nivel === 'tecnico' && t.atiendeId !== user.id) throw new ForbiddenException('Este ticket no está asignado a ti.');
    return { t, nivel };
  }

  async detalleTicket(id: number, companyId: number, opciones: { paraPortal?: boolean } = {}) {
    const t = await this.prisma.servicioTicket.findFirst({
      where: { id, companyId },
      include: {
        cliente: { select: { id: true, nombre: true, prefijo: true } },
        sucursal: true,
        visitas: { orderBy: { entradaEn: 'asc' } },
        evidencias: { orderBy: { createdAt: 'asc' } },
        eventos: { orderBy: { createdAt: 'asc' } },
        viaticos: { where: { deletedAt: null }, select: { id: true, montoSolicitado: true, estatus: true, categoria: true, usuarioId: true } },
      },
    });
    if (!t) throw new NotFoundException('Ticket no encontrado');
    const personas = await this.personasDe([t.atiendeId, ...t.visitas.map((v) => v.usuarioId), ...t.viaticos.map((v) => v.usuarioId)]);
    const nombreDe = (id: number) => personas.get(id)?.nombre ?? '';
    const minutos = t.visitas.reduce((s, v) => s + minutosEntre(v.entradaEn, v.salidaEn), 0);
    return {
      id: t.id,
      folio: t.folioTexto,
      titulo: t.titulo,
      descripcion: t.descripcion,
      categoria: t.categoria,
      prioridad: t.prioridad,
      estado: t.estado,
      origen: t.origen,
      levantadoPor: t.levantadoPorNombre,
      creado: t.createdAt,
      asignadoEn: t.asignadoEn,
      resueltoEn: t.resueltoEn,
      cerradoEn: t.cerradoEn,
      resolucion: t.resolucion,
      calificacion: t.calificacion,
      comentarioCliente: t.comentarioCliente,
      canceladoMotivo: t.canceladoMotivo,
      cliente: t.cliente,
      sucursal: t.sucursal
        ? { id: t.sucursal.id, nombre: t.sucursal.nombre, clave: t.sucursal.clave, direccion: t.sucursal.direccion, ciudad: t.sucursal.ciudad }
        : null,
      atiende: t.atiendeId
        ? { id: t.atiendeId, nombre: nombreDe(t.atiendeId), ...(opciones.paraPortal ? {} : { avatarUrl: personas.get(t.atiendeId)?.avatarUrl ?? null }) }
        : null,
      limite: limiteDeTicket(t),
      vencido: ticketVencido(t),
      minutosEnSitio: minutos,
      visitas: t.visitas.map((v) => ({
        id: v.id,
        persona: nombreDe(v.usuarioId),
        usuarioId: opciones.paraPortal ? undefined : v.usuarioId,
        entrada: v.entradaEn,
        salida: v.salidaEn,
        minutos: minutosEntre(v.entradaEn, v.salidaEn),
        nota: v.nota,
        ...(opciones.paraPortal
          ? {}
          : {
              avatarUrl: personas.get(v.usuarioId)?.avatarUrl ?? null,
              gpsEntrada: ubicacionDeVisita(v.entradaLat, v.entradaLng, t.sucursal),
              gpsSalida: ubicacionDeVisita(v.salidaLat, v.salidaLng, t.sucursal),
              salidaSola: Boolean(v.salidaEn) && t.eventos.some((e) => e.tipo === 'SALIDA' && e.detalle === NOTA_SALIDA_SOLA && e.autorId === v.usuarioId && mismaSalida(e.createdAt, v.salidaEn!)),
            }),
      })),
      evidencias: t.evidencias.map((e) => ({ id: e.id, momento: e.momento, url: e.url, nota: e.nota, creado: e.createdAt, visitaId: e.visitaId })),
      eventos: t.eventos.map((e) => ({ tipo: e.tipo, detalle: e.detalle, autor: e.autorNombre, fecha: e.createdAt })),
      viaticos: opciones.paraPortal
        ? []
        : t.viaticos.map((v) => ({
            id: v.id,
            monto: Number(v.montoSolicitado),
            estatus: v.estatus,
            categoria: v.categoria,
            persona: nombreDe(v.usuarioId),
          })),
    };
  }

  async ticket(user: Usuario, companyId: number | null, id: number) {
    const empresa = this.empresa(companyId);
    const { nivel } = await this.ticketVisible(user, empresa, id);
    const detalle = await this.detalleTicket(id, empresa);
    const abierta = await this.prisma.servicioVisita.findFirst({ where: { ticketId: id, usuarioId: user.id, salidaEn: null } });
    return {
      ...detalle,
      puedeGestionar: nivel === 'gestion',
      puedeCerrar: nivel === 'gestion' && this.puedeDarVistoBueno(user, detalle.atiende?.id ?? null),
      miVisitaAbierta: abierta?.id ?? null,
    };
  }

  /** Quien atendió el ticket lo deja «Resuelto»; cerrarlo es el visto bueno de otra persona (auditoría 19-12). */
  private puedeDarVistoBueno(user: Usuario, atiendeId: number | null): boolean {
    return atiendeId !== user.id || ['ceo', 'super_admin'].includes(String(user.roleKey ?? ''));
  }

  private async evento(ticketId: number, tipo: string, autor: Autor, detalle?: string | null) {
    await this.prisma.servicioTicketEvento.create({
      data: { ticketId, tipo, detalle: detalle ?? null, autorId: autor.id, autorNombre: autor.nombre },
    });
  }

  private exigirAccion(estado: EstadoTicket, accion: AccionTicket) {
    if (!accionPermitida(estado, accion)) {
      throw new BadRequestException(`No se puede ${accion} un ticket ${estado.toLowerCase().replace('_', ' ')}.`);
    }
  }

  async asignar(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const t = await this.prisma.servicioTicket.findFirst({ where: { id, companyId: empresa } });
    if (!t) throw new NotFoundException('Ticket no encontrado');
    this.exigirAccion(t.estado as EstadoTicket, 'asignar');
    const atiendeId = decimal(body?.atiendeId);
    if (!atiendeId) throw new BadRequestException('Elige quién lo atiende.');
    const persona = await this.prisma.user.findFirst({ where: { id: atiendeId, isActive: true }, select: { id: true, nombre: true } });
    if (!persona) throw new BadRequestException('Esa persona no está activa.');
    await this.prisma.servicioTicket.update({
      where: { id },
      data: { atiendeId, estado: t.estado === 'ABIERTO' ? 'ASIGNADO' : t.estado, asignadoEn: new Date() },
    });
    await this.evento(id, t.atiendeId ? 'REASIGNADO' : 'ASIGNADO', await this.autorInterno(user), persona.nombre);
    if (atiendeId !== t.atiendeId) await this.avisarAsignado(user, empresa, id, atiendeId);
    return { ok: true };
  }

  /** A quien le toca el ticket le llega el aviso con su folio; si el aviso falla, la asignación ya quedó. */
  private async avisarAsignado(user: Usuario, companyId: number, ticketId: number, atiendeId: number) {
    const t = await this.prisma.servicioTicket.findFirst({
      where: { id: ticketId, companyId },
      select: { folioTexto: true, titulo: true, cliente: { select: { nombre: true } }, sucursal: { select: { nombre: true } } },
    });
    if (!t) return;
    await this.notifications
      ?.createNotification({
        userId: atiendeId,
        triggerUserId: user.id,
        type: 'SERVICIO_ASIGNADO',
        category: 'servicios',
        title: `Te toca el ticket ${t.folioTexto}`,
        message: `${t.titulo} · ${[t.cliente?.nombre, t.sucursal?.nombre].filter(Boolean).join(' · ')}`,
        relatedEntityId: ticketId,
        entityType: 'ServicioTicket',
        relatedUrl: `/erp/servicios/tickets/${ticketId}`,
        companyId,
      })
      .catch(() => this.log.warn(`No se pudo avisar del ticket ${ticketId}`));
  }

  async entrada(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    const { t } = await this.ticketVisible(user, empresa, id);
    if (t.atiendeId !== user.id) throw new ForbiddenException('Solo quien atiende el ticket registra su entrada.');
    this.exigirAccion(t.estado as EstadoTicket, 'entrada');
    const otra = await this.prisma.servicioVisita.findFirst({
      where: { usuarioId: user.id, salidaEn: null },
      include: { ticket: { select: { folioTexto: true } } },
    });
    if (otra) throw new ConflictException(`Primero registra tu salida de ${otra.ticket.folioTexto}.`);
    await this.prisma.$transaction([
      this.prisma.servicioVisita.create({
        data: { companyId: empresa, ticketId: id, usuarioId: user.id, entradaLat: decimal(body?.lat), entradaLng: decimal(body?.lng) },
      }),
      this.prisma.servicioTicket.update({ where: { id }, data: { estado: 'EN_SITIO' } }),
    ]);
    await this.evento(id, 'ENTRADA', await this.autorInterno(user));
    return { ok: true };
  }

  async salida(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    const { t } = await this.ticketVisible(user, empresa, id);
    const visita = await this.prisma.servicioVisita.findFirst({ where: { ticketId: id, usuarioId: user.id, salidaEn: null } });
    if (!visita) throw new BadRequestException('No tienes una entrada abierta en este ticket.');
    // Resuelto, cerrado o cancelado mientras seguía en sitio: su salida se registra, pero el ticket no retrocede.
    const abierto = accionPermitida(t.estado as EstadoTicket, 'resolver');
    const resolver = Boolean(body?.resuelto) && abierto;
    const nota = texto(body?.nota, 600);
    if (resolver) {
      const fotos = await this.contarFotos(id);
      const falta = faltaParaResolver(fotos);
      if (falta) throw new BadRequestException(falta);
      if (!nota) throw new BadRequestException('Escribe qué se hizo para dejarlo resuelto.');
    }
    await this.prisma.$transaction([
      this.prisma.servicioVisita.update({
        where: { id: visita.id },
        data: { salidaEn: new Date(), salidaLat: decimal(body?.lat), salidaLng: decimal(body?.lng), nota },
      }),
      this.prisma.servicioTicket.update({
        where: { id },
        data: resolver
          ? { estado: 'RESUELTO', resueltoEn: new Date(), resolucion: nota }
          : { estado: t.estado === 'EN_SITIO' ? 'ASIGNADO' : t.estado },
      }),
    ]);
    const autor = await this.autorInterno(user);
    await this.evento(id, 'SALIDA', autor, nota);
    if (resolver) await this.evento(id, 'RESUELTO', autor, nota);
    return { ok: true };
  }

  private async contarFotos(ticketId: number) {
    const g = await this.prisma.servicioEvidencia.groupBy({ by: ['momento'], where: { ticketId }, _count: { _all: true } });
    const de = new Map(g.map((x) => [x.momento, x._count._all]));
    return { antes: de.get('ANTES') ?? 0, despues: de.get('DESPUES') ?? 0 };
  }

  async subirEvidencia(user: Usuario, companyId: number | null, id: number, body: any, url: string) {
    const empresa = this.empresa(companyId);
    const { t } = await this.ticketVisible(user, empresa, id);
    if (['CERRADO', 'CANCELADO'].includes(t.estado)) throw new BadRequestException('El ticket ya está cerrado.');
    const momento = body?.momento === 'DESPUES' ? 'DESPUES' : body?.momento === 'ANTES' ? 'ANTES' : null;
    if (!momento) throw new BadRequestException('Indica si la foto es de antes o de después.');
    const visita = await this.prisma.servicioVisita.findFirst({ where: { ticketId: id, usuarioId: user.id, salidaEn: null } });
    const e = await this.prisma.servicioEvidencia.create({
      data: { companyId: empresa, ticketId: id, visitaId: visita?.id ?? null, momento, url, nota: texto(body?.nota, 400), subidoPorId: user.id },
    });
    await this.evento(id, momento === 'ANTES' ? 'FOTO_ANTES' : 'FOTO_DESPUES', await this.autorInterno(user));
    return { id: e.id, url };
  }

  async resolver(user: Usuario, companyId: number | null, id: number, body: any) {
    const empresa = this.empresa(companyId);
    const { t } = await this.ticketVisible(user, empresa, id);
    this.exigirAccion(t.estado as EstadoTicket, 'resolver');
    const nota = texto(body?.nota, 2000);
    if (!nota) throw new BadRequestException('Escribe qué se hizo.');
    const falta = faltaParaResolver(await this.contarFotos(id));
    if (falta) throw new BadRequestException(falta);
    await this.prisma.servicioVisita.updateMany({ where: { ticketId: id, salidaEn: null }, data: { salidaEn: new Date() } });
    // El cliente lee la nota ya en limpio; la original queda en el historial (evento).
    const resolucion = await this.pasarEnLimpio(empresa, String(t.titulo ?? ''), nota);
    await this.prisma.servicioTicket.update({ where: { id }, data: { estado: 'RESUELTO', resueltoEn: new Date(), resolucion } });
    await this.evento(id, 'RESUELTO', await this.autorInterno(user), nota);
    return { ok: true };
  }

  /** Haiku, esfuerzo bajo, 10 s sin reintentos. Cualquier falla deja la nota original. */
  private async pasarEnLimpio(companyId: number, titulo: string, nota: string): Promise<string> {
    if (!this.claude?.disponible?.()) return nota;
    try {
      const { datos } = await this.claude.json<{ texto?: string }>({
        ...peticionResolucion({ titulo, nota }),
        proceso: 'servicio-resolucion',
        companyId,
        registro: { dicho: nota, entrada: { titulo } },
      });
      return resolucionParaCliente(nota, datos);
    } catch {
      return nota;
    }
  }

  async cambiarEstado(user: Usuario, companyId: number | null, id: number, accion: 'cerrar' | 'reabrir' | 'cancelar', body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const t = await this.prisma.servicioTicket.findFirst({ where: { id, companyId: empresa } });
    if (!t) throw new NotFoundException('Ticket no encontrado');
    this.exigirAccion(t.estado as EstadoTicket, accion);
    if (accion === 'cerrar' && !this.puedeDarVistoBueno(user, t.atiendeId)) {
      throw new ForbiddenException('Tú atendiste este ticket: lo cierra otra persona de gestión.');
    }
    const motivo = texto(body?.motivo, 400);
    if ((accion === 'cancelar' || accion === 'reabrir') && !motivo) throw new BadRequestException('Escribe el motivo.');
    const data: Prisma.ServicioTicketUpdateInput =
      accion === 'cerrar'
        ? { estado: 'CERRADO', cerradoEn: new Date() }
        : accion === 'cancelar'
          ? { estado: 'CANCELADO', canceladoMotivo: motivo, cerradoEn: new Date() }
          : { estado: t.atiendeId ? 'ASIGNADO' : 'ABIERTO', resueltoEn: null, cerradoEn: null };
    await this.prisma.servicioTicket.update({ where: { id }, data });
    await this.evento(id, accion.toUpperCase(), await this.autorInterno(user), motivo);
    return { ok: true };
  }

  /**
   * Deshacer una visita o un cierre capturados por error (24-12-2026). Quién puede y hasta cuándo lo decide
   * `correcciones/modulos/ticket.ts`; aquí se revisa que todavía tenga sentido y queda en el historial del ticket y en
   * `audit_logs`.
   */
  async deshacer(
    user: Usuario,
    companyId: number | null,
    id: number,
    que: 'entrada' | 'salida' | 'resuelto' | 'cierre',
    p: { motivo: string; tecnicoId?: number | null },
  ) {
    const empresa = this.empresa(companyId);
    const t = await this.prisma.servicioTicket.findFirst({ where: { id, companyId: empresa } });
    if (!t) throw new NotFoundException('Ticket no encontrado');
    const tecnicoId = p.tecnicoId ?? t.atiendeId;
    const visita =
      que === 'entrada' || que === 'salida'
        ? await this.prisma.servicioVisita.findFirst({
            where: { ticketId: id, ...(tecnicoId ? { usuarioId: tecnicoId } : {}), salidaEn: que === 'entrada' ? null : { not: null } },
            orderBy: { entradaEn: 'desc' },
          })
        : null;
    if ((que === 'entrada' || que === 'salida') && !visita) throw new BadRequestException('Esa visita ya cambió: actualiza la pantalla');
    if (que === 'salida' && !['ASIGNADO', 'EN_SITIO'].includes(t.estado)) throw new BadRequestException('El ticket ya no está abierto');
    if (que === 'resuelto' && t.estado !== 'RESUELTO') throw new BadRequestException('El ticket ya no está resuelto');
    if (que === 'cierre' && !['CERRADO', 'CANCELADO'].includes(t.estado)) throw new BadRequestException('El ticket ya está abierto');
    if (que === 'salida') {
      const otra = await this.prisma.servicioVisita.findFirst({
        where: { usuarioId: visita!.usuarioId, salidaEn: null },
        include: { ticket: { select: { folioTexto: true } } },
      });
      if (otra) throw new ConflictException(`Ya está en otra visita: ${otra.ticket.folioTexto}.`);
    }
    await this.prisma.$transaction(async (tx) => {
      if (que === 'entrada') {
        // Lo que ya subió en esa visita se queda en el ticket, sin visita.
        await tx.servicioEvidencia.updateMany({ where: { visitaId: visita!.id }, data: { visitaId: null } });
        await tx.servicioVisita.delete({ where: { id: visita!.id } });
        const quedan = await tx.servicioVisita.count({ where: { ticketId: id, salidaEn: null } });
        if (!quedan && t.estado === 'EN_SITIO') await tx.servicioTicket.update({ where: { id }, data: { estado: 'ASIGNADO' } });
      } else if (que === 'salida') {
        await tx.servicioVisita.update({ where: { id: visita!.id }, data: { salidaEn: null, salidaLat: null, salidaLng: null, nota: null } });
        await tx.servicioTicket.update({ where: { id }, data: { estado: 'EN_SITIO' } });
      } else {
        const r = await tx.servicioTicket.updateMany({
          where: { id, estado: t.estado },
          data: { estado: t.atiendeId ? 'ASIGNADO' : 'ABIERTO', resueltoEn: null, cerradoEn: null, canceladoMotivo: null },
        });
        if (!r.count) throw new BadRequestException('El ticket acaba de cambiar: actualiza la pantalla');
      }
      await tx.auditLog.create({
        data: {
          entityType: 'servicio_ticket',
          entityId: id,
          action: `${que}_deshecho`,
          previousData: JSON.parse(JSON.stringify({ ticket: t, visita })),
          changes: { motivo: p.motivo, que },
          userId: user.id,
          companyId: empresa,
          source: 'correccion',
        },
      });
    });
    const autor = await this.autorInterno(user);
    // El historial también lo lee el cliente en su portal: la visita se dice sin el motivo interno (ese queda en auditoría).
    if (que === 'entrada') await this.evento(id, 'CORRECCION', autor, 'Se quitó una entrada registrada por error');
    else if (que === 'salida') await this.evento(id, 'CORRECCION', autor, 'Se quitó una salida registrada por error');
    else await this.evento(id, 'REABRIR', autor, p.motivo);
  }

  // ── Viáticos de servicio (mismo flujo que viáticos: los aprueba Liz) ─────────

  async personas(user: Usuario, companyId: number | null) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion', 'tecnico');
    // La empresa de una persona vive en `companyMemberships`. La consulta pedía campos que `User` no tiene: fallaba
    // siempre y la lista para asignar un ticket salía vacía (24-12).
    const filas = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId: empresa } } },
      select: { id: true, nombre: true, roleKey: true, role: { select: { orgRoleKey: true } } },
      orderBy: { nombre: 'asc' },
    });
    return filas
      .filter((f) => !/revisor|app store|google play/i.test(f.nombre))
      .map((f) => ({
        id: f.id,
        nombre: f.nombre,
        rol: f.role?.orgRoleKey ?? null,
        // Quien no entra a Servicios no podría abrir el ticket que le asignen.
        atiende: nivelServicio({ id: f.id, roleKey: f.roleKey, orgRoleKey: f.role?.orgRoleKey }) !== 'ninguno',
      }));
  }

  async viaticosCliente(user: Usuario, companyId: number | null, clienteId: number) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId: empresa } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    const [viaticos, estancias] = await Promise.all([
      this.prisma.viatico.findMany({
        where: { servicioClienteId: clienteId, deletedAt: null },
        orderBy: { fechaSolicitud: 'desc' },
        take: 100,
        select: {
          id: true,
          usuarioId: true,
          origen: true,
          categoria: true,
          montoSolicitado: true,
          montoAprobado: true,
          montoComprobado: true,
          estatus: true,
          motivo: true,
          fechaSolicitud: true,
          servicioTicket: { select: { id: true, folioTexto: true } },
          servicioEstanciaId: true,
        },
      }),
      this.prisma.servicioEstancia.findMany({ where: { clienteId }, orderBy: { desde: 'desc' } }),
    ]);
    const nombres = await this.nombresDe([...viaticos.map((v) => v.usuarioId), ...estancias.flatMap((e) => e.personasIds)]);
    return {
      viaticos: viaticos.map((v) => ({
        id: v.id,
        persona: nombres.get(v.usuarioId) ?? '',
        origen: v.origen,
        categoria: v.categoria,
        monto: Number(v.montoSolicitado),
        aprobado: v.montoAprobado == null ? null : Number(v.montoAprobado),
        comprobado: v.montoComprobado == null ? null : Number(v.montoComprobado),
        estatus: v.estatus,
        motivo: v.motivo,
        fecha: v.fechaSolicitud,
        ticket: v.servicioTicket ? { id: v.servicioTicket.id, folio: v.servicioTicket.folioTexto } : null,
        estanciaId: v.servicioEstanciaId,
      })),
      estancias: estancias.map((e) => ({
        id: e.id,
        nombre: e.nombre,
        ciudad: e.ciudad,
        desde: e.desde,
        hasta: e.hasta,
        periodicidad: e.periodicidad,
        montoPorPeriodo: Number(e.montoPorPeriodo),
        personas: e.personasIds.map((pid) => ({ id: pid, nombre: nombres.get(pid) ?? '' })),
        porPersona: montoPorPersona(e.desde, e.hasta, e.periodicidad as 'DIARIO' | 'SEMANAL', Number(e.montoPorPeriodo)),
      })),
    };
  }

  /** Pedir (para uno mismo) o asignar (gestión) un viático de un cliente o de un ticket. */
  /** La actividad a la que se carga un viático (Adam, 28-12-2026): tiene que existir y ser de la empresa. */
  private async actividadDelGasto(valor: unknown, companyId: number): Promise<number | null> {
    const id = decimal(valor);
    if (!id) return null;
    const a = await this.prisma.activity.findFirst({ where: { id, companyId, deletedAt: null }, select: { id: true } });
    if (!a) throw new BadRequestException('Esa actividad ya no existe: elige otra.');
    return a.id;
  }

  async crearViatico(user: Usuario, companyId: number | null, body: any) {
    const empresa = this.empresa(companyId);
    const nivel = this.exigirNivel(user, 'gestion', 'tecnico');
    const clienteId = decimal(body?.clienteId);
    const ticketId = decimal(body?.ticketId);
    const monto = decimal(body?.monto);
    if (!monto || monto <= 0) throw new BadRequestException('Escribe el monto.');
    if (monto > 100_000) throw new BadRequestException('El monto es demasiado alto para un viático.');
    let cliente = clienteId;
    if (ticketId) {
      const { t } = await this.ticketVisible(user, empresa, ticketId);
      cliente = t.clienteId;
    }
    if (!cliente) throw new BadRequestException('Elige el cliente o el ticket.');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: cliente, companyId: empresa, archivadoEn: null } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    const paraOtro = decimal(body?.usuarioId);
    if (paraOtro && paraOtro !== user.id && nivel !== 'gestion') throw new ForbiddenException('Solo puedes pedir viáticos para ti.');
    const usuarioId = paraOtro ?? user.id;
    const categoria = String(body?.categoria ?? 'OTROS').toUpperCase();
    const actividadId = await this.actividadDelGasto(body?.actividadId, empresa);
    const v = await this.prisma.viatico.create({
      data: {
        usuarioId,
        companyId: empresa,
        origen: usuarioId === user.id ? 'SOLICITUD' : 'ASIGNACION',
        asignadoPorId: usuarioId === user.id ? null : user.id,
        categoria: ['COMBUSTIBLE', 'CASETA', 'HOSPEDAJE', 'ALIMENTACION', 'TRANSPORTE', 'OTROS'].includes(categoria) ? categoria : 'OTROS',
        montoSolicitado: monto,
        motivo: (texto(body?.motivo, 200) ?? `Servicio ${c.nombre}`).slice(0, 255),
        estatus: 'Pendiente',
        servicioClienteId: c.id,
        servicioTicketId: ticketId ?? null,
        actividadId,
      },
    });
    await this.avisarViaticos(user, [{ id: v.id, usuarioId, monto, motivo: v.motivo ?? '', asignado: usuarioId !== user.id }], empresa);
    return { id: v.id };
  }

  /** Estancia foránea: genera un viático por persona por todo el periodo, pendiente de Liz. */
  async crearEstancia(user: Usuario, companyId: number | null, clienteId: number, body: any) {
    const empresa = this.empresa(companyId);
    this.exigirNivel(user, 'gestion');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId: empresa, archivadoEn: null } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    const nombre = texto(body?.nombre, 160) ?? `Estancia ${c.nombre}`;
    const desde = new Date(String(body?.desde ?? ''));
    const hasta = new Date(String(body?.hasta ?? ''));
    if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) throw new BadRequestException('Indica las fechas de la estancia.');
    if (hasta < desde) throw new BadRequestException('La fecha final va después de la inicial.');
    const periodicidad = body?.periodicidad === 'SEMANAL' ? 'SEMANAL' : 'DIARIO';
    const montoPorPeriodo = decimal(body?.montoPorPeriodo);
    if (!montoPorPeriodo || montoPorPeriodo <= 0) throw new BadRequestException(`Escribe el monto por ${periodicidad === 'SEMANAL' ? 'semana' : 'día'}.`);
    const personas = [...new Set((Array.isArray(body?.personas) ? body.personas : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] as number[];
    if (!personas.length) throw new BadRequestException('Elige quién va.');
    const porPersona = montoPorPersona(desde, hasta, periodicidad, montoPorPeriodo);
    if (porPersona > 200_000) throw new BadRequestException('El monto por persona es demasiado alto; revisa las fechas.');
    const actividadId = await this.actividadDelGasto(body?.actividadId, empresa);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    const creados: Array<{ id: number; usuarioId: number; monto: number; motivo: string; asignado: boolean }> = [];
    const estancia = await this.prisma.$transaction(async (tx) => {
      const e = await tx.servicioEstancia.create({
        data: {
          companyId: empresa,
          clienteId,
          nombre,
          ciudad: texto(body?.ciudad, 120),
          desde,
          hasta,
          periodicidad,
          montoPorPeriodo,
          personasIds: personas,
          creadoPorId: user.id,
        },
      });
      for (const usuarioId of personas) {
        const v = await tx.viatico.create({
          data: {
            usuarioId,
            companyId: empresa,
            origen: 'ASIGNACION',
            asignadoPorId: user.id,
            categoria: 'ALIMENTACION',
            montoSolicitado: porPersona,
            motivo: `${nombre} (${fmt(desde)} a ${fmt(hasta)})`.slice(0, 255),
            estatus: 'Pendiente',
            servicioClienteId: clienteId,
            servicioEstanciaId: e.id,
            actividadId,
          },
        });
        creados.push({ id: v.id, usuarioId, monto: porPersona, motivo: v.motivo ?? '', asignado: usuarioId !== user.id });
      }
      return e;
    });
    await this.avisarViaticos(user, creados, empresa);
    return { id: estancia.id, porPersona, total: porPersona * personas.length };
  }
}
