import { BadRequestException } from '@nestjs/common';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ChatChannelKind, ChatMessageKind } from '@prisma/client';
import { ChatService } from './chat.service.js';
import { DURACION_MAX_MS, duracionParaGuardar, esAdjuntoDeAudio, leerDuracionMs } from './nota-de-voz.js';

describe('leerDuracionMs', () => {
  it('no venir es null', () => {
    for (const v of [undefined, null, '', '   ']) expect(leerDuracionMs(v)).toEqual({ ok: true, valor: null });
  });
  it('acepta un entero, como número o como texto de un formulario multipart', () => {
    expect(leerDuracionMs(7300)).toEqual({ ok: true, valor: 7300 });
    expect(leerDuracionMs('7300')).toEqual({ ok: true, valor: 7300 });
    expect(leerDuracionMs(' 1 ')).toEqual({ ok: true, valor: 1 });
    expect(leerDuracionMs(DURACION_MAX_MS)).toEqual({ ok: true, valor: DURACION_MAX_MS });
  });
  it('rechaza lo que no es un entero de 1 ms a una hora (no se adivina)', () => {
    for (const v of [0, -5, 1.5, '7.5', 'abc', NaN, Infinity, DURACION_MAX_MS + 1, {}, [], true, '1e3x']) {
      expect(leerDuracionMs(v)).toMatchObject({ ok: false });
    }
  });
});

describe('esAdjuntoDeAudio y duracionParaGuardar', () => {
  it('reconoce la nota de voz de las apps y los audios comunes', () => {
    for (const n of ['nota-de-voz-1733300000000-7s.m4a', 'Nota-de-voz.bin', 'grabacion.M4A', 'a.mp3', 'a.webm', 'a.ogg', 'a.amr', 'a.3gp', 'a.wav', 'a.aac', 'a.opus']) {
      expect(esAdjuntoDeAudio(n)).toBe(true);
    }
    for (const n of ['plano.pdf', 'foto.jpg', 'audio', '', null, undefined, 'm4a']) expect(esAdjuntoDeAudio(n)).toBe(false);
  });
  it('solo se guarda con un adjunto de audio', () => {
    expect(duracionParaGuardar(7300, { attachmentUrl: '/uploads/chat/1-x-nota.m4a', attachmentName: 'nota-de-voz.m4a' })).toBe(7300);
    expect(duracionParaGuardar(7300, { attachmentUrl: '/uploads/chat/1-x-nota.m4a', attachmentName: null })).toBe(7300);
    expect(duracionParaGuardar(7300, { attachmentUrl: '/uploads/chat/1-x-plano.pdf', attachmentName: 'plano.pdf' })).toBeNull();
    expect(duracionParaGuardar(7300, { attachmentUrl: null, attachmentName: 'nota.m4a' })).toBeNull();
    expect(duracionParaGuardar(7300, {})).toBeNull();
    expect(duracionParaGuardar(null, { attachmentUrl: '/u/a.m4a', attachmentName: 'a.m4a' })).toBeNull();
  });
});

describe('ChatService.postMessage · duracionMs', () => {
  const AHORA = new Date('2026-12-04T18:00:00Z');
  function armar() {
    const prisma: any = {
      chatMessage: {
        findFirst: jest.fn(),
        create: jest.fn(async ({ data }: any) => ({
          id: 91,
          createdAt: AHORA,
          updatedAt: AHORA,
          editedAt: null,
          pinnedAt: null,
          pinnedById: null,
          deletedAt: null,
          deletedById: null,
          author: { id: 5, nombre: 'Luis', email: 'luis@x.com' },
          reactions: [],
          _count: { replies: 0 },
          parent: null,
          ...data,
        })),
      },
      chatChannel: { update: jest.fn() },
      chatChannelMember: { updateMany: jest.fn(), findMany: jest.fn(async () => [{ userId: 5 }, { userId: 6 }]) },
    };
    const realtime = { emitToRoom: jest.fn(), emitToUser: jest.fn() };
    const service = new ChatService(prisma, realtime as any, { createNotification: jest.fn() } as any);
    jest.spyOn(service as any, 'assertChannelAccess').mockResolvedValue({
      channel: { id: 3, companyId: 7, name: 'obras', kind: ChatChannelKind.PUBLIC },
    });
    jest.spyOn(service as any, 'notifyUserMentions').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'pushNewMessage').mockResolvedValue(undefined);
    return { service, prisma, realtime };
  }
  const nota = { body: '', attachmentUrl: '/uploads/chat/1-ab-nota-de-voz-1-7s.m4a', attachmentName: 'nota-de-voz-1-7s.m4a' };
  const guardado = (prisma: any) => prisma.chatMessage.create.mock.calls[0][0].data;

  it('guarda la duración de una nota de voz y la devuelve en el mensaje y en el tiempo real', async () => {
    const { service, prisma, realtime } = armar();
    const r: any = await service.postMessage(3, 5, { ...nota, duracionMs: 7300 }, 7);
    expect(guardado(prisma)).toMatchObject({ attachmentName: 'nota-de-voz-1-7s.m4a', duracionMs: 7300, kind: ChatMessageKind.TEXT });
    expect(r.duracionMs).toBe(7300);
    expect(realtime.emitToRoom.mock.calls[0][2].duracionMs).toBe(7300);
  });

  it('acepta la duración como texto', async () => {
    const { service, prisma } = armar();
    await service.postMessage(3, 5, { ...nota, duracionMs: '4500' }, 7);
    expect(guardado(prisma).duracionMs).toBe(4500);
  });

  it('si no viene, null (y el mensaje sale igual que siempre)', async () => {
    const { service, prisma } = armar();
    const r: any = await service.postMessage(3, 5, nota, 7);
    expect(guardado(prisma).duracionMs).toBeNull();
    expect(r.duracionMs).toBeNull();
  });

  it('un mensaje de texto o un adjunto que no es audio no guarda duración aunque la manden', async () => {
    const texto = armar();
    await texto.service.postMessage(3, 5, { body: 'hola', duracionMs: 5000 }, 7);
    expect(guardado(texto.prisma).duracionMs).toBeNull();

    const pdf = armar();
    await pdf.service.postMessage(3, 5, { body: '', attachmentUrl: '/uploads/chat/1-ab-plano.pdf', attachmentName: 'plano.pdf', duracionMs: 5000 }, 7);
    expect(guardado(pdf.prisma).duracionMs).toBeNull();
  });

  it('una duración inválida es 400 y no escribe nada', async () => {
    for (const duracionMs of [0, -1, 2.5, 'abc', DURACION_MAX_MS + 1]) {
      const { service, prisma } = armar();
      await expect(service.postMessage(3, 5, { ...nota, duracionMs }, 7)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chatMessage.create).not.toHaveBeenCalled();
    }
  });
});

describe('ChatService.saveAttachment · duracionMs', () => {
  let raiz: string;
  const previo = process.env['UPLOADS_ROOT'];
  beforeEach(async () => {
    raiz = await mkdtemp(join(tmpdir(), 'chat-uploads-'));
    process.env['UPLOADS_ROOT'] = raiz;
  });
  afterEach(async () => {
    if (previo === undefined) delete process.env['UPLOADS_ROOT'];
    else process.env['UPLOADS_ROOT'] = previo;
    await rm(raiz, { recursive: true, force: true });
  });
  const archivo = (originalname: string, mimetype: string) => ({ originalname, mimetype, size: 4, buffer: Buffer.from('abcd') });
  const servicio = () => new ChatService({} as any, {} as any, {} as any);

  it('devuelve la duración de una nota de voz para que el cliente la mande al crear el mensaje', async () => {
    const r = await servicio().saveAttachment(archivo('nota-de-voz-1-7s.m4a', 'audio/mp4'), '7300');
    expect(r).toMatchObject({ name: 'nota-de-voz-1-7s.m4a', mime: 'audio/mp4', size: 4, duracionMs: 7300 });
    expect(r.url).toMatch(/^\/uploads\/chat\/\d+-[a-z0-9]+-nota-de-voz-1-7s\.m4a$/);
    expect(await readdir(join(raiz, 'chat'))).toHaveLength(1);
  });

  it('sin duración, null; en un archivo que no es audio, null', async () => {
    expect((await servicio().saveAttachment(archivo('nota.m4a', 'audio/mp4'))).duracionMs).toBeNull();
    expect((await servicio().saveAttachment(archivo('plano.pdf', 'application/pdf'), 5000)).duracionMs).toBeNull();
  });

  it('una duración inválida es 400 y no guarda el archivo', async () => {
    await expect(servicio().saveAttachment(archivo('nota.m4a', 'audio/mp4'), 'mucho')).rejects.toBeInstanceOf(BadRequestException);
    await expect(readdir(join(raiz, 'chat'))).rejects.toBeDefined();
  });
});
