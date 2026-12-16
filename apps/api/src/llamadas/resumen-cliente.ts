import type { Minuta } from '../meetings/minuta-ia.js';

/**
 * Resumen corto de una llamada para el cliente (Adam, 16-12-2026: el cliente ve solo un resumen y sus acuerdos;
 * la minuta completa es interna). Sin IA: sale de la minuta ya escrita, y el personal lo revisa y lo edita antes de
 * mandarlo. Nada de cifras, riesgos ni decisiones internas.
 */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function fechaLarga(d: Date): string {
  const mx = new Date(d.getTime() - 6 * 3600_000); // CDMX sin horario de verano
  return `${mx.getUTCDate()} de ${MESES[mx.getUTCMonth()]}`;
}

function fechaCorta(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return m ? `${Number(m[3])} de ${MESES[Number(m[2]) - 1]}` : null;
}

export function borradorResumenCliente(e: {
  fecha: Date;
  motivo: string | null;
  ticketFolio: string | null;
  minuta: Pick<Minuta, 'resumenEjecutivo' | 'acuerdos' | 'proximosPasos'> | null;
}): string {
  const partes: string[] = [`Te compartimos el resumen de tu llamada con NEXARA del ${fechaLarga(e.fecha)}.`];
  const resumen = e.minuta?.resumenEjecutivo?.trim() || e.motivo?.trim();
  if (resumen) partes.push(`Lo que vimos: ${resumen}`);
  if (e.ticketFolio) partes.push(`Ticket: ${e.ticketFolio}`);
  const acuerdos = (e.minuta?.acuerdos ?? []).slice(0, 8).map((a) => {
    const f = fechaCorta(a.fechaCompromiso);
    return `• ${a.descripcion.trim()}${f ? ` (para el ${f})` : ''}`;
  });
  if (acuerdos.length) partes.push(['Lo que acordamos:', ...acuerdos].join('\n'));
  else {
    const pasos = (e.minuta?.proximosPasos ?? []).slice(0, 5).map((p) => `• ${p.trim()}`);
    if (pasos.length) partes.push(['Siguientes pasos:', ...pasos].join('\n'));
  }
  partes.push('Si algo no quedó como lo platicamos, respóndenos aquí.');
  return partes.join('\n\n').slice(0, 2000);
}
