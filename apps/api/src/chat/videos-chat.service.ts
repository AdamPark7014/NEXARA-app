import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Request, Response as Respuesta } from 'express';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { AlmacenS3, configDelAlmacen } from '../common/almacen/almacen-s3.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { resolveUploadsDir } from '../common/uploads-path.js';
import { CARPETA_VIDEOS, VIDEO_MAX_BYTES, archivoDeVideo, extensionDeVideo, tipoDeVideo } from './medios-chat.js';

/**
 * Dónde viven los mensajes de video. Llegan al disco del servidor, para que mandar sea inmediato, y enseguida se pasan a
 * Backblaze B2 (`CHAT_VIDEOS_S3_*`); solo cuando quedaron completos allá se borra la copia de aquí. Sin esas variables, o
 * si Backblaze falla, se quedan en el servidor y se ven igual. La dirección del mensaje nunca cambia: la API los entrega
 * por la misma puerta con sesión que el resto de `/uploads`, así el almacén no es público.
 */
@Injectable()
export class VideosChatService {
  private readonly logger = new Logger('VideosChat');
  private readonly almacen: AlmacenS3 | null;

  constructor() {
    const cfg = configDelAlmacen(process.env, 'CHAT_VIDEOS_S3');
    this.almacen = cfg ? new AlmacenS3(cfg) : null;
  }

  private carpeta() {
    return resolveUploadsDir('chat', 'videos');
  }

  async guardar(archivo: { buffer: Buffer; size: number }): Promise<{ url: string; nombre: string; mime: string }> {
    if (archivo.size > VIDEO_MAX_BYTES) throw new BadRequestException('El video pesa más de 20 MB. Graba uno más corto.');
    const ext = extensionDeVideo(archivo.buffer);
    if (!ext) throw new BadRequestException('Ese archivo no es un video que se pueda reproducir');
    const dir = this.carpeta();
    await fs.mkdir(dir, { recursive: true });
    const archivoFinal = `${Date.now()}-${randomBytes(12).toString('hex')}${ext}`;
    // Se escribe con otro nombre y se renombra: nadie sube ni entrega un video a medias.
    const temporal = path.join(dir, `.${archivoFinal}`);
    await fs.writeFile(temporal, archivo.buffer);
    await fs.rename(temporal, path.join(dir, archivoFinal));
    void this.mover(archivoFinal).catch((e) => this.logger.warn(`El video ${archivoFinal} se queda en el servidor por ahora: ${String(e?.message ?? e)}`));
    return { url: `${CARPETA_VIDEOS}${archivoFinal}`, nombre: `mensaje-de-video${ext}`, mime: tipoDeVideo(archivoFinal) };
  }

  /** Pasa un video al almacén y borra el de aquí. Repetirlo no hace daño: sube lo mismo con el mismo nombre. */
  private async mover(archivo: string): Promise<boolean> {
    if (!this.almacen) return false;
    const local = path.join(this.carpeta(), archivo);
    const cuerpo = await fs.readFile(local).catch(() => null);
    if (!cuerpo) return false;
    await this.almacen.subir(this.clave(archivo), cuerpo, tipoDeVideo(archivo));
    await fs.rm(local, { force: true });
    return true;
  }

  private clave(archivo: string) {
    return `chat/videos/${archivo}`;
  }

  /** Los que no alcanzaron a pasar (reinicio, Backblaze sin contestar). */
  @Cron('*/10 * * * *', { name: 'chat-videos-al-almacen', timeZone: 'UTC' })
  async moverPendientes() {
    await runScheduledJob('chat:videos-al-almacen', this.logger, async () => {
      if (!this.almacen) return 0;
      const archivos = (await fs.readdir(this.carpeta()).catch(() => [] as string[])).filter((a) => archivoDeVideo(`${CARPETA_VIDEOS}${a}`));
      let movidos = 0;
      let fallo: unknown = null;
      for (const archivo of archivos) {
        try {
          if (await this.mover(archivo)) movidos += 1;
        } catch (e) {
          fallo ??= e;
        }
      }
      // Si ninguno pasó, el almacén no está bien: que la tarea quede marcada como fallida.
      if (fallo && movidos === 0) throw fallo;
      return movidos;
    });
  }

  /** Entrega el video. La sesión y el permiso ya los revisó la puerta de `/uploads` (`main.ts`). */
  async entregar(archivo: string, req: Request, res: Respuesta): Promise<void> {
    if (archivoDeVideo(`${CARPETA_VIDEOS}${archivo}`) == null) return this.noEsta(res);
    res.setHeader('Content-Type', tipoDeVideo(archivo));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    const cache = 'private, max-age=86400';

    const aqui = await new Promise<boolean>((listo) => {
      res.sendFile(archivo, { root: this.carpeta(), headers: { 'Cache-Control': cache }, cacheControl: false }, (e) => listo(!e || res.headersSent));
    });
    if (aqui) return;
    if (!this.almacen) return this.noEsta(res);

    const corte = new AbortController();
    res.on('close', () => corte.abort());
    try {
      const metodo = req.method === 'HEAD' ? 'HEAD' : 'GET';
      const r = await this.almacen.leer(this.clave(archivo), metodo, req.headers.range, corte.signal);
      if (r.status === 404) return this.noEsta(res);
      if (![200, 206, 416].includes(r.status)) throw new Error(`El almacén contestó ${r.status}`);
      res.status(r.status);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', r.status === 416 ? 'no-store' : cache);
      for (const h of ['content-range', ...(r.status === 416 ? [] : ['content-length', 'etag'])]) {
        const v = r.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      if (metodo === 'HEAD' || r.status === 416 || !r.body) {
        await r.body?.cancel();
        res.end();
        return;
      }
      await pipeline(Readable.fromWeb(r.body as ReadableStream), res);
    } catch (e) {
      // Quien cerró el video a la mitad no es una falla.
      if (corte.signal.aborted) return;
      this.logger.warn(`No se pudo leer el video ${archivo}: ${String((e as Error)?.message ?? e)}`);
      if (res.headersSent) res.destroy();
      else res.status(502).json({ statusCode: 502, message: 'El video no está disponible en este momento' });
    }
  }

  private noEsta(res: Respuesta) {
    res.removeHeader('Content-Type');
    res.status(404).json({ statusCode: 404, message: 'Not found' });
  }
}
