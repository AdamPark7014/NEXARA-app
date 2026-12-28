import { StickersService, dibujarSticker } from './stickers.service';

const sharp = require('sharp');
const foto = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: '#c03030' } }).jpeg().toBuffer();

describe('stickers', () => {
  it('una foto queda en WebP de 512, con la forma elegida y sin fondo fuera de ella', async () => {
    const s = await dibujarSticker(await foto(900, 600), { forma: 'circulo' });
    const { data, info } = await sharp(s).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([512, 512, 4]);
    const alfa = (x: number, y: number) => data[(y * 512 + x) * 4 + 3];
    expect(alfa(2, 2)).toBe(0);
    expect(alfa(256, 256)).toBe(255);
  });

  it('lo que no es una foto se dice claro', async () => {
    await expect(dibujarSticker(Buffer.from('hola'), {})).rejects.toThrow(/No se pudo leer esa foto/);
    await expect(dibujarSticker(await foto(20, 20), { forma: 'estrella' })).rejects.toThrow(/recorte/);
  });

  const armar = (mensaje: unknown, tiene = 0) => {
    const chatSticker = {
      count: jest.fn().mockResolvedValue(tiene),
      findFirst: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findFirstOrThrow: jest.fn().mockResolvedValue({ id: 1, url: 'x' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const chat = { mensajeQuePuedeVer: jest.fn().mockResolvedValue(mensaje) };
    return { s: new StickersService({ chatSticker } as never, chat as never), chatSticker };
  };

  it('solo se guarda el sticker de un mensaje que puede ver; una foto cualquiera no', async () => {
    const bien = armar({ attachmentUrl: '/uploads/chat/stickers/a.webp' });
    await bien.s.guardarDeMensaje(5, 7, 100);
    expect(bien.chatSticker.createMany).toHaveBeenCalledWith({ data: [{ userId: 5, companyId: 7, url: '/uploads/chat/stickers/a.webp' }], skipDuplicates: true });
    await expect(armar({ attachmentUrl: '/uploads/chat/a.jpg' }).s.guardarDeMensaje(5, 7, 100)).rejects.toThrow(/ya no está/);
    await expect(armar(null).s.guardarDeMensaje(5, 7, 100)).rejects.toThrow(/ya no está/);
  });

  it('con la colección llena avisa, y quitar solo toca lo propio', async () => {
    await expect(armar({ attachmentUrl: '/uploads/chat/stickers/a.webp' }, 100).s.guardarDeMensaje(5, 7, 1)).rejects.toThrow(/Ya tienes 100/);
    const { s, chatSticker } = armar(null);
    await s.quitar(5, 7, 33);
    expect(chatSticker.deleteMany).toHaveBeenCalledWith({ where: { id: 33, userId: 5, companyId: 7 } });
  });
});
