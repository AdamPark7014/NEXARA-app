import { ChatService } from './chat.service';
import { modoDePase, peticionParaCliente, revisarPropuesta, sePuedeProponer, textoDeCopia } from './pasar-de-carril';

const DEL_EQUIPO = { body: 'El switch de la 214 se quemó', portalAutor: null, attachmentName: null };
const DEL_CLIENTE = { body: 'No graba la cámara 3', portalAutor: 'Farmacias del Centro', attachmentName: null };

describe('pasar un mensaje de carril: reglas', () => {
  it('solo se mueve lo del equipo hacia un carril del equipo', () => {
    expect(modoDePase(DEL_EQUIPO, { externa: false })).toBe('mueve');
    expect(modoDePase(DEL_EQUIPO, { externa: true })).toBe('copia');
    expect(modoDePase(DEL_CLIENTE, { externa: false })).toBe('copia');
    expect(modoDePase(DEL_CLIENTE, { externa: true })).toBe('copia');
  });

  it('lo del cliente llega al equipo con su nombre, y un adjunto sin texto no inventa cuerpo', () => {
    expect(textoDeCopia(DEL_CLIENTE, { externa: false })).toBe('Farmacias del Centro escribió: No graba la cámara 3');
    expect(textoDeCopia(DEL_CLIENTE, { externa: true })).toBe('No graba la cámara 3');
    expect(textoDeCopia({ body: 'Archivo: a.pdf', portalAutor: null, attachmentName: 'a.pdf' }, { externa: true })).toBe('');
  });

  it('una contraseña no se le manda a la IA, y las menciones van sin el id', () => {
    expect(sePuedeProponer('la contraseña es Nvr2024')).toBe(false);
    expect(sePuedeProponer('  ')).toBe(false);
    expect(sePuedeProponer('Queda mañana')).toBe(true);
    expect(peticionParaCliente('Avísale a [@Luis Mora](user:7)').usuario).toContain('Avísale a Luis Mora');
  });

  it('una propuesta con una cifra nueva, vacía o enorme no se usa', () => {
    expect(revisarPropuesta(' Mañana a las 10 lo cambiamos. ', 'va mañana 10')).toBe('Mañana a las 10 lo cambiamos.');
    expect(revisarPropuesta('Mañana a las 11', 'va mañana 10')).toBeNull();
    expect(revisarPropuesta('', 'x')).toBeNull();
    expect(revisarPropuesta('a'.repeat(500), 'x')).toBeNull();
    expect(revisarPropuesta(undefined, 'x')).toBeNull();
  });
});

describe('pasar un mensaje de carril: servicio', () => {
  const CARRILES: Record<number, { id: number; channelId: number; nombre: string; externa: boolean; miembros: Array<{ userId: number }> }> = {
    1: { id: 1, channelId: 3, nombre: 'Cliente directo', externa: true, miembros: [{ userId: 7 }] },
    2: { id: 2, channelId: 3, nombre: 'Campo', externa: false, miembros: [{ userId: 7 }, { userId: 9 }] },
    3: { id: 3, channelId: 3, nombre: 'Administración', externa: false, miembros: [{ userId: 7 }, { userId: 8 }] },
    4: { id: 4, channelId: 99, nombre: 'De otra sala', externa: false, miembros: [{ userId: 7 }] },
  };

  function armar(parcial: Record<string, unknown> = {}, claude?: unknown, slug = 'servicio-5') {
    const fila = {
      id: 50, channelId: 3, companyId: 1, authorId: 9, parentId: null, audienciaId: 2, portalAutor: null, asistente: false, kind: 'TEXT',
      body: 'El switch de la 214 se quemó, nos cuesta caro', attachmentUrl: null, attachmentName: null, duracionMs: null,
      createdAt: new Date('2026-12-26T18:00:00Z'), deletedAt: null, author: { id: 9, nombre: 'Iván', email: 'i@x', avatarUrl: null },
      parent: null, reactions: [], _count: { replies: 1 }, ...parcial,
    };
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const emitidos: Array<[number, string]> = [];
    const prisma: any = {
      chatMessage: {
        findFirst: jest.fn().mockResolvedValue(fila),
        updateMany,
        findUniqueOrThrow: jest.fn(async () => ({ ...fila, audienciaId: 3 })),
      },
      chatAudiencia: { findUnique: jest.fn(async ({ where }: any) => CARRILES[where.id] ?? null) },
      chatChannel: { update: jest.fn() },
      chatChannelMember: { findMany: jest.fn().mockResolvedValue([{ userId: 7 }, { userId: 8 }, { userId: 9 }]) },
    };
    prisma.$transaction = (fn: any) => fn(prisma);
    const servicio: any = new ChatService(
      prisma,
      { emitToUser: (u: number, e: string) => emitidos.push([u, e]) } as any,
      { pushOnly: jest.fn() } as any,
      undefined,
      claude ? ({ get: () => claude } as any) : undefined,
    );
    servicio.assertChannelAccess = jest.fn().mockResolvedValue({ channel: { id: 3, slug, name: 'Sala', kind: 'PRIVATE', companyId: 1 } });
    servicio.veTodoElChat = jest.fn().mockResolvedValue(false);
    servicio.postMessage = jest.fn(async (_c: number, _u: number, i: any) => ({ id: 51, ...i }));
    return { servicio, prisma, updateMany, emitidos };
  }

  it('de Campo a Administración se mueve con sus respuestas y se retira de quien ya no lo ve', async () => {
    const { servicio, updateMany, emitidos } = armar();
    const r = await servicio.pasarDeCarril(50, 7, { audienciaId: 3 }, 1);
    expect(r.modo).toBe('mueve');
    expect(updateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: expect.objectContaining({ id: 50, audienciaId: 2 }), data: { audienciaId: 3 } }));
    expect(updateMany).toHaveBeenNthCalledWith(2, { where: { parentId: 50, companyId: 1 }, data: { audienciaId: 3 } });
    expect(emitidos).toEqual([[7, 'chat:message-updated'], [9, 'chat:message-deleted'], [9, 'chat:message:deleted'], [8, 'chat:message']]);
    expect(servicio.postMessage).not.toHaveBeenCalled();
  });

  it('hacia el cliente el original no se toca: sale otro mensaje con el texto revisado y pasa por el guardia', async () => {
    const { servicio, updateMany } = armar({ attachmentUrl: '/uploads/chat/a.jpg', attachmentName: 'a.jpg' });
    const r = await servicio.pasarDeCarril(50, 7, { audienciaId: 1, texto: 'Cambiaremos el switch.' }, 1);
    expect(r.modo).toBe('copia');
    expect(updateMany).not.toHaveBeenCalled();
    expect(servicio.postMessage).toHaveBeenCalledWith(3, 7, expect.objectContaining({ body: 'Cambiaremos el switch.', audienciaId: 1, attachmentUrl: null, confirmarGuardia: false }), 1);
    await expect(servicio.pasarDeCarril(50, 7, { audienciaId: 1 }, 1)).rejects.toThrow(/Revisa el texto/);
  });

  it('no pasa respuestas sueltas, ni a carriles ajenos, ni fuera de una sala, ni si alguien ya lo movió', async () => {
    await expect(armar({ parentId: 40 }).servicio.pasarDeCarril(50, 7, { audienciaId: 3 }, 1)).rejects.toThrow(/mensaje principal/);
    await expect(armar().servicio.pasarDeCarril(50, 9, { audienciaId: 3 }, 1)).rejects.toThrow(/No estás en ese carril/);
    await expect(armar({ audienciaId: 3 }).servicio.pasarDeCarril(50, 9, { audienciaId: 2 }, 1)).rejects.toThrow(/no encontrado/i);
    await expect(armar().servicio.pasarDeCarril(50, 7, { audienciaId: 4 }, 1)).rejects.toThrow(/no es de este canal/);
    await expect(armar().servicio.pasarDeCarril(50, 7, { audienciaId: 2 }, 1)).rejects.toThrow(/ya está/);
    await expect(armar({}, undefined, 'general').servicio.pasarDeCarril(50, 7, { audienciaId: 3 }, 1)).rejects.toThrow(/no tiene carriles/);
    const carrera = armar();
    carrera.updateMany.mockResolvedValue({ count: 0 });
    await expect(carrera.servicio.pasarDeCarril(50, 7, { audienciaId: 3 }, 1)).rejects.toThrow(/ya movió/);
  });

  it('la propuesta para el cliente la escribe la IA; si falla o inventa, va el original con sus avisos', async () => {
    const json = jest.fn().mockResolvedValue({ datos: { texto: 'El switch de la sucursal 214 dejó de funcionar.' } });
    const ok = await armar({}, { disponible: () => true, json }).servicio.proponerPase(50, 7, 1, 1);
    expect(ok).toMatchObject({ modo: 'copia', via: 'ia', texto: 'El switch de la sucursal 214 dejó de funcionar.', motivos: [] });
    json.mockResolvedValue({ datos: { texto: 'Lo cambiamos en 24 horas.' } });
    const inventa = await armar({}, { disponible: () => true, json }).servicio.proponerPase(50, 7, 1, 1);
    expect(inventa.via).toBe('original');
    expect(inventa.motivos.map((m: any) => m.clave)).toEqual(['margen']);
    json.mockRejectedValue(new Error('caída'));
    expect((await armar({}, { disponible: () => true, json }).servicio.proponerPase(50, 7, 1, 1)).via).toBe('original');
  });

  it('entre carriles del equipo no se gasta IA', async () => {
    const json = jest.fn();
    expect(await armar({}, { disponible: () => true, json }).servicio.proponerPase(50, 7, 3, 1)).toMatchObject({ modo: 'mueve', via: 'original', motivos: [] });
    expect(json).not.toHaveBeenCalled();
  });
});
