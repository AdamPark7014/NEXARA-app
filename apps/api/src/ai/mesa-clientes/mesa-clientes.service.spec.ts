import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MesaClientesService } from './mesa-clientes.service.js';

const CEO = { id: 1, email: 'gerencia@nexara.com.mx', roleKey: 'ceo' };
const DANIELA = { id: 9, email: 'daniela@nexara.com.mx', roleKey: 'ventas' };

function armar(o: { gerencia?: number[]; canal?: { id: number } | null; audiencias?: any[] | Error } = {}) {
  const prisma = {
    user: {
      findMany: jest.fn().mockImplementation(async (q: any) => {
        // Gerencia de la empresa.
        if (q?.where?.OR) return (o.gerencia ?? [1, 2]).map((id) => ({ id }));
        // Personas por id (nombres para la lista) o el catálogo para agregar.
        return [
          { id: 1, nombre: 'Christian Ruiz', puesto: 'Director General', roleKey: 'ceo', email: 'gerencia@nexara.com.mx' },
          { id: 2, nombre: 'Getzemani Del Valle', puesto: 'Dirección General', roleKey: 'dir_general', email: 'getzemani.delvalle@nexara.com.mx' },
          { id: 9, nombre: 'Daniela Soto', puesto: 'Ventas', roleKey: 'ventas', email: 'daniela@nexara.com.mx' },
        ].filter((u) => !q?.where?.id?.in || q.where.id.in.includes(u.id));
      }),
      findFirst: jest.fn().mockResolvedValue({ id: 9, nombre: 'Daniela Soto' }),
    },
    chatChannel: {
      findFirst: jest.fn().mockResolvedValue(o.canal === undefined ? { id: 70 } : o.canal),
      create: jest.fn().mockResolvedValue({ id: 70 }),
    },
    chatChannelMember: { createMany: jest.fn().mockResolvedValue({ count: 1 }), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    chatAudienciaMiembro: {
      findMany: jest.fn().mockResolvedValue([
        { audienciaId: 500, userId: 1 }, { audienciaId: 500, userId: 2 }, { audienciaId: 500, userId: 9 },
        { audienciaId: 501, userId: 1 }, { audienciaId: 501, userId: 2 },
      ]),
      count: jest.fn().mockResolvedValue(0),
    },
    chatMessage: {
      findMany: jest.fn().mockImplementation(async (q: any) =>
        q.distinct
          ? [
              { audienciaId: 500, body: 'Ya le escribí por WhatsApp, quedó de mandar fotos.', createdAt: new Date('2026-12-16T15:00:00Z'), asistente: false, author: { nombre: 'Daniela Soto' } },
              { audienciaId: 501, body: 'Prospecto nuevo desde el sitio: Luis Pérez', createdAt: new Date('2026-12-16T16:00:00Z'), asistente: true, author: { nombre: 'Christian Ruiz' } },
            ]
          : [
              { id: 902, body: 'Ya le escribí por WhatsApp.', createdAt: new Date('2026-12-16T15:00:00Z'), asistente: false, author: { id: 9, nombre: 'Daniela Soto', avatarUrl: null } },
              { id: 901, body: 'Prospecto nuevo desde el sitio: Ana López', createdAt: new Date('2026-12-16T14:00:00Z'), asistente: true, author: { id: 1, nombre: 'Christian Ruiz', avatarUrl: null } },
            ],
      ),
    },
    salesLead: {
      findFirst: jest.fn().mockResolvedValue({ name: 'Ana López' }),
      findMany: jest.fn().mockResolvedValue([
        { id: 41, name: 'Ana López', phone: '2221234567', email: null, status: 'NEW', createdAt: new Date('2026-12-16T14:00:00Z') },
        { id: 42, name: 'Luis Pérez', phone: null, email: 'luis@empresa.mx', status: 'NEW', createdAt: new Date('2026-12-16T16:00:00Z') },
      ]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  } as any;
  const chat = {
    crearAudiencia: jest.fn().mockResolvedValue({ id: 500 }),
    ponerEnAudiencia: jest.fn().mockResolvedValue(undefined),
    sacarDeAudiencia: jest.fn().mockResolvedValue(undefined),
    publicarComoAsistente: jest.fn().mockResolvedValue({ id: 901 }),
    postMessage: jest.fn().mockResolvedValue({ id: 903, body: 'Listo', createdAt: new Date('2026-12-16T17:00:00Z'), author: { id: 9, nombre: 'Daniela Soto', avatarUrl: null } }),
    audienciasDelCanal: jest.fn().mockImplementation(async () => {
      if (o.audiencias instanceof Error) throw o.audiencias;
      return (
        o.audiencias ?? [
          { id: 500, tipo: 'hilo', clave: 'lead:41', nombre: 'Prospecto 41', externa: false, miembros: 3 },
          { id: 501, tipo: 'hilo', clave: 'lead:42', nombre: 'Luis Pérez', externa: false, miembros: 2 },
        ]
      );
    }),
  } as any;
  return { svc: new MesaClientesService(prisma, chat), prisma, chat };
}

const LEAD = { id: 41, nombre: 'Ana López', telefono: '2221234567', correo: null };
const DATOS = { notas: 'Lo que preguntó en el asistente del sitio:\n• ¿Atienden en Mérida?', pagina: '/servicios', nuevo: true };

describe('MesaClientesService', () => {
  describe('abrir el hilo de un prospecto', () => {
    it('la primera vez crea el chat «Prospectos», mete a gerencia y abre un hilo privado con la ficha', async () => {
      const { svc, prisma, chat } = armar({ canal: null });
      const r = await svc.abrirHilo(2, LEAD, DATOS);
      expect(prisma.chatChannel.create.mock.calls[0][0].data).toMatchObject({ companyId: 2, slug: 'mesa-clientes', kind: 'PRIVATE', name: 'Prospectos' });
      expect(prisma.chatChannelMember.createMany.mock.calls[0][0]).toMatchObject({
        data: [{ channelId: 70, userId: 1, role: 'admin' }, { channelId: 70, userId: 2, role: 'admin' }],
        skipDuplicates: true,
      });
      expect(chat.crearAudiencia).toHaveBeenCalledWith(
        // El nombre del hilo sale en la vista previa del canal, que ven todos sus miembros: no lleva el nombre del prospecto.
        expect.objectContaining({ channelId: 70, companyId: 2, tipo: 'hilo', clave: 'lead:41', nombre: 'Prospecto 41', miembros: [1, 2], externa: false }),
      );
      const [canal, pidio, texto, empresa, audiencia] = chat.publicarComoAsistente.mock.calls[0];
      expect([canal, pidio, empresa, audiencia]).toEqual([70, 1, 2, 500]);
      expect(texto).toContain('Prospecto nuevo desde el sitio: Ana López');
      expect(r).toEqual({ channelId: 70, audienciaId: 500 });
    });

    it('con el chat ya creado no hace otro', async () => {
      const { svc, prisma } = armar();
      await svc.abrirHilo(2, LEAD, DATOS);
      expect(prisma.chatChannel.create).not.toHaveBeenCalled();
    });

    it('sin nadie de gerencia activo no abre nada (el prospecto ya quedó en el CRM)', async () => {
      const { svc, prisma, chat } = armar({ gerencia: [] });
      expect(await svc.abrirHilo(2, LEAD, DATOS)).toBeNull();
      expect(prisma.chatChannel.create).not.toHaveBeenCalled();
      expect(chat.crearAudiencia).not.toHaveBeenCalled();
    });
  });

  describe('lista de hilos', () => {
    it('sin chat de prospectos, o si la persona no entra a él, no hay mesa', async () => {
      expect(await armar({ canal: null }).svc.lista(DANIELA, 2)).toEqual({ canalId: null, lleva: false, hilos: [] });
      expect(await armar({ audiencias: new ForbiddenException() }).svc.lista(DANIELA, 2)).toEqual({ canalId: null, lleva: false, hilos: [] });
      expect(await armar({ audiencias: new NotFoundException() }).svc.lista(DANIELA, 2)).toEqual({ canalId: null, lleva: false, hilos: [] });
    });

    it('cada quien recibe solo los hilos que el chat le deja ver, el más reciente primero, con el WhatsApp listo', async () => {
      const { svc, chat } = armar();
      const r = await svc.lista(CEO, 2);
      expect(chat.audienciasDelCanal).toHaveBeenCalledWith(70, 1, 2);
      expect(r.canalId).toBe(70);
      expect(r.lleva).toBe(true);
      expect(r.hilos.map((h) => h.leadId)).toEqual([42, 41]);
      const ana = r.hilos[1];
      expect(ana).toMatchObject({ audienciaId: 500, nombre: 'Ana López', telefono: '222 123 4567', correo: null, estado: 'NEW' });
      expect(ana.whatsapp).toContain('https://wa.me/522221234567?text=');
      expect(ana.personas).toEqual([
        { id: 1, nombre: 'Christian Ruiz', puesto: 'Director General', gerencia: true },
        { id: 2, nombre: 'Getzemani Del Valle', puesto: 'Dirección General', gerencia: true },
        { id: 9, nombre: 'Daniela Soto', puesto: 'Ventas', gerencia: false },
      ]);
      expect(ana.ultimo).toMatchObject({ texto: 'Ya le escribí por WhatsApp, quedó de mandar fotos.', de: 'Daniela Soto' });
      expect(r.hilos[0].ultimo?.de).toBe('Asistente NEXARA');
      expect(r.hilos[0].whatsapp).toBeNull();
    });

    it('los carriles que no son de un prospecto no salen', async () => {
      const { svc } = armar({ audiencias: [{ id: 7, tipo: 'carril', clave: 'cliente', nombre: 'Cliente', externa: true, miembros: 2 }] });
      expect((await svc.lista(CEO, 2)).hilos).toEqual([]);
    });
  });

  describe('quién entra a un hilo', () => {
    it('gerencia agrega a quien va a atender: entra al chat y al hilo, queda como responsable del prospecto y el hilo lo dice', async () => {
      const { svc, prisma, chat } = armar();
      await svc.agregar(CEO, 2, 41, 9);
      expect(prisma.chatChannelMember.createMany.mock.calls[0][0]).toMatchObject({ data: [{ channelId: 70, userId: 9, role: 'member' }], skipDuplicates: true });
      expect(chat.ponerEnAudiencia).toHaveBeenCalledWith(500, [9], 1);
      expect(prisma.salesLead.updateMany).toHaveBeenCalledWith({ where: { id: 41, companyId: 2, ownerId: null }, data: { ownerId: 9 } });
      expect(chat.publicarComoAsistente.mock.calls[0][2]).toMatch(/Daniela Soto entra a este hilo para atender a Ana López/);
      expect(chat.publicarComoAsistente.mock.calls[0][4]).toBe(500);
    });

    it('quien no lleva la mesa no agrega ni quita a nadie', async () => {
      const { svc, chat } = armar();
      await expect(svc.agregar(DANIELA, 2, 41, 12)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(svc.quitar(DANIELA, 2, 41, 9)).rejects.toBeInstanceOf(ForbiddenException);
      expect(chat.ponerEnAudiencia).not.toHaveBeenCalled();
      expect(chat.sacarDeAudiencia).not.toHaveBeenCalled();
    });

    it('no se agrega a quien no está activo en la empresa', async () => {
      const { svc, prisma, chat } = armar();
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(svc.agregar(CEO, 2, 41, 99)).rejects.toBeInstanceOf(BadRequestException);
      expect(chat.ponerEnAudiencia).not.toHaveBeenCalled();
    });

    it('quitar saca del hilo; si era su único hilo, también deja de ver el chat de prospectos', async () => {
      const { svc, prisma, chat } = armar();
      await svc.quitar(CEO, 2, 41, 9);
      expect(chat.sacarDeAudiencia).toHaveBeenCalledWith(500, 9);
      expect(prisma.chatChannelMember.deleteMany).toHaveBeenCalledWith({ where: { channelId: 70, userId: 9 } });
      // Solo si el prospecto sigue sin moverse en Ventas: a quien ya lo trabaja en el CRM no se le quita por salir del hilo.
      expect(prisma.salesLead.updateMany).toHaveBeenCalledWith({ where: { id: 41, companyId: 2, ownerId: 9, status: 'NEW' }, data: { ownerId: null } });
    });

    it('si sigue en otro hilo, conserva el chat', async () => {
      const { svc, prisma } = armar();
      prisma.chatAudienciaMiembro.count.mockResolvedValue(1);
      await svc.quitar(CEO, 2, 41, 9);
      expect(prisma.chatChannelMember.deleteMany).not.toHaveBeenCalled();
    });

    it('a gerencia no se le quita de un hilo', async () => {
      const { svc, chat } = armar();
      await expect(svc.quitar(CEO, 2, 41, 2)).rejects.toBeInstanceOf(BadRequestException);
      expect(chat.sacarDeAudiencia).not.toHaveBeenCalled();
    });
  });

  describe('leer y escribir en un hilo', () => {
    it('trae los mensajes del más viejo al más nuevo; lo del asistente sale firmado por él', async () => {
      const { svc, prisma } = armar();
      const r = await svc.mensajes(DANIELA, 2, 41);
      expect(prisma.chatMessage.findMany.mock.calls[0][0].where).toMatchObject({ channelId: 70, audienciaId: 500, deletedAt: null });
      expect(r.mensajes.map((m) => m.id)).toEqual([901, 902]);
      expect(r.mensajes[0]).toMatchObject({ asistente: true, autor: { id: null, nombre: 'Asistente NEXARA' } });
      expect(r.mensajes[1]).toMatchObject({ asistente: false, autor: { id: 9, nombre: 'Daniela Soto' } });
    });

    it('un hilo que el chat no le deja ver no existe para esa persona', async () => {
      const { svc, prisma, chat } = armar({ audiencias: [{ id: 501, tipo: 'hilo', clave: 'lead:42', nombre: 'Luis Pérez', externa: false, miembros: 2 }] });
      await expect(svc.mensajes(DANIELA, 2, 41)).rejects.toBeInstanceOf(NotFoundException);
      await expect(svc.escribir(DANIELA, 2, 41, 'Hola')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.chatMessage.findMany).not.toHaveBeenCalled();
      expect(chat.postMessage).not.toHaveBeenCalled();
    });

    it('escribir publica en ese hilo por la puerta normal del chat', async () => {
      const { svc, chat } = armar();
      const r = await svc.escribir(DANIELA, 2, 41, '  Listo  ');
      expect(chat.postMessage).toHaveBeenCalledWith(70, 9, { body: 'Listo', audienciaId: 500 }, 2);
      expect(r).toMatchObject({ id: 903, texto: 'Listo', asistente: false, autor: { id: 9, nombre: 'Daniela Soto' } });
    });

    it('un mensaje vacío no se manda', async () => {
      const { svc, chat } = armar();
      await expect(svc.escribir(DANIELA, 2, 41, '   ')).rejects.toBeInstanceOf(BadRequestException);
      expect(chat.postMessage).not.toHaveBeenCalled();
    });
  });
});
