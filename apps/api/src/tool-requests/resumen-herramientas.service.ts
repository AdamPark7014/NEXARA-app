import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { workDateKey } from '../common/time/workday.js';
import { diaDePrestamo, diasEnPalabras, diasTarde } from './plazo-prestamo.js';
import { canManageTools } from './tools-access.js';
import {
  estadoDelKit,
  estorboParaEntregar,
  paraQue,
  poseedores,
  type PersonaDeHerramienta,
  type Poseedor,
} from './resumen-herramientas.js';

type Quien = { id: number; email?: string | null };

const PERSONA = { select: { id: true, nombre: true, avatarUrl: true } } as const;
const PROPOSITO = {
  destino: true,
  proyecto: { select: { title: true } },
  servicioCliente: { select: { nombre: true } },
  activity: { select: { anNumber: true, titulo: true } },
} as const;

/**
 * Lo que se ve al abrir Herramientas: cuántas hay, quién espera respuesta, qué no ha vuelto y cómo está el kit de
 * cada quien. Lo lee quien administra y quien solo consulta el inventario; `puede` dice qué botones le tocan.
 */
@Injectable()
export class ResumenHerramientasService {
  constructor(private readonly prisma: PrismaService) {}

  async resumen(quien: Quien, companyId?: number | null, ahora: Date = new Date()) {
    const tenantId = requireCompanyId(companyId);
    const deLaEmpresa = companyWhere(tenantId);
    const hoy = workDateKey(ahora);

    const [total, enReparacion, vivos, solicitudes, renovaciones, asignaciones] = await Promise.all([
      this.prisma.toolInventoryItem.count({ where: { ...deLaEmpresa, status: { not: 'RETIRED' } } }),
      this.prisma.toolInventoryItem.count({ where: { ...deLaEmpresa, status: 'IN_REPAIR' } }),
      this.prestamosVivos(tenantId),
      this.prisma.toolRequest.findMany({
        where: { ...deLaEmpresa, status: 'PENDING' },
        select: {
          id: true,
          toolName: true,
          model: true,
          serialNumber: true,
          generalPhotoUrl: true,
          reason: true,
          startDate: true,
          expectedReturnDate: true,
          requestDate: true,
          usuario: PERSONA,
          inventoryItem: { select: { id: true, status: true } },
          ...PROPOSITO,
        },
        orderBy: { requestDate: 'asc' },
      }),
      this.prisma.toolRenewal.count({ where: { ...deLaEmpresa, status: 'PENDING' } }),
      this.prisma.toolKitAssignment.findMany({
        where: { ...deLaEmpresa, isActive: true },
        select: {
          inventoryItemId: true,
          proximaInspeccion: true,
          user: PERSONA,
          _count: { select: { events: { where: { resolution: 'PENDING' } } } },
        },
      }),
    ]);

    const laTrae = poseedores(vivos, asignaciones, hoy);
    const prestadas = vivos.filter((p) => p.status === 'IN_USE');
    const tarde = prestadas.filter((p) => diasTarde(p.expectedReturnDate, hoy) > 0);
    const avisos = tarde.length ? await this.ultimosAvisos(tarde.map((p) => p.id)) : new Map<number, string>();
    const kits = this.kitsPorPersona(asignaciones, hoy);
    const administra = canManageTools(quien.email);

    return {
      hoy,
      cifras: {
        total,
        enReparacion,
        prestadas: prestadas.length,
        porEntregar: vivos.length - prestadas.length,
        porAprobar: solicitudes.length,
        renovaciones,
        tarde: tarde.length,
        personasConKit: kits.length,
      },
      porAprobar: solicitudes.map((p) => ({
        id: p.id,
        herramienta: p.toolName,
        modelo: p.model,
        serie: p.serialNumber,
        foto: p.generalPhotoUrl,
        persona: p.usuario,
        motivo: p.reason,
        desde: diaDePrestamo(p.startDate),
        hasta: diaDePrestamo(p.expectedReturnDate),
        pedidaEl: p.requestDate.toISOString(),
        para: paraQue(p),
        estorbo: estorboParaEntregar(p.inventoryItem?.status, p.inventoryItem ? laTrae.get(p.inventoryItem.id) : undefined, hoy),
        // Nadie se aprueba su propia herramienta: la del encargado la aprueba dirección.
        esMia: p.usuario.id === quien.id && !isCeoEquivalentEmail(quien.email),
      })),
      tarde: tarde.map((p) => ({
        id: p.id,
        herramienta: p.toolName,
        modelo: p.model,
        persona: p.usuario,
        vuelve: diaDePrestamo(p.expectedReturnDate),
        dias: diasTarde(p.expectedReturnDate, hoy),
        para: paraQue(p),
        avisadoEl: avisos.get(p.id) ?? null,
        esMia: p.usuario.id === quien.id && !isCeoEquivalentEmail(quien.email),
      })),
      kits,
      puede: { administrar: administra },
    };
  }

  /** Cada renglón del inventario, con quién lo trae: antes solo lo sabía quien administraba los kits. */
  async conPoseedor<T extends { id: number }>(
    items: T[],
    companyId?: number | null,
    ahora: Date = new Date(),
  ): Promise<Array<T & { poseedor: Poseedor | null; yaPedida: boolean; pedidaPara: string | null }>> {
    if (items.length === 0) return [];
    const tenantId = requireCompanyId(companyId);
    const [vivos, kits, pedidas] = await Promise.all([
      this.prestamosVivos(tenantId),
      this.prisma.toolKitAssignment.findMany({
        where: { ...companyWhere(tenantId), isActive: true },
        select: { inventoryItemId: true, user: PERSONA },
      }),
      // Pedida y sin contestar: sigue en almacén, pero ya no se puede pedir (28-12-2026: decía «Disponible»).
      this.prisma.toolRequest.findMany({
        where: { ...companyWhere(tenantId), status: 'PENDING', inventoryItemId: { not: null } },
        select: { inventoryItemId: true, startDate: true, expectedReturnDate: true, usuario: { select: { nombre: true } } },
      }),
    ]);
    const conSolicitud = new Map(
      // Aquí ya se ve quién trae cada pieza: también quién la pidió («Ana, 30 dic al 2 ene»).
      pedidas.map((p) => [p.inventoryItemId, [p.usuario?.nombre?.trim().split(/\s+/)[0], diasEnPalabras(p.startDate, p.expectedReturnDate)].filter(Boolean).join(', ')]),
    );
    const mapa = poseedores(vivos, kits, workDateKey(ahora));
    return items.map((item) => ({ ...item, poseedor: mapa.get(item.id) ?? null, yaPedida: conSolicitud.has(item.id), pedidaPara: conSolicitud.get(item.id) ?? null }));
  }

  private prestamosVivos(tenantId: number) {
    return this.prisma.toolRequest.findMany({
      where: { ...companyWhere(tenantId), status: { in: ['APPROVED', 'IN_USE'] } },
      select: {
        id: true,
        inventoryItemId: true,
        status: true,
        toolName: true,
        model: true,
        expectedReturnDate: true,
        usuario: PERSONA,
        ...PROPOSITO,
      },
      orderBy: { expectedReturnDate: 'asc' },
    });
  }

  /** Cuándo se le recordó por última vez a quien va tarde (a mano o por el aviso diario). */
  private async ultimosAvisos(ids: number[]): Promise<Map<number, string>> {
    const filas = await this.prisma.toolRequestNotification.findMany({
      where: { toolRequestId: { in: ids }, type: 'TOOL_EXPIRATION_DUE' },
      select: { toolRequestId: true, sentAt: true },
      orderBy: { sentAt: 'asc' },
    });
    return new Map(filas.map((f) => [f.toolRequestId, f.sentAt.toISOString()]));
  }

  private kitsPorPersona(
    asignaciones: Array<{ user: PersonaDeHerramienta; proximaInspeccion: Date | null; _count: { events: number } }>,
    hoy: string,
  ) {
    const porPersona = new Map<number, { persona: PersonaDeHerramienta; piezas: number; reportes: number; proxima: string | null }>();
    for (const a of asignaciones) {
      const k = porPersona.get(a.user.id) ?? { persona: a.user, piezas: 0, reportes: 0, proxima: null };
      k.piezas += 1;
      k.reportes += a._count.events;
      // `proximaInspeccion` es un día suelto, guardado a medianoche UTC.
      const dia = a.proximaInspeccion ? a.proximaInspeccion.toISOString().slice(0, 10) : null;
      if (dia && (!k.proxima || dia < k.proxima)) k.proxima = dia;
      porPersona.set(a.user.id, k);
    }
    const urgencia = { REPORTES: 0, REVISION_VENCIDA: 1, REVISION_PROXIMA: 2, COMPLETO: 3 } as const;
    return [...porPersona.values()]
      .map((k) => ({
        persona: k.persona,
        piezas: k.piezas,
        estado: estadoDelKit({ reportes: k.reportes, proximaInspeccion: k.proxima }, hoy),
      }))
      .sort((a, b) => urgencia[a.estado.clase] - urgencia[b.estado.clase] || a.persona.nombre.localeCompare(b.persona.nombre, 'es'));
  }
}
