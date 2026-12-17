/**
 * «Ligar» una actividad (Adam, 17-12-2026: «falta asignarla a un proyecto o servicio y operativa o administrativa…
 * que salgan proyectos o clientes o ninguno»). A dónde se mueve y con qué tipo queda; el servicio consulta y guarda.
 *
 * - Proyecto: `projectId` y el cliente de operación de ese proyecto.
 * - Servicio: el cliente de operación, sin proyecto.
 * - Ninguno: Operativo (sin proyecto ni cliente), la regla de `vertienteDe`.
 * - De campo / administrativa se escribe en `coreKind`, la misma lectura de `claseDe`.
 */
import { BadRequestException } from '@nestjs/common';
import type { ClaseActividad } from '../panel-actividades/quien-hace-que.js';
import { canCancelActivity, chainPeopleIds, isChainTopAuthority, type ActivityChain, type ChainActor } from './activity-superiors.js';

/**
 * Adam, 17-12-2026 18:15 UTC: clientes de proyecto, de servicio y comerciales (levantamientos, entregas masivas: se
 * documenta por cliente), y lo administrativo u operativo «ahora sí interno». NINGUNO es el nombre viejo de INTERNO.
 */
export type DestinoActividad = 'PROYECTO' | 'SERVICIO' | 'COMERCIAL' | 'INTERNO' | 'NINGUNO';

export type PedidoDondeVive = {
  destino: DestinoActividad;
  projectId?: number | null;
  clientId?: number | null;
  /** Cliente comercial (`ClienteFinal`, el de Operativo › Clientes). */
  clienteFinalId?: number | null;
  /** Cliente comercial del padrón (Ventas) que aún no tiene su cliente final: se crea al ligar. */
  salesClientId?: number | null;
  /** Si no viene, la actividad conserva su tipo. */
  clase?: ClaseActividad | null;
};

export type ActividadAntes = { coreKind: string | null; cotizacionId: number | null; cctvDisenoId: number | null };

/** Lo que el servicio encontró en la empresa (nulo: no existe o es de otra empresa). */
export type Encontrados = {
  proyecto?: { id: number; clientId: number | null } | null;
  cliente?: { id: number } | null;
  comercial?: { id: number } | null;
};

export type CambioDondeVive = { projectId: number | null; clientId: number | null; clienteFinalId: number | null; coreKind: string | null };

const ADMINISTRATIVOS = ['tarea', 'administrativa', 'comercial'];

export function planDondeVive(pedido: PedidoDondeVive, antes: ActividadAntes, encontrados: Encontrados): CambioDondeVive {
  let projectId: number | null = null;
  let clientId: number | null = null;
  let clienteFinalId: number | null = null;
  if (pedido?.destino === 'PROYECTO') {
    if (!pedido.projectId || !encontrados.proyecto) throw new BadRequestException('Elige el proyecto de esta actividad.');
    projectId = encontrados.proyecto.id;
    clientId = encontrados.proyecto.clientId ?? null;
  } else if (pedido?.destino === 'SERVICIO') {
    if (!pedido.clientId || !encontrados.cliente) throw new BadRequestException('Elige el cliente del servicio.');
    clientId = encontrados.cliente.id;
  } else if (pedido?.destino === 'COMERCIAL') {
    if (!(pedido.clienteFinalId || pedido.salesClientId) || !encontrados.comercial) throw new BadRequestException('Elige el cliente comercial.');
    clienteFinalId = encontrados.comercial.id;
  } else if (pedido?.destino !== 'INTERNO' && pedido?.destino !== 'NINGUNO') {
    throw new BadRequestException('Di si es de un proyecto, de un cliente de servicio, de un cliente comercial o interna.');
  }
  const interna = pedido.destino === 'INTERNO' || pedido.destino === 'NINGUNO';

  let coreKind = antes.coreKind ?? null;
  if (pedido.destino === 'COMERCIAL') {
    // Lo de un cliente comercial vive en Operativo › Comercial (su flujo de evidencias es el comercial). Que un
    // levantamiento o una entrega masiva cuente como de campo es una decisión pendiente de Adam (análisis de roles).
    if (pedido.clase === 'campo') {
      throw new BadRequestException('Por ahora lo de un cliente comercial cuenta como administrativo.');
    }
    return { projectId, clientId, clienteFinalId, coreKind: 'comercial' };
  }
  if (pedido.clase === 'administrativa') {
    if (!ADMINISTRATIVOS.includes(coreKind ?? '')) coreKind = 'tarea';
  } else if (pedido.clase === 'campo') {
    if (antes.cotizacionId || antes.cctvDisenoId) {
      throw new BadRequestException('Es una cotización o un plano: es administrativa.');
    }
    if (interna) {
      throw new BadRequestException('El trabajo de campo es para un cliente: elige el proyecto, el servicio o el cliente comercial.');
    }
    if (!coreKind || ADMINISTRATIVOS.includes(coreKind)) coreKind = pedido.destino === 'PROYECTO' ? 'proyecto' : 'servicio';
  }
  return { projectId, clientId, clienteFinalId, coreKind };
}

/** Quién la puede ligar: quien la tiene o está en su equipo, quien la asignó y sus superiores. */
export function puedeLigar(actor: ChainActor | null | undefined, chain: ActivityChain): boolean {
  if (!actor?.id) return false;
  if (isChainTopAuthority(actor)) return true;
  if (chain.creadoPorId === actor.id || chainPeopleIds(chain).includes(actor.id)) return true;
  return canCancelActivity(actor, chain);
}
