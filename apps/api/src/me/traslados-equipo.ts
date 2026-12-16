import type { PasoRuta } from '../activities/trayectos/ruta-plan.js';
import type { ModoTrayecto, TipoTrayecto } from '../activities/trayectos/trayectos.js';

/**
 * Traslados del equipo, vistos por quien los dirige (Operativo › Traslados, maqueta «Traslados en vivo»).
 * Reglas puras: el servicio (`traslados-equipo.service.ts`) solo lee la base y llama a estas.
 */

/** por_salir: traslado de hoy sin tramo; termino: se cerró sin probar que llegó (salida de jornada, otro tramo). */
export type EstadoTraslado = 'por_salir' | 'en_ruta' | 'fuera_de_ruta' | 'llego' | 'termino';

export type TrasladoEquipo = {
  activityId: number;
  /** null cuando aún no sale. */
  trayectoId: number | null;
  persona: { id: number; nombre: string; avatarUrl: string | null };
  titulo: string;
  /** A dónde va, como lo dice la actividad. */
  destino: string | null;
  /** De qué proyecto o servicio es (Adam, 16-12-2026: todo traslado es de uno). */
  proyecto: string | null;
  cliente: string | null;
  tipo: TipoTrayecto | null;
  modo: ModoTrayecto | null;
  estado: EstadoTraslado;
  salioAt: string | null;
  llegoAt: string | null;
  /** Salida + lo que daba la ruta al salir. */
  llegadaEstimadaAt: string | null;
  estimadoMin: number | null;
  minutos: number;
  /** Ya terminado y medido: llegó dentro de la tolerancia. */
  aTiempo: boolean | null;
  pasos: PasoRuta[];
  km: number | null;
  pasaje: number | null;
  desvioMaxM: number | null;
};

export type ResumenTraslados = {
  todos: number;
  enRuta: number;
  fueraDeRuta: number;
  porSalir: number;
  llegaron: number;
  /** Suma de los pasajes de hoy, cada uno ya cargado a su proyecto. */
  pasajesHoy: number;
  /** % de idas del mes que llegaron a tiempo; null sin ninguna medida. */
  llegadasATiempoMes: number | null;
};

export type TrasladosDeHoy = {
  fecha: string;
  resumen: ResumenTraslados;
  traslados: TrasladoEquipo[];
  /** Lo que rige hoy, para decirlo junto al mapa: se cambia en Parámetros › Traslados. */
  reglas: { desvioMetros: number; tarifa: number };
};

/**
 * Estado de un traslado a partir de su último tramo. «Fuera de ruta» es lo mismo que ya le avisó a la persona
 * (`evaluarDesvio`): se le avisó y sigue fuera (al volver a la ruta, `desvioSeguidos` vuelve a 0).
 */
export function estadoDeTraslado(
  t: { endedAt: Date | null; finMotivo: string | null; desvioAvisos: number | null; desvioSeguidos: number | null } | null,
): EstadoTraslado {
  if (!t) return 'por_salir';
  if (t.endedAt) return t.finMotivo === 'LLEGADA' || t.finMotivo === 'INICIO' ? 'llego' : 'termino';
  return (t.desvioAvisos ?? 0) > 0 && (t.desvioSeguidos ?? 0) > 0 ? 'fuera_de_ruta' : 'en_ruta';
}

const ORDEN: Record<EstadoTraslado, number> = { fuera_de_ruta: 0, en_ruta: 1, por_salir: 2, llego: 3, termino: 4 };

/** Lo que pide atención arriba; dentro de cada estado, quien salió primero. */
export function ordenarTraslados(lista: TrasladoEquipo[]): TrasladoEquipo[] {
  return [...lista].sort(
    (a, b) => ORDEN[a.estado] - ORDEN[b.estado] || (a.salioAt ?? '').localeCompare(b.salioAt ?? '') || a.activityId - b.activityId,
  );
}

export function resumenDeTraslados(lista: TrasladoEquipo[], mes: { aTiempo: number; medidos: number }): ResumenTraslados {
  const cuenta = (e: EstadoTraslado) => lista.filter((t) => t.estado === e).length;
  const pasajes = lista.reduce((s, t) => s + (t.pasaje && t.pasaje > 0 ? t.pasaje : 0), 0);
  return {
    todos: lista.length,
    enRuta: cuenta('en_ruta'),
    fueraDeRuta: cuenta('fuera_de_ruta'),
    porSalir: cuenta('por_salir'),
    llegaron: cuenta('llego'),
    pasajesHoy: Math.round(pasajes * 100) / 100,
    llegadasATiempoMes: mes.medidos > 0 ? Math.round((mes.aTiempo / mes.medidos) * 100) : null,
  };
}
