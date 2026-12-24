import PDFDocument from 'pdfkit';
import {
  PDF_COLORS,
  PDF_MODULE_ACCENTS,
  drawKpiCards,
  drawNexaraFooterOnEveryPage,
  drawNexaraHeader,
  drawSectionTitle,
  drawTableHeader,
  drawTableRow,
  fuente,
  pdfFechaHora,
  type PdfModuleAccent,
  type PdfTableColumn,
  type PdfTableContext,
} from './nexara-pdf-theme.js';

/**
 * Un reporte en PDF hecho de cifras y tablas: encabezado, tarjetas de resumen y una sección por tabla. Lo usan los
 * reportes de la pantalla «Reportes» que también salen en PDF, para que todos se lean igual.
 */
export type ColumnaPdf<T = any> = {
  titulo: string;
  /** Parte del ancho de la hoja (se reparte entre la suma de todas). */
  ancho: number;
  valor: (fila: T) => string;
  alinear?: PdfTableColumn['align'];
};

export type SeccionPdf<T = any> = {
  titulo: string;
  columnas: ColumnaPdf<T>[];
  filas: T[];
  /** Se escribe en lugar de la tabla cuando no hay filas. */
  vacio?: string;
  /** Aviso bajo la tabla (por ejemplo, cuántas filas no se listan). */
  nota?: string | null;
};

export type ReporteTablasPdf = {
  titulo: string;
  subtitulo: string;
  acento?: PdfModuleAccent;
  meta: Array<{ label: string; value: string }>;
  generadoEn: Date;
  cifras: Array<{ label: string; value: string }>;
  secciones: SeccionPdf[];
  notas?: string[];
};

export function crearReporteTablasPdf(datos: ReporteTablasPdf): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 40,
      bufferPages: true,
      info: { Title: datos.titulo, Author: 'NEXARA' },
    });
    const partes: Buffer[] = [];
    doc.on('data', (p) => partes.push(p));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);

    const margen = doc.page.margins.left;
    const ancho = doc.page.width - margen * 2;
    const acento = PDF_MODULE_ACCENTS[datos.acento ?? 'ops'];
    const encabezado = () =>
      drawNexaraHeader(doc, {
        docTitle: datos.titulo,
        docSubtitle: datos.subtitulo,
        accent: acento,
        meta: [...datos.meta, { label: 'Generado', value: pdfFechaHora(datos.generadoEn) }],
      });

    encabezado();
    if (datos.cifras.length) {
      const alto = drawKpiCards(doc, doc.y, datos.cifras.map((c) => ({ ...c, accent: acento })));
      doc.y += alto + 14;
    }

    for (const seccion of datos.secciones) {
      drawSectionTitle(doc, seccion.titulo);
      if (!seccion.filas.length) {
        doc
          .fillColor(PDF_COLORS.muted)
          .font(fuente(doc, 'texto'))
          .fontSize(10)
          .text(seccion.vacio ?? 'Nada en este periodo.', margen, doc.y + 4, { width: ancho });
        doc.y += 10;
        continue;
      }
      const suma = seccion.columnas.reduce((s, c) => s + c.ancho, 0) || 1;
      const columns: PdfTableColumn[] = seccion.columnas.map((c) => ({ label: c.titulo, width: (c.ancho / suma) * ancho, align: c.alinear }));
      const ctx: PdfTableContext = {
        columns,
        fontSize: 8.5,
        onNewPage: () => {
          encabezado();
          drawSectionTitle(doc, `${seccion.titulo} (continuación)`);
        },
      };
      drawTableHeader(doc, doc.y, columns);
      doc.y += 28;
      seccion.filas.forEach((fila, i) => drawTableRow(doc, seccion.columnas.map((c) => c.valor(fila)), i, ctx));
      if (seccion.nota) {
        doc.fillColor(PDF_COLORS.muted).font(fuente(doc, 'texto')).fontSize(8.5).text(seccion.nota, margen, doc.y + 2, { width: ancho });
      }
      doc.y += 10;
    }

    if (datos.notas?.length) {
      // Título y notas juntos: si no caben en lo que queda de hoja, van a otra con su encabezado.
      if (doc.y + 40 + datos.notas.length * 14 > doc.page.height - 60) {
        doc.addPage();
        encabezado();
      }
      drawSectionTitle(doc, 'Cómo leerlo');
      doc.fillColor(PDF_COLORS.muted).font(fuente(doc, 'texto')).fontSize(8.5);
      for (const nota of datos.notas) doc.text(`• ${nota}`, margen, doc.y, { width: ancho, lineGap: 1.5 });
    }

    drawNexaraFooterOnEveryPage(doc);
    doc.end();
  });
}
