import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { resolveUploadsDir } from '../common/uploads-path.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChatService } from './chat.service.js';
import { CARPETA_STICKERS, STICKERS_POR_PERSONA, cuadroEnPixeles, esSticker, leerRecorte } from './medios-chat.js';

const LADO = 512;

/** `sharp` se carga al usarse: si su binario faltara, el resto de la API arranca igual. */
function cargarSharp(): typeof import('sharp') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('sharp');
  return mod?.default ?? mod;
}

/** De una foto a un sticker: cuadro o círculo de 512 px, o la silueta que ya viene sin fondo, siempre en WebP. */
export async function dibujarSticker(foto: Buffer, crudo: Parameters<typeof leerRecorte>[0]): Promise<Buffer> {
  const recorte = leerRecorte(crudo);
  if (!recorte) throw new BadRequestException('El recorte del sticker no es válido');
  const sharp = cargarSharp();
  try {
    // Primero se endereza la foto: el recorte se eligió sobre la imagen ya derecha. Se achica de una vez: una de 50 Mpx abierta
    // completa ocupa 200 MB de memoria del servidor, y de aquí solo salen 512 px.
    const { data, info } = await sharp(foto, { limitInputPixels: 50_000_000 }).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const derecha = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
    if (recorte.forma === 'libre') {
      return await derecha.resize(LADO, LADO, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 85 }).toBuffer();
    }
    const radio = recorte.forma === 'circulo' ? LADO / 2 : 72;
    const molde = Buffer.from(`<svg width="${LADO}" height="${LADO}"><rect width="${LADO}" height="${LADO}" rx="${radio}" fill="#fff"/></svg>`);
    return await derecha
      .extract(cuadroEnPixeles(recorte, info.width, info.height))
      .resize(LADO, LADO)
      .composite([{ input: molde, blend: 'dest-in' }])
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new BadRequestException('No se pudo leer esa foto. Prueba con otra.');
  }
}

/** La colección de stickers de cada persona. Quitar uno lo saca de la colección; los mensajes ya enviados se quedan. */
@Injectable()
export class StickersService {
  constructor(private readonly prisma: PrismaService, private readonly chat: ChatService) {}

  async mios(userId: number, companyId: number | null) {
    const filas = await this.prisma.chatSticker.findMany({
      where: { userId, companyId: requireCompanyId(companyId) },
      orderBy: { id: 'desc' },
      take: STICKERS_POR_PERSONA,
      select: { id: true, url: true },
    });
    return { stickers: filas, tope: STICKERS_POR_PERSONA };
  }

  async crear(userId: number, companyId: number | null, foto: { buffer: Buffer }, recorte: Parameters<typeof leerRecorte>[0]) {
    const empresa = requireCompanyId(companyId);
    await this.exigirLugar(userId, empresa);
    const webp = await dibujarSticker(foto.buffer, recorte);
    const dir = resolveUploadsDir('chat', 'stickers');
    await fs.mkdir(dir, { recursive: true });
    const archivo = `${Date.now()}-${randomBytes(12).toString('hex')}.webp`;
    await fs.writeFile(path.join(dir, archivo), webp);
    return this.agregar(userId, empresa, `${CARPETA_STICKERS}${archivo}`);
  }

  /** Guardar en la colección propia uno que alguien mandó. Solo si puede ver ese mensaje. */
  async guardarDeMensaje(userId: number, companyId: number | null, messageId: number) {
    const empresa = requireCompanyId(companyId);
    const mensaje = await this.chat.mensajeQuePuedeVer(messageId, userId, companyId);
    if (!mensaje || !esSticker(mensaje.attachmentUrl)) throw new NotFoundException('Ese sticker ya no está');
    const ya = await this.prisma.chatSticker.findFirst({ where: { userId, companyId: empresa, url: mensaje.attachmentUrl! }, select: { id: true, url: true } });
    if (ya) return ya;
    await this.exigirLugar(userId, empresa);
    return this.agregar(userId, empresa, mensaje.attachmentUrl!);
  }

  async quitar(userId: number, companyId: number | null, id: number) {
    await this.prisma.chatSticker.deleteMany({ where: { id, userId, companyId: requireCompanyId(companyId) } });
    return { ok: true };
  }

  private async exigirLugar(userId: number, companyId: number) {
    if ((await this.prisma.chatSticker.count({ where: { userId, companyId } })) >= STICKERS_POR_PERSONA) {
      throw new ConflictException(`Ya tienes ${STICKERS_POR_PERSONA} stickers. Quita alguno para guardar otro.`);
    }
  }

  private async agregar(userId: number, companyId: number, url: string) {
    // Doble toque: el segundo encuentra el mismo.
    await this.prisma.chatSticker.createMany({ data: [{ userId, companyId, url }], skipDuplicates: true });
    return this.prisma.chatSticker.findFirstOrThrow({ where: { userId, companyId, url }, select: { id: true, url: true } });
  }
}
