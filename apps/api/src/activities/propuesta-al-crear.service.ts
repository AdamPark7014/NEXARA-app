/**
 * Lo que «Asignar con IA» propuso dar de alta junto con la actividad: el cliente que no existía y el proyecto que no
 * estaba abierto (Adam, 18-12-2026: «si no existe, para que lo agregue», y 27-12-2026: «sigue dejándote elegir»).
 *
 * Vive en la API para que valga igual en las apps instaladas, que no saben abrir proyectos. Usa las mismas puertas que el
 * alta a mano: `altaRapida` del padrón y `alta-rapida-access.ts` para el proyecto. Con un proyecto o un cliente ya
 * elegidos no abre nada.
 */
import { ForbiddenException, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ALTA_RAPIDA_PROHIBIDA, puedeAltaRapidaDeProyecto } from '../projects/alta-rapida-access.js';
import { gestionaElPadron } from '../ventas/client-access.js';
import { tipoPorClave } from './tipos-actividad.js';
import type { CreateActivityDto } from './dto/create-activity.dto.js';

type Quien = { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean };
type AltaDeProyecto = (
  dto: { title: string; serviceClientId?: number; clienteFinalId?: number; responsableId?: number; startDate?: string; endDate?: string },
  user: Quien,
  companyId: number,
) => Promise<{ id: number; clientId: number }>;
type AltaDeCliente = (dto: Record<string, unknown>, user: Quien, companyId: number) => Promise<{ id: number; serviceClientId?: number | null }>;

export const ALTA_DE_CLIENTE_PROHIBIDA = 'No puedes crear clientes: elige uno que ya exista o solicítalo a tu superior.';

const comparable = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

@Injectable()
export class PropuestaAlCrearService {
  /** Un doble toque, o dos personas del mismo trabajo a la vez, no abren dos proyectos ni dos clientes. */
  private readonly enCurso = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
  ) {}

  async resolver<T extends CreateActivityDto>(dto: T, user: Quien, companyId?: number | null): Promise<T> {
    const { clienteNuevo, proyectoNuevo, proyectoNuevoClienteFinalId, ...resto } = dto;
    const listo = resto as T;
    if (!clienteNuevo && !proyectoNuevo) return listo;
    if (listo.projectId) return listo;
    const area = tipoPorClave(listo.tipoClave)?.area;
    const dePuroProyecto = listo.coreKind === 'proyecto' || listo.coreKind === 'obra';
    // Si en la tarjeta cambiaron el cliente o el tipo, las apps de antes quitan `tipoClave`: la propuesta ya no vale.
    const abre = Boolean(proyectoNuevo?.trim()) && (area === 'proyectos' || (!area && dePuroProyecto));
    const tenantId = requireCompanyId(companyId);
    if (abre && !puedeAltaRapidaDeProyecto(user)) throw new ForbiddenException(ALTA_RAPIDA_PROHIBIDA);

    let clientId = listo.clientId ?? null;
    if (!clientId && clienteNuevo?.trim() && !(abre && proyectoNuevoClienteFinalId)) {
      // «Un usuario normal no puede crear ni proyectos ni clientes; solo puede elegir» (Adam, 27-12-2026).
      if (!(await gestionaElPadron(this.prisma, user))) throw new ForbiddenException(ALTA_DE_CLIENTE_PROHIBIDA);
      const seccion = abre || area === 'proyectos' || dePuroProyecto ? 'PROYECTO' : area === 'servicios' || listo.coreKind === 'servicio' ? 'CORPORATIVO' : 'COMERCIAL';
      const nombre = clienteNuevo.trim();
      clientId = await this.unaVez(`c|${tenantId}|${comparable(nombre)}`, () => this.altaCliente(nombre, seccion, user, tenantId));
    }
    if (!abre) return clientId ? { ...listo, clientId } : listo;
    const clienteFinalId = clientId ? null : (proyectoNuevoClienteFinalId ?? null);
    if (!clientId && !clienteFinalId) return listo;

    const titulo = proyectoNuevo!.trim();
    const proyecto = await this.unaVez(`p|${tenantId}|${clientId ?? `f${clienteFinalId}`}|${comparable(titulo)}`, async () => {
      const ya = await this.proyectoAbierto(titulo, clientId, clienteFinalId, tenantId);
      if (ya) return ya;
      const dia = listo.fechaInicio ? String(listo.fechaInicio) : undefined;
      const creado = await (await this.altaDeProyecto())(
        { title: titulo, ...(clientId ? { serviceClientId: clientId } : { clienteFinalId: clienteFinalId! }), responsableId: listo.responsableId, startDate: dia, endDate: dia },
        user,
        tenantId,
      );
      return { id: creado.id, clientId: creado.clientId };
    });
    return { ...listo, projectId: proyecto.id, clientId: proyecto.clientId };
  }

  /** El que ya se abrió para la otra persona del mismo trabajo, o en un intento anterior que no terminó. */
  private async proyectoAbierto(titulo: string, clientId: number | null, clienteFinalId: number | null, companyId: number): Promise<{ id: number; clientId: number } | null> {
    let cliente = clientId;
    if (!cliente && clienteFinalId) {
      const final = await this.prisma.clienteFinal.findFirst({ where: { id: clienteFinalId, companyId }, select: { origenSalesClientId: true } });
      const ficha = final?.origenSalesClientId
        ? await this.prisma.salesClient.findFirst({ where: { id: final.origenSalesClientId, companyId }, select: { serviceClientId: true } })
        : null;
      cliente = ficha?.serviceClientId ?? null;
    }
    if (!cliente) return null;
    const abiertos = await this.prisma.operationalProject.findMany({
      where: { companyId, clientId: cliente, deletedAt: null, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      select: { id: true, clientId: true, title: true },
    });
    const igual = abiertos.find((p) => comparable(p.title) === comparable(titulo));
    return igual ? { id: igual.id, clientId: igual.clientId } : null;
  }

  private async altaCliente(nombre: string, seccion: 'PROYECTO' | 'CORPORATIVO' | 'COMERCIAL', user: Quien, companyId: number): Promise<number | null> {
    const creado = await (await this.altaDeCliente())(
      { name: nombre, status: 'Activo', tipo: seccion, ...(seccion === 'PROYECTO' ? { altaProyecto: true } : { altaRapida: true }) },
      user,
      companyId,
    );
    return creado.serviceClientId ?? null;
  }

  private async unaVez<T>(clave: string, hacer: () => Promise<T>): Promise<T> {
    const ya = this.enCurso.get(clave) as Promise<T> | undefined;
    if (ya) return ya;
    const promesa = hacer().finally(() => this.enCurso.delete(clave));
    this.enCurso.set(clave, promesa);
    return promesa;
  }

  // Perezosos: esos módulos importan al de actividades.
  private async altaDeProyecto(): Promise<AltaDeProyecto> {
    const { OperationalProjectsService } = await import('../projects/operational-projects.service.js');
    const s = this.moduleRef.get(OperationalProjectsService, { strict: false });
    return (dto, user, companyId) => s.quickCreate(dto as never, user, companyId) as unknown as Promise<{ id: number; clientId: number }>;
  }

  private async altaDeCliente(): Promise<AltaDeCliente> {
    const { VentasService } = await import('../ventas/ventas.service.js');
    const s = this.moduleRef.get(VentasService, { strict: false });
    return (dto, user, companyId) => s.createClient(dto as never, user, companyId) as unknown as Promise<{ id: number; serviceClientId?: number | null }>;
  }
}
