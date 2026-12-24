import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { generarDocumentoPdf } from './documento-pdf.js';
import {
  DESTINOS_DOCUMENTO,
  folioDocumento,
  limpiarDocumento,
  type DestinoDocumento,
  type DocumentoEntrada,
  type DocumentoLimpio,
  type TipoDocumento,
} from './documentos-reglas.js';

export type ActorDocumentos = { id: number; isSuperAdmin?: boolean };

const autor = { select: { id: true, nombre: true, avatarUrl: true, puesto: true } } as const;

/** Un borrador lo cambia quien lo hizo o Dirección. */
const puedeCambiarlo = (actor: ActorDocumentos, autorId: number) => autorId === actor.id || Boolean(actor.isSuperAdmin);

type FiltrosDocumentos = { estado?: unknown; buscar?: unknown; proyectoId?: unknown; clienteFinalId?: unknown; mios?: unknown };

/** Lo que comparten la lista y sus contadores. */
function filtro(company: number, q: FiltrosDocumentos, actorId: number | null): Prisma.DocumentoWhereInput {
  const buscar = typeof q.buscar === 'string' ? q.buscar.trim().slice(0, 80) : '';
  return {
    companyId: company,
    deletedAt: null,
    ...(q.estado === 'BORRADOR' || q.estado === 'EMITIDO' ? { estado: q.estado } : {}),
    ...(Number(q.proyectoId) ? { proyectoId: Number(q.proyectoId) } : {}),
    ...(Number(q.clienteFinalId) ? { clienteFinalId: Number(q.clienteFinalId) } : {}),
    ...((q.mios === '1' || q.mios === 'true') && actorId ? { createdById: actorId } : {}),
    ...(buscar ? { OR: (['folio', 'titulo', 'destinatario'] as const).map((campo) => ({ [campo]: { contains: buscar, mode: 'insensitive' as const } })) } : {}),
  };
}

/**
 * Clientes y tickets de la vertiente Servicios viven en `servicio_clientes` / `servicio_tickets` (hilo Servicios).
 * Se leen por SQL para no depender del orden en que llegan los dos módulos; si la tabla aún no existe, se dice.
 */
async function nombreServicio(prisma: PrismaService, company: number, clienteId: number, ticketId: number | null) {
  try {
    const filas = await prisma.$queryRaw<Array<{ nombre: string }>>`
      SELECT "nombre" FROM "servicio_clientes" WHERE "id" = ${clienteId} AND "companyId" = ${company} LIMIT 1`;
    if (!filas.length) return null;
    if (ticketId) {
      const t = await prisma.$queryRaw<Array<{ folio: string }>>`
        SELECT "folio" FROM "servicio_tickets" WHERE "id" = ${ticketId} AND "companyId" = ${company} LIMIT 1`;
      if (!t.length) throw new BadRequestException('Ese ticket no es de ese cliente.');
      return `${filas[0]!.nombre} · ${t[0]!.folio}`;
    }
    return filas[0]!.nombre;
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    throw new BadRequestException('Servicios todavía no está listo para ligar documentos.');
  }
}

@Injectable()
export class DocumentosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(
    companyId: number | null,
    q: FiltrosDocumentos & { destino?: unknown; limite?: unknown },
    /** Quien pide la lista: con `mios=1` solo salen los suyos (Documentos › Míos). */
    actorId: number | null = null,
  ) {
    const destino = String(q.destino ?? '').toUpperCase() as DestinoDocumento;
    const filas = await this.prisma.documento.findMany({
      where: { ...filtro(requireCompanyId(companyId), q, actorId), ...(DESTINOS_DOCUMENTO.includes(destino) ? { destino } : {}) },
      orderBy: { updatedAt: 'desc' },
      take: Math.min(Math.max(Number(q.limite) || 100, 1), 1000),
      select: {
        id: true,
        folio: true,
        tipo: true,
        titulo: true,
        destinatario: true,
        estado: true,
        destino: true,
        updatedAt: true,
        emitidoAt: true,
        createdById: true,
        proyecto: { select: { id: true, title: true } },
        clienteFinal: { select: { id: true, nombre: true } },
        servicioClienteId: true,
        servicioCliente: { select: { nombre: true } },
      },
    });
    const autores = await this.autores(filas.map((f) => f.createdById));
    return filas.map(({ createdById, servicioCliente, ...f }) => ({
      ...f,
      servicio: servicioCliente?.nombre ?? null,
      autor: autores.get(createdById) ?? null,
    }));
  }

  /** Cuántos hay de cada destino con los mismos filtros de la lista (menos el destino): los contadores de las pestañas. */
  async resumen(companyId: number | null, q: FiltrosDocumentos, actorId: number | null) {
    const { mios: _todos, ...resto } = q;
    const where = filtro(requireCompanyId(companyId), resto, actorId);
    const [grupos, mios] = await Promise.all([
      this.prisma.documento.groupBy({ by: ['destino'], where, _count: { _all: true } }),
      actorId ? this.prisma.documento.count({ where: { ...where, createdById: actorId } }) : 0,
    ]);
    const destinos = Object.fromEntries(DESTINOS_DOCUMENTO.map((d) => [d, grupos.find((g) => g.destino === d)?._count._all ?? 0])) as Record<
      DestinoDocumento,
      number
    >;
    return { todos: Object.values(destinos).reduce((a, n) => a + n, 0), mios, destinos };
  }

  /** Con `actor` dice además qué puede hacer con él quien lo abre: de ahí salen los botones. */
  async uno(companyId: number | null, id: number, actor?: ActorDocumentos) {
    const company = requireCompanyId(companyId);
    const d = await this.prisma.documento.findFirst({
      where: { id, companyId: company, deletedAt: null },
      include: { proyecto: { select: { id: true, title: true } }, clienteFinal: { select: { id: true, nombre: true } } },
    });
    if (!d) throw new NotFoundException('Documento no encontrado');
    const autores = await this.autores([d.createdById]);
    const servicio = d.servicioClienteId ? await nombreServicio(this.prisma, company, d.servicioClienteId, d.servicioTicketId).catch(() => null) : null;
    const suyo = Boolean(actor && puedeCambiarlo(actor, d.createdById));
    const borrador = d.estado === 'BORRADOR';
    return {
      ...d,
      autor: autores.get(d.createdById) ?? null,
      servicio,
      ...(actor ? { acceso: { editar: suyo && borrador, emitir: suyo && borrador, eliminar: suyo && borrador, corregir: suyo && !borrador } } : {}),
    };
  }

  async crear(actor: ActorDocumentos, companyId: number | null, cuerpo: DocumentoEntrada) {
    const company = requireCompanyId(companyId);
    const datos = await this.validar(company, cuerpo);
    const anio = new Date().getFullYear();
    // Consecutivo por empresa y año; si dos personas guardan al mismo tiempo, el índice único lo detiene y se reintenta.
    for (let intento = 0; intento < 3; intento += 1) {
      const ultimo = await this.prisma.documento.findFirst({
        where: { companyId: company, folio: { startsWith: `DOC-${anio}-` } },
        orderBy: { consecutivo: 'desc' },
        select: { consecutivo: true },
      });
      const consecutivo = (ultimo?.consecutivo ?? 0) + 1;
      try {
        return await this.prisma.documento.create({
          data: { ...datos, companyId: company, createdById: actor.id, consecutivo, folio: folioDocumento(anio, consecutivo) },
          select: { id: true, folio: true },
        });
      } catch (e) {
        if ((e as { code?: string })?.code !== 'P2002' || intento === 2) throw e;
      }
    }
    throw new BadRequestException('No se pudo dar folio al documento; intenta otra vez.');
  }

  async editar(actor: ActorDocumentos, companyId: number | null, id: number, cuerpo: DocumentoEntrada) {
    const company = requireCompanyId(companyId);
    const actual = await this.borradorPropio(actor, company, id);
    const datos = await this.validar(company, { ...actual, ...cuerpo });
    return this.prisma.documento.update({ where: { id }, data: datos, select: { id: true, folio: true } });
  }

  /** Emitir lo deja fijo: ya no se edita. Si hay que cambiarlo, se hace uno nuevo. */
  async emitir(actor: ActorDocumentos, companyId: number | null, id: number) {
    const company = requireCompanyId(companyId);
    await this.borradorPropio(actor, company, id);
    return this.prisma.documento.update({ where: { id }, data: { estado: 'EMITIDO', emitidoAt: new Date() }, select: { id: true, estado: true, emitidoAt: true } });
  }

  /** Emitido por error (`correcciones/modulos/documento.ts` decide quién y hasta cuándo): queda en `audit_logs` con el motivo. */
  async regresarABorrador(company: number, id: number, p: { motivo: string; porId: number }) {
    await this.prisma.$transaction(async (tx) => {
      const antes = await tx.documento.findFirst({ where: { id, companyId: company, deletedAt: null }, select: { emitidoAt: true } });
      const { count } = await tx.documento.updateMany({
        where: { id, companyId: company, deletedAt: null, estado: 'EMITIDO' },
        data: { estado: 'BORRADOR', emitidoAt: null },
      });
      if (!count) throw new BadRequestException('El documento ya no está emitido');
      await tx.auditLog.create({
        data: {
          entityType: 'documento',
          entityId: id,
          action: 'emision_deshecha',
          previousData: { estado: 'EMITIDO', emitidoAt: antes?.emitidoAt?.toISOString() ?? null },
          changes: { motivo: p.motivo },
          userId: p.porId,
          companyId: company,
          source: 'correccion',
        },
      });
    });
  }

  async eliminar(actor: ActorDocumentos, companyId: number | null, id: number) {
    const company = requireCompanyId(companyId);
    await this.borradorPropio(actor, company, id);
    await this.prisma.documento.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }

  async pdf(companyId: number | null, id: number): Promise<{ nombre: string; pdf: Buffer }> {
    const d = await this.uno(companyId, id);
    const pdf = await generarDocumentoPdf({
      folio: d.folio,
      tipo: d.tipo as TipoDocumento,
      titulo: d.titulo,
      destinatario: d.destinatario,
      atencion: d.atencion,
      cuerpo: d.cuerpo,
      fecha: d.emitidoAt ?? d.updatedAt,
      borrador: d.estado !== 'EMITIDO',
      elaboro: { nombre: d.autor?.nombre ?? 'NEXARA', puesto: d.autor?.puesto ?? null },
      referencia: d.proyecto?.title ?? d.clienteFinal?.nombre ?? d.servicio ?? null,
    });
    return { nombre: `${d.folio}.pdf`, pdf };
  }

  /** El PDF de lo que está en pantalla, sin guardarlo. */
  async vistaPrevia(actor: ActorDocumentos, companyId: number | null, cuerpo: DocumentoEntrada & { folio?: unknown }) {
    const company = requireCompanyId(companyId);
    const r = limpiarDocumento(cuerpo ?? {});
    if ('error' in r) throw new BadRequestException(r.error);
    const yo = await this.prisma.user.findFirst({ where: { id: actor.id }, select: { nombre: true, puesto: true } });
    const referencia = await this.referencia(company, r.datos).catch(() => null);
    return generarDocumentoPdf({
      folio: typeof cuerpo.folio === 'string' && cuerpo.folio ? cuerpo.folio.slice(0, 30) : 'DOC-NUEVO',
      tipo: r.datos.tipo,
      titulo: r.datos.titulo,
      destinatario: r.datos.destinatario,
      atencion: r.datos.atencion,
      cuerpo: r.datos.cuerpo,
      fecha: new Date(),
      borrador: true,
      elaboro: { nombre: yo?.nombre ?? 'NEXARA', puesto: yo?.puesto ?? null },
      referencia,
    });
  }

  /** Lo que se puede elegir como destino: proyectos vigentes y clientes finales activos. Servicios trae su propio selector. */
  async opciones(companyId: number | null) {
    const company = requireCompanyId(companyId);
    const [proyectos, clientesFinales] = await Promise.all([
      this.prisma.operationalProject.findMany({
        where: { companyId: company, deletedAt: null, status: { notIn: ['CANCELLED'] } },
        orderBy: { updatedAt: 'desc' },
        take: 200,
        select: { id: true, title: true, status: true, client: { select: { name: true } } },
      }),
      this.prisma.clienteFinal.findMany({ where: { companyId: company, archivadoAt: null }, orderBy: { nombre: 'asc' }, take: 300, select: { id: true, nombre: true } }),
    ]);
    return {
      proyectos: proyectos.map((p) => ({ id: p.id, titulo: p.title, cliente: p.client?.name ?? null, terminado: p.status === 'COMPLETED' })),
      clientesFinales,
    };
  }

  private async validar(company: number, cuerpo: DocumentoEntrada): Promise<DocumentoLimpio> {
    const r = limpiarDocumento(cuerpo ?? {});
    if ('error' in r) throw new BadRequestException(r.error);
    await this.referencia(company, r.datos);
    return r.datos;
  }

  /** Comprueba que la liga sea de la empresa y la devuelve en palabras. */
  private async referencia(company: number, d: DocumentoLimpio): Promise<string | null> {
    if (d.proyectoId) {
      const p = await this.prisma.operationalProject.findFirst({ where: { id: d.proyectoId, companyId: company, deletedAt: null }, select: { title: true } });
      if (!p) throw new BadRequestException('Ese proyecto no existe.');
      return p.title;
    }
    if (d.clienteFinalId) {
      const c = await this.prisma.clienteFinal.findFirst({ where: { id: d.clienteFinalId, companyId: company }, select: { nombre: true } });
      if (!c) throw new BadRequestException('Ese cliente final no existe.');
      return c.nombre;
    }
    if (d.servicioClienteId) {
      const n = await nombreServicio(this.prisma, company, d.servicioClienteId, d.servicioTicketId);
      if (!n) throw new BadRequestException('Ese cliente de servicio no existe.');
      return n;
    }
    return null;
  }

  private async borradorPropio(actor: ActorDocumentos, company: number, id: number) {
    const d = await this.prisma.documento.findFirst({ where: { id, companyId: company, deletedAt: null } });
    if (!d) throw new NotFoundException('Documento no encontrado');
    if (d.estado !== 'BORRADOR') throw new BadRequestException('El documento ya se emitió: ya no se cambia. Haz uno nuevo.');
    if (!puedeCambiarlo(actor, d.createdById)) throw new ForbiddenException('Solo quien lo hizo puede cambiar este borrador.');
    return d;
  }

  private async autores(ids: number[]) {
    const unicos = [...new Set(ids)];
    if (!unicos.length) return new Map<number, { id: number; nombre: string; avatarUrl: string | null; puesto: string | null }>();
    const usuarios = await this.prisma.user.findMany({ where: { id: { in: unicos } }, ...autor });
    return new Map(usuarios.map((u) => [u.id, u]));
  }
}
