import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { soloSusTareas } from '../../common/rbac/solo-lo-suyo.js';
import {
  EQUIPOS_BASE,
  FAMILIAS_EQUIPO,
  coincide,
  familiaEquipo,
  sinAcentos,
  valoresValidos,
} from './familias-equipo.js';
import { camposDeEquipo, camposDeEvidenciaPorEquipo, esPorEquipo, type EquipoParaCampos } from './mantenimiento-por-equipo.js';

export type EquipoDelCatalogo = {
  /** `base-3` o `emp-12`. */
  clave: string;
  familia: string;
  nombre: string;
  marca: string;
  modelo: string;
  base: boolean;
};

export type EquipoEntrada = { clave?: string | null; familia?: string; nombre?: string; cantidad?: number };

type QuienPide = { id?: number | null; permissions?: string[] | null; isSuperAdmin?: boolean | null; roleKey?: string | null; email?: string | null };

const MAX_EQUIPOS = 40;

@Injectable()
export class EquiposActividadService {
  constructor(private readonly prisma: PrismaService) {}

  private get catalogoRepo() {
    return (this.prisma as any).equipoCatalogo;
  }

  private get equiposRepo() {
    return (this.prisma as any).actividadEquipo;
  }

  /** Base + los de la empresa, filtrados por texto y familia. Lo de la empresa va primero: es lo que usan. */
  async catalogo(companyId: number | null | undefined, q = '', familia?: string | null) {
    const tenantId = requireCompanyId(companyId);
    const propios = await this.catalogoRepo.findMany({
      where: { companyId: tenantId, archivadoAt: null, ...(familiaEquipo(familia) ? { familia } : {}) },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });
    const deEmpresa: EquipoDelCatalogo[] = propios.map((e: any) => ({
      clave: `emp-${e.id}`,
      familia: e.familia,
      nombre: e.nombre,
      marca: e.marca ?? '',
      modelo: e.modelo ?? '',
      base: false,
    }));
    const base: EquipoDelCatalogo[] = EQUIPOS_BASE.filter((b) => !familiaEquipo(familia) || b.familia === familia).map((b) => ({
      ...b,
      marca: '',
      modelo: '',
      base: true,
    }));
    const nombreFamilia = (c: string) => familiaEquipo(c)?.nombre ?? '';
    const equipos = [...deEmpresa, ...base]
      .filter((e) => coincide(q, [e.nombre, e.marca, e.modelo, nombreFamilia(e.familia)]))
      .slice(0, 40);
    return { familias: FAMILIAS_EQUIPO, equipos };
  }

  /** «Agregar otro»: lo da de alta en el catálogo de la empresa. Si ya existe igual, devuelve ese. */
  async agregar(companyId: number | null | undefined, userId: number, entrada: { familia?: string; nombre?: string; marca?: string; modelo?: string }) {
    const tenantId = requireCompanyId(companyId);
    const familia = familiaEquipo(entrada.familia);
    if (!familia) throw new BadRequestException('Elige la familia del equipo.');
    const nombre = String(entrada.nombre ?? '').trim().slice(0, 120);
    if (nombre.length < 2) throw new BadRequestException('Escribe el nombre del equipo.');
    const marca = String(entrada.marca ?? '').trim().slice(0, 80);
    const modelo = String(entrada.modelo ?? '').trim().slice(0, 120);
    const llave = sinAcentos(`${nombre}|${marca}|${modelo}`);
    const mismos = await this.catalogoRepo.findMany({ where: { companyId: tenantId, familia: familia.clave, archivadoAt: null }, take: 500 });
    const igual = mismos.find((e: any) => sinAcentos(`${e.nombre}|${e.marca}|${e.modelo}`) === llave);
    const fila =
      igual ??
      (await this.catalogoRepo.create({
        data: { companyId: tenantId, familia: familia.clave, nombre, marca, modelo, creadoPorId: userId || null },
      }));
    return { clave: `emp-${fila.id}`, familia: fila.familia, nombre: fila.nombre, marca: fila.marca, modelo: fila.modelo, base: false };
  }

  private async actividad(activityId: number, companyId: number | null | undefined) {
    const tenantId = requireCompanyId(companyId);
    const a = await this.prisma.activity.findFirst({
      where: { id: activityId, ...companyWhere(tenantId) },
      select: { id: true, companyId: true, responsableId: true, tipoClave: true },
    });
    assertCompanyAccess(a, tenantId, 'Actividad');
    return a! as { id: number; companyId: number; responsableId: number | null; tipoClave?: string | null };
  }

  /** Equipos de la actividad con los campos que pide su familia. */
  async deActividad(activityId: number, companyId: number | null | undefined) {
    const a = await this.actividad(activityId, companyId);
    const filas = await this.equiposRepo.findMany({ where: { activityId: a.id, companyId: a.companyId }, orderBy: [{ orden: 'asc' }, { id: 'asc' }] });
    return filas.map((f: any) => ({
      id: f.id,
      clave: f.equipoId ? `emp-${f.equipoId}` : f.equipoBase,
      familia: f.familia,
      nombre: f.nombre,
      cantidad: f.cantidad,
      // Mantenimiento e inventario (21-12-2026) suman marca, modelo, estado y lo que se le hizo.
      campos: camposDeEquipo(f.familia, a.tipoClave),
      valores: Array.isArray(f.valores) ? f.valores : [],
    }));
  }

  /** Reemplaza la lista. Lo que ya se llenó en sitio se conserva si el equipo sigue (mismo nombre). */
  async reemplazar(activityId: number, companyId: number | null | undefined, entrada: unknown, soloPropiaDe: number | null = null) {
    const a = await this.actividad(activityId, companyId);
    if (soloPropiaDe != null) {
      const propia = await this.prisma.activity.findFirst({
        where: { id: a.id, creadoPorId: soloPropiaDe, responsableId: soloPropiaDe },
        select: { id: true },
      });
      const empezada = await this.prisma.activityEvidence.findFirst({
        where: { activityId: a.id, entryPhotoUploadedAt: { not: null } },
        select: { id: true },
      });
      if (!propia || empezada) {
        throw new ForbiddenException('Los equipos los define quien asigna; tú solo en tu propia actividad antes de empezarla.');
      }
    }
    if (!Array.isArray(entrada)) throw new BadRequestException('Manda la lista de equipos.');
    if (entrada.length > MAX_EQUIPOS) throw new BadRequestException(`Máximo ${MAX_EQUIPOS} equipos por actividad.`);
    const items = (entrada as EquipoEntrada[])
      .map((e) => {
        const nombre = String(e?.nombre ?? '').trim().slice(0, 200);
        const familia = familiaEquipo(e?.familia)?.clave ?? 'otros';
        const cantidad = Math.max(1, Math.min(200, Math.round(Number(e?.cantidad) || 1)));
        const clave = typeof e?.clave === 'string' ? e.clave : null;
        const equipoId = clave?.startsWith('emp-') ? Number(clave.slice(4)) || null : null;
        const equipoBase = clave?.startsWith('base-') ? clave.slice(0, 16) : null;
        return nombre ? { nombre, familia, cantidad, equipoId, equipoBase } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const previos = await this.equiposRepo.findMany({ where: { activityId: a.id, companyId: a.companyId } });
    const valoresPrevios = new Map<string, unknown[]>(
      previos.map((p: any) => [sinAcentos(p.nombre), Array.isArray(p.valores) ? p.valores : []]),
    );
    await this.prisma.$transaction(async (tx: any) => {
      await tx.actividadEquipo.deleteMany({ where: { activityId: a.id, companyId: a.companyId } });
      for (const [orden, it] of items.entries()) {
        const valores = (valoresPrevios.get(sinAcentos(it.nombre)) ?? []).slice(0, it.cantidad);
        await tx.actividadEquipo.create({
          data: { companyId: a.companyId, activityId: a.id, ...it, orden, valores: valores as any },
        });
      }
      if (esPorEquipo(a.tipoClave)) await this.camposPorEquipo(tx, a, previos, items);
    });
    return this.deActividad(a.id, a.companyId);
  }

  /**
   * Mantenimiento e inventario (Adam, 21-12-2026): cada unidad pide sus fotos con nombre. Se quitan los campos que
   * generó la lista anterior y aún no tienen fotos, y se crean los de la lista nueva (los que ya existen se quedan).
   */
  private async camposPorEquipo(
    tx: any,
    a: { id: number; companyId: number; tipoClave?: string | null },
    previos: EquipoParaCampos[],
    nuevos: EquipoParaCampos[],
  ) {
    const antes = camposDeEvidenciaPorEquipo(previos, a.tipoClave).map((c) => c.nombre);
    const despues = camposDeEvidenciaPorEquipo(nuevos, a.tipoClave);
    if (antes.length) {
      await tx.activityEvidenceField.deleteMany({
        where: { activityId: a.id, companyId: a.companyId, nombre: { in: antes }, fotos: { none: {} } },
      });
    }
    if (!despues.length) return;
    const ultimo = await tx.activityEvidenceField.findFirst({
      where: { activityId: a.id, companyId: a.companyId },
      orderBy: { orden: 'desc' },
      select: { orden: true },
    });
    const desde = ultimo ? Number(ultimo.orden) + 1 : 0;
    await tx.activityEvidenceField.createMany({
      data: despues.map((c, i) => ({
        activityId: a.id,
        companyId: a.companyId,
        nombre: c.nombre,
        momentos: c.momentos,
        notas: c.notas,
        orden: desde + i,
      })),
      skipDuplicates: true,
    });
  }

  /**
   * Lo que el técnico llena en sitio de un equipo, una entrada por unidad. Solo quien está en la actividad
   * (responsable o asignado) o quien revisa evidencias.
   */
  async guardarValores(activityId: number, filaId: number, companyId: number | null | undefined, quien: QuienPide, valores: unknown) {
    const a = await this.actividad(activityId, companyId);
    const permisos = quien.permissions ?? [];
    const revisa =
      quien.isSuperAdmin || (!soloSusTareas(quien) && (permisos.includes(PERMISSIONS.EVIDENCES_REVIEW) || permisos.includes(PERMISSIONS.ACTIVITIES_MANAGE)));
    if (!revisa) {
      const esResponsable = a.responsableId != null && Number(a.responsableId) === Number(quien.id);
      const asignado = esResponsable
        ? true
        : await this.prisma.activityAssignee.findFirst({
            where: { activityId: a.id, userId: Number(quien.id) || -1, retiradoAt: null, ...companyWhere(a.companyId) },
            select: { id: true },
          });
      if (!asignado) throw new ForbiddenException('No estás en esta actividad.');
    }
    const fila = await this.equiposRepo.findFirst({ where: { id: filaId, activityId: a.id, companyId: a.companyId } });
    if (!fila) throw new NotFoundException('Ese equipo no está en la actividad.');
    if (!Array.isArray(valores)) throw new BadRequestException('Manda una entrada por unidad.');
    const campos = camposDeEquipo(fila.familia, a.tipoClave);
    const limpios = valores.slice(0, fila.cantidad).map((v) => valoresValidos(fila.familia, v, campos));
    await this.equiposRepo.update({ where: { id: fila.id }, data: { valores: limpios as any } });
    return { id: fila.id, valores: limpios };
  }
}
