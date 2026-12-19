/**
 * Tiempo de una actividad con varios trabajos, sumado trabajo por trabajo (Adam, 18-12-2026: «que no les dé
 * 10 minutos para pintar paredes y ponchar nodos de red; que trate de interpretar bien indicaciones vagas»).
 *
 * Caso real: «pintado de muro de una superficie de 7 mts de alto x 2.5 ancho y peinado, rematado, testeo de 2
 * nodos en site y ponchado de 2 jack con la colocación de dos faceplate» salía en 10 min: la tabla solo sabía
 * contar UNA cosa, el «7 mts» la volvió «metros de tubería» y el 2 de los nodos se cobró a 4 min el metro.
 *
 * La IA solo dice QUÉ trabajos trae el texto y CUÁNTO de cada uno (lo que diga; las medidas las multiplica ella:
 * 7 × 2.5 = 17.5 m²). Los minutos salen de esta tabla, nunca de la IA, igual que en `tabla-estandar.ts`.
 * Lo que el texto no cuenta se supone 1 y queda escrito como supuesto. Puro.
 */
import { TOPE_ESTANDAR_MIN, type Desglose } from './tabla-estandar.js';

export type TrabajoTabla = {
  clave: string;
  /** «Pintura», «Rematado y prueba»… (lo que se lee en el desglose). */
  nombre: string;
  singular: string;
  plural: string;
  porUnidadMin: number;
  /** Una vez por trabajo, aunque sean muchas piezas: preparar, proteger, limpiar, probar. */
  baseMin: number;
  /** Cuánto se supone si el texto no lo cuenta. */
  siNoDice: number;
};

/**
 * Tarifas: las de la tabla aprobada donde ya existen (nodo completo 45, metro de tubería 4, dispositivo 45 + 30
 * de base, equipo 15 + 20). Las nuevas, de rendimientos de obra comunes: pintura vinílica a rodillo ~10 m²/h por
 * mano más preparar y limpiar; un muro sin medidas, ~1 h; rematar y probar una punta (nodo en patch panel o jack),
 * 20 min; atornillar una tapa (faceplate), 10 min.
 */
export const TRABAJOS: TrabajoTabla[] = [
  { clave: 'pintura_m2', nombre: 'Pintura', singular: 'm²', plural: 'm²', porUnidadMin: 6, baseMin: 30, siNoDice: 10 },
  { clave: 'pintura_muro', nombre: 'Pintura', singular: 'muro', plural: 'muros', porUnidadMin: 60, baseMin: 30, siNoDice: 1 },
  { clave: 'nodo_completo', nombre: 'Nodo de red completo (tendido, rematado y prueba)', singular: 'nodo', plural: 'nodos', porUnidadMin: 45, baseMin: 0, siNoDice: 1 },
  { clave: 'rematado', nombre: 'Rematado, ponchado y prueba', singular: 'punta', plural: 'puntas', porUnidadMin: 20, baseMin: 0, siNoDice: 1 },
  { clave: 'faceplate', nombre: 'Colocación de faceplate o tapa', singular: 'faceplate', plural: 'faceplates', porUnidadMin: 10, baseMin: 0, siNoDice: 1 },
  { clave: 'tuberia_m', nombre: 'Tubería o canaleta', singular: 'metro', plural: 'metros', porUnidadMin: 4, baseMin: 0, siNoDice: 10 },
  { clave: 'cable_m', nombre: 'Tendido de cable', singular: 'metro', plural: 'metros', porUnidadMin: 2, baseMin: 0, siNoDice: 20 },
  { clave: 'dispositivo', nombre: 'Instalación de dispositivo (cámara, lector, sensor)', singular: 'dispositivo', plural: 'dispositivos', porUnidadMin: 45, baseMin: 30, siNoDice: 1 },
  { clave: 'equipo', nombre: 'Mantenimiento o revisión de equipo', singular: 'equipo', plural: 'equipos', porUnidadMin: 15, baseMin: 20, siNoDice: 1 },
  { clave: 'configuracion', nombre: 'Configuración de equipo', singular: 'equipo', plural: 'equipos', porUnidadMin: 10, baseMin: 15, siNoDice: 1 },
  { clave: 'otro', nombre: 'Otro trabajo', singular: 'trabajo', plural: 'trabajos', porUnidadMin: 30, baseMin: 0, siNoDice: 1 },
];

export const CLAVES_TRABAJO = TRABAJOS.map((t) => t.clave);
const POR_CLAVE = new Map(TRABAJOS.map((t) => [t.clave, t]));

/** Un trabajo que trae el texto: cuál, cuánto (null si no lo dice) y en pocas palabras qué es. */
export type PartidaTrabajo = { trabajo: string; cantidad: number | null; detalle: string };

/** Solo trabajos conocidos y cantidades razonables (las medidas pueden traer decimales: 17.5 m²). */
export function limpiarPartidas(crudas: unknown): PartidaTrabajo[] {
  if (!Array.isArray(crudas)) return [];
  const salida: PartidaTrabajo[] = [];
  for (const p of crudas.slice(0, 12)) {
    const trabajo = String((p as PartidaTrabajo)?.trabajo ?? '').trim();
    if (!POR_CLAVE.has(trabajo)) continue;
    const n = Number((p as PartidaTrabajo)?.cantidad);
    const cantidad = Number.isFinite(n) && n > 0 && n <= 5000 ? Math.round(n * 10) / 10 : null;
    const detalle = String((p as PartidaTrabajo)?.detalle ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    salida.push({ trabajo, cantidad, detalle });
  }
  return salida;
}

/** ¿Vale la pena sumar por trabajos? Con dos o más, siempre; con uno, solo si es de los que la tabla del tipo no mide. */
export function usarPartidas(partidas: PartidaTrabajo[] | null | undefined, clavesDelTipo: string[] = []): boolean {
  if (!partidas?.length) return false;
  if (partidas.length >= 2) return true;
  const unico = partidas[0].trabajo;
  const equivalente: Record<string, string> = { nodo_completo: 'nodos', tuberia_m: 'metros', dispositivo: 'dispositivos', equipo: 'equipos', configuracion: 'equipos' };
  return !clavesDelTipo.includes(equivalente[unico] ?? '__');
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.0', ''));
const redondeo5 = (min: number) => Math.max(5, Math.round(min / 5) * 5);

export type EstandarPorPartidas = { totalMin: number; desglose: Desglose; supuestos: string[]; topado: boolean };

/** La suma trabajo por trabajo: base de cada trabajo una vez, más cantidad × tarifa. */
export function estandarPorPartidas(partidas: PartidaTrabajo[]): EstandarPorPartidas {
  const desglose: Desglose = [];
  const supuestos: string[] = [];
  const conBase = new Set<string>();
  for (const p of partidas) {
    const t = POR_CLAVE.get(p.trabajo);
    if (!t) continue;
    const cantidad = p.cantidad ?? t.siNoDice;
    if (p.cantidad == null) supuestos.push(`${p.detalle || t.nombre.toLowerCase()}: no dice cuántos, se cuenta ${num(t.siNoDice)} ${t.siNoDice === 1 ? t.singular : t.plural}`);
    // Pintura en m² y en muros comparten la preparación: se cobra una vez.
    const grupoBase = t.nombre;
    if (t.baseMin && !conBase.has(grupoBase)) {
      conBase.add(grupoBase);
      desglose.push({ concepto: `Preparar y recoger: ${t.nombre.toLowerCase()}`, minutos: t.baseMin });
    }
    const etiqueta = p.detalle ? `${p.detalle} (${num(cantidad)} ${cantidad === 1 ? t.singular : t.plural} × ${t.porUnidadMin} min)` : `${t.nombre}: ${num(cantidad)} ${cantidad === 1 ? t.singular : t.plural} × ${t.porUnidadMin} min`;
    desglose.push({ concepto: etiqueta, minutos: Math.round(cantidad * t.porUnidadMin) });
  }
  const suma = desglose.reduce((s, d) => s + d.minutos, 0);
  const redondeado = redondeo5(suma);
  const topado = redondeado > TOPE_ESTANDAR_MIN;
  if (topado) supuestos.push(`pasa de 12 h (${Math.round(redondeado / 60)} h): conviene asignarla en varios días`);
  return { totalMin: Math.min(TOPE_ESTANDAR_MIN, redondeado), desglose, supuestos, topado };
}
