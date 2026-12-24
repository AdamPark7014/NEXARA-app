import { conservarPartidas } from './conservar-partidas';
import { normalizeItems } from './cotizacion-totals';

const guardada = {
  id: 9,
  cotizacionId: 4,
  name: 'Cámara domo',
  qty: 2,
  unitPrice: '1200.00',
  unitCost: '1000.00',
  marginPercent: '20.00',
  laborHours: '3.00',
  laborRate: '150.00',
  supplierCode: 'CT',
  warrantyMonths: 12,
  notes: 'Con base',
  tax: 16,
  discount: 5,
  lineTotal: '2600.00',
};

describe('conservarPartidas · editar desde el teléfono no borra lo que la app no enseña', () => {
  it('con el id conserva mano de obra, costo, margen, garantía, notas e impuestos', () => {
    const [p] = normalizeItems(conservarPartidas([{ id: 9, name: 'Cámara domo 4 MP', qty: 6, unitPrice: 1200 }], [guardada]));
    expect(p).toMatchObject({
      name: 'Cámara domo 4 MP', qty: 6, unitPrice: 1200, unitCost: 1000, marginPercent: 20,
      laborHours: 3, laborRate: 150, warrantyMonths: 12, notes: 'Con base', tax: 16, discount: 5,
    });
    expect(p).not.toHaveProperty('id');
    expect(p).not.toHaveProperty('lineTotal');
  });

  it('un precio escrito a mano gana sobre el margen de la partida', () => {
    const [p] = normalizeItems(conservarPartidas([{ id: 9, name: 'Cámara domo', qty: 2, unitPrice: 1500 }], [guardada]));
    expect(p).toMatchObject({ unitPrice: 1500, marginPercent: null, unitCost: 1000 });
  });

  it('sin id, o con uno que no es de esta cotización, la partida entra como llegó', () => {
    const r = conservarPartidas([{ name: 'Cable', qty: 1, unitPrice: 10 }, { id: 77, name: 'Ajena', qty: 1, unitPrice: 5 }], [guardada]);
    expect(r).toEqual([{ name: 'Cable', qty: 1, unitPrice: 10 }, { name: 'Ajena', qty: 1, unitPrice: 5 }]);
  });
});
