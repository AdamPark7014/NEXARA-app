import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { getUploadSubdir } from '../../common/upload-paths.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { assertRhActor } from '../rh-actor.js';

type Actor = { id: number; isClient?: boolean; isBranchUser?: boolean };
type Archivo = { buffer?: Buffer; originalname?: string } | undefined;

export const MAX_ARCHIVO_RH = 15 * 1024 * 1024;

/** Carta en puntos y margen: la hoja firmada se lee entera en la pantalla y al imprimirla. */
const CARTA: [number, number] = [612, 792];
const MARGEN = 24;

const esPdf = (b: Buffer) => b.subarray(0, 1024).includes('%PDF-');

/** Una foto en una hoja carta. `sharp` endereza la foto del teléfono (EXIF) y la baja a un tamaño de lectura. */
export async function fotoAPdf(foto: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(foto)
    .rotate()
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const pdf = await PDFDocument.create();
  const imagen = await pdf.embedJpg(data);
  const hoja: [number, number] = info.width > info.height ? [CARTA[1], CARTA[0]] : CARTA;
  const escala = Math.min((hoja[0] - 2 * MARGEN) / info.width, (hoja[1] - 2 * MARGEN) / info.height);
  const ancho = info.width * escala;
  const alto = info.height * escala;
  pdf.addPage(hoja).drawImage(imagen, { x: (hoja[0] - ancho) / 2, y: (hoja[1] - alto) / 2, width: ancho, height: alto });
  return Buffer.from(await pdf.save());
}

/**
 * Archivos de Recursos Humanos: la evidencia de un cargo, la conformidad y la medida firmadas. Antes se pedía
 * pegar un enlace; ahora se toma la foto o se elige el archivo y queda guardado con los documentos del personal.
 */
@Injectable()
export class ArchivosRhService {
  constructor(private readonly prisma: PrismaService) {}

  /** `firmado`: siempre queda en PDF, aunque se haya mandado la foto de la hoja. */
  async subir(actor: Actor, companyId: number | null, archivo: Archivo, firmado: boolean) {
    await assertRhActor(this.prisma, actor, requireCompanyId(companyId));
    const datos = archivo?.buffer;
    if (!datos?.length) throw new BadRequestException('Elige la foto o el PDF.');
    if (datos.length > MAX_ARCHIVO_RH) throw new BadRequestException('El archivo pesa más de 15 MB.');

    let salida: Buffer;
    let extension: 'pdf' | 'jpg';
    if (esPdf(datos)) {
      salida = datos;
      extension = 'pdf';
    } else {
      try {
        salida = firmado ? await fotoAPdf(datos) : await sharp(datos).rotate().jpeg({ quality: 85 }).toBuffer();
      } catch {
        throw new BadRequestException('Ese archivo no se pudo leer. Manda una foto (JPG o PNG) o un PDF.');
      }
      extension = firmado ? 'pdf' : 'jpg';
    }
    const nombre = `rh-${randomUUID()}.${extension}`;
    await fs.writeFile(path.join(getUploadSubdir(__dirname, 'user-docs'), nombre), salida);
    return { url: `/uploads/user-docs/${nombre}` };
  }
}
