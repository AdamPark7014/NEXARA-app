/**
 * «Invitar cliente» de punta a punta contra una base Postgres desechable (nunca producción). Corre solo con
 * SERVICIOS_DB_URL. Personas de la siembra (20260620120000): 1 dirección, 5 y 6 comercial, 8 administra accesos,
 * 13 soporte, 15 soporte. La sala, el chat y el correo son dobles: aquí se prueba quién puede y qué queda guardado.
 */
import { PrismaClient } from '@prisma/client';
import { LlamadasService } from './llamadas.service.js';
import { InvitarClienteService } from './invitar-cliente.service.js';
import { workDateColumn } from '../common/time/workday.js';
import type { SesionPortal } from '../servicios/servicios-portal.service.js';

const URL_DB = process.env.SERVICIOS_DB_URL;
const d = URL_DB ? describe : describe.skip;

d('Invitar cliente (base desechable)', () => {
  let prisma: PrismaClient;
  let ll: LlamadasService;
  let inv: InvitarClienteService;
  const EMP = 1;
  const direccion = { id: 1, isSuperAdmin: true, nombre: 'Lorenzo Acosta' };
  const comercialFuera = { id: 5, nombre: 'Marisol Gil' }; // no lleva la cuenta ni está en la sala
  const encargada = { id: 6, nombre: 'Diana Guerrero' };
  const enLaSala = { id: 15, nombre: 'Alberto Gómez' };
  const soporte = { id: 13, roleKey: 'soporte', nombre: 'Carla Jiménez' };
  const accesos = { id: 8, nombre: 'Jorge Andrade' };
  const sufijo = String(Date.now()).slice(-5);
  const avisos: Array<{ channelId: number; userId: number; body: string; audienciaId: number | null }> = [];
  const correos: Array<{ to: string; subject: string; text: string }> = [];
  let clienteId = 0;
  let channelId = 0;
  let audienciaId = 0;
  const reuniones: number[] = [];
  const previo = { ...process.env };
  const principal = (): SesionPortal => ({ tipo: 'cliente', companyId: EMP, clienteId, sucursalId: null as unknown as number });
  const sucursal = (): SesionPortal => ({ tipo: 'sucursal', companyId: EMP, clienteId, sucursalId: 1 });

  beforeAll(async () => {
    process.env.LIVEKIT_URL = 'wss://video.prueba.test';
    process.env.LIVEKIT_API_KEY = 'llave-prueba';
    process.env.LIVEKIT_API_SECRET = 'secreto-de-prueba-que-tiene-32-caracteres-o-mas';
    prisma = new PrismaClient({ datasources: { db: { url: URL_DB } } });
    for (const userId of [1, 5, 6, 8, 13, 15]) {
      await prisma.userCompany.upsert({ where: { userId_companyId: { userId, companyId: EMP } }, create: { userId, companyId: EMP }, update: {} });
      await prisma.user.update({ where: { id: userId }, data: { isActive: true } });
    }
    await prisma.systemSetting.deleteMany({ where: { key: 'llamadas.config', companyId: EMP } });
    const realtime = { emitToUser: () => undefined };
    const push = { sendToUser: async () => undefined, sendLlamadaCancelada: async () => 1, sendLlamadaVoip: async () => 0 };
    ll = new LlamadasService(prisma as any, realtime as any, push as any, {} as any, {} as any, {} as any);
    await ll.guardarConfig(direccion, EMP, { ...(await ll.config(EMP)), activo: true });

    const c = await prisma.servicioCliente.create({
      data: {
        companyId: EMP,
        nombre: `Clínica Prueba ${sufijo}`,
        prefijo: `I${sufijo.slice(-3)}`,
        encargadoId: 6,
        contactoNombre: 'Laura Méndez',
        portalActivo: true,
        portalCorreo: `laura.${sufijo}@clinica.test`,
      },
    });
    clienteId = c.id;
    channelId = (await prisma.chatChannel.create({ data: { companyId: EMP, slug: `servicio-${clienteId}`, kind: 'PRIVATE', name: c.nombre } })).id;
    audienciaId = (
      await prisma.chatAudiencia.create({
        data: { companyId: EMP, channelId, tipo: 'carril', clave: 'cliente', nombre: 'Cliente directo', externa: true, miembros: { create: [{ userId: 15 }] } },
      })
    ).id;
    const sala = { sumarAlCarril: async () => ({ channelId, audienciaId }) };
    const chat = {
      postMessage: async (ch: number, userId: number, input: { body: string; audienciaId: number | null }) => {
        avisos.push({ channelId: ch, userId, body: input.body, audienciaId: input.audienciaId });
        return { id: avisos.length };
      },
    };
    const email = { send: async (o: { to: string; subject: string; text: string }) => (correos.push(o), true) };
    inv = new InvitarClienteService(prisma as any, chat as any, sala as any, email as any, ll);
  });

  afterAll(async () => {
    ll?.onModuleDestroy();
    const llamadas = await prisma.llamada.findMany({ where: { meetingId: { in: reuniones } }, select: { id: true, meetingId: true } });
    const extra = (await prisma.llamada.findMany({ where: { iniciadaPorId: 8, createdAt: { gte: new Date(Date.now() - 3600_000) } }, select: { id: true, meetingId: true } }));
    const todas = [...llamadas, ...extra];
    await prisma.llamada.deleteMany({ where: { id: { in: todas.map((l) => l.id) } } });
    const ids = [...reuniones, ...todas.map((l) => l.meetingId).filter((x): x is number => x != null)];
    await prisma.operationalMeeting.deleteMany({ where: { id: { in: ids } } });
    if (channelId) await prisma.chatChannel.delete({ where: { id: channelId } });
    if (clienteId) await prisma.servicioCliente.delete({ where: { id: clienteId } });
    await prisma.systemSetting.deleteMany({ where: { key: 'llamadas.config', companyId: EMP } });
    process.env = previo;
    await prisma?.$disconnect();
  });

  it('cada quien ve solo a los clientes que puede invitar', async () => {
    const tiene = async (actor: object) => (await inv.invitables(actor as any, EMP)).some((c) => c.clienteId === clienteId);
    expect(await tiene(comercialFuera)).toBe(false);
    expect(await tiene(soporte)).toBe(false);
    expect(await tiene(encargada)).toBe(true);
    expect(await tiene(enLaSala)).toBe(true);
    expect(await tiene(accesos)).toBe(true);
    expect(await tiene(direccion)).toBe(true);
    const fila = (await inv.invitables(direccion as any, EMP, 'clínica prueba')).find((c) => c.clienteId === clienteId);
    expect(fila).toEqual({ clienteId, nombre: `Clínica Prueba ${sufijo}`, contacto: 'Laura Méndez', conPortal: true, conCorreo: true });
  });

  it('reunión: invita quien ya atiende al cliente; le llega a su sala, a su correo y a su portal', async () => {
    const ahora = new Date();
    const hora = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ahora);
    const m = await prisma.operationalMeeting.create({
      data: { companyId: EMP, tipo: 'EXTRAORDINARIA', titulo: 'Revisión de cámaras', fecha: workDateColumn(ahora), horaInicio: hora, facilitadorId: 6, asistentes: { create: [{ userId: 5 }, { userId: 15 }] } },
    });
    reuniones.push(m.id);

    // Está en la reunión pero no atiende a ese cliente: no.
    await expect(inv.invitarAReunion(comercialFuera as any, EMP, m.id, { clienteId })).rejects.toThrow('quien ya lo atiende');
    // Atiende al cliente pero no está en la reunión: no.
    await expect(inv.invitarAReunion(accesos as any, EMP, m.id, { clienteId })).rejects.toThrow('quien está en la reunión');

    const r = await inv.invitarAReunion(enLaSala as any, EMP, m.id, { clienteId });
    expect(r).toMatchObject({ enSala: true, porCorreo: true });
    expect(r.link).toMatch(/\/sala\/[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    const g = await prisma.operationalMeeting.findUniqueOrThrow({ where: { id: m.id } });
    expect(g.videollamada).toBe(true);
    expect(g.salaCodigo).toBe(r.codigo);
    expect(g.invitadosExternos).toEqual([{ nombre: 'Laura Méndez', empresa: `Clínica Prueba ${sufijo}`, puesto: null, correo: null, clienteId }]);
    expect(avisos.at(-1)).toMatchObject({ channelId, userId: 15, audienciaId });
    expect(avisos.at(-1)!.body).toContain(r.link);
    expect(correos.at(-1)).toMatchObject({ to: `laura.${sufijo}@clinica.test`, subject: 'Invitación a videollamada: Revisión de cámaras' });

    // Invitarlo otra vez reenvía, sin repetirlo en la lista.
    await inv.invitarAReunion(encargada as any, EMP, m.id, { clienteId });
    expect((await prisma.operationalMeeting.findUniqueOrThrow({ where: { id: m.id } })).invitadosExternos).toHaveLength(1);

    // Portal: solo la cuenta principal ve la invitación; antes de empezar, no entra.
    expect(await inv.invitacionesPortal(sucursal())).toEqual([]);
    expect(await inv.invitacionesPortal(principal())).toEqual([{ codigo: r.codigo, titulo: 'Revisión de cámaras', hora, empezo: false, termino: false }]);
    await expect(inv.entrarDesdePortal(sucursal(), r.codigo)).rejects.toThrow('cuenta principal');
    await expect(inv.entrarDesdePortal(principal(), r.codigo)).rejects.toThrow('aún no empieza');

    // Empieza la reunión: entra directo, sin sala de espera, y recibe su pase.
    const dentro = await ll.entrarReunion(encargada, EMP, m.id);
    expect((await inv.invitacionesPortal(principal()))[0].empezo).toBe(true);
    const e = await inv.entrarDesdePortal(principal(), r.codigo.toLowerCase());
    expect(e.estado).toBe('DENTRO');
    const pase = await ll.estadoInvitado(r.codigo, e.participanteId, e.clave);
    expect(pase).toHaveProperty('token');
    const p = await prisma.llamadaParticipante.findUniqueOrThrow({ where: { id: e.participanteId } });
    expect(p).toMatchObject({ rol: 'CLIENTE', estado: 'DENTRO', nombre: 'Laura Méndez', empresa: `Clínica Prueba ${sufijo}` });
    await ll.salirInvitado(r.codigo, e.participanteId, e.clave);
    expect((await prisma.llamadaParticipante.findUniqueOrThrow({ where: { id: e.participanteId } })).estado).toBe('SALIO');
    await ll.colgar(encargada, dentro.id);
  });

  it('llamada en curso: quien está dentro y atiende al cliente lo suma con el enlace de esa llamada', async () => {
    const v = await ll.llamar(accesos, EMP, { userIds: [6] });
    await expect(inv.invitarALlamada(accesos as any, EMP, v.id, { clienteId })).rejects.toThrow('cuando alguien ya contestó');
    await ll.contestar(encargada, v.id);
    await expect(inv.invitarALlamada(enLaSala as any, EMP, v.id, { clienteId })).rejects.toThrow('Solo quien está en la llamada');
    const r = await inv.invitarALlamada(encargada as any, EMP, v.id, { clienteId });
    expect(avisos.at(-1)!.body).toContain('ahora mismo');
    expect(await inv.invitacionesPortal(principal())).toEqual(expect.arrayContaining([expect.objectContaining({ codigo: r.codigo, empezo: true })]));
    const e = await inv.entrarDesdePortal(principal(), r.codigo);
    expect(e.estado).toBe('DENTRO');
    await ll.colgar(encargada, v.id);
    await ll.colgar(accesos, v.id).catch(() => undefined);
  });
});
