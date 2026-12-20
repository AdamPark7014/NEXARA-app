import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { getUsersUploadDir } from '../common/upload-paths.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Lo más que pesa la foto que se sube (el teléfono la manda tal cual sale de la cámara). */
export const FOTO_MAX_BYTES = 8 * 1024 * 1024;
/** Lado más largo de la foto guardada. Basta para el avatar más grande de las apps (~3x). */
export const FOTO_LADO_MAX_PX = 1024;
/** Más píxeles que esto en la imagen original = bomba de descompresión, no una foto. */
const FOTO_MAX_PIXELES = 50_000_000;
const MENSAJE_FORMATO = 'La foto debe ser una imagen JPG, PNG o WebP.';

export type FormatoFoto = 'jpeg' | 'png' | 'webp';

/** El formato REAL de la imagen según sus primeros bytes (el tipo que declara el cliente no se cree). */
export function formatoPorFirma(b: Buffer): FormatoFoto | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

type SharpFn = (input: Buffer, opciones?: Record<string, unknown>) => any;

/** `sharp` se carga al usarse: si su binario faltara, el resto de la API arranca igual. */
function cargarSharp(): SharpFn {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require('sharp');
  return (mod?.default ?? mod) as SharpFn;
}

/**
 * La foto lista para guardar: se gira según su orientación EXIF, se baja a `FOTO_LADO_MAX_PX`, se aplana sobre
 * blanco (los PNG con transparencia) y se vuelve a codificar como JPEG. Al volver a codificar se pierden los metadatos
 * (ubicación GPS, modelo del teléfono) y cualquier cosa escondida en el archivo.
 */
export async function prepararFoto(b: Buffer): Promise<Buffer> {
  try {
    return await cargarSharp()(b, { limitInputPixels: FOTO_MAX_PIXELES, failOn: 'error' })
      .rotate()
      .resize({ width: FOTO_LADO_MAX_PX, height: FOTO_LADO_MAX_PX, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new BadRequestException('No se pudo leer la foto. Prueba con otra imagen JPG, PNG o WebP.');
  }
}

/**
 * `POST me/foto`: cambia la foto de la propia persona. Mismo lugar que las demás fotos de perfil
 * (`uploads/users`, URL `/uploads/users/<archivo>`, columna `User.avatarUrl`); borra la anterior si era de ahí y
 * ninguna otra cuenta la usa (fotos importadas del control de acceso o copiadas a mano pueden repetir la misma URL:
 * borrar el archivo dejaría sin foto a la otra persona).
 */
@Injectable()
export class FotoPerfilService {
  private readonly logger = new Logger(FotoPerfilService.name);
  private readonly carpeta = getUsersUploadDir(__dirname);

  constructor(private readonly prisma: PrismaService) {}

  async cambiar(
    userId: number,
    archivo: { buffer?: Buffer; size?: number } | undefined,
    contexto: { ip?: string | null; userAgent?: string | null } = {},
  ): Promise<{ avatarUrl: string }> {
    if (!archivo?.buffer?.length) throw new BadRequestException('Falta la foto (campo «foto»).');
    if (archivo.buffer.length > FOTO_MAX_BYTES) throw new BadRequestException('La foto no puede pasar de 8 MB.');
    if (!formatoPorFirma(archivo.buffer)) throw new BadRequestException(MENSAJE_FORMATO);

    const jpeg = await prepararFoto(archivo.buffer);

    if (!existsSync(this.carpeta)) mkdirSync(this.carpeta, { recursive: true });
    const nombre = `${Date.now()}-${randomBytes(5).toString('hex')}.jpg`;
    await writeFile(join(this.carpeta, nombre), jpeg, { mode: 0o644 });
    const avatarUrl = `/uploads/users/${nombre}`;

    let previa: string | null = null;
    try {
      const antes = await this.prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true } });
      previa = antes?.avatarUrl ?? null;
      await this.prisma.user.update({ where: { id: userId }, data: { avatarUrl } });
    } catch (e) {
      this.borrar(avatarUrl);
      throw e;
    }
    if (previa && previa !== avatarUrl) await this.borrarSiNadieMasLaUsa(previa, userId);

    await this.prisma.auditLog
      .create({
        data: {
          entityType: 'User',
          entityId: userId,
          action: 'AVATAR_CHANGED_SELF',
          changes: { avatarUrl },
          userId,
          ipAddress: contexto.ip ? String(contexto.ip).slice(0, 45) : null,
          userAgent: contexto.userAgent ? String(contexto.userAgent).slice(0, 500) : null,
        },
      })
      .catch(() => undefined);
    return { avatarUrl };
  }

  /**
   * Borra la foto anterior solo si ningún otro usuario la tiene como `avatarUrl`. Ante la duda (la consulta falla)
   * no se borra: un archivo de más cuesta menos que una foto ajena rota.
   */
  private async borrarSiNadieMasLaUsa(url: string, userId: number): Promise<void> {
    if (!url.startsWith('/uploads/users/')) return;
    try {
      const otros = await this.prisma.user.count({ where: { avatarUrl: url, id: { not: userId } } });
      if (otros > 0) return;
    } catch (e) {
      this.logger.debug(`No se pudo comprobar si otra cuenta usa ${basename(url)}: ${e instanceof Error ? e.message : e}`);
      return;
    }
    this.borrar(url);
  }

  /** Borra el archivo de una foto de `uploads/users`; las fotos de otro lado (URL externa) no se tocan. */
  private borrar(url: string): void {
    if (!url.startsWith('/uploads/users/')) return;
    const ruta = join(this.carpeta, basename(url));
    try {
      if (existsSync(ruta)) unlinkSync(ruta);
    } catch {
      this.logger.debug(`No se pudo borrar la foto anterior ${basename(url)}`);
    }
  }
}
