// Saca el emblema en vectores del sitio público (`emblema-datos.ts`) a un texto que lee el instalador.
// Uso: node --experimental-strip-types recursos/generar.mjs (desde apps/escritorio/instalador)
import { writeFileSync } from 'node:fs';
import { DEGRADADOS, FRAGMENTOS, PIEZAS } from '../../../web/components/sitio/emblema-datos.ts';

const lineas = [
  ...DEGRADADOS.map((g) => ['D', g.id, g.x1, g.y1, g.x2, g.y2, ...g.c]),
  ...PIEZAS.map((p) => ['P', p.clase, p.color, p.grad ?? '', p.d]),
  ...FRAGMENTOS.map((f) => ['F', f.color, f.grad ?? '', f.cx, f.cy, f.d]),
];
writeFileSync(new URL('./emblema.txt', import.meta.url), lineas.map((l) => l.join('|')).join('\n') + '\n');
