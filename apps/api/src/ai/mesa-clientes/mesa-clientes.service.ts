import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ChatService } from '../../chat/chat.service.js';
import { runWithTenantAsync } from '../../common/tenant/tenant-context.js';
import { ROLES } from '../../common/rbac/roles.v2.js';
import { DIRECCION_GENERAL_EMAIL, PLATFORM_OWNER_EMAIL, isCeoEquivalentEmail, isDeveloperSuperAdminEmail } from '../../common/platform-accounts.js';
import { claveDeLead, fichaDeProspecto, leadDeClave, NOMBRE_MESA, SLUG_MESA, telefonoLegible, whatsappDe } from './mesa-clientes.js';

export type QuienMesa = { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean | null };

const ASISTENTE = 'Asistente NEXARA';
const esDeGerencia = (u: { roleKey?: string | null; email?: string | null }) => u.roleKey === ROLES.CEO || isCeoEquivalentEmail(u.email);

type Autor = { id: number; nombre: string | null; avatarUrl?: string | null } | null;
const mensajeDe = (m: { id: number; body: string; createdAt: Date; asistente?: boolean | null; author?: Autor }) => ({
  id: m.id,
  texto: m.body,
  cuando: m.createdAt,
  asistente: m.asistente === true,
  // Lo del asistente lleva como autor a quien abrió la puerta (la llave foránea pide una persona): aquí sale firmado por él.
  autor: m.asistente === true ? { id: null, nombre: ASISTENTE, avatarUrl: null } : { id: m.author?.id ?? null, nombre: m.author?.nombre ?? null, avatarUrl: m.author?.avatarUrl ?? null },
});

/**
 * Mesa de clientes dentro del Chat (Adam, 16-12-2026): «que lo lleve la gerencia… como clientes y que cada uno sea un
 * hilo»; un hilo lo ven gerencia y quien responde, «a menos que él les habilite el acceso». Va montada sobre las
 * audiencias del chat (`chat-audiencias.ts`): quién ve cada hilo lo decide el chat, no este servicio. Aquí solo se
 * abre el hilo de cada prospecto del sitio, se lista lo que la persona ve y gerencia mete o saca gente.
 */
@Injectable()
export class MesaClientesService {
  private readonly logger = new Logger('MesaClientes');

  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
  ) {}

  /** Lleva la mesa (mete y saca gente): gerencia y quien administra la plataforma. */
  lleva(quien: QuienMesa): boolean {
    return esDeGerencia(quien) || isDeveloperSuperAdminEmail(quien.email) || quien.isSuperAdmin === true;
  }

  /** Gerencia de la empresa: rol CEO, Christian y Getzemani; activos y de esa empresa. */
  private async gerencia(companyId: number): Promise<number[]> {
    const filas = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId } },
        OR: [{ roleKey: ROLES.CEO }, { email: { in: [PLATFORM_OWNER_EMAIL, DIRECCION_GENERAL_EMAIL], mode: 'insensitive' } }],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return filas.map((u) => u.id);
  }

  private canal(companyId: number) {
    return this.prisma.chatChannel.findFirst({ where: { companyId, slug: SLUG_MESA, isArchived: false }, select: { id: true } });
  }

  /**
   * Abre (o retoma) el hilo de un prospecto que dejó sus datos en el asistente del sitio. Corre fuera de una sesión,
   * así que fija la empresa. Si no hay nadie de gerencia activo no hace nada: el prospecto ya quedó en el CRM.
   */
  async abrirHilo(
    companyId: number,
    lead: { id: number; nombre: string; telefono: string | null; correo: string | null },
    d: { notas: string; pagina: string | null; nuevo: boolean },
  ): Promise<{ channelId: number; audienciaId: number } | null> {
    return runWithTenantAsync({ companyId, bypass: false, userId: null }, async () => {
      const gerencia = await this.gerencia(companyId);
      if (!gerencia.length) {
        this.logger.warn(`[mesa-clientes] empresa ${companyId} sin gerencia activa: el prospecto ${lead.id} no abrió hilo`);
        return null;
      }
      let canal = await this.canal(companyId);
      if (!canal) {
        canal = await this.prisma.chatChannel.create({
          data: {
            companyId,
            slug: SLUG_MESA,
            kind: 'PRIVATE',
            name: NOMBRE_MESA,
            topic: 'Mesa de clientes',
            description: 'Un hilo por prospecto del sitio. Cada hilo lo ve gerencia y quien gerencia agregue.',
            createdById: gerencia[0],
          },
          select: { id: true },
        });
      }
      const channelId = canal.id;
      await this.prisma.chatChannelMember.createMany({
        data: gerencia.map((userId) => ({ channelId, userId, role: 'admin' })),
        skipDuplicates: true,
      });
      const a = await this.chat.crearAudiencia({
        channelId,
        companyId,
        tipo: 'hilo',
        clave: claveDeLead(lead.id),
        // Sale en la vista previa del canal, que ven todos sus miembros: sin el nombre del prospecto.
        nombre: `Prospecto ${lead.id}`,
        miembros: gerencia,
        creadoPorId: null,
        // El prospecto no lee este canal: es la conversación interna de quien lo atiende.
        externa: false,
      });
      await this.chat.publicarComoAsistente(channelId, gerencia[0], fichaDeProspecto({ ...lead, ...d }), companyId, a.id);
      return { channelId, audienciaId: a.id };
    });
  }

  /** Los hilos de prospectos que el chat le deja ver a esta persona; `null` si no entra al canal. */
  private async visibles(channelId: number, userId: number, companyId: number) {
    try {
      const todas = await this.chat.audienciasDelCanal(channelId, userId, companyId);
      return todas.flatMap((a) => {
        const leadId = a.tipo === 'hilo' ? leadDeClave(a.clave) : null;
        return leadId == null ? [] : [{ audienciaId: a.id, leadId, nombre: a.nombre }];
      });
    } catch (e) {
      if (e instanceof ForbiddenException || e instanceof NotFoundException) return null;
      throw e;
    }
  }

  async lista(quien: QuienMesa, companyId: number) {
    const lleva = this.lleva(quien);
    const canal = await this.canal(companyId);
    const hilos = canal ? await this.visibles(canal.id, quien.id, companyId) : null;
    if (!canal || hilos == null) return { canalId: null, lleva, hilos: [] };
    if (!hilos.length) return { canalId: canal.id, lleva, hilos: [] };

    const audiencias = hilos.map((h) => h.audienciaId);
    const [leads, miembros, ultimos] = await Promise.all([
      this.prisma.salesLead.findMany({
        where: { companyId, id: { in: hilos.map((h) => h.leadId) } },
        select: { id: true, name: true, phone: true, email: true, status: true, createdAt: true },
      }),
      this.prisma.chatAudienciaMiembro.findMany({ where: { audienciaId: { in: audiencias } }, select: { audienciaId: true, userId: true }, orderBy: { id: 'asc' } }),
      this.prisma.chatMessage.findMany({
        where: { audienciaId: { in: audiencias }, deletedAt: null },
        orderBy: { id: 'desc' },
        distinct: ['audienciaId'],
        select: { audienciaId: true, body: true, createdAt: true, asistente: true, author: { select: { nombre: true } } },
      }),
    ]);
    const personas = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(miembros.map((m) => m.userId))] } },
      select: { id: true, nombre: true, puesto: true, roleKey: true, email: true },
    });
    const persona = new Map(personas.map((p) => [p.id, p]));
    const lead = new Map(leads.map((l) => [l.id, l]));
    const ultimo = new Map(ultimos.map((u) => [u.audienciaId, u]));

    const salida = hilos.map((h) => {
      const l = lead.get(h.leadId);
      const u = ultimo.get(h.audienciaId);
      const nombre = l?.name || h.nombre;
      return {
        leadId: h.leadId,
        audienciaId: h.audienciaId,
        nombre,
        telefono: telefonoLegible(l?.phone),
        correo: l?.email ?? null,
        whatsapp: whatsappDe(l?.phone, nombre),
        estado: l?.status ?? null,
        creado: l?.createdAt ?? null,
        personas: miembros
          .filter((m) => m.audienciaId === h.audienciaId && persona.has(m.userId))
          .map((m) => {
            const p = persona.get(m.userId)!;
            return { id: p.id, nombre: p.nombre, puesto: p.puesto ?? null, gerencia: esDeGerencia(p) };
          }),
        ultimo: u ? { texto: u.body.slice(0, 160), cuando: u.createdAt, de: u.asistente ? ASISTENTE : (u.author?.nombre ?? null) } : null,
      };
    });
    const actividad = (h: (typeof salida)[number]) => new Date(h.ultimo?.cuando ?? h.creado ?? 0).getTime();
    salida.sort((a, b) => actividad(b) - actividad(a) || b.leadId - a.leadId);
    return { canalId: canal.id, lleva, hilos: salida };
  }

  /** El hilo de ese prospecto, solo si el chat se lo deja ver a esta persona. */
  private async hiloVisible(quien: QuienMesa, companyId: number, leadId: number) {
    const canal = await this.canal(companyId);
    const hilo = canal ? (await this.visibles(canal.id, quien.id, companyId))?.find((h) => h.leadId === leadId) : null;
    if (!canal || !hilo) throw new NotFoundException('Ese hilo no existe o no tienes acceso.');
    return { channelId: canal.id, ...hilo };
  }

  async mensajes(quien: QuienMesa, companyId: number, leadId: number) {
    const h = await this.hiloVisible(quien, companyId, leadId);
    const filas = await this.prisma.chatMessage.findMany({
      where: { channelId: h.channelId, audienciaId: h.audienciaId, deletedAt: null },
      orderBy: { id: 'desc' },
      take: 200,
      select: { id: true, body: true, createdAt: true, asistente: true, author: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    return { mensajes: filas.reverse().map(mensajeDe) };
  }

  async escribir(quien: QuienMesa, companyId: number, leadId: number, texto: unknown) {
    const body = typeof texto === 'string' ? texto.trim() : '';
    if (!body) throw new BadRequestException('Escribe el mensaje.');
    const h = await this.hiloVisible(quien, companyId, leadId);
    const m = await this.chat.postMessage(h.channelId, quien.id, { body, audienciaId: h.audienciaId }, companyId);
    return mensajeDe(m as unknown as Parameters<typeof mensajeDe>[0]);
  }

  private exigirLlevar(quien: QuienMesa) {
    if (!this.lleva(quien)) throw new ForbiddenException('Quién entra a cada hilo lo decide gerencia.');
  }

  /** A quién puede meter gerencia a un hilo: el personal activo de la empresa. */
  async personal(quien: QuienMesa, companyId: number) {
    this.exigirLlevar(quien);
    const filas = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, puesto: true },
      orderBy: { nombre: 'asc' },
    });
    return filas.map((u) => ({ id: u.id, nombre: u.nombre, puesto: u.puesto ?? null }));
  }

  /** Gerencia mete a quien va a atender al prospecto: entra al chat y solo a ese hilo. */
  async agregar(quien: QuienMesa, companyId: number, leadId: number, userId: number) {
    this.exigirLlevar(quien);
    const h = await this.hiloVisible(quien, companyId, leadId);
    const persona = Number.isInteger(userId)
      ? await this.prisma.user.findFirst({ where: { id: userId, isActive: true, companyMemberships: { some: { companyId } } }, select: { id: true, nombre: true } })
      : null;
    if (!persona) throw new BadRequestException('Esa persona no está activa en la empresa.');
    await this.prisma.chatChannelMember.createMany({ data: [{ channelId: h.channelId, userId: persona.id, role: 'member' }], skipDuplicates: true });
    await this.chat.ponerEnAudiencia(h.audienciaId, [persona.id], quien.id);
    // En el CRM el prospecto queda a nombre de quien lo atiende, si no tenía a nadie.
    await this.prisma.salesLead.updateMany({ where: { id: leadId, companyId, ownerId: null }, data: { ownerId: persona.id } });
    const prospecto = await this.prisma.salesLead.findFirst({ where: { id: leadId, companyId }, select: { name: true } });
    try {
      await this.chat.publicarComoAsistente(
        h.channelId,
        quien.id,
        `${persona.nombre} entra a este hilo para atender a ${prospecto?.name || 'este prospecto'}. Solo lo ven quienes están en él.`,
        companyId,
        h.audienciaId,
      );
    } catch (e) {
      // El aviso es cortesía: quien administra la plataforma puede agregar sin ser miembro del canal.
      this.logger.warn(`[mesa-clientes] sin aviso en el hilo ${h.audienciaId}: ${e instanceof Error ? e.message : e}`);
    }
    return { ok: true };
  }

  /** Gerencia saca a alguien de un hilo. Si era su único hilo, deja de ver el chat de prospectos. */
  async quitar(quien: QuienMesa, companyId: number, leadId: number, userId: number) {
    this.exigirLlevar(quien);
    const h = await this.hiloVisible(quien, companyId, leadId);
    if ((await this.gerencia(companyId)).includes(userId)) throw new BadRequestException('Gerencia siempre ve los hilos de prospectos.');
    await this.chat.sacarDeAudiencia(h.audienciaId, userId);
    const otros = await this.prisma.chatAudienciaMiembro.count({ where: { userId, audiencia: { channelId: h.channelId } } });
    if (otros === 0) await this.prisma.chatChannelMember.deleteMany({ where: { channelId: h.channelId, userId } });
    // Solo mientras el prospecto sigue nuevo: si ya lo trabaja en Ventas (lo tomó o le cambió el estado), el CRM manda.
    await this.prisma.salesLead.updateMany({ where: { id: leadId, companyId, ownerId: userId, status: 'NEW' }, data: { ownerId: null } });
    return { ok: true };
  }
}
