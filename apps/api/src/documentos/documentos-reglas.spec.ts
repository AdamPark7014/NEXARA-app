import { bloquesDelCuerpo, folioDocumento, indiceDeDocumento, limpiarDocumento } from './documentos-reglas.js';
import { generarDocumentoPdf } from './documento-pdf.js';
import { limpiarDestino } from '../cotizaciones/destino-cotizacion.js';

const base = { tipo: 'carta', titulo: 'Entrega de equipo', cuerpo: 'Por medio de la presente hacemos constar la entrega.' };

describe('documentos-reglas', () => {
  it('folio por año con cuatro dígitos', () => {
    expect(folioDocumento(2026, 7)).toBe('DOC-2026-0007');
  });

  it('interno por omisión y sin ligas colgadas', () => {
    const r = limpiarDocumento({ ...base, proyectoId: 5 });
    expect(r).toMatchObject({ datos: { tipo: 'CARTA', destino: 'INTERNO', proyectoId: null, clienteFinalId: null } });
  });

  it('cada destino pide su liga', () => {
    expect(limpiarDocumento({ ...base, destino: 'PROYECTO' })).toEqual({ error: 'Elige el proyecto.' });
    expect(limpiarDocumento({ ...base, destino: 'SERVICIO' })).toEqual({ error: 'Elige el cliente de servicio.' });
    expect(limpiarDocumento({ ...base, destino: 'OPERATIVO' })).toEqual({ error: 'Elige el cliente final.' });
    expect(limpiarDocumento({ ...base, destino: 'SERVICIO', servicioClienteId: 2, servicioTicketId: 9 })).toMatchObject({
      datos: { servicioClienteId: 2, servicioTicketId: 9, proyectoId: null },
    });
  });

  it('no deja documentos vacíos ni sin tipo', () => {
    expect(limpiarDocumento({ ...base, cuerpo: 'hola' })).toEqual({ error: 'El documento está vacío: escribe su contenido.' });
    expect(limpiarDocumento({ ...base, tipo: 'memo' })).toEqual({ error: 'Elige qué tipo de documento es.' });
  });

  it('el cuerpo se lee en apartados, viñetas y párrafos', () => {
    const b = bloquesDelCuerpo('## Antecedentes\nUno\ndos.\n\n- primera\n• segunda\n\nCierre.');
    expect(b).toEqual([
      { tipo: 'titulo', texto: 'Antecedentes' },
      { tipo: 'parrafo', texto: 'Uno dos.' },
      { tipo: 'vineta', texto: 'primera' },
      { tipo: 'vineta', texto: 'segunda' },
      { tipo: 'parrafo', texto: 'Cierre.' },
    ]);
    expect(indiceDeDocumento('Asunto', b)).toEqual([{ numero: 1, titulo: 'Antecedentes' }]);
    expect(indiceDeDocumento('Asunto', [])).toEqual([{ numero: 1, titulo: 'Asunto' }]);
  });

  it('arma el PDF con portada y hojas', async () => {
    const pdf = await generarDocumentoPdf({
      folio: 'DOC-2026-0001',
      tipo: 'INFORME',
      titulo: 'Informe de visita',
      destinatario: 'IPADE',
      atencion: 'Ing. Pérez',
      cuerpo: '## Hallazgos\n' + 'Texto largo del informe. '.repeat(400) + '\n- punto uno',
      fecha: new Date('2026-12-14T12:00:00Z'),
      borrador: true,
      elaboro: { nombre: 'Daniela Hernández', puesto: 'Administración' },
      referencia: 'Renovación CCTV',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const paginas = (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    expect(paginas).toBeGreaterThanOrEqual(3);
  });
});

describe('destino de cotización', () => {
  it('sin destino la regresa a Cotizaciones', () => {
    expect(limpiarDestino({ destino: null })).toEqual({ datos: { destino: null, proyectoId: null, servicioClienteId: null, clienteFinalId: null } });
  });

  it('pide la liga de su destino y descarta las demás', () => {
    expect(limpiarDestino({ destino: 'PROYECTO' })).toEqual({ error: 'Elige el proyecto.' });
    expect(limpiarDestino({ destino: 'operativo', clienteFinalId: '4', proyectoId: 9 })).toEqual({
      datos: { destino: 'OPERATIVO', proyectoId: null, servicioClienteId: null, clienteFinalId: 4 },
    });
    expect('error' in limpiarDestino({ destino: 'luna' })).toBe(true);
  });
});
