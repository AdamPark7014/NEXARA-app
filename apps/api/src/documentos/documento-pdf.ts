/**
 * PDF de un documento: la misma portada y el mismo marco de hoja que la cotización (`cotizaciones/cotizacion-marco.ts`),
 * con su propio título. Hoja de datos (destinatario, folio, fecha), cuerpo con apartados y viñetas, y firma.
 */
import PDFDocument from 'pdfkit';
import { dibujarMarco, dibujarPortada, VERDE } from '../cotizaciones/cotizacion-marco.js';
import { RENGLONES_EMISOR, EMISOR } from '../cotizaciones/cotizacion-formato-nexara.js';
import { PDF_FUENTES as F, registrarFuentesCorporativas } from '../common/pdf/nexara-pdf-theme.js';
import { bloquesDelCuerpo, indiceDeDocumento, NOMBRE_TIPO, PORTADA_DE, type TipoDocumento } from './documentos-reglas.js';

const VERDE_OSC = '#15735F';
const GRIS = '#5F6368';
const GRIS_TITULO = '#4A4A4C';
const GRIS_RECUADRO = '#EFEFED';
const TINTA = '#222222';
const LM = 58;
const AW = 496;
const TOP = 112;
const BOTTOM = 688;

export type DocumentoParaPdf = {
  folio: string;
  tipo: TipoDocumento;
  titulo: string;
  destinatario: string | null;
  atencion: string | null;
  cuerpo: string;
  fecha: Date;
  borrador: boolean;
  elaboro: { nombre: string; puesto?: string | null };
  /** Proyecto, cliente de servicio o cliente final, ya en palabras. */
  referencia?: string | null;
};

const FECHA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });

export async function generarDocumentoPdf(d: DocumentoParaPdf): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'LETTER', margin: 0, autoFirstPage: false, bufferPages: true });
  doc.info.Title = `${NOMBRE_TIPO[d.tipo]} ${d.folio}`;
  doc.info.Author = 'NEXARA';
  registrarFuentesCorporativas(doc);
  const trozos: Buffer[] = [];
  doc.on('data', (t: Buffer) => trozos.push(t));
  const listo = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(trozos)));
    doc.on('error', reject);
  });

  const bloques = bloquesDelCuerpo(d.cuerpo);
  doc.addPage({ size: 'LETTER', margin: 0 });
  dibujarPortada(doc, {
    version: 1,
    indice: indiceDeDocumento(d.titulo, bloques),
    titulo: PORTADA_DE[d.tipo],
    marca: d.borrador ? `${d.folio} · BORRADOR` : d.folio,
    leyenda: ['DOCUMENTO EMITIDO POR', EMISOR.razon.toUpperCase().slice(0, 34)],
  });

  let y = 0;
  const hoja = () => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    dibujarMarco(doc);
    y = TOP;
  };
  const asegurar = (alto: number) => {
    if (y + alto > BOTTOM) {
      hoja();
      y = 124;
    }
  };

  // Hoja de datos: emisor, título y recuadro como en la cotización.
  hoja();
  RENGLONES_EMISOR.forEach((linea, i) => {
    doc.fillColor(GRIS).font(i === 0 ? F.semi : F.texto).fontSize(i === 0 ? 7.6 : 7.2);
    doc.text(linea, LM + 16, 16 + i * 9.6, { lineBreak: false });
  });
  y = 73;
  doc.font(F.semi).fontSize(8.6).fillColor(VERDE_OSC).text(NOMBRE_TIPO[d.tipo].toUpperCase(), LM, y, { lineBreak: false, characterSpacing: 0.5 });
  y += 15;
  const asunto = d.titulo.toUpperCase();
  doc.font(F.fuerte).fontSize(16).fillColor(GRIS_TITULO);
  doc.text(asunto, LM, y, { width: 436 });
  y += doc.heightOfString(asunto, { width: 436 }) + 12;

  const campos = ([
    ['Para', d.destinatario ?? ''],
    ['Atención', d.atencion ?? ''],
    ['Folio', d.folio],
    ['Fecha', FECHA.format(d.fecha)],
    ['Referencia', d.referencia ?? ''],
    ['Elaboró', d.elaboro.nombre],
  ] as Array<[string, string]>).filter(([, v]) => v.trim());
  const columnas = 3;
  const anchoCelda = (AW - 28) / columnas;
  const filas = Math.ceil(campos.length / columnas);
  const altoCaja = 14 + filas * 32;
  doc.save().roundedRect(LM - 12, y, AW + 12, altoCaja, 7).fill(GRIS_RECUADRO).restore();
  campos.forEach(([etiqueta, valor], i) => {
    const x = LM + (i % columnas) * anchoCelda;
    const yc = y + 11 + Math.floor(i / columnas) * 32;
    doc.font(F.semi).fontSize(7).fillColor(GRIS).text(etiqueta.toUpperCase(), x, yc, { width: anchoCelda - 8, lineBreak: false });
    doc.font(F.texto).fontSize(9.6).fillColor(TINTA).text(valor, x, yc + 11, { width: anchoCelda - 8, height: 13, ellipsis: true });
  });
  y += altoCaja + 22;

  for (const b of bloques) {
    if (b.tipo === 'titulo') {
      asegurar(40);
      y += 6;
      doc.save().moveTo(LM, y).lineTo(LM + 40, y).lineWidth(2).strokeColor(VERDE).stroke().restore();
      y += 8;
      doc.font(F.titulo).fontSize(12).fillColor(GRIS_TITULO).text(b.texto.toUpperCase(), LM, y, { width: AW, characterSpacing: 0.4 });
      y += doc.heightOfString(b.texto.toUpperCase(), { width: AW, characterSpacing: 0.4 }) + 8;
    } else if (b.tipo === 'vineta') {
      doc.font(F.texto).fontSize(10.6);
      const alto = doc.heightOfString(b.texto, { width: AW - 16, lineGap: 3 });
      asegurar(alto + 4);
      doc.save().circle(LM + 4, y + 7, 2.2).fill(VERDE).restore();
      doc.font(F.texto).fontSize(10.6).fillColor(TINTA).text(b.texto, LM + 16, y, { width: AW - 16, lineGap: 3 });
      y += alto + 5;
    } else {
      doc.font(F.texto).fontSize(10.6);
      const alto = doc.heightOfString(b.texto, { width: AW, lineGap: 3, align: 'justify' });
      if (alto > BOTTOM - TOP) {
        // Un párrafo de más de una hoja: PDFKit lo parte solo; se vuelve a medir después.
        doc.fillColor(TINTA).text(b.texto, LM, y, { width: AW, lineGap: 3, align: 'justify' });
        y = doc.y + 9;
      } else {
        asegurar(alto + 9);
        doc.fillColor(TINTA).text(b.texto, LM, y, { width: AW, lineGap: 3, align: 'justify' });
        y += alto + 9;
      }
    }
  }

  // Firma de quien lo elaboró.
  asegurar(96);
  y += 30;
  doc.font(F.texto).fontSize(10).fillColor(TINTA).text('Atentamente', LM, y, { width: AW, align: 'center' });
  y += 44;
  doc.save().moveTo(LM + AW / 2 - 110, y).lineTo(LM + AW / 2 + 110, y).lineWidth(0.6).strokeColor(GRIS).stroke().restore();
  y += 6;
  doc.font(F.semi).fontSize(9.4).fillColor(TINTA).text(d.elaboro.nombre.toUpperCase(), LM, y, { width: AW, align: 'center' });
  y += 13;
  const cargo = [d.elaboro.puesto, EMISOR.razon].filter(Boolean).join(' · ');
  doc.font(F.texto).fontSize(8.4).fillColor(GRIS).text(cargo, LM, y, { width: AW, align: 'center' });

  const rango = doc.bufferedPageRange();
  for (let i = 1; i < rango.count; i += 1) {
    doc.switchToPage(rango.start + i);
    doc.font(F.texto).fontSize(7).fillColor(GRIS);
    doc.text(`${d.folio}  ·  Página ${i + 1} de ${rango.count}`, 46, 696, { width: 506, align: 'right', lineBreak: false });
    if (d.borrador) {
      doc.save().rotate(-35, { origin: [306, 400] }).font(F.tituloFuerte).fontSize(72).fillOpacity(0.06).fillColor(TINTA);
      doc.text('BORRADOR', 56, 360, { width: 500, align: 'center', lineBreak: false });
      doc.restore();
    }
  }
  doc.end();
  return listo;
}
