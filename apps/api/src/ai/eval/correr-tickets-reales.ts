/**
 * Eval del lector de tickets con fotos REALES (Adam, 18-12-2026: «que aunque esté un poco arrugado el ticket, sepa
 * interpretarlo perfectamente»; 22-12-2026: «que en serio lo lea muy bien»).
 *
 * Usa el mismo camino que la app (`LecturaVehiculoService.leerTicket`): dos lecturas y su cotejo. Mide total, número,
 * comercio, fecha, hora y tipo. Lo grave es leer mal sin avisar; mal pero marcado como dudoso va a revisión y es aceptable.
 *
 * Las fotos no van al repo (traen datos de tarjetas y comercios): viven en
 * `C:\dev\datos\proyectos-claude\nexara\tickets-eval\`. Con un `casos.json` se califica solo:
 *   [{ "archivo": "a.jpg", "total": 201, "folio": "T-20450", "comercio": "La Fonda", "fecha": "2026-10-06", "hora": "14:20", "tipo": "COMIDA" }, …]
 * Las fotos que no estén ahí también se leen: `resultado.html`, en esa misma carpeta, pone cada foto junto a lo que se leyó
 * para marcar lo que esté mal.
 *
 * Uso: npm run eval:tickets [-- --dir <carpeta>] [--variantes si] [--tope 0.25] [--modelo claude-haiku-5-5]
 * `--tope` son dólares y corta la corrida aunque falten fotos.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClaudeService } from '../claude/claude.service.js';
import type { TicketLeido } from '../../costos/vehiculos/lectura-ia.js';
import { esPdf } from '../../costos/vehiculos/foto-ticket.js';
import { LecturaVehiculoService } from '../../costos/vehiculos/lectura-vehiculo.service.js';
import { argumentos, asegurarPresupuesto, cargarLlave, gastado, registrarGasto } from './comun.js';
import { calificar, paginaDeResultados, type Caso, type Resultado } from './calificar-tickets.js';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharp = require('sharp');

/** Versiones difíciles de una foto real, hechas con código: lo que pasa en campo. */
async function variantes(original: Buffer, usar: boolean): Promise<Array<[string, Buffer]>> {
  const salida: Array<[string, Buffer]> = [['original', original]];
  if (!usar) return salida;
  const derecha: Buffer = await sharp(original).rotate().jpeg({ quality: 92 }).toBuffer();
  const con = (img: any, quality: number): Promise<Buffer> => img.jpeg({ quality }).toBuffer();
  salida.push(['de lado', await con(sharp(derecha).rotate(90), 85)]);
  salida.push(['de cabeza', await con(sharp(derecha).rotate(180), 85)]);
  salida.push(['chueca', await con(sharp(derecha).rotate(8, { background: '#333' }), 85)]);
  salida.push(['oscura', await con(sharp(derecha).modulate({ brightness: 0.55 }).linear(0.7, 0), 70)]);
  salida.push(['deslavada', await con(sharp(derecha).linear(0.3, 165), 80)]);
  salida.push(['borrosa', await con(sharp(derecha).blur(1.6), 70)]);
  salida.push(['chica', await con(sharp(derecha).resize({ width: 480 }), 60)]);
  return salida;
}

async function main() {
  const args = argumentos();
  const dir = args.dir || 'C:\\dev\\datos\\proyectos-claude\\nexara\\tickets-eval';
  const tope = Number(args.tope) || 0.25;
  const archivoCasos = join(dir, 'casos.json');
  const conocidos: Caso[] = existsSync(archivoCasos) ? JSON.parse(readFileSync(archivoCasos, 'utf8')) : [];
  const sueltas = readdirSync(dir).filter((f) => /\.(jpe?g|png|webp|pdf)$/i.test(f) && !conocidos.some((c) => c.archivo === f));
  const casos: Caso[] = [...conocidos, ...sueltas.map((archivo) => ({ archivo }))];
  console.log(`Llave: ${cargarLlave()} · gastado antes ${gastado().toFixed(4)} USD · tope de esta corrida ${tope} USD`);

  // El mismo servicio de la app; solo se anota lo que cuesta cada lectura.
  let usd = 0;
  const real = new ClaudeService();
  const lectura = new LecturaVehiculoService({
    disponible: () => true,
    json: async (p: any) => {
      const r = await real.json<any>({ ...p, proceso: 'eval-tickets-reales', companyId: 0, ...(args.modelo ? { modelo: args.modelo } : {}) });
      registrarGasto('eval-tickets-reales', r.uso.usdAprox);
      usd += r.uso.usdAprox ?? 0;
      return r;
    },
  } as unknown as ClaudeService);

  const resultados: Resultado[] = [];
  let cortada = false;
  fotos: for (const c of casos) {
    const ruta = join(dir, c.archivo);
    if (!existsSync(ruta)) {
      console.log(`  falta ${c.archivo}`);
      continue;
    }
    const original = readFileSync(ruta);
    const lista: Array<[string, Buffer]> = esPdf(original) ? [['pdf', original]] : await variantes(original, args.variantes === 'si');
    for (const [variante, buf] of lista) {
      if (usd + 0.005 >= tope) {
        cortada = true;
        break fotos;
      }
      asegurarPresupuesto(0.01);
      let leido: TicketLeido;
      try {
        leido = await lectura.leerTicket(0, buf);
      } catch (e) {
        console.log(`FALLÓ ${c.archivo} [${variante}] ${(e as Error).message}`);
        continue;
      }
      const r: Resultado = { caso: c, variante, leido, ...calificar(c, leido) };
      resultados.push(r);
      const marca = !r.revisados ? '—   ' : r.graves.length ? 'MAL ' : r.avisadas.length ? 'ojo ' : 'bien';
      console.log(`${marca} ${c.archivo} [${variante}] $${leido.importe ?? '—'} · ${leido.folio ?? 'sin número'} · ${leido.fecha ?? 'sin fecha'}` +
        `${leido.dudosos?.length ? ` · dudoso: ${leido.dudosos.join(', ')}` : ''}${[...r.graves, ...r.avisadas].map((f) => ` · ${f}`).join('')}`);
    }
  }
  const pagina = join(dir, 'resultado.html');
  writeFileSync(pagina, paginaDeResultados(resultados));
  const calificadas = resultados.filter((r) => r.revisados);
  const datos = calificadas.reduce((s, r) => s + r.revisados, 0);
  const graves = calificadas.reduce((s, r) => s + r.graves.length, 0);
  const avisadas = calificadas.reduce((s, r) => s + r.avisadas.length, 0);
  if (datos) console.log(`\n${datos - graves - avisadas} de ${datos} datos bien · ${avisadas} mal pero avisados · ${graves} mal SIN avisar`);
  console.log(`${resultados.length} lecturas · US$${usd.toFixed(4)} (${(usd / Math.max(1, resultados.length)).toFixed(5)} por ticket)${cortada ? ' · se cortó al llegar al tope' : ''}`);
  console.log(`Ábrelo para comparar cada foto: ${pagina}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
