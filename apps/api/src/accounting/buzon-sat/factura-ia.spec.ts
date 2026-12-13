import { ESQUEMA_FACTURA, borradorDeCotizacion, borradorDeIa, limpiarBorrador } from './factura-ia.js';

/** Cada objeto del esquema cierra sus propiedades: lo exige la salida estructurada (IA-06). */
function objetosAbiertos(nodo: unknown, ruta = '$'): string[] {
  if (Array.isArray(nodo)) return nodo.flatMap((x, i) => objetosAbiertos(x, `${ruta}[${i}]`));
  if (!nodo || typeof nodo !== 'object') return [];
  const o = nodo as Record<string, unknown>;
  const propias = o.type === 'object' && (o.additionalProperties !== false || !o.properties) ? [ruta] : [];
  return [...propias, ...Object.entries(o).flatMap(([k, v]) => objetosAbiertos(v, `${ruta}.${k}`))];
}

describe('factura con IA', () => {
  it('el esquema no tiene objetos abiertos ni sin propiedades', () => {
    expect(objetosAbiertos(ESQUEMA_FACTURA)).toEqual([]);
  });

  it('cada objeto pide todas sus propiedades', () => {
    const revisa = (nodo: any): void => {
      if (!nodo || typeof nodo !== 'object') return;
      if (nodo.type === 'object') expect([...nodo.required].sort()).toEqual(Object.keys(nodo.properties).sort());
      Object.values(nodo).forEach(revisa);
    };
    revisa(ESQUEMA_FACTURA);
  });

  it('cadenas vacías de la IA quedan en null y las claves vacías toman el respaldo', () => {
    const b = borradorDeIa({
      cliente: { nombre: 'BUAP', rfc: 'bap6109233u4', regimen: '', cp: '' },
      usoCfdi: { valor: 'G03', fuente: 'omisión', confianza: 'media' },
      formaPago: { valor: '03', fuente: 'transferencia', confianza: 'alta' },
      metodoPago: { valor: 'PUE', fuente: 'omisión', confianza: 'media' },
      conceptos: [{ descripcion: 'Cámara domo', cantidad: 4, unidad: 'Pieza', precioUnitario: 1200, claveProdServ: '', claveUnidad: '', ivaTasa: 16, fuente: 'l1' }],
      notas: '',
    });
    expect(b.cliente).toMatchObject({ nombre: 'BUAP', rfc: 'BAP6109233U4', regimen: null, cp: null });
    expect(b.conceptos[0]).toMatchObject({ cantidad: 4, precioUnitario: 1200, claveProdServ: '80101500', claveUnidad: 'H87' });
    expect(b.notas).toBeNull();
  });

  it('IVA tasa 0 se respeta (antes se volvía 16)', () => {
    const b = limpiarBorrador({ conceptos: [{ descripcion: 'Exento', cantidad: 1, ivaTasa: 0 } as any] });
    expect(b.conceptos[0].ivaTasa).toBe(0);
    expect(limpiarBorrador({ conceptos: [{ descripcion: 'X', cantidad: 1 } as any] }).conceptos[0].ivaTasa).toBe(16);
  });

  it('desde una cotización se arma sin IA, con cantidades y precios tal cual', () => {
    const b = borradorDeCotizacion({
      id: 77,
      salesClient: { name: 'Grupo Toks', taxId: ' gto850101ab1 ' },
      items: [
        { name: 'Cámara bala 4 MP', qty: 6, unitPrice: '1450.5' },
        { name: 'Instalación', qty: 1, unitPrice: 3200 },
      ],
    });
    expect(b.cliente).toMatchObject({ nombre: 'Grupo Toks', rfc: 'GTO850101AB1', confianza: 'alta', fuente: 'cotizacion #77' });
    expect(b.conceptos.map((c) => [c.descripcion, c.cantidad, c.precioUnitario])).toEqual([
      ['Cámara bala 4 MP', 6, 1450.5],
      ['Instalación', 1, 3200],
    ]);
    expect(b.usoCfdi.confianza).toBe('baja');
  });
});
