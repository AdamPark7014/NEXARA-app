import { ChatChannelKind } from '@prisma/client';
import { esArchivoDelChat } from './adjunto-del-chat.js';
import { ChatService } from './chat.service.js';

const NUESTRAS = ['/uploads/chat/1766000000000-ab12cd-foto.jpg', '/uploads/chat/1766000000000-ab12cd-archivo', '/uploads/chat/1766000000000-ab12cd--plano..final.pdf', '/uploads/chat/videos/1-ab.mp4', '/uploads/chat/stickers/1-ab.webp'];
const AJENAS = ['https://otro.test/a.pdf', '//otro.test/a.pdf', '.otro.test/a.pdf', '@otro.test/a.pdf', 'javascript:alert(1)', '/uploads/user-docs/a.pdf', '/uploads/chat/../user-docs/a.pdf', '/uploads/chat/otra/a.pdf', '/uploads/chat/a%2fb.pdf', '/uploads/chat/a.pdf\n', '/uploads/chat/a.pdf?x=1'];

describe('adjunto del chat', () => {
  it('solo es válido un archivo que este servidor guardó en el chat', () => {
    expect(NUESTRAS.filter((u) => !esArchivoDelChat(u))).toEqual([]);
    expect([...AJENAS, 5, {}, null].filter((u) => esArchivoDelChat(u))).toEqual([]);
  });

  const armar = () => {
    const prisma = {
      chatChannel: { findFirst: jest.fn().mockResolvedValue({ id: 3, slug: 'general', companyId: 9, isArchived: false, kind: ChatChannelKind.PUBLIC, members: [{ userId: 1 }] }) },
      chatMessage: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockRejectedValue(new Error('se creó')) },
    };
    return { prisma, svc: new ChatService(prisma as any, { emitToUser: jest.fn(), emitToRoom: jest.fn() } as any, {} as any) };
  };

  it('al mandar o reenviar, acepta los nuestros y rechaza los demás', async () => {
    const { prisma, svc } = armar();
    for (const attachmentUrl of AJENAS) await expect(svc.postMessage(3, 1, { body: 'Mira', attachmentUrl }, 9)).rejects.toThrow(/no está en el chat/);
    expect(prisma.chatMessage.create).not.toHaveBeenCalled();
    for (const attachmentUrl of NUESTRAS) await expect(svc.postMessage(3, 1, { body: '↪ Reenviado de Yo', attachmentUrl }, 9)).rejects.toThrow('se creó');
  });
});
