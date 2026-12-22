import { CASOS_INTERPRETACION, type CasoInterpretacion } from './casos-interpretacion';
import { LECTURAS, calificar, catalogoConRecibe, interpretarLectura, lecturaDe, medir, topeDe } from './medir-interpretacion';

/**
 * El estudio de pedidos hablados, sin llave ni costo. La lectura de la IA está escrita a mano y también ensuciada (tipo
 * equivocado, sin cantidades, sin tiempo, distinta por persona): se mide lo que hace el código, no al modelo. Con el
 * modelo real: `npm run eval:ia -w apps/api -- --funcion interpretacion`.
 */
describe('estudio de interpretación de «Asignar con IA»', () => {
  const catalogo = catalogoConRecibe();

  it.each(CASOS_INTERPRETACION.map((c) => [`${c.id} ${c.mensajes.join(' / ').slice(0, 90)}`, c] as [string, CasoInterpretacion]))('%s', (_n, caso) => {
    const mal = LECTURAS.flatMap((v) => calificar(caso, interpretarLectura(caso, lecturaDe(caso, v)), catalogo, topeDe).filter((r) => !r.bien).map((r) => `[${v}] ${r.punto}: ${r.detalle}`));
    expect(mal).toEqual([]);
  });

  it('todos pasan con cualquiera de las lecturas', () => {
    const r = medir(CASOS_INTERPRETACION, LECTURAS, interpretarLectura, catalogo, topeDe);
    expect(r.pasan).toBe(r.pedidos);
  });
});
