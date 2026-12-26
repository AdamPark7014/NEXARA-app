import { conceptosPrevios, partidaFacturada } from './partida-facturada.js';

describe('partida de la orden: ¿ya está facturada?', () => {
  it('sin liga no lo está; con una factura viva sí', () => {
    expect(partidaFacturada({ invoiceItem: null })).toBe(false);
    expect(partidaFacturada({ invoiceItem: { invoice: { isCancelled: false, deletedAt: null } } })).toBe(true);
  });

  it('borrar el borrador o cancelar la factura la devuelve a «por facturar»', () => {
    expect(partidaFacturada({ invoiceItem: { invoice: { isCancelled: false, deletedAt: new Date() } } })).toBe(false);
    expect(partidaFacturada({ invoiceItem: { invoice: { isCancelled: true, deletedAt: null } } })).toBe(false);
  });
});

describe('editar un borrador: a qué concepto guardado corresponde cada uno', () => {
  const [a, b] = [{ id: 1, description: 'Cámara' }, { id: 2, description: 'Cable' }];
  const ids = (nuevos: string[]) =>
    conceptosPrevios(nuevos.map((description) => ({ description })), [a, b]).map((x) => x?.id ?? null);

  it('sin cambios, cada uno con el suyo', () => expect(ids(['Cámara', 'Cable'])).toEqual([1, 2]));
  it('si se quita el primero, el que queda conserva su propia liga', () => expect(ids(['Cable'])).toEqual([2]));
  it('si solo cambia el texto, conserva la liga de su lugar', () => expect(ids(['Cámara domo', 'Cable'])).toEqual([1, 2]));
  it('uno agregado no hereda nada', () => expect(ids(['Cámara', 'Cable', 'Viaje'])).toEqual([1, 2, null]));
  it('en otro orden, nadie toma dos veces la misma liga', () => expect(ids(['Cable', 'Cámara'])).toEqual([2, 1]));
});
