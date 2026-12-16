/**
 * Sala del cliente de punta a punta contra una base Postgres desechable (nunca producción). Corre solo con
 * SERVICIOS_DB_URL y necesita a las personas de la semilla (1 CEO, 7 Luis) y un técnico (9) en la empresa 1.
 */
import { PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ChatService } from '../chat/chat.service.js';
import { ServiciosService } from './servicios.service.js';
import { ServiciosPortalService, type SesionPortal } from './servicios-portal.service.js';
import { SalaService } from './sala.service.js';

const URL_DB = process.env.SERVICIOS_DB_URL;
const d = URL_DB ? describe : describe.skip;

d('Sala del cliente de punta a punta (base desechable)', () => {
  let prisma: PrismaClient;
  let chat: ChatService;
  let sala: SalaService;
  let s: ServiciosService;
  const EMP = 1;
  const luis = { id: 7, orgRoleKey: 'dir_operaciones' };
  const sufijo = String(Date.now()).slice(-5);
  let clienteId = 0;
  let sucA = 0;
  let sucB = 0;
  let canal = 0;
  const avisos: number[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: URL_DB } } });
    const realtime = { emitToRoom: () => undefined, emitToUser: () => undefined, emitToCompany: () => undefined };
    const notificaciones = { pushOnly: async (uid: number) => void avisos.push(uid), createNotification: async () => undefined };
    chat = new ChatService(prisma as any, realtime as any, notificaciones as any);
    sala = new SalaService(prisma as any, chat);
    s = new ServiciosService(prisma as any);
    void new ServiciosPortalService(prisma as any, new JwtService({ secret: 'solo-prueba' }), s);
    const c = await s.crearCliente(luis, EMP, { nombre: `Sala prueba ${sufijo}`, prefijo: `S${sufijo.slice(-3)}` });
    clienteId = c.id;
    await prisma.servicioCliente.update({ where: { id: clienteId }, data: { encargadoId: 7 } });
    sucA = (await s.crearSucursalInterna(luis, EMP, clienteId, { nombre: 'Centro', clave: '101' })).id;
    sucB = (await s.crearSucursalInterna(luis, EMP, clienteId, { nombre: 'Norte', clave: '102' })).id;
    // Un técnico atendió un ticket del cliente: entra a «Campo» y a nada más.
    const t = await prisma.servicioTicket.create({
      data: { companyId: EMP, clienteId, sucursalId: sucA, folio: 1, folioTexto: `S-${sufijo}`, titulo: 'Cámara', atiendeId: 9, estado: 'ASIGNADO' },
    });
    expect(t.id).toBeGreaterThan(0);
  });

  afterAll(async () => {
    if (canal) {
      await prisma.chatMessage.deleteMany({ where: { channelId: canal } });
      await prisma.chatChannel.delete({ where: { id: canal } });
    }
    if (clienteId) {
      await prisma.servicioTicket.deleteMany({ where: { clienteId } });
      await prisma.servicioCliente.delete({ where: { id: clienteId } });
    }
    await prisma?.$disconnect();
  });

  const cliente = (): SesionPortal => ({ tipo: 'cliente', companyId: EMP, clienteId, sucursalId: null });
  const sucursal = (id: number): SesionPortal => ({ tipo: 'sucursal', companyId: EMP, clienteId, sucursalId: id });

  it('crea la sala con sus carriles; el técnico solo está en Campo', async () => {
    const r = await sala.salaNexara(luis as any, EMP, clienteId);
    canal = r.channelId;
    const carriles = await prisma.chatAudiencia.findMany({ where: { channelId: canal }, include: { miembros: true } });
    expect(carriles.map((c) => c.clave).sort()).toEqual(['administracion', 'campo', 'cliente', `sucursal:${sucA}`, `sucursal:${sucB}`].sort());
    for (const c of carriles) expect(c.miembros.some((m) => m.userId === 9)).toBe(c.clave === 'campo');
    // Idempotente: abrirla otra vez no duplica nada.
    expect((await sala.salaNexara(luis as any, EMP, clienteId)).channelId).toBe(canal);
    expect(await prisma.chatAudiencia.count({ where: { channelId: canal } })).toBe(5);
  });

  it('cada quien ve y escribe solo en lo suyo', async () => {
    await sala.escribirPortal(cliente(), { texto: 'Hola desde la cuenta' });
    await sala.escribirPortal(sucursal(sucA), { texto: 'Hola desde Centro' });
    // Una sucursal no puede escribir en el carril de otra.
    const ajeno = (await sala.verPortal(sucursal(sucB))).carriles;
    expect(ajeno).toHaveLength(1);
    const idA = (await sala.verPortal(sucursal(sucA))).carriles[0]!.id;
    await expect(sala.escribirPortal(sucursal(sucB), { carrilId: idA, texto: 'intruso' })).rejects.toThrow('Ese carril no es tuyo');

    const deA = await sala.verPortal(sucursal(sucA));
    expect(deA.mensajes.map((m) => m.cuerpo)).toEqual(['Hola desde Centro']);
    const delCliente = await sala.verPortal(cliente());
    expect(delCliente.mensajes.map((m) => m.cuerpo)).toEqual(['Hola desde la cuenta', 'Hola desde Centro']);

    // Lo del equipo en «Campo» no le llega al portal.
    const campo = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'campo' } });
    await chat.postMessage(canal, 7, { body: 'Iván, lleva disco', audienciaId: campo!.id }, EMP);
    expect((await sala.verPortal(cliente())).mensajes.some((m) => m.cuerpo.includes('disco'))).toBe(false);
  });

  it('el técnico no ve lo que escribe el cliente; el encargado sí recibe el aviso', async () => {
    const vistos = await chat.listMessages(canal, 9, {}, EMP);
    const textos = (Array.isArray(vistos) ? vistos : (vistos as any).messages ?? (vistos as any).items).map((m: any) => m.body);
    expect(textos).toContain('Iván, lleva disco');
    expect(textos).not.toContain('Hola desde la cuenta');
    await new Promise((r) => setTimeout(r, 50));
    expect(avisos).toContain(7);
  });

  it('quien atendió la llamada de una sucursal entra solo a ese carril', async () => {
    const suc = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: `sucursal:${sucA}` } });
    const cli = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'cliente' } });
    await expect(chat.postMessage(canal, 9, { body: 'Ya vamos', audienciaId: suc!.id }, EMP)).rejects.toThrow();
    const r = await sala.sumarAlCarril(EMP, clienteId, `sucursal:${sucA}`, 9);
    expect(r).toEqual({ channelId: canal, audienciaId: suc!.id });
    // Dos veces no duplica.
    await sala.sumarAlCarril(EMP, clienteId, `sucursal:${sucA}`, 9);
    expect(await prisma.chatAudienciaMiembro.count({ where: { audienciaId: suc!.id, userId: 9 } })).toBe(1);
    const m = await chat.postMessage(canal, 9, { body: 'Ya vamos para Centro', audienciaId: suc!.id }, EMP);
    expect(m.audienciaId).toBe(suc!.id);
    await expect(chat.postMessage(canal, 9, { body: 'Hola', audienciaId: cli!.id }, EMP)).rejects.toThrow();
    await expect(sala.sumarAlCarril(EMP, clienteId, 'administracion', 9)).rejects.toThrow('Solo se entra así');
  });

  it('un mensaje sin carril (app vieja) cae en el carril interno de quien escribe', async () => {
    const campo = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'campo' } });
    const m = await chat.postMessage(canal, 9, { body: 'Desde la app vieja' }, EMP);
    expect(m.audienciaId).toBe(campo!.id);
    expect((await sala.verPortal(cliente())).mensajes.some((x) => x.cuerpo === 'Desde la app vieja')).toBe(false);
  });

  it('el guardia detiene un precio para el cliente salvo que se confirme', async () => {
    const cli = await prisma.chatAudiencia.findFirst({ where: { channelId: canal, clave: 'cliente' } });
    await expect(chat.postMessage(canal, 7, { body: 'Te sale en $2,450', audienciaId: cli!.id }, EMP)).rejects.toThrow('Esto lo ve el cliente');
    const ok = await chat.postMessage(canal, 7, { body: 'Te sale en $2,450', audienciaId: cli!.id, confirmarGuardia: true }, EMP);
    expect(ok.audienciaId).toBe(cli!.id);
  });
});
