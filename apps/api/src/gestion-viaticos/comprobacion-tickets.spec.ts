import { totalDelTicket, limpiarTicket } from '../costos/vehiculos/lectura-ia.js';
import { cajaDelPapel, esPdf, prepararPdfTicket, umbralOtsu } from '../costos/vehiculos/foto-ticket.js';
import { PDFDocument } from 'pdf-lib';
import { avanceComprobacion, corregirDiaMes, dudasDeNotas, dudasDelTicket, instanteDelTicket, notasConDudas } from './comprobacion-tickets.js';

describe('avance de la comprobación', () => {
  it('sin tickets: falta todo', () => {
    const a = avanceComprobacion(1470, []);
    expect(a).toMatchObject({ falta: 1470, completo: false, tickets: 0, porcentaje: 0 });
    expect(a.mensaje).toBe('Te faltan $1,470.00 por comprobar. Sube la foto de cada ticket.');
  });
  it('va sumando y dice cuánto falta; los rechazados no cuentan', () => {
    const a = avanceComprobacion('1000.00', [
      { estado: 'PENDIENTE', monto: 589 },
      { estado: 'APROBADO', monto: { toNumber: () => 201 } },
      { estado: 'RECHAZADO', monto: 150 },
    ]);
    expect(a).toMatchObject({ comprobado: 790, aprobado: 201, enRevision: 1, falta: 210, completo: false, tickets: 2, porcentaje: 79 });
    expect(a.mensaje).toBe('Llevas $790.00 de $1,000.00. Te faltan $210.00 por comprobar.');
  });
  it('al completar da las gracias', () => {
    const a = avanceComprobacion(790, [{ estado: 'PENDIENTE', monto: 589 }, { estado: 'FACTURADO', monto: 201 }]);
    expect(a.completo).toBe(true);
    expect(a.mensaje).toBe('Ya comprobaste todos tus gastos, gracias.');
  });
  it('si gastó de más, también completa y lo avisa', () => {
    const a = avanceComprobacion(500, [{ estado: 'PENDIENTE', monto: 589 }]);
    expect(a).toMatchObject({ completo: true, excedente: 89, porcentaje: 100 });
    expect(a.mensaje).toContain('$89.00 de más');
  });
  it('centavos sin error de punto flotante', () => {
    // A quien revisa no se le dice «gastaste»: el viático no es suyo.
    const deOtro = avanceComprobacion(500, [{ estado: 'PENDIENTE', monto: 589 }], undefined, false);
    expect(deOtro.mensaje).toBe('Los tickets suman $589.00, $89.00 más que lo entregado.');
    expect(avanceComprobacion(500, [{ id: 1, estado: 'PENDIENTE', monto: 500 }, { id: 2, estado: 'PENDIENTE', monto: 500 }], new Map([[2, 1]]), false))
      .toMatchObject({ comprobado: 500, tickets: 1, sinConfirmar: 1, excedente: 0, mensaje: 'Los tickets ya cubren lo entregado. Hay otro ticket que parece repetido y no se suma hasta confirmar si es otro gasto.' });
    expect(avanceComprobacion(0.3, [{ estado: 'PENDIENTE', monto: 0.1 }, { estado: 'PENDIENTE', monto: 0.2 }]).completo).toBe(true);
  });
});

describe('total del ticket por cuentas', () => {
  it('el total con letra confirma', () => {
    expect(totalDelTicket({ total: 201, totalEnLetra: 201 })).toEqual({ importe: 201, confianza: 'alta', contradice: false });
  });
  it('subtotal + IVA confirma', () => {
    expect(totalDelTicket({ total: 116, subtotal: 100, iva: 16 }).confianza).toBe('alta');
  });
  it('pagado menos cambio confirma', () => {
    expect(totalDelTicket({ total: 589, pagado: 600, cambio: 11 }).confianza).toBe('alta');
  });
  it('si la letra contradice, gana la letra y se revisa', () => {
    expect(totalDelTicket({ total: 210, totalEnLetra: 201 })).toEqual({ importe: 201, confianza: 'baja', contradice: true });
  });
  it('sin total pero con letra, toma la letra', () => {
    expect(totalDelTicket({ total: null, totalEnLetra: 350.5 })).toMatchObject({ importe: 350.5, confianza: 'media' });
  });
  it('solo el total: confianza media', () => {
    expect(totalDelTicket({ total: 589 })).toEqual({ importe: 589, confianza: 'media', contradice: false });
  });
  it('una transferencia no es ticket', () => {
    const r = limpiarTicket({ total: 1470, esTicket: false, legible: true, fecha: '2026-12-18' });
    expect(r).toMatchObject({ esTicket: false, legible: false, confianza: 'baja', motivoRevision: 'La foto no parece un ticket de compra.' });
  });
  it('el RFC con guiones se limpia', () => {
    expect(limpiarTicket({ total: 201, rfc: 'TCH850701-RM1', legible: true }).rfc).toBe('TCH850701RM1');
  });
});

describe('dudas del ticket contra el viático', () => {
  const viatico = { categoria: 'ALIMENTACION', foraneo: false, fechaSolicitud: new Date('2026-12-10T15:00:00Z') };
  const leido = limpiarTicket({ total: 589, legible: true, fecha: '2026-12-11', comercio: 'La Casa de Toño', concepto: 'comida', folio: 'A1' });
  const base = { leido, monto: 589, montoCapturado: false, tipo: 'COMIDA', fechaTicket: '2026-12-11', viatico, otros: [], hoy: '2026-12-18' };
  it('un ticket que cuadra no tiene dudas', () => {
    expect(dudasDelTicket(base)).toEqual([]);
  });
  it('lo que se leyó sin seguridad se dice, sin rechazar el ticket', () => {
    expect(dudasDelTicket({ ...base, leido: { ...leido, dudosos: ['folio', 'fecha'] } })).toEqual(['No se lee con seguridad: el número del ticket y la fecha.']);
  });
  it('monto capturado distinto al leído', () => {
    expect(dudasDelTicket({ ...base, monto: 859, montoCapturado: true })).toEqual(['Se capturó $859.00 y el ticket dice $589.00.']);
  });
  it('fecha fuera del viático o futura', () => {
    expect(dudasDelTicket({ ...base, fechaTicket: '2026-11-20' })[0]).toContain('anterior al viático');
    expect(dudasDelTicket({ ...base, fechaTicket: '2026-12-25' })[0]).toContain('posterior a hoy');
  });
  it('concepto que no es de la categoría y hotel en viático local', () => {
    expect(dudasDelTicket({ ...base, tipo: 'GASOLINA' })).toEqual(['Es un ticket de gasolina y el viático es de comida.']);
    expect(dudasDelTicket({ ...base, viatico: { ...viatico, categoria: 'HOSPEDAJE' }, tipo: 'HOSPEDAJE' })).toEqual(['Hotel en un viático que no es foráneo.']);
  });
  it('lo que la IA leyó manda sobre lo que se eligió al subirlo', () => {
    const gas = { ...base, viatico: { ...viatico, categoria: 'COMBUSTIBLE' } };
    // Eligió «gasolina» pero el ticket es de un restaurante.
    expect(dudasDelTicket({ ...gas, tipo: 'GASOLINA', tipoLeido: 'COMIDA' })).toEqual([
      'Es un ticket de comida y el viático es de gasolina.',
      'Se marcó como gasolina y el ticket parece de comida.',
    ]);
    // La IA no reconoce el ticket como de ningún rubro: se avisa en un viático de gasolina.
    expect(dudasDelTicket({ ...gas, tipo: 'GASOLINA', tipoLeido: 'OTRO' })).toEqual(['El ticket no parece de gasolina.']);
    expect(dudasDelTicket({ ...gas, tipo: 'GASOLINA', tipoLeido: 'GASOLINA' })).toEqual([]);
  });
  it('ticket repetido', () => {
    const otros = [{ monto: 589, fechaHora: new Date('2026-12-11T20:00:00Z'), estacionComercio: 'La Casa de Toño', folioTicket: 'A1', estado: 'PENDIENTE' }];
    expect(dudasDelTicket({ ...base, otros })).toEqual(['Parece repetido: ya hay un ticket igual en este viático.']);
    expect(dudasDelTicket({ ...base, otros: [{ ...otros[0], estado: 'RECHAZADO' }] })).toEqual([]);
  });
  it('sin IA no inventa dudas de lectura', () => {
    expect(dudasDelTicket({ ...base, leido: null, fechaTicket: null })).toEqual([]);
  });
  it('las dudas viajan en notas y regresan', () => {
    const notas = notasConDudas(['No se pudo leer el total en la foto.', 'Parece repetido: ya hay un ticket igual en este viático.'], 'comida con cliente');
    expect(notas).toBe('Revisar: No se pudo leer el total en la foto. Parece repetido: ya hay un ticket igual en este viático. · comida con cliente');
    expect(dudasDeNotas(notas)).toEqual(['No se pudo leer el total en la foto.', 'Parece repetido: ya hay un ticket igual en este viático.']);
    expect(dudasDeNotas('comida con cliente')).toEqual([]);
    expect(notasConDudas([], '')).toBeNull();
  });
  it('fecha y hora del ticket en hora de México', () => {
    expect(instanteDelTicket('2026-10-06', '12:06')?.toISOString()).toBe('2026-10-06T18:06:00.000Z');
    expect(instanteDelTicket(null, '12:06')).toBeNull();
  });
});

describe('recorte del papel', () => {
  it('Otsu separa dos tonos', () => {
    const h = new Array(256).fill(0);
    h[40] = 500;
    h[220] = 300;
    const t = umbralOtsu(h);
    expect(t).toBeGreaterThanOrEqual(40);
    expect(t).toBeLessThan(220);
  });
  it('encuentra el ticket claro sobre fondo oscuro', () => {
    const w = 100;
    const h = 100;
    const g = new Uint8Array(w * h).fill(30);
    for (let y = 10; y < 90; y++) for (let x = 35; x < 65; x++) g[y * w + x] = 230;
    const c = cajaDelPapel(g, w, h)!;
    expect(c.x).toBeLessThanOrEqual(35);
    expect(c.x + c.ancho).toBeGreaterThanOrEqual(65);
    expect(c.ancho).toBeLessThan(45);
    expect(c.y).toBeLessThanOrEqual(10);
  });
  it('sin contraste no recorta', () => {
    expect(cajaDelPapel(new Uint8Array(400).fill(200), 20, 20)).toBeNull();
  });
});

describe('día y mes volteados', () => {
  it('06/10 leído como 10 de junio se voltea si el viático es de octubre', () => {
    expect(corregirDiaMes('2026-06-10', '2026-10-05T18:00:00Z', '2026-10-08')).toBe('2026-10-06');
  });
  it('si la fecha ya cae en el viático, no se toca', () => {
    expect(corregirDiaMes('2026-10-06', '2026-10-05T18:00:00Z', '2026-10-08')).toBe('2026-10-06');
  });
  it('si voltearla tampoco cuadra, o el día pasa de 12, se deja', () => {
    expect(corregirDiaMes('2026-03-04', '2026-10-05T18:00:00Z', '2026-10-08')).toBe('2026-03-04');
    expect(corregirDiaMes('2026-06-18', '2026-10-05T18:00:00Z', '2026-10-08')).toBe('2026-06-18');
    expect(corregirDiaMes(null, '2026-10-05T18:00:00Z')).toBeNull();
  });
});

describe('PDF de factura o comprobante', () => {
  const pdfDe = async (paginas: number) => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < paginas; i++) doc.addPage([300, 400]);
    return Buffer.from(await doc.save());
  };
  it('se reconoce por su firma, no por el nombre', async () => {
    expect(esPdf(await pdfDe(1))).toBe(true);
    expect(esPdf(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe(false);
    expect(esPdf(undefined)).toBe(false);
  });
  it('a la IA solo van las dos primeras páginas', async () => {
    const corto = await prepararPdfTicket(await pdfDe(5));
    expect(corto.paginas).toBe(2);
    expect((await PDFDocument.load(Buffer.from(corto.base64, 'base64'))).getPageCount()).toBe(2);
    const uno = await prepararPdfTicket(await pdfDe(1));
    expect(uno.paginas).toBe(1);
  });
});
