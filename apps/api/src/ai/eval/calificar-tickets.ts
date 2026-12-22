/** Calificar lo que se leyó de un ticket contra lo que de verdad dice, y la página para compararlo a ojo. Puro: sin red. */
import type { TicketLeido } from '../../costos/vehiculos/lectura-ia.js';

export type Caso = {
  archivo: string;
  total?: number | null;
  folio?: string | null;
  comercio?: string | null;
  fecha?: string | null;
  hora?: string | null;
  tipo?: string;
  esTicket?: boolean;
};
export type Calificacion = { revisados: number; graves: string[]; avisadas: string[] };
export type Resultado = Calificacion & { caso: Caso; variante: string; leido: TicketLeido };

const junto = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Solo se revisa lo que el caso trae escrito. Un dato que quedó sin leer cuenta como avisado: nadie lo toma por bueno. */
export function calificar(caso: Caso, leido: TicketLeido): Calificacion {
  const c: Calificacion = { revisados: 0, graves: [], avisadas: [] };
  const revisa = (dato: string, bien: boolean, avisado: boolean, dice: unknown, era: unknown) => {
    c.revisados++;
    if (!bien) (avisado ? c.avisadas : c.graves).push(`${dato} ${dice ?? 'sin leer'} (era ${era})`);
  };
  if (caso.esTicket != null) revisa('es ticket', leido.esTicket === caso.esTicket, false, leido.esTicket, caso.esTicket);
  if (caso.esTicket === false) return c;
  const dudoso = (d: 'total' | 'folio' | 'fecha' | 'comercio') => !!leido.dudosos?.includes(d);
  if (caso.total != null) {
    revisa('total', leido.importe != null && Math.abs(leido.importe - caso.total) <= 0.01, leido.importe == null || leido.motivoRevision != null, leido.importe, caso.total);
  }
  if (caso.folio) revisa('número', junto(leido.folio) === junto(caso.folio), leido.folio == null || dudoso('folio'), leido.folio, caso.folio);
  if (caso.fecha) revisa('fecha', leido.fecha === caso.fecha, leido.fecha == null || dudoso('fecha'), leido.fecha, caso.fecha);
  if (caso.hora) revisa('hora', leido.hora?.padStart(5, '0') === caso.hora.padStart(5, '0'), leido.hora == null, leido.hora, caso.hora);
  if (caso.comercio) {
    const [a, b] = [junto(leido.comercio), junto(caso.comercio)];
    revisa('negocio', !!a && (a.includes(b) || b.includes(a)), !a || dudoso('comercio'), leido.comercio, caso.comercio);
  }
  if (caso.tipo) revisa('tipo', leido.tipo === caso.tipo, false, leido.tipo, caso.tipo);
  return c;
}

const html = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Cada foto junto a lo que se leyó, con una casilla por dato para marcar lo que esté mal. No sale de la computadora. */
export function paginaDeResultados(resultados: readonly Resultado[]): string {
  const filas = resultados
    .filter((r) => r.variante === 'original' || r.variante === 'pdf')
    .map((r) => {
      const l = r.leido;
      const dato = (nombre: string, valor: unknown, dudoso: boolean) =>
        `<label><input type="checkbox" data-dudoso="${dudoso || valor == null ? 1 : 0}"> <b>${nombre}:</b> ${valor == null ? 'sin leer' : html(valor)}${dudoso ? ' <em>dudoso</em>' : ''}</label>`;
      const archivo = encodeURIComponent(r.caso.archivo);
      return `<section>${r.variante === 'pdf' ? `<a href="${archivo}">${html(r.caso.archivo)}</a>` : `<a href="${archivo}"><img src="${archivo}" alt=""></a>`}<div>
${dato('Total', l.importe == null ? null : `$${l.importe.toFixed(2)}`, l.motivoRevision != null)}
${dato('Número', l.folio, !!l.dudosos?.includes('folio'))}
${dato('Fecha', l.fecha, !!l.dudosos?.includes('fecha'))}
${dato('Hora', l.hora, false)}
${dato('Negocio', l.comercio, !!l.dudosos?.includes('comercio'))}
${l.motivoRevision ? `<p>${html(l.motivoRevision)}</p>` : ''}</div></section>`;
    });
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Lectura de tickets</title>
<style>body{font:16px system-ui;margin:0 auto;max-width:900px;padding:16px}header{position:sticky;top:0;background:#fff;padding:12px 0;border-bottom:1px solid #ccc}
section{display:flex;gap:16px;padding:16px 0;border-bottom:1px solid #ddd}img{width:320px;max-width:45vw}label{display:block;padding:6px 0}em{color:#a15c00}</style>
<header>Marca lo que esté mal. <b id="cuenta"></b></header>
${filas.join('\n')}
<script>const c=[...document.querySelectorAll('input')];const f=()=>{const m=c.filter(x=>x.checked);
document.getElementById('cuenta').textContent=m.length+' mal de '+c.length+' datos; '+m.filter(x=>x.dataset.dudoso==='0').length+' sin avisar.'};c.forEach(x=>x.onchange=f);f()</script></html>`;
}
