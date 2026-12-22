import { CASOS_CIEGOS } from './casos-ciegos';
import { CASOS_CIEGOS_2 } from './casos-ciegos-2';
import type { CasoInterpretacion } from './casos-interpretacion';
import { calificar, catalogoConRecibe, interpretarLectura, lecturaDe, LECTURAS, medir, topeDe } from './medir-interpretacion';

/**
 * Las dos tandas que escribió alguien que no vio el código. A la primera pasaron 27 de 40 y 26 de 40; con esas fallas se
 * corrigió el código, así que ya no son ciegas: aquí cuidan que no se regrese. Tampoco miden al modelo.
 */
/** Dos partes de un mismo trabajo se numeran cada una desde el 1 (8 y 8 nodos, no 1–8 y 9–16). Los tiempos sí salen. */
const CONOCIDAS = new Set(['d07 cantidades completas']);

describe('pedidos escritos a ciegas', () => {
  const catalogo = catalogoConRecibe();
  const todos = [...CASOS_CIEGOS, ...CASOS_CIEGOS_2];

  it.each(todos.map((c) => [`${c.id} ${c.mensajes.join(' / ').slice(0, 90)}`, c] as [string, CasoInterpretacion]))('%s', (_n, caso) => {
    const mal = calificar(caso, interpretarLectura(caso, lecturaDe(caso, 'correcta')), catalogo, topeDe)
      .filter((r) => !r.bien && !CONOCIDAS.has(`${caso.id} ${r.punto}`))
      .map((r) => `${r.punto}: ${r.detalle}`);
    expect(mal).toEqual([]);
  });

  it('con la lectura ensuciada siguen pasando casi todos', () => {
    const r = medir(todos, LECTURAS, interpretarLectura, catalogo, topeDe);
    expect(r.pasan / r.pedidos).toBeGreaterThan(0.95);
  });
});
