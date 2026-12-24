import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ProspectosService, type ActorProspectos } from '../operativo/prospectos.service.js';
import { ESTADOS_ABIERTOS_PROSPECTO, clientesQueCoinciden, mensajeDelProspecto } from '../operativo/prospectos-reglas.js';
import {
  ETAPAS_ABIERTAS,
  TIPOS_SEGUIMIENTO,
  claveDeTipo,
  embudoDe,
  finDeHoyMx,
  inicioDeMesMx,
  limpiarCambioOportunidad,
  limpiarOportunidad,
  limpiarProspecto,
  limpiarResultado,
  limpiarSeguimiento,
  probabilidadDeEtapa,
  siguienteEstadoProspecto,
  veTodoElEquipo,
  type ActorVentas,
  type DatosSeguimiento,
} from './crm-reglas.js';

export type ActorCrm = ActorVentas & ActorProspectos;

const TOPE = 200;
const ABIERTOS = [...ESTADOS_ABIERTOS_PROSPECTO];
const ETAPAS_VIVAS = [...ETAPAS_ABIERTAS];
const persona = { select: { id: true, nombre: true, avatarUrl: true } } as const;
/** Lo que sigue pendiente de contactar. `OVERDUE` lo ponía un proceso viejo: cuenta igual. */
const PENDIENTES = ['PENDING', 'OVERDUE'] as const;
const pendientes = { status: { in: [...PENDIENTES] } };
/** El siguiente contacto de un prospecto o de una oportunidad: el más próximo de los pendientes. */
const siguiente = { where: pendientes, orderBy: { dueDate: 'asc' as const }, take: 1, select: { id: true, activityType: true, dueDate: true, description: true } };
/** Cuántos prospectos caben en la columna «Nuevo» del embudo; el resto se ve en la lista. */
const TOPE_NUEVOS = 30;

const hoyMx = () => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());

const quien = (l: { name?: string | null; company?: string | null } | null | undefined): string =>
  [l?.name, l?.company]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join(' · ') || 'Sin nombre';

/** De quién es la oportunidad: del prospecto con el que nació o, si se abrió sobre un cliente, de ese cliente. */
const deQuien = (o: { lead?: Parameters<typeof quien>[0]; client?: { name: string } | null }): string => (o.lead ? quien(o.lead) : o.client?.name?.trim() || quien(null));

type Pendiente = { id: number; activityType: string; dueDate: Date; description: string | null };
const seguimientoDe = (filas: Pendiente[] | null | undefined) => {
  const s = filas?.[0];
  return s ? { id: s.id, tipo: claveDeTipo(s.activityType), cuando: s.dueDate, nota: s.description?.trim() || null } : null;
};

/**
 * Ventas: prospectos y embudo del vendedor (9.1 y 9.2). Cada quien ve lo suyo y lo que nadie ha tomado;
 * coordinación de ventas y dirección ven al equipo. Lo que llega por la empresa (formulario del sitio) entra
 * sin dueño; lo que trae un vendedor nace a su nombre.
 */
@Injectable()
export class CrmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prospectosSvc: ProspectosService,
  ) {}

  /** «equipo» solo para quien puede verlo; a los demás se les contesta con lo suyo. */
  private alcance(actor: ActorCrm, vista: unknown): { ownerId?: number | null } {
    if (vista === 'sin_dueno') return { ownerId: null };
    if (vista === 'equipo' && veTodoElEquipo(actor)) return {};
    return { ownerId: actor.id };
  }

  async resumen(actor: ActorCrm, companyId: number | null) {
    const company = requireCompanyId(companyId);
    const abiertos = { companyId: company, status: { in: ABIERTOS } };
    const vivas = { companyId: company, stage: { in: ETAPAS_VIVAS } };
    const veEquipo = veTodoElEquipo(actor);
    const [mios, sinDueno, embudo, misSeguimientos, equipo] = await Promise.all([
      this.prisma.salesLead.count({ where: { ...abiertos, ownerId: actor.id } }),
      this.prisma.salesLead.count({ where: { ...abiertos, ownerId: null } }),
      this.prisma.salesOpportunity.aggregate({ where: { ...vivas, ownerId: actor.id }, _sum: { value: true }, _count: true }),
      this.prisma.crmActivity.count({ where: this.tocaHoy(company, { ownerId: actor.id }) }),
      veEquipo
        ? Promise.all([
            this.prisma.salesLead.count({ where: abiertos }),
            this.prisma.salesOpportunity.aggregate({ where: vivas, _sum: { value: true }, _count: true }),
            this.prisma.crmActivity.count({ where: this.tocaHoy(company, {}) }),
          ])
        : null,
    ]);
    return {
      prospectosMios: mios,
      prospectosSinDueno: sinDueno,
      oportunidades: Number(embudo._count ?? 0),
      valorAbierto: Number(embudo._sum?.value ?? 0),
      seguimientosHoy: misSeguimientos,
      veEquipo,
      // Lo mismo de todo el equipo, para quien lo ve.
      equipo: equipo
        ? { prospectos: equipo[0], oportunidades: Number(equipo[1]._count ?? 0), valorAbierto: Number(equipo[1]._sum?.value ?? 0), seguimientosHoy: equipo[2] }
        : null,
    };
  }

  // ── Prospectos ──────────────────────────────────────────────────────────────

  async prospectos(actor: ActorCrm, companyId: number | null, q: { vista?: unknown; estado?: unknown; buscar?: unknown }) {
    const company = requireCompanyId(companyId);
    const estados = q.estado === 'perdidos' ? ['LOST'] : q.estado === 'convertidos' ? ['CONVERTED'] : ABIERTOS;
    const buscar = typeof q.buscar === 'string' ? q.buscar.trim().slice(0, 80) : '';
    const filas = await this.prisma.salesLead.findMany({
      where: {
        companyId: company,
        status: { in: estados as never },
        ...this.alcance(actor, q.vista),
        ...(buscar
          ? {
              OR: [
                { name: { contains: buscar, mode: 'insensitive' as const } },
                { company: { contains: buscar, mode: 'insensitive' as const } },
                { email: { contains: buscar, mode: 'insensitive' as const } },
                { phone: { contains: buscar } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: TOPE,
      select: { id: true, name: true, company: true, email: true, phone: true, source: true, status: true, notes: true, ownerId: true, createdAt: true, updatedAt: true, owner: persona, crmActivities: siguiente },
    });
    const abiertos = estados === ABIERTOS;
    const clientes = abiertos && filas.length ? await this.prospectosSvc.clientesConocidos(company) : [];
    return {
      veEquipo: veTodoElEquipo(actor),
      puedes: this.prospectosSvc.puedes(actor),
      filas: filas.map((p) => ({
        id: p.id,
        nombre: p.name?.trim() || null,
        empresa: p.company?.trim() || null,
        correo: p.email?.trim() || null,
        telefono: p.phone?.trim() || null,
        origen: p.source?.trim() || null,
        estado: p.status,
        mensaje: mensajeDelProspecto(p.notes),
        creado: p.createdAt,
        movido: p.updatedAt,
        tomadoPor: p.owner ?? null,
        mio: p.ownerId === actor.id,
        yaEsCliente: abiertos ? clientesQueCoinciden(p, clientes) : [],
        seguimiento: abiertos ? seguimientoDe(p.crmActivities) : null,
      })),
    };
  }

  async crearProspecto(actor: ActorCrm, companyId: number | null, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const r = limpiarProspecto((cuerpo ?? {}) as Record<string, unknown>);
    if ('error' in r) throw new BadRequestException(r.error);
    const d = r.datos;
    const mismos = [d.email ? { email: { equals: d.email, mode: 'insensitive' as const } } : null, d.phone ? { phone: d.phone } : null].filter(Boolean) as object[];
    const repetido = await this.prisma.salesLead.findFirst({
      where: { companyId: company, status: { in: ABIERTOS }, OR: mismos },
      select: { id: true, owner: persona },
    });
    if (repetido) {
      throw new ConflictException(repetido.owner ? `Ese prospecto ya existe: lo lleva ${repetido.owner.nombre}.` : 'Ese prospecto ya existe y nadie lo ha tomado: tómalo de «Sin dueño».');
    }
    const creado = await this.prisma.salesLead.create({
      data: { ...d, status: 'NEW', ownerId: actor.id, createdById: actor.id, companyId: company },
      select: { id: true },
    });
    return { id: creado.id };
  }

  private async prospectoDe(company: number, id: number) {
    const p = await this.prisma.salesLead.findFirst({
      where: { id, companyId: company },
      select: { id: true, status: true, notes: true, ownerId: true },
    });
    if (!p) throw new NotFoundException('Prospecto no encontrado');
    return p;
  }

  /** Lo suyo, lo que nadie ha tomado, o cualquiera si ve al equipo. */
  private exigirProspectoPropio(actor: ActorCrm, p: { ownerId: number | null }) {
    if (p.ownerId != null && p.ownerId !== actor.id && !veTodoElEquipo(actor)) throw new ForbiddenException('Ese prospecto lo lleva otra persona.');
  }

  /** Uno que llegó por la empresa y nadie lleva: el primero que lo toma se lo queda. */
  async tomar(actor: ActorCrm, companyId: number | null, id: number) {
    const company = requireCompanyId(companyId);
    const p = await this.prospectoDe(company, id);
    if (!(ABIERTOS as string[]).includes(p.status)) throw new ConflictException('Ese prospecto ya se atendió.');
    if (p.ownerId === actor.id) return { id };
    const { count } = await this.prisma.salesLead.updateMany({ where: { id, companyId: company, ownerId: null }, data: { ownerId: actor.id, status: 'NURTURING' } });
    if (!count) throw new ConflictException('Ese prospecto ya lo tomó otra persona.');
    return { id };
  }

  async cambiarProspecto(actor: ActorCrm, companyId: number | null, id: number, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const c = (cuerpo ?? {}) as Record<string, unknown>;
    const p = await this.prospectoDe(company, id);
    this.exigirProspectoPropio(actor, p);
    const r = siguienteEstadoProspecto(p.status, c.accion, c.motivo);
    if ('error' in r) throw new BadRequestException(r.error);
    const data: { status: typeof r.estado; notes?: string; ownerId?: number } = { status: r.estado };
    if (r.motivo) data.notes = [String(p.notes ?? '').trim(), `Perdido: ${r.motivo} (${hoyMx()}).`].filter(Boolean).join('\n\n');
    if (p.ownerId == null) data.ownerId = actor.id;
    await this.prisma.salesLead.update({ where: { id }, data });
    return { id, estado: r.estado };
  }

  /** El prospecto ya va en serio: nace su oportunidad en «Primer contacto». */
  async convertir(actor: ActorCrm, companyId: number | null, id: number, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const r = limpiarOportunidad((cuerpo ?? {}) as Record<string, unknown>);
    if ('error' in r) throw new BadRequestException(r.error);
    const p = await this.prospectoDe(company, id);
    this.exigirProspectoPropio(actor, p);
    if (!(ABIERTOS as string[]).includes(p.status)) throw new ConflictException(p.status === 'CONVERTED' ? 'Ese prospecto ya se convirtió.' : 'Ese prospecto está perdido: reábrelo primero.');

    // Se aparta primero: con doble toque solo una petición crea la oportunidad.
    const { count } = await this.prisma.salesLead.updateMany({ where: { id, companyId: company, status: { in: ABIERTOS } }, data: { status: 'CONVERTED' } });
    if (!count) throw new ConflictException('Ese prospecto ya se convirtió.');
    try {
      const creada = await this.prisma.salesOpportunity.create({
        data: { ...r.datos, stage: 'DISCOVERY', probability: probabilidadDeEtapa('DISCOVERY'), leadId: id, ownerId: p.ownerId ?? actor.id, companyId: company },
        select: { id: true },
      });
      // Lo que ya estaba agendado con la persona sigue en pie, ahora sobre su oportunidad.
      await this.prisma.crmActivity.updateMany({ where: { leadId: id, companyId: company, opportunityId: null, ...pendientes }, data: { opportunityId: creada.id } }).catch(() => undefined);
      return { id: creada.id };
    } catch (e) {
      await this.prisma.salesLead.updateMany({ where: { id, companyId: company, status: 'CONVERTED' }, data: { status: p.status as never } }).catch(() => undefined);
      throw e;
    }
  }

  /** 5.4: si ya es cliente, directo a su proyecto o a su ticket, con la misma regla que Operativo. */
  async mandar(actor: ActorCrm, companyId: number | null, id: number, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    this.exigirProspectoPropio(actor, await this.prospectoDe(company, id));
    return this.prospectosSvc.mandar(actor, companyId, id, cuerpo);
  }

  // ── Embudo ──────────────────────────────────────────────────────────────────

  async embudo(actor: ActorCrm, companyId: number | null, q: { vista?: unknown }) {
    const company = requireCompanyId(companyId);
    const alcance = this.alcance(actor, q.vista);
    // En «Míos» también se ofrecen los que nadie ha tomado: es la primera columna y ahí se toman.
    const alcanceNuevos = 'ownerId' in alcance && alcance.ownerId === actor.id ? { OR: [{ ownerId: actor.id }, { ownerId: null }] } : alcance;
    const nuevosWhere = { companyId: company, status: { in: ABIERTOS }, ...alcanceNuevos };
    const oportunidad = {
      id: true,
      title: true,
      stage: true,
      value: true,
      probability: true,
      expectedCloseDate: true,
      updatedAt: true,
      ownerId: true,
      owner: persona,
      lead: { select: { id: true, name: true, company: true, email: true, phone: true } },
      client: { select: { name: true } },
      crmActivities: siguiente,
    } as const;
    const [filas, nuevos, cuantosNuevos, ganadas] = await Promise.all([
      this.prisma.salesOpportunity.findMany({
        where: { companyId: company, stage: { in: ETAPAS_VIVAS }, ...alcance },
        orderBy: [{ expectedCloseDate: 'asc' }, { updatedAt: 'desc' }],
        take: TOPE,
        select: oportunidad,
      }),
      this.prisma.salesLead.findMany({
        where: nuevosWhere,
        orderBy: { createdAt: 'desc' },
        take: TOPE_NUEVOS,
        select: { id: true, name: true, company: true, email: true, phone: true, status: true, notes: true, ownerId: true, createdAt: true, owner: persona, crmActivities: siguiente },
      }),
      this.prisma.salesLead.count({ where: nuevosWhere }),
      this.prisma.salesOpportunity.findMany({
        where: { companyId: company, stage: 'WON', closedAt: { gte: inicioDeMesMx() }, ...alcance },
        orderBy: { closedAt: 'desc' },
        take: TOPE,
        select: oportunidad,
      }),
    ]);
    const tarjeta = (o: (typeof filas)[number]) => ({
      id: o.id,
      titulo: o.title,
      valor: Number(o.value ?? 0),
      probabilidad: Number(o.probability ?? 0),
      cierre: o.expectedCloseDate,
      movida: o.updatedAt,
      quien: deQuien(o),
      correo: o.lead?.email ?? null,
      telefono: o.lead?.phone ?? null,
      lleva: o.owner ?? null,
      mia: o.ownerId === actor.id,
      seguimiento: seguimientoDe(o.crmActivities),
    });
    const e = embudoDe(filas.map((o) => ({ ...o, value: Number(o.value ?? 0), probability: Number(o.probability ?? 0) })));
    return {
      veEquipo: veTodoElEquipo(actor),
      abierto: e.abierto,
      columnas: e.columnas.map((c) => ({ ...c, oportunidades: c.oportunidades.map((o) => tarjeta(o as unknown as (typeof filas)[number])) })),
      // Los prospectos que todavía no son oportunidad van primero: así el embudo empieza donde empieza la venta.
      nuevos: {
        cuantos: cuantosNuevos,
        prospectos: nuevos.map((p) => ({
          id: p.id,
          quien: quien(p),
          mensaje: mensajeDelProspecto(p.notes),
          estado: p.status,
          correo: p.email?.trim() || null,
          telefono: p.phone?.trim() || null,
          creado: p.createdAt,
          lleva: p.owner ?? null,
          mio: p.ownerId === actor.id,
          seguimiento: seguimientoDe(p.crmActivities),
        })),
      },
      ganadas: {
        cuantas: ganadas.length,
        total: Math.round(ganadas.reduce((s, o) => s + Number(o.value ?? 0), 0) * 100) / 100,
        oportunidades: ganadas.map(tarjeta),
      },
    };
  }

  async cambiarOportunidad(actor: ActorCrm, companyId: number | null, id: number, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const o = await this.prisma.salesOpportunity.findFirst({ where: { id, companyId: company }, select: { id: true, ownerId: true } });
    if (!o) throw new NotFoundException('Oportunidad no encontrada');
    if (o.ownerId != null && o.ownerId !== actor.id && !veTodoElEquipo(actor)) throw new ForbiddenException('Esa oportunidad la lleva otra persona.');
    const r = limpiarCambioOportunidad((cuerpo ?? {}) as Record<string, unknown>);
    if ('error' in r) throw new BadRequestException(r.error);
    await this.prisma.salesOpportunity.update({ where: { id }, data: r.datos });
    if (r.motivo) {
      await this.prisma.salesOpportunityNote.create({ data: { opportunityId: id, message: `Perdida: ${r.motivo}`, createdById: actor.id } }).catch(() => undefined);
    }
    return { id, etapa: r.datos.stage ?? null };
  }

  // ── Seguimientos ────────────────────────────────────────────────────────────

  /** Pendientes de hoy hacia atrás, solo de lo que sigue abierto (lo ganado, perdido o descartado ya no se persigue). */
  private tocaHoy(company: number, dueno: { ownerId?: number }) {
    return {
      companyId: company,
      ...pendientes,
      ...dueno,
      dueDate: { lt: finDeHoyMx() },
      OR: [{ opportunityId: null, lead: { status: { in: ABIERTOS } } }, { opportunity: { stage: { in: ETAPAS_VIVAS } } }],
    };
  }

  async seguimientos(actor: ActorCrm, companyId: number | null, q: { vista?: unknown }) {
    const company = requireCompanyId(companyId);
    const contacto = { select: { id: true, name: true, company: true, email: true, phone: true, notes: true } } as const;
    const filas = await this.prisma.crmActivity.findMany({
      where: this.tocaHoy(company, q.vista === 'equipo' && veTodoElEquipo(actor) ? {} : { ownerId: actor.id }),
      orderBy: { dueDate: 'asc' },
      take: 50,
      select: {
        id: true,
        activityType: true,
        dueDate: true,
        description: true,
        ownerId: true,
        owner: persona,
        lead: contacto,
        opportunity: { select: { id: true, title: true, value: true, stage: true, lead: contacto, client: { select: { name: true, billingPhone: true, billingEmail: true } } } },
      },
    });
    return {
      filas: filas.map((f) => {
        const con = f.opportunity?.lead ?? f.lead;
        return {
          id: f.id,
          tipo: claveDeTipo(f.activityType),
          cuando: f.dueDate,
          nota: f.description?.trim() || null,
          quien: deQuien({ lead: con, client: f.opportunity?.client }),
          de: f.opportunity?.title ?? mensajeDelProspecto(con?.notes ?? null),
          telefono: con?.phone?.trim() || f.opportunity?.client?.billingPhone?.trim() || null,
          correo: con?.email?.trim() || f.opportunity?.client?.billingEmail?.trim() || null,
          prospectoId: f.opportunity ? null : (f.lead?.id ?? null),
          oportunidadId: f.opportunity?.id ?? null,
          lleva: f.owner ?? null,
          mio: f.ownerId === actor.id,
        };
      }),
    };
  }

  async programarSeguimiento(actor: ActorCrm, companyId: number | null, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const c = (cuerpo ?? {}) as Record<string, unknown>;
    const r = limpiarSeguimiento(c);
    if ('error' in r) throw new BadRequestException(r.error);
    const prospectoId = Number(c.prospectoId) || null;
    const oportunidadId = Number(c.oportunidadId) || null;
    if (Boolean(prospectoId) === Boolean(oportunidadId)) throw new BadRequestException('Di de qué prospecto u oportunidad es.');

    if (prospectoId) {
      const p = await this.prospectoDe(company, prospectoId);
      if (!(ABIERTOS as string[]).includes(p.status)) throw new ConflictException('Ese prospecto ya se cerró.');
      if (p.ownerId == null) throw new ConflictException('Nadie lleva ese prospecto: tómalo primero.');
      this.exigirProspectoPropio(actor, p);
      return this.agendar(actor, company, { leadId: prospectoId, opportunityId: null }, p.ownerId, r.datos);
    }
    const o = await this.prisma.salesOpportunity.findFirst({ where: { id: oportunidadId!, companyId: company }, select: { id: true, ownerId: true, stage: true, leadId: true } });
    if (!o) throw new NotFoundException('Oportunidad no encontrada');
    if (o.ownerId != null && o.ownerId !== actor.id && !veTodoElEquipo(actor)) throw new ForbiddenException('Esa oportunidad la lleva otra persona.');
    if (!(ETAPAS_VIVAS as string[]).includes(o.stage)) throw new ConflictException('Esa oportunidad ya se cerró.');
    return this.agendar(actor, company, { leadId: o.leadId, opportunityId: o.id }, o.ownerId ?? actor.id, r.datos);
  }

  /** Un solo pendiente por prospecto u oportunidad: el nuevo reemplaza al que estaba. */
  private async agendar(actor: ActorCrm, company: number, de: { leadId: number | null; opportunityId: number | null }, ownerId: number, d: DatosSeguimiento) {
    const { tipo, verbo } = TIPOS_SEGUIMIENTO[d.tipo];
    const mismo = de.opportunityId ? { opportunityId: de.opportunityId } : { leadId: de.leadId, opportunityId: null };
    const [, creado] = await this.prisma.$transaction([
      this.prisma.crmActivity.updateMany({ where: { companyId: company, ...mismo, ...pendientes }, data: { status: 'CANCELLED' } }),
      this.prisma.crmActivity.create({
        data: { activityType: tipo, status: 'PENDING', subject: verbo, description: d.nota, dueDate: d.cuando, ...de, ownerId, createdById: actor.id, companyId: company },
        select: { id: true },
      }),
    ]);
    return { id: creado.id };
  }

  async seguimientoHecho(actor: ActorCrm, companyId: number | null, id: number, cuerpo: unknown) {
    const company = requireCompanyId(companyId);
    const r = limpiarResultado((cuerpo ?? {}) as Record<string, unknown>);
    if ('error' in r) throw new BadRequestException(r.error);
    const s = await this.prisma.crmActivity.findFirst({
      where: { id, companyId: company, tenderId: null },
      select: { id: true, ownerId: true, leadId: true, opportunityId: true, lead: { select: { status: true } } },
    });
    if (!s) throw new NotFoundException('Seguimiento no encontrado');
    if (s.ownerId !== actor.id && !veTodoElEquipo(actor)) throw new ForbiddenException('Ese seguimiento lo lleva otra persona.');
    // Con doble toque solo la primera petición lo cierra (y agenda el que sigue).
    const { count } = await this.prisma.crmActivity.updateMany({ where: { id, ...pendientes }, data: { status: 'COMPLETED', completedAt: new Date(), outcome: r.resultado } });
    if (!count) throw new ConflictException('Ese seguimiento ya estaba hecho.');
    // Ya se habló con la persona: deja de ser «Nuevo».
    if (s.leadId && !s.opportunityId && s.lead?.status === 'NEW') await this.prisma.salesLead.updateMany({ where: { id: s.leadId, status: 'NEW' }, data: { status: 'NURTURING' } });
    const sigue = r.siguiente ? await this.agendar(actor, company, { leadId: s.leadId, opportunityId: s.opportunityId }, s.ownerId ?? actor.id, r.siguiente) : null;
    return { id, siguiente: sigue?.id ?? null };
  }
}
