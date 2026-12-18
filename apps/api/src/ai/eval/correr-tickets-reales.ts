/**
 * Eval del lector de tickets con fotos REALES (Adam, 18-12-2026: «que aunque esté un poco arrugado el ticket, sepa
 * interpretarlo perfectamente… y que casi no gaste tokens»).
 *
 * Las fotos no van al repo (traen datos de tarjetas y comercios): viven en
 * `C:\dev\datos\proyectos-claude\nexara\tickets-eval\` con un `casos.json`:
 *   [{ "archivo": "chedraui.jpg", "total": 201, "fecha": "2026-10-06", "tipo": "OTRO", "esTicket": true }, …]
 * Por cada foto prueba también versiones más difíciles hechas con código (girada, oscura, borrosa, chica).
 *
 * Uso: npm run eval:tickets [-- --dir <carpeta>] [--variantes no] [--lado 1000]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClaudeService } from '../claude/claude.service.js';
import { CONFIG_LECTURA, ESQUEMA_TICKET, PROMPT_TICKET, limpiarTicket } from '../../costos/vehiculos/lectura-ia.js';
import { esPdf, prepararFotoTicket, prepararPdfTicket } from '../../costos/vehiculos/foto-ticket.js';
import { asegurarPresupuesto, cargarLlave, gastado, registrarGasto } from './comun.js';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharp = require('sharp');
const claude = new ClaudeService();

type Caso = { archivo: string; total: number | null; fecha?: string | null; tipo?: string; esTicket?: boolean };

function argumentos(): Record<string, string> {
  const salida: Record<string, string> = {};
  const lista = process.argv.slice(2);
  for (let i = 0; i < lista.length; i += 2) salida[lista[i].replace(/^--/, '')] = lista[i + 1];
  return salida;
}

/** Versiones difíciles de una foto real, hechas con código: lo que pasa en campo. */
async function variantes(original: Buffer, usar: boolean): Promise<Array<[string, Buffer]>> {
  const salida: Array<[string, Buffer]> = [['original', original]];
  if (!usar) return salida;
  salida.push(['girada', await sharp(original).rotate(90).jpeg({ quality: 85 }).toBuffer()]);
  salida.push(['chueca', await sharp(original).rotate(8, { background: '#333' }).jpeg({ quality: 85 }).toBuffer()]);
  salida.push(['oscura', await sharp(original).modulate({ brightness: 0.55 }).linear(0.7, 0).jpeg({ quality: 70 }).toBuffer()]);
  salida.push(['borrosa', await sharp(original).blur(1.6).jpeg({ quality: 70 }).toBuffer()]);
  salida.push(['chica', await sharp(original).resize({ width: 480 }).jpeg({ quality: 60 }).toBuffer()]);
  return salida;
}

async function main() {
  const args = argumentos();
  const dir = args.dir || 'C:\\dev\\datos\\proyectos-claude\\nexara\\tickets-eval';
  const casos: Caso[] = JSON.parse(readFileSync(join(dir, 'casos.json'), 'utf8'));
  const lado = Number(args.lado) || undefined;
  console.log(`Llave: ${cargarLlave()} · gastado ${gastado().toFixed(4)} USD`);
  let ok = 0;
  let total = 0;
  let tokens = 0;
  let usd = 0;
  for (const c of casos) {
    const ruta = join(dir, c.archivo);
    if (!existsSync(ruta)) {
      console.log(`  falta ${c.archivo}`);
      continue;
    }
    const original = readFileSync(ruta);
    const lista: Array<[string, Buffer]> = esPdf(original) ? [['pdf', original]] : await variantes(original, args.variantes !== 'no');
    for (const [nombre, buf] of lista) {
      asegurarPresupuesto(0.01);
      // PDF (factura, comprobante del banco): va como documento, solo sus primeras páginas.
      const pdf = esPdf(buf) ? await prepararPdfTicket(buf) : null;
      const foto = pdf ? null : await prepararFotoTicket(sharp, buf, lado);
      const { datos, uso } = await claude.json<Record<string, unknown>>({
        proceso: 'eval-tickets-reales',
        companyId: 0,
        sistema: [PROMPT_TICKET],
        usuario: pdf ? 'Lee este documento.' : 'Lee este ticket.',
        ...(foto ? { imagenes: [{ mediaType: foto.mediaType, base64: foto.base64 }] } : {}),
        ...(pdf ? { pdfs: [{ base64: pdf.base64 }] } : {}),
        esquema: ESQUEMA_TICKET,
        modelo: args.modelo || CONFIG_LECTURA.modelo,
        esfuerzo: CONFIG_LECTURA.esfuerzo,
        pensar: CONFIG_LECTURA.pensar,
        maxTokens: 260,
      });
      registrarGasto('eval-tickets-reales', uso.usdAprox);
      tokens += uso.tokensEntrada + uso.tokensCacheLeidos;
      usd += uso.usdAprox ?? 0;
      const r = limpiarTicket(datos);
      const esperaTicket = c.esTicket !== false;
      const fallas: string[] = [];
      if (r.esTicket !== esperaTicket) fallas.push(`esTicket ${r.esTicket}`);
      if (esperaTicket) {
        if (c.total != null && (r.importe == null || Math.abs(r.importe - c.total) > 0.01)) {
          // Leer mal sin avisar es lo grave; si lo manda a revisión, es aceptable.
          if (r.confianza !== 'baja') fallas.push(`total ${r.importe} (era ${c.total}) sin avisar`);
          else fallas.push(`total ${r.importe} (era ${c.total}), a revisión`);
        }
        if (c.fecha && nombre !== 'chica' && r.fecha !== c.fecha) fallas.push(`fecha ${r.fecha} (era ${c.fecha})`);
        if (c.tipo && r.tipo !== c.tipo) fallas.push(`tipo ${r.tipo} (era ${c.tipo})`);
      }
      const grave = fallas.some((f) => f.includes('sin avisar') || f.startsWith('esTicket'));
      total++;
      if (!fallas.length) ok++;
      console.log(
        `${fallas.length ? (grave ? 'MAL ' : 'ojo ') : 'bien'} ${c.archivo} [${nombre}] ${foto ? `${foto.ancho}x${foto.alto}` : `${pdf?.paginas} pág.`}` +
          ` entrada ${uso.tokensEntrada} salida ${uso.tokensSalida} · $${r.importe ?? '—'} ${r.fecha ?? ''} ${r.tipo}` +
          ` conf ${r.confianza}${fallas.length ? ' · ' + fallas.join('; ') : ''}`,
      );
    }
  }
  console.log(`\n${ok}/${total} sin fallas · ${tokens} tokens de entrada · US$${usd.toFixed(4)} (${(usd / Math.max(1, total)).toFixed(5)} por ticket)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
