/**
 * Valores con los que abre una cotización nueva. Vivían en la web (`documentoVacio`: margen 20 %, anticipo 50 %,
 * vigencia 15 días) y Android los copió a mano; ahora viven aquí y los leen web y apps con
 * `GET /api/cotizaciones/valores-por-omision` (con los mismos nombres de campo de la cotización: `marginPercent`, `marginMode`, `depositPercent`, `conIva`, `currency`). Es lo que se SUGIERE al empezar: al guardar, la API no los aplica por
 * su cuenta (lo que no se manda se guarda como siempre: sin margen, sin anticipo, sin vigencia). Única excepción: una
 * cotización nueva sin `marginMode` nace en `ANTES_IVA`.
 *
 * Son los mismos que ya usaban `condicionesPorOmision` (anticipo y vigencia del segmento comercial) y «Cotizar con IA»
 * (`MARGEN_POR_OMISION`): ninguno de los dos los repite ya.
 */
import { MARGEN_MODO_NUEVA } from './cotizacion-totals.js';

export const VALORES_POR_OMISION_COTIZACION = Object.freeze({
  /** Margen general: 20 → total × 1.20 (el total es el mismo antes o después del IVA). */
  marginPercent: 20,
  /** Dónde se aplica ese margen: `ANTES_IVA` (por omisión) o `DESPUES_IVA`. Quien cotiza lo puede cambiar. */
  marginMode: MARGEN_MODO_NUEVA,
  /** Porcentaje del total que se pide de anticipo (entero, 0-100). */
  depositPercent: 50,
  /** Días que dura la cotización desde su emisión. */
  validityDays: 15,
  /** IVA de cada partida cuando no se manda otro. */
  taxPercent: 16,
  /** El cliente pide factura (con IVA). */
  conIva: true,
  currency: 'MXN',
});

export type ValoresPorOmisionCotizacion = typeof VALORES_POR_OMISION_COTIZACION;

/** Copia para entregar en JSON (la constante está congelada). */
export const valoresPorOmisionCotizacion = (): ValoresPorOmisionCotizacion => ({ ...VALORES_POR_OMISION_COTIZACION });
