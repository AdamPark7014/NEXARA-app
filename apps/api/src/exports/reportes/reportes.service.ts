import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { PLATFORM_OWNER_EMAIL, esExterna } from '../../common/platform-accounts.js';
import { checkUrlAccess } from '../../common/rbac/url-matrix.js';
import { workDateKey } from '../../common/time/workday.js';
import { ACCESOS, tieneAcceso, whereProyectosQueLlevo } from '../../common/visibilidad/visibilidad.js';
import { ExcelExportService } from '../../common/excel-export.service.js';
import { crearReporteTablasPdf } from '../../common/pdf/reporte-tablas-pdf.js';
import { esContadora, esGestora } from '../../gestion-viaticos/gestion-viaticos.helpers.js';
import { accesoVehiculos } from '../../vehicles/acceso-vehiculos.js';
import { puedeVender, veTodoElEquipo } from '../../crm/crm-reglas.js';
import { nivelServicio } from '../../servicios/servicios-reglas.js';
import { administraPersonal } from '../../users/user-creation-policy.js';
import { esDeTodaLaEmpresa } from '../../me/equipo-alcance.js';
import { TeamBoardService } from '../../me/team-board.service.js';
import { KpisEquipoService } from '../../me/kpis-equipo.service.js';
import { ProyectosProfesionalService } from '../../projects/proyectos-profesional.service.js';
import { papelEnProyecto } from '../../projects/mi-papel.js';
import { CostosProyectoService } from '../../costos/costos-proyecto.service.js';
import {
  fichaDe,
  leerPeriodo,
  nombreDeArchivo,
  periodoLegible,
  puedeDescargar,
  reportesPara,
  type AlcanceReportes,
  type ClaveReporte,
  type FormatoReporte,
  type Periodo,
} from './catalogo.js';
import { alcanceDeReportes, type QuienReporta } from './alcance.js';
import type { ReporteArmado } from './armado.js';
import { armarActividades, armarAsistencia, armarIndicadores, desdeQueSeChecaEn, justificacionesDe } from './datos-personas.js';
import { sinMargenAjeno } from '../../common/rbac/solo-lo-suyo.js';
import { armarCotizaciones, armarFacturas, armarProyectos, armarVehiculos, armarViaticos } from './datos-dinero.js';
import { armarEvidencias, pdfDeEvidencias } from './datos-evidencias.js';
import { armarClientes, armarUsuarios } from './datos-padrones.js';

export type QuienDescarga = QuienReporta & { nombre: string | null; orgRoleKey: string | null };

export type ArchivoReporte = { buffer: Buffer; nombre: string; tipo: string };

const TIPO_DE_ARCHIVO: Record<FormatoReporte, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

/** Cuántas descargas recientes se enseñan. */
const RECIENTES = 6;

/** Los proyectos que tuvieron vida en el periodo: ya existían antes de que acabara y no habían cerrado antes de que empezara. */
export function vivioEnElPeriodo(
  x: { status: string; createdAt: Date; startDate: Date | null; actualStartDate?: Date | null; endDate: Date | null; actualEndDate?: Date | null; archivadoAt?: Date | null; updatedAt: Date },
  p: Periodo,
): boolean {
  const nacio = [x.createdAt, x.startDate, x.actualStartDate].filter((d): d is Date => Boolean(d)).map((d) => workDateKey(d)).sort()[0];
  if (nacio > p.hasta) return false;
  const cerrado = x.status === 'COMPLETED' || x.status === 'CANCELLED' || Boolean(x.archivadoAt);
  if (!cerrado) return true;
  return workDateKey(x.actualEndDate ?? x.archivadoAt ?? x.updatedAt) >= p.desde;
}

@Injectable()
export class ReportesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly excel: ExcelExportService,
    private readonly tablero: TeamBoardService,
    private readonly kpis: KpisEquipoService,
    private readonly proyectos: ProyectosProfesionalService,
    private readonly costos: CostosProyectoService,
  ) {}

  private async quien(user: any): Promise<QuienDescarga> {
    const id = Number(user?.id);
    if (!Number.isInteger(id) || id <= 0) throw new ForbiddenException('Entra con tu cuenta para descargar reportes.');
    const fila = await this.prisma.user.findUnique({ where: { id }, select: { nombre: true, email: true, puesto: true, role: { select: { orgRoleKey: true } } } });
    return {
      id,
      nombre: fila?.nombre ?? null,
      email: user.email ?? fila?.email ?? null,
      puesto: fila?.puesto ?? null,
      roleKey: user.roleKey ?? null,
      orgRoleKey: fila?.role?.orgRoleKey ?? null,
      isSuperAdmin: Boolean(user.isSuperAdmin),
      accesos: Array.isArray(user.accesos) ? user.accesos : [],
      permissions: Array.isArray(user.permissions) ? user.permissions : [],
    };
  }

  private direccion(q: QuienDescarga): boolean {
    return q.isSuperAdmin || q.roleKey === 'ceo';
  }

  /** Ve todos los proyectos: dirección, contabilidad y el supervisor general. Los demás, los que llevan. */
  private veTodosLosProyectos(q: QuienDescarga): boolean {
    return this.direccion(q) || q.roleKey === 'dir_operaciones' || esContadora(q);
  }

  /**
   * «Cada quien ve solo sus cotizaciones, excepto dirección, o las que le compartieron» (Adam, 20-11-2026). Un Excel con
   * todas se va de la plataforma, así que aquí la regla vale siempre, también con el interruptor de visibilidad apagado.
   */
  private cotizacionesDe(q: QuienDescarga): { donde: Prisma.CotizacionWhereInput; todas: boolean; margenSoloDe?: number } {
    const suMargen = sinMargenAjeno(q) ? { margenSoloDe: q.id } : {};
    if (this.direccion(q) || tieneAcceso(q, ACCESOS.COTIZACIONES_VER_TODAS)) return { donde: {}, todas: true, ...suMargen };
    return { donde: { OR: [{ createdById: q.id }, { asignadoAId: q.id }, { participantes: { some: { userId: q.id } } }] }, todas: false, ...suMargen };
  }

  private async alcance(q: QuienDescarga, companyId: number): Promise<AlcanceReportes> {
    const [{ companyWide, scoped }, lleva] = await Promise.all([
      this.tablero.resolveScope(q as any, companyId),
      this.veTodosLosProyectos(q)
        ? Promise.resolve(1)
        : this.prisma.operationalProject.count({ where: { AND: [{ companyId, deletedAt: null }, whereProyectosQueLlevo(q.id)] } }),
    ]);
    return alcanceDeReportes(q, { tieneEquipo: companyWide || scoped.some((u) => u.id !== q.id), llevaProyectos: lleva > 0 });
  }

  /** La pantalla: qué puede descargar esta persona y lo último que descargó. */
  async pantalla(user: any, companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const q = await this.quien(user);
    const [alcance, bitacora] = await Promise.all([
      this.alcance(q, cid),
      this.prisma.auditLog.findMany({
        where: { entityType: 'Reporte', action: 'descarga', userId: q.id, companyId: cid },
        orderBy: { id: 'desc' },
        take: 40,
        select: { changes: true, createdAt: true },
      }),
    ]);
    const suyos = reportesPara(alcance);
    const recientes: Array<{ clave: ClaveReporte; titulo: string; desde: string | null; hasta: string | null; formato: FormatoReporte; at: string }> = [];
    const vistas = new Set<string>();
    for (const b of bitacora) {
      const c = (b.changes ?? {}) as { clave?: string; desde?: string | null; hasta?: string | null; formato?: string };
      // Si su puesto cambió, lo que ya no puede bajar tampoco se ofrece aquí.
      const ficha = suyos.find((r) => r.clave === c.clave);
      if (!ficha || !ficha.formatos.includes(c.formato as FormatoReporte)) continue;
      const llave = [c.clave, c.desde, c.hasta, c.formato].join('|');
      if (vistas.has(llave)) continue;
      vistas.add(llave);
      recientes.push({ clave: ficha.clave, titulo: ficha.titulo, desde: c.desde ?? null, hasta: c.hasta ?? null, formato: c.formato as FormatoReporte, at: b.createdAt.toISOString() });
      if (recientes.length === RECIENTES) break;
    }
    return { reportes: suyos, recientes, hoy: workDateKey(new Date()) };
  }

  async descargar(user: any, companyId: number | null, clave: string, pedido: { desde?: string; hasta?: string; formato?: string }): Promise<ArchivoReporte> {
    const ficha = fichaDe(clave);
    if (!ficha) throw new NotFoundException('Ese reporte no existe.');
    const formato = (pedido.formato ?? ficha.formatos[0]) as FormatoReporte;
    if (!ficha.formatos.includes(formato)) {
      throw new BadRequestException(`«${ficha.titulo}» sale en ${ficha.formatos.map((f) => (f === 'pdf' ? 'PDF' : 'Excel')).join(' o ')}.`);
    }
    const cid = requireCompanyId(companyId);
    const q = await this.quien(user);
    if (!puedeDescargar(ficha.clave, await this.alcance(q, cid))) {
      throw new ForbiddenException(`«${ficha.titulo}» no está en lo que tu puesto puede ver.`);
    }
    let periodo: Periodo | null = null;
    if (ficha.conPeriodo) {
      try {
        periodo = leerPeriodo(pedido.desde, pedido.hasta, ficha.topeDias);
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
    }
    const ahora = new Date();
    const hoy = workDateKey(ahora);
    const sinNada = () => new NotFoundException(periodo ? 'No hay nada en ese periodo. Prueba con otras fechas.' : 'Todavía no hay nada que descargar.');

    let buffer: Buffer;
    let filas: number;
    if (ficha.clave === 'evidencias' && formato === 'pdf') {
      const pdf = await pdfDeEvidencias(this.prisma, cid, periodo!, await this.genteDeEvidencias(q, cid), ahora);
      if (!pdf) throw sinNada();
      buffer = pdf.archivo;
      filas = pdf.filas;
    } else {
      const armado = await this.armar(ficha.clave, q, cid, periodo, ahora);
      if (!armado.filas) throw sinNada();
      filas = armado.filas;
      const subtitulo = periodo ? periodoLegible(periodo) : `Al ${hoy.split('-').reverse().join('/')}`;
      buffer =
        formato === 'pdf' && armado.pdf
          ? await crearReporteTablasPdf({
              titulo: ficha.titulo,
              subtitulo: ficha.descripcion.replace(/\.$/, ''),
              acento: armado.pdf.acento,
              meta: [
                { label: 'Periodo', value: subtitulo },
                ...(q.nombre ? [{ label: 'Lo descargó', value: q.nombre }] : []),
              ],
              generadoEn: ahora,
              cifras: armado.pdf.cifras,
              secciones: armado.pdf.secciones,
              notas: armado.pdf.notas ?? armado.notas,
            })
          : await this.excel.exportarReporte({ ...armado.hojas[0], hojasExtra: armado.hojas.slice(1), notas: armado.notas, generadoPor: q.nombre, generadoEn: ahora });
    }
    // La bitácora de «Descargas recientes». Si no se pudo anotar, el archivo igual se entrega.
    await this.prisma.auditLog
      .create({
        data: {
          entityType: 'Reporte',
          entityId: 0,
          action: 'descarga',
          userId: q.id,
          companyId: cid,
          changes: { clave: ficha.clave, desde: periodo?.desde ?? null, hasta: periodo?.hasta ?? null, formato, filas },
        },
      })
      .catch(() => undefined);
    return { buffer, nombre: nombreDeArchivo(ficha.clave, formato, periodo, hoy), tipo: TIPO_DE_ARCHIVO[formato] };
  }

  /** De quién puede bajar evidencias: su gente y lo suyo; dirección, de todos. */
  private async genteDeEvidencias(q: QuienDescarga, companyId: number): Promise<number[] | null> {
    const { companyWide, scoped } = await this.tablero.resolveScope(q as any, companyId);
    return companyWide && this.direccion(q) ? null : [...new Set([q.id, ...scoped.map((u) => u.id)])];
  }

  /** El periodo sin los días de antes de que se registrara asistencia; `null` si todo el periodo es de antes. */
  private async desdeLaPrimeraChecada(companyId: number, p: Periodo): Promise<Periodo | null> {
    const primera = await desdeQueSeChecaEn(this.prisma, companyId);
    if (!primera || primera > p.hasta) return null;
    return { desde: primera > p.desde ? primera : p.desde, hasta: p.hasta };
  }

  private async armar(clave: ClaveReporte, q: QuienDescarga, companyId: number, periodo: Periodo | null, ahora: Date): Promise<ReporteArmado> {
    const p = periodo as Periodo;
    const dia = `Al ${workDateKey(ahora).split('-').reverse().join('/')}`;
    switch (clave) {
      case 'actividades': {
        // Dirección y Recursos Humanos: toda la empresa, también lo de quien ya no está.
        if (esDeTodaLaEmpresa(q)) return armarActividades(this.prisma, companyId, p, null, ahora);
        const { scoped } = await this.tablero.resolveScope(q as any, companyId);
        return armarActividades(this.prisma, companyId, p, new Map(scoped.map((u) => [u.id, u.nombre])), ahora);
      }
      case 'asistencia': {
        const contado = await this.desdeLaPrimeraChecada(companyId, p);
        if (!contado) return { hojas: [], filas: 0 };
        const equipo = await this.kpis.getEquipo(q as any, companyId, contado, null, { conDias: true });
        return armarAsistencia(equipo, await justificacionesDe(this.prisma, companyId, contado, equipo.personas.map((x) => x.persona.id)), contado, p, ahora);
      }
      case 'indicadores': {
        const contado = await this.desdeLaPrimeraChecada(companyId, p);
        if (!contado) return { hojas: [], filas: 0 };
        return armarIndicadores(await this.kpis.getEquipo(q as any, companyId, contado, null, {}), contado, p);
      }
      case 'evidencias':
        return armarEvidencias(this.prisma, companyId, p, await this.genteDeEvidencias(q, companyId));
      case 'viaticos':
        return armarViaticos(this.prisma, companyId, p);
      case 'vehiculos':
        return armarVehiculos(this.prisma, companyId, p);
      case 'cotizaciones':
        return armarCotizaciones(this.prisma, companyId, p, this.cotizacionesDe(q));
      case 'proyectos':
        return this.armarProyectos(q, companyId, p);
      case 'facturas':
        return armarFacturas(this.prisma, companyId, p, ahora);
      case 'clientes':
        return armarClientes(
          this.prisma,
          { companyId, userId: q.id, servicios: nivelServicio(q) !== 'ninguno', vende: puedeVender(q), todasLasVentas: veTodoElEquipo(q) },
          dia,
        );
      case 'usuarios':
        return armarUsuarios(this.prisma, companyId, dia);
    }
  }

  private async armarProyectos(q: QuienDescarga, companyId: number, p: Periodo): Promise<ReporteArmado> {
    const visibles = this.veTodosLosProyectos(q) ? undefined : whereProyectosQueLlevo(q.id);
    const [vivos, archivados] = await Promise.all([
      this.proyectos.listar({ incluirCancelados: true }, companyId, visibles),
      this.proyectos.listar({ incluirCancelados: true, archivo: true }, companyId, visibles),
    ]);
    const lista = [...vivos, ...archivados].filter((x: any) => vivioEnElPeriodo(x, p));
    const conDinero = new Set(lista.filter((x: any) => papelEnProyecto(q, x).veDinero).map((x: any) => x.id as number));
    const costos = conDinero.size ? await this.costos.lista(companyId, q as any, true, { paraReporte: true }) : null;
    const porId = new Map((costos?.proyectos ?? []).map((c) => [c.id, c]));
    return armarProyectos(
      lista.map((x: any) => {
        const c = conDinero.has(x.id) ? porId.get(x.id) : undefined;
        return { ...x, dinero: c ? { costo: c.costo, costoCotizado: c.costoCotizado ?? null, venta: c.venta, margenPct: c.margen?.pct ?? null } : null };
      }),
      p,
    );
  }
}

