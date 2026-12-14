/**
 * Mandar el juego de planos de un diseño de cámaras a los planos de un proyecto (14-12-2026, Adam: «que
 * los diseños de cámaras se le puedan añadir a algún proyecto… como en tema de planos aparezca en la
 * sección de planos»). La web convierte cada lámina en PNG; aquí se arma un solo PDF en doble carta
 * horizontal y se guarda como `ProjectDocument` de tipo PLANO. Sin tabla nueva ni migración: el vínculo
 * se reconoce por el nombre del archivo (`cctv-<diseño>-…`).
 */
import { BadRequestException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';

/** Doble carta horizontal (17 × 11 in) en puntos PDF. */
export const PAGINA_PT = { ancho: 17 * 72, alto: 11 * 72 } as const;
export const LAMINAS_MAX = 40;
export const LAMINA_MAX_BYTES = 8 * 1024 * 1024;
/** Donde ya guarda sus documentos el módulo de proyectos (`proyectos-profesional.controller.ts`). */
export const DOCS_PROYECTO_SUBDIR = 'project-docs';

const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function esPng(b: Buffer | undefined): b is Buffer {
  return Boolean(b && b.length > 8 && b.subarray(0, 8).equals(FIRMA_PNG));
}

/** Revisa lo que mandó la web: de 1 a 40 PNG de verdad, cada uno de hasta 8 MB. */
export function revisarLaminas(archivos: Array<{ buffer?: Buffer }> | undefined): Buffer[] {
  const lista = archivos ?? [];
  if (!lista.length) throw new BadRequestException('Faltan las láminas del juego de planos.');
  if (lista.length > LAMINAS_MAX) throw new BadRequestException(`Un juego de planos lleva hasta ${LAMINAS_MAX} láminas.`);
  return lista.map((a, i) => {
    if (!esPng(a.buffer)) throw new BadRequestException(`La lámina ${i + 1} no es una imagen PNG.`);
    if (a.buffer.length > LAMINA_MAX_BYTES) throw new BadRequestException(`La lámina ${i + 1} pasa de 8 MB.`);
    return a.buffer;
  });
}

/** Una página por lámina, la imagen ajustada a la hoja sin deformarse y centrada. */
export async function pdfDeLaminas(pngs: Buffer[], titulo: string): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(titulo);
  pdf.setCreator('NEXARA Core');
  pdf.setProducer('NEXARA Core');
  for (const png of pngs) {
    const img = await pdf.embedPng(png);
    const pagina = pdf.addPage([PAGINA_PT.ancho, PAGINA_PT.alto]);
    const f = Math.min(PAGINA_PT.ancho / img.width, PAGINA_PT.alto / img.height);
    const w = img.width * f;
    const h = img.height * f;
    pagina.drawImage(img, { x: (PAGINA_PT.ancho - w) / 2, y: (PAGINA_PT.alto - h) / 2, width: w, height: h });
  }
  return Buffer.from(await pdf.save());
}

/** Prefijo del archivo en disco: así se sabe qué documento del proyecto viene de qué diseño. */
export function prefijoArchivo(disenoId: number): string {
  return `cctv-${disenoId}-`;
}

export function nombreDocumento(nombreDiseno: string, version: number): string {
  const limpio = nombreDiseno.replace(/\s+/g, ' ').trim().slice(0, 150) || 'Diseño de cámaras';
  return `Planos CCTV · ${limpio} · R${version}`;
}
