import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { ESTADOS_ABIERTOS, ESTADO_ETIQUETA, type EstadoTicket } from './servicios-reglas.js';
import { ServiciosService, type Autor } from './servicios.service.js';

/** Audiencia propia: un token del portal de servicio no sirve en ningún otro lado ni al revés. */
export const AUDIENCIA_PORTAL = 'nexara-servicio-portal';

export type SesionPortal = {
  tipo: 'cliente' | 'sucursal';
  companyId: number;
  clienteId: number;
  sucursalId: number | null;
};

const MAX_FALLOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;

@Injectable()
export class ServiciosPortalService {
  /** Intentos fallidos por correo (memoria del proceso; basta para frenar adivinanzas). */
  private readonly fallos = new Map<string, { n: number; hasta: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly servicios: ServiciosService,
  ) {}

  private bloqueado(clave: string): boolean {
    const f = this.fallos.get(clave);
    return Boolean(f && f.n >= MAX_FALLOS && f.hasta > Date.now());
  }

  private fallo(clave: string) {
    const f = this.fallos.get(clave);
    const n = f && f.hasta > Date.now() ? f.n + 1 : 1;
    this.fallos.set(clave, { n, hasta: Date.now() + BLOQUEO_MS });
  }

  async entrar(correoEntrada: string, contrasena: string) {
    const correo = String(correoEntrada ?? '').trim().toLowerCase();
    if (!correo || !contrasena) throw new BadRequestException('Escribe tu correo y tu contraseña.');
    if (this.bloqueado(correo)) throw new UnauthorizedException('Demasiados intentos. Espera 15 minutos.');

    const cliente = await this.prisma.servicioCliente.findFirst({
      where: { portalCorreo: correo, archivadoEn: null, portalActivo: true, portalHash: { not: null } },
    });
    const sucursal = cliente
      ? null
      : await this.prisma.servicioSucursal.findFirst({
          where: { portalCorreo: correo, activa: true, portalActivo: true, portalHash: { not: null }, cliente: { archivadoEn: null, portalActivo: true } },
        });
    const hash = cliente?.portalHash ?? sucursal?.portalHash ?? null;
    const ok = hash ? await bcrypt.compare(String(contrasena), hash) : false;
    if (!ok) {
      this.fallo(correo);
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }
    this.fallos.delete(correo);

    const sesion: SesionPortal = cliente
      ? { tipo: 'cliente', companyId: cliente.companyId, clienteId: cliente.id, sucursalId: null }
      : { tipo: 'sucursal', companyId: sucursal!.companyId, clienteId: sucursal!.clienteId, sucursalId: sucursal!.id };
    if (cliente) await this.prisma.servicioCliente.update({ where: { id: cliente.id }, data: { portalUltimoAcceso: new Date() } });
    else await this.prisma.servicioSucursal.update({ where: { id: sucursal!.id }, data: { portalUltimoAcceso: new Date() } });

    const token = this.jwt.sign({ ...sesion, aud: AUDIENCIA_PORTAL }, { expiresIn: '12h' });
    return { token, ...(await this.yo(sesion)) };
  }

  verificar(token: string): SesionPortal {
    try {
      const p = this.jwt.verify(token, { audience: AUDIENCIA_PORTAL }) as SesionPortal;
      if (!p?.clienteId || !p?.companyId || (p.tipo !== 'cliente' && p.tipo !== 'sucursal')) throw new Error('forma');
      return { tipo: p.tipo, companyId: p.companyId, clienteId: p.clienteId, sucursalId: p.sucursalId ?? null };
    } catch {
      throw new UnauthorizedException('Tu sesión terminó. Vuelve a entrar.');
    }
  }

  /** Revisa en cada petición que el acceso siga vivo (un archivo o una baja cortan al instante). */
  async vigente(s: SesionPortal) {
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: s.clienteId, companyId: s.companyId } });
    // `portalActivo` apagado (por Nexara o, en sucursales, por el cliente) corta al instante sin borrar la contraseña.
    if (!c || c.archivadoEn || !c.portalActivo) throw new UnauthorizedException('Este acceso ya no está activo.');
    if (s.tipo === 'cliente' && !c.portalHash) throw new UnauthorizedException('Este acceso ya no está activo.');
    if (s.tipo === 'sucursal') {
      const suc = await this.prisma.servicioSucursal.findFirst({ where: { id: s.sucursalId!, clienteId: s.clienteId } });
      if (!suc || !suc.activa || !suc.portalActivo || !suc.portalHash) throw new UnauthorizedException('Este acceso ya no está activo.');
    }
    return c;
  }

  async yo(s: SesionPortal) {
    const c = await this.vigente(s);
    const sucursales = await this.prisma.servicioSucursal.findMany({
      where: { clienteId: s.clienteId, activa: true, ...(s.tipo === 'sucursal' ? { id: s.sucursalId! } : {}) },
      orderBy: { nombre: 'asc' },
      select: { id: true, nombre: true, clave: true, ciudad: true },
    });
    const abiertos = await this.prisma.servicioTicket.count({
      where: { clienteId: s.clienteId, estado: { in: [...ESTADOS_ABIERTOS] }, ...(s.sucursalId ? { sucursalId: s.sucursalId } : {}) },
    });
    const empresa = await this.prisma.companyProfile
      .findUnique({ where: { id: s.companyId }, select: { tradeName: true, legalName: true } })
      .catch(() => null);
    return {
      tipo: s.tipo,
      cliente: { id: c.id, nombre: c.nombre },
      sucursal: s.tipo === 'sucursal' ? sucursales[0] ?? null : null,
      sucursales,
      abiertos,
      proveedor: empresa?.tradeName || empresa?.legalName || 'NEXARA',
    };
  }

  private autor(s: SesionPortal, nombre: string): Autor {
    return { id: null, nombre, tipo: s.tipo === 'cliente' ? 'PORTAL_CLIENTE' : 'PORTAL_SUCURSAL' };
  }

  async tickets(s: SesionPortal, vista: string) {
    await this.vigente(s);
    const estados: EstadoTicket[] | undefined =
      // Para el cliente, «abiertos» incluye lo resuelto: le falta su visto bueno.
      vista === 'abiertos' ? [...ESTADOS_ABIERTOS, 'RESUELTO'] : vista === 'terminados' ? ['CERRADO', 'CANCELADO'] : undefined;
    const filas = await this.servicios.ticketsDe(s.companyId, {
      clienteId: s.clienteId,
      sucursalId: s.sucursalId ?? undefined,
      estados,
    });
    return filas.map((t) => ({ ...t, estadoEtiqueta: ESTADO_ETIQUETA[t.estado as EstadoTicket] }));
  }

  async levantar(s: SesionPortal, body: any) {
    const c = await this.vigente(s);
    const sucursalId = s.tipo === 'sucursal' ? s.sucursalId : Number(body?.sucursalId) || null;
    const quien = String(body?.quien ?? '').trim().slice(0, 120);
    let nombre = quien;
    if (!nombre) {
      if (s.tipo === 'sucursal') {
        const suc = await this.prisma.servicioSucursal.findUnique({ where: { id: s.sucursalId! }, select: { nombre: true } });
        nombre = `Sucursal ${suc?.nombre ?? ''}`.trim();
      } else nombre = c.nombre;
    }
    return this.servicios.crearTicket(this.autor(s, nombre), s.companyId, s.clienteId, { ...body, sucursalId });
  }

  private async propio(s: SesionPortal, id: number) {
    await this.vigente(s);
    const t = await this.prisma.servicioTicket.findFirst({ where: { id, companyId: s.companyId, clienteId: s.clienteId } });
    if (!t) throw new NotFoundException('Ticket no encontrado');
    if (s.tipo === 'sucursal' && t.sucursalId !== s.sucursalId) throw new ForbiddenException('Ese ticket es de otra sucursal.');
    return t;
  }

  async ticket(s: SesionPortal, id: number) {
    await this.propio(s, id);
    const d = await this.servicios.detalleTicket(id, s.companyId, { paraPortal: true });
    return { ...d, estadoEtiqueta: ESTADO_ETIQUETA[d.estado as EstadoTicket] };
  }

  /** El cliente da su visto bueno a un ticket resuelto (o lo regresa con un motivo). */
  async conformidad(s: SesionPortal, id: number, body: any) {
    const t = await this.propio(s, id);
    if (t.estado !== 'RESUELTO') throw new BadRequestException('Solo se califica un ticket resuelto.');
    const conforme = body?.conforme !== false;
    const comentario = String(body?.comentario ?? '').trim().slice(0, 600) || null;
    const nombre = s.tipo === 'cliente' ? 'Cliente' : 'Sucursal';
    if (!conforme) {
      if (!comentario) throw new BadRequestException('Cuéntanos qué sigue mal.');
      await this.prisma.servicioTicket.update({
        where: { id },
        data: { estado: t.atiendeId ? 'ASIGNADO' : 'ABIERTO', resueltoEn: null, comentarioCliente: comentario },
      });
      await this.prisma.servicioTicketEvento.create({ data: { ticketId: id, tipo: 'REABIERTO_CLIENTE', detalle: comentario, autorNombre: nombre } });
      return { ok: true, estado: 'reabierto' };
    }
    const calificacion = Math.min(5, Math.max(1, Math.round(Number(body?.calificacion) || 5)));
    await this.prisma.servicioTicket.update({
      where: { id },
      data: { estado: 'CERRADO', cerradoEn: new Date(), calificacion, comentarioCliente: comentario },
    });
    await this.prisma.servicioTicketEvento.create({
      data: { ticketId: id, tipo: 'CERRADO_CLIENTE', detalle: `${calificacion} de 5${comentario ? `: ${comentario}` : ''}`, autorNombre: nombre },
    });
    return { ok: true, estado: 'cerrado' };
  }

  /** El cliente también da de alta sus sucursales (las sucursales no). */
  async nuevaSucursal(s: SesionPortal, body: any) {
    if (s.tipo !== 'cliente') throw new ForbiddenException('Solo la cuenta del cliente da de alta sucursales.');
    const c = await this.vigente(s);
    return this.servicios.crearSucursal({ id: null, nombre: c.nombre, tipo: 'PORTAL_CLIENTE' }, s.companyId, s.clienteId, body);
  }
}
