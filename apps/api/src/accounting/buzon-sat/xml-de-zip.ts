/**
 * Saca los XML de un paquete del SAT (o de un ZIP que sube la contadora). FIN-01: antes solo se
 * leían `.xml` sueltos de la carpeta y nadie abría el ZIP, así que el buzón automático no metía nada.
 */
// jszip ya viene con exceljs y mammoth (ver common/files/vista-previa-documento.ts).
import JSZip from 'jszip';

/** Tope por paquete para no inflar memoria con un ZIP malicioso o equivocado. */
export const MAX_XML_POR_ZIP = 5000;
const MAX_BYTES_XML = 5 * 1024 * 1024;

export async function xmlsDeZip(buffer: Buffer | Uint8Array): Promise<string[]> {
  const zip = await JSZip.loadAsync(buffer);
  const out: string[] = [];
  for (const entrada of Object.values(zip.files)) {
    if (entrada.dir || !entrada.name.toLowerCase().endsWith('.xml')) continue;
    if (out.length >= MAX_XML_POR_ZIP) break;
    const texto = await entrada.async('string');
    if (texto.length > MAX_BYTES_XML) continue;
    out.push(texto);
  }
  return out;
}
