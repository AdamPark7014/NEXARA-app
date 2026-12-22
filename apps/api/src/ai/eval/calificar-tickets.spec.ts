import { limpiarTicket } from '../../costos/vehiculos/lectura-ia.js';
import { calificar, paginaDeResultados } from './calificar-tickets.js';

const leido = limpiarTicket({ total: 663, fecha: '2026-12-10', hora: '14:20', comercio: 'La Fonda <1>', folio: 'T-20456', esTicket: true, legible: true, dudosos: ['folio'] });
const caso = { archivo: 'a b.jpg', total: 663, folio: 'T-20450', fecha: '2026-12-16', comercio: 'la fonda' };

describe('calificar la lectura de un ticket', () => {
  it('mal pero dudoso es aviso; mal sin avisar es grave; solo cuenta lo que trae el caso', () => {
    expect(calificar(caso, leido)).toEqual({
      revisados: 4, avisadas: ['número T-20456 (era T-20450)'], graves: ['fecha 2026-12-10 (era 2026-12-16)'],
    });
    expect(calificar({ archivo: 'x.jpg' }, leido)).toEqual({ revisados: 0, graves: [], avisadas: [] });
  });
  it('la página pone la foto junto a lo leído y marca lo dudoso', () => {
    const p = paginaDeResultados([{ caso, variante: 'original', leido, ...calificar(caso, leido) }]);
    expect(p).toContain('src="a%20b.jpg"');
    expect(p).toContain('T-20456 <em>dudoso</em>');
    expect(p).toContain('La Fonda &lt;1&gt;');
  });
});
