import { firmaDeTexto } from './firma-texto';

describe('firma de un texto', () => {
  it('un espacio, un acento, una mayúscula o una palabra corta no la cambian', () => {
    const base = firmaDeTexto('Realización de modelos de las 8 bodegas VDM en el diseñador');
    expect(firmaDeTexto('realizacion  de modelos de las 8 bodegas vdm enn el diseñador.')).toBe(base);
    expect(firmaDeTexto('Realización de modelos de las 8 bodegas VDM en el diseñador pdf')).toBe(base);
  });

  it('otro número u otra palabra con contenido sí la cambian', () => {
    const base = firmaDeTexto('modelos de las 8 bodegas');
    expect(firmaDeTexto('modelos de las 5 bodegas')).not.toBe(base);
    expect(firmaDeTexto('modelos de las 8 bodegas con tubería')).not.toBe(base);
  });

  it('vacío', () => {
    expect(firmaDeTexto(null)).toBe('');
  });
});
