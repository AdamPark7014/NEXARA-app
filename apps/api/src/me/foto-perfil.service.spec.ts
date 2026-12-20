import { BadRequestException } from '@nestjs/common';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { FOTO_LADO_MAX_PX, FOTO_MAX_BYTES, FotoPerfilService, formatoPorFirma } from './foto-perfil.service.js';

let carpeta: string;

beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'foto-perfil-'));
});
afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

function armar(avatarPrevio: string | null = null) {
  const prisma: any = {
    user: {
      findUnique: jest.fn().mockResolvedValue({ avatarUrl: avatarPrevio }),
      update: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(0),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const service = new FotoPerfilService(prisma);
  (service as any).carpeta = carpeta;
  return { prisma, service };
}

const png = (ancho: number, alto: number, alpha = 0.4) =>
  sharp({ create: { width: ancho, height: alto, channels: 4, background: { r: 200, g: 30, b: 30, alpha } } })
    .png()
    .toBuffer();

const jpegConOrientacion = (ancho: number, alto: number, orientation: number) =>
  sharp({ create: { width: ancho, height: alto, channels: 3, background: { r: 10, g: 120, b: 200 } } })
    .jpeg()
    .withMetadata({ orientation })
    .toBuffer();

const archivosGuardados = () => readdirSync(carpeta);

describe('formatoPorFirma: el formato real, no el que declara el cliente', () => {
  it('reconoce JPEG, PNG y WebP por sus primeros bytes', async () => {
    expect(formatoPorFirma(await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).jpeg().toBuffer())).toBe('jpeg');
    expect(formatoPorFirma(await png(4, 4))).toBe('png');
    expect(formatoPorFirma(await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).webp().toBuffer())).toBe('webp');
  });

  it('GIF, SVG, HTML, PDF, vacío y basura no pasan', () => {
    for (const texto of ['GIF89a....', '<svg xmlns="http://www.w3.org/2000/svg"/>', '<html><script>alert(1)</script>', '%PDF-1.7', '', 'RIFF\0\0\0\0WAVE']) {
      expect(formatoPorFirma(Buffer.from(texto, 'latin1'))).toBeNull();
    }
  });
});

describe('FotoPerfilService.cambiar', () => {
  it('guarda la foto como JPEG de a lo más 1024 px, en uploads/users, y actualiza el avatar', async () => {
    const { service, prisma } = armar();
    const r = await service.cambiar(9, { buffer: await png(3000, 1500) }, { ip: '189.203.14.77', userAgent: 'app' });

    expect(r.avatarUrl).toMatch(/^\/uploads\/users\/\d+-[0-9a-f]{10}\.jpg$/);
    const nombre = r.avatarUrl.split('/').pop()!;
    expect(archivosGuardados()).toEqual([nombre]);
    const meta = await sharp(readFileSync(join(carpeta, nombre))).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.max(meta.width!, meta.height!)).toBe(FOTO_LADO_MAX_PX);
    expect(meta.width).toBe(1024);
    expect(meta.height).toBe(512);
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { avatarUrl: r.avatarUrl } });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ entityType: 'User', entityId: 9, action: 'AVATAR_CHANGED_SELF', userId: 9 });
  });

  it('una foto chica no se agranda; el PNG transparente queda sobre blanco', async () => {
    const { service } = armar();
    const r = await service.cambiar(9, { buffer: await png(200, 200, 0) });
    const nombre = r.avatarUrl.split('/').pop()!;
    const { data, info } = await sharp(readFileSync(join(carpeta, nombre))).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([200, 200]);
    expect(info.channels).toBe(3);
    // Transparente por completo → blanco (JPEG, con una tolerancia mínima de compresión).
    expect(data[0]).toBeGreaterThan(250);
    expect(data[1]).toBeGreaterThan(250);
    expect(data[2]).toBeGreaterThan(250);
  });

  it('aplica la orientación EXIF del teléfono y no conserva metadatos (ubicación, modelo)', async () => {
    const { service } = armar();
    const original = await jpegConOrientacion(800, 400, 6); // el teléfono la guardó acostada: hay que girarla
    expect((await sharp(original).metadata()).orientation).toBe(6);
    const r = await service.cambiar(9, { buffer: original });
    const meta = await sharp(readFileSync(join(carpeta, r.avatarUrl.split('/').pop()!))).metadata();
    expect([meta.width, meta.height]).toEqual([400, 800]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it('borra la foto anterior si estaba en uploads/users y no toca una URL de otro lado', async () => {
    writeFileSync(join(carpeta, 'vieja.jpg'), 'x');
    const a = armar('/uploads/users/vieja.jpg');
    const r = await a.service.cambiar(9, { buffer: await png(100, 100) });
    expect(existsSync(join(carpeta, 'vieja.jpg'))).toBe(false);
    expect(archivosGuardados()).toEqual([r.avatarUrl.split('/').pop()!]);

    const b = armar('https://lh3.googleusercontent.com/foto-de-google');
    await expect(b.service.cambiar(9, { buffer: await png(100, 100) })).resolves.toMatchObject({ avatarUrl: expect.stringContaining('/uploads/users/') });
  });

  it('la foto anterior se borra solo si ningún otro usuario la usa (se pregunta por los demás, no por esta persona)', async () => {
    writeFileSync(join(carpeta, 'vieja.jpg'), 'x');
    const a = armar('/uploads/users/vieja.jpg');
    await a.service.cambiar(9, { buffer: await png(100, 100) });
    expect(a.prisma.user.count).toHaveBeenCalledWith({ where: { avatarUrl: '/uploads/users/vieja.jpg', id: { not: 9 } } });
    expect(existsSync(join(carpeta, 'vieja.jpg'))).toBe(false);
  });

  it('si otra cuenta usa la misma foto anterior, el archivo se conserva (a ella no se le rompe la foto)', async () => {
    writeFileSync(join(carpeta, 'compartida.jpg'), 'x');
    const { service, prisma } = armar('/uploads/users/compartida.jpg');
    prisma.user.count.mockResolvedValue(1);
    const r = await service.cambiar(9, { buffer: await png(100, 100) });
    expect(existsSync(join(carpeta, 'compartida.jpg'))).toBe(true);
    // Esta persona sí cambió de foto.
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { avatarUrl: r.avatarUrl } });
    expect(archivosGuardados().sort()).toEqual(['compartida.jpg', r.avatarUrl.split('/').pop()!].sort());
  });

  it('si no se puede comprobar quién más la usa, no se borra (ante la duda se conserva) y la foto nueva igual queda', async () => {
    writeFileSync(join(carpeta, 'vieja.jpg'), 'x');
    const { service, prisma } = armar('/uploads/users/vieja.jpg');
    prisma.user.count.mockRejectedValue(new Error('base lenta'));
    await expect(service.cambiar(9, { buffer: await png(100, 100) })).resolves.toMatchObject({ avatarUrl: expect.any(String) });
    expect(existsSync(join(carpeta, 'vieja.jpg'))).toBe(true);
  });

  it('una foto anterior de otro lado (URL externa) ni siquiera consulta a los demás', async () => {
    const { service, prisma } = armar('https://lh3.googleusercontent.com/foto-de-google');
    await service.cambiar(9, { buffer: await png(100, 100) });
    expect(prisma.user.count).not.toHaveBeenCalled();
  });

  it('un nombre raro en la foto anterior no escapa de la carpeta', async () => {
    const otraCarpeta = mkdtempSync(join(tmpdir(), 'foto-fuera-'));
    writeFileSync(join(otraCarpeta, 'secreto.txt'), 'no me borres');
    try {
      const { service } = armar('/uploads/users/../../secreto.txt');
      await service.cambiar(9, { buffer: await png(100, 100) });
      expect(existsSync(join(otraCarpeta, 'secreto.txt'))).toBe(true);
    } finally {
      rmSync(otraCarpeta, { recursive: true, force: true });
    }
  });

  it('rechaza lo que no es una foto: sin archivo, vacío, texto, GIF, SVG, HTML. No guarda nada.', async () => {
    const { service, prisma } = armar();
    const malos: Array<{ buffer?: Buffer } | undefined> = [
      undefined,
      {},
      { buffer: Buffer.alloc(0) },
      { buffer: Buffer.from('hola, soy una foto', 'utf8') },
      { buffer: Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1') },
      { buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') },
      { buffer: Buffer.from('<html></html>') },
    ];
    for (const archivo of malos) {
      await expect(service.cambiar(9, archivo)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(archivosGuardados()).toEqual([]);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('una imagen con la firma de JPEG pero rota se rechaza sin dejar archivos', async () => {
    const { service, prisma } = armar();
    const truco = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('esto no es un jpeg de verdad'.repeat(5))]);
    await expect(service.cambiar(9, { buffer: truco })).rejects.toThrow(/No se pudo leer la foto/);
    expect(archivosGuardados()).toEqual([]);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('más de 8 MB se rechaza antes de procesarla', async () => {
    const { service } = armar();
    const grande = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(FOTO_MAX_BYTES)]);
    await expect(service.cambiar(9, { buffer: grande })).rejects.toThrow(/8 MB/);
    expect(archivosGuardados()).toEqual([]);
  });

  it('si no se puede guardar en la base, el archivo nuevo no se queda huérfano y el anterior se conserva', async () => {
    writeFileSync(join(carpeta, 'vieja.jpg'), 'x');
    const { service, prisma } = armar('/uploads/users/vieja.jpg');
    prisma.user.update.mockRejectedValue(new Error('base caída'));
    await expect(service.cambiar(9, { buffer: await png(100, 100) })).rejects.toThrow('base caída');
    expect(archivosGuardados()).toEqual(['vieja.jpg']);
  });

  it('si la auditoría falla, la foto ya quedó cambiada', async () => {
    const { service, prisma } = armar();
    prisma.auditLog.create.mockRejectedValue(new Error('sin bitácora'));
    await expect(service.cambiar(9, { buffer: await png(100, 100) })).resolves.toMatchObject({ avatarUrl: expect.any(String) });
  });
});
