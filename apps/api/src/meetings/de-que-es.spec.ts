import { camposDeQueEs, deQueEs, filtroDeQueEs, DE_QUE_ES_INVALIDO, DE_QUE_ES_SIN_ID } from './de-que-es.js';

describe('de qué es una reunión (10.2)', () => {
  it('sin pedido no cambia nada', () => {
    expect(camposDeQueEs(undefined)).toBeNull();
    expect(camposDeQueEs(null)).toBeNull();
  });

  it('cada destino guarda solo su id', () => {
    expect(camposDeQueEs({ destino: 'proyecto', id: 3 })).toEqual({ projectId: 3, clientId: null, clienteFinalId: null });
    expect(camposDeQueEs({ destino: 'SERVICIO', id: '7' })).toEqual({ projectId: null, clientId: 7, clienteFinalId: null });
    expect(camposDeQueEs({ destino: 'COMERCIAL', id: 2 })).toEqual({ projectId: null, clientId: null, clienteFinalId: 2 });
  });

  it('interna limpia las tres ligas', () => {
    expect(camposDeQueEs({ destino: 'INTERNA', id: 9 })).toEqual({ projectId: null, clientId: null, clienteFinalId: null });
  });

  it('rechaza destinos raros o sin id', () => {
    expect(() => camposDeQueEs({ destino: 'VENTAS', id: 1 })).toThrow(DE_QUE_ES_INVALIDO);
    expect(() => camposDeQueEs({ destino: 'PROYECTO' })).toThrow(DE_QUE_ES_SIN_ID);
    expect(() => camposDeQueEs({ destino: 'PROYECTO', id: -4 })).toThrow(DE_QUE_ES_SIN_ID);
  });

  it('la etiqueta dice de qué es', () => {
    expect(deQueEs({ projectId: 3, proyecto: { id: 3, title: 'IPADE Santa Fe' } }).etiqueta).toBe('Proyecto · IPADE Santa Fe');
    expect(deQueEs({ clientId: 7, cliente: { id: 7, name: 'TASK US' } })).toMatchObject({ destino: 'SERVICIO', id: 7, nombre: 'TASK US' });
    expect(deQueEs({ clienteFinalId: 2, clienteFinal: { id: 2, nombre: 'Guardería Tlaxcala' } }).etiqueta).toBe('Cliente final · Guardería Tlaxcala');
    expect(deQueEs({})).toEqual({ destino: 'INTERNA', id: null, nombre: null, etiqueta: 'Interna' });
  });

  it('el filtro toma uno a la vez y descarta basura', () => {
    expect(filtroDeQueEs({ proyecto: '3', cliente: '7' })).toEqual({ projectId: 3 });
    expect(filtroDeQueEs({ cliente: '7' })).toEqual({ clientId: 7 });
    expect(filtroDeQueEs({ clienteFinal: 'x' })).toEqual({});
  });
});
