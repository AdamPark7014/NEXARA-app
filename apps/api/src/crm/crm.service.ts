import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ProspectosService, type ActorProspectos } from '../operativo/prospectos.service.js';
import { ESTADOS_ABIERTOS_PROSPECTO, clientesQueCoinciden, mensajeDelProspecto } from '../operativo/prospectos-reglas.js';
import {
  ETAPAS_ABIERTAS,
  embudoDe,
  limpiarCambioOportunidad,
  limpiarOportunidad,
  limpiarProspecto,
  probabilidadDeEtapa,
  siguienteEstadoProspecto,
  veTodoElEquipo,
  type ActorVentas,
} from './crm-reglas.js';

export type ActorCrm = ActorVentas & ActorProspectos;

const TOPE = 200;
const ABIERTOS = [...ESTADOS_ABIERTOS_PROSPECTO];
const ETAPAS_VIVAS = [...ETAPAS_ABIERTAS];
const persona = { select: { id: true, nombre: true } } as const;

const hoyMx = () => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());

const quien = (l: { name?: string | null; company?: string | null } | null | undefined): string =>
  [l?.name, l?.company]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join(' · ') || 'Sin nombre';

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
    const [mios, sinDueno, embudo] = await Promise.all([
      this.prisma.salesLead.count({ where: { ...abiertos, ownerId: actor.id } }),
      this.prisma.salesLead.count({ where: { ...abiertos, ownerId: null } }),
      this.prisma.salesOpportunity.aggregate({ where: { companyId: company, stage: { in: ETAPAS_VIVAS }, ownerId: actor.id }, _sum: { value: true }, _count: true }),
    ]);
    return {
      prospectosMios: mios,
      prospectosSinDueno: sinDueno,
      oportunidades: Number(embudo._count ?? 0),
      valorAbierto: Number(embudo._sum?.value ?? 0),
      veEquipo: veTodoElEquipo(actor),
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
      select: { id: true, name: true, company: true, email: true, phone: true, source: true, status: true, notes: true, ownerId: true, createdAt: true, updatedAt: true, owner: persona },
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
    const alcance = q.vista === 'equipo' && veTodoElEquipo(actor) ? {} : { ownerId: actor.id };
    const filas = await this.prisma.salesOpportunity.findMany({
      where: { companyId: company, stage: { in: ETAPAS_VIVAS }, ...alcance },
      orderBy: [{ expectedCloseDate: 'asc' }, { updatedAt: 'desc' }],
      take: TOPE,
      select: {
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
      },
    });
    const e = embudoDe(filas.map((o) => ({ ...o, value: Number(o.value ?? 0), probability: Number(o.probability ?? 0) })));
    return {
      veEquipo: veTodoElEquipo(actor),
      abierto: e.abierto,
      columnas: e.columnas.map((c) => ({
        ...c,
        oportunidades: c.oportunidades.map((o) => ({
          id: o.id,
          titulo: o.title,
          valor: o.value,
          probabilidad: o.probability,
          cierre: o.expectedCloseDate,
          movida: o.updatedAt,
          quien: quien(o.lead),
          correo: o.lead?.email ?? null,
          telefono: o.lead?.phone ?? null,
          lleva: o.owner ?? null,
          mia: o.ownerId === actor.id,
        })),
      })),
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
}
