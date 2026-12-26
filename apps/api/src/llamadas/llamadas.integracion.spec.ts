/**
 * Llamadas de punta a punta contra una base Postgres desechable (nunca producción).
 * Corre solo con SERVICIOS_DB_URL, igual que las de Servicios. Usa a las personas de la siembra
 * (20260620120000): Christian 1, Mónica 5, Daniela 6, David 8, Carolina 13, Alejandro 15.
 */
import { PrismaClient } from '@prisma/client';
import { LlamadasService } from './llamadas.service.js';
import { ResumenClienteService } from './resumen-cliente.service.js';
import { workDateColumn } from '../common/time/workday.js';
import type { SesionPortal } from '../servicios/servicios-portal.service.js';

const URL_DB = process.env.SERVICIOS_DB_URL;
const d = URL_DB ? describe : describe.skip;

d('Llamadas de punta a punta (base desechable)', () => {
  let prisma: PrismaClient;
  let ll: LlamadasService;
  const EMP = 1;
  const christian = { id: 1, isSuperAdmin: true, nombre: 'Christian Del Pozo' };
  const carolina = { id: 13, roleKey: 'soporte', nombre: 'Carolina Juárez' };
  const alejandro = { id: 15, nombre: 'Alejandro González' };
  const david = { id: 8, nombre: 'David Morales' };
  const daniela = { id: 6, nombre: 'Daniela Galindo' };
  const monica = { id: 5, nombre: 'Mónica García' };
  const eventos: Array<{ uid: number; ev: string; p: any }> = [];
  const pushes: Array<{ uid: number; p: any }> = [];
  const sufijo = String(Date.now()).slice(-5);
  let clienteId = 0;
  let sucursalId = 0;
  let meetingId = 0;
  const previo = { ...process.env };

  const sesion = (): SesionPortal => ({ tipo: 'sucursal', companyId: EMP, clienteId, sucursalId });
  const llamadaIds: number[] = [];

  beforeAll(async () => {
    process.env.LIVEKIT_URL = 'wss://video.prueba.test';
    process.env.LIVEKIT_API_KEY = 'llave-prueba';
    process.env.LIVEKIT_API_SECRET = 'secreto-de-prueba-que-tiene-32-caracteres-o-mas';
    prisma = new PrismaClient({ datasources: { db: { url: URL_DB } } });
    for (const userId of [1, 5, 6, 8, 13, 15]) {
      await prisma.userCompany.upsert({
        where: { userId_companyId: { userId, companyId: EMP } },
        create: { userId, companyId: EMP },
        update: {},
      });
    }
    await prisma.systemSetting.deleteMany({ where: { key: 'llamadas.config', companyId: EMP } });
    const realtime = { emitToUser: (uid: number, ev: string, p: unknown) => eventos.push({ uid: Number(uid), ev, p }) };
    const push = { sendToUser: async (uid: number, p: unknown) => void pushes.push({ uid, p }), sendLlamadaCancelada: async () => 1, sendLlamadaVoip: async () => 0 };
    const claude = { json: async () => { throw new Error('no debe llamar a la IA en estas pruebas'); } };
    const transcriptor = { dictar: async () => 'la cámara de la entrada no graba' };
    ll = new LlamadasService(prisma as any, realtime as any, push as any, claude as any, transcriptor as any, {} as any);
    const c = await prisma.servicioCliente.create({
      data: { companyId: EMP, nombre: `Farmacia Prueba ${sufijo}`, prefijo: `L${sufijo.slice(-3)}` },
    });
    clienteId = c.id;
    sucursalId = (await prisma.servicioSucursal.create({ data: { companyId: EMP, clienteId, nombre: 'Centro' } })).id;
  });

  afterAll(async () => {
    ll?.onModuleDestroy();
    if (llamadaIds.length || clienteId) {
      const todas = await prisma.llamada.findMany({ where: { OR: [{ id: { in: llamadaIds } }, { servicioClienteId: clienteId }] } });
      const reuniones = todas.map((l) => l.meetingId).filter((x): x is number => x != null);
      await prisma.llamada.deleteMany({ where: { id: { in: todas.map((l) => l.id) } } });
      await prisma.operationalMeeting.deleteMany({ where: { id: { in: [...reuniones, meetingId].filter(Boolean) } } });
    }
    if (clienteId) await prisma.servicioCliente.delete({ where: { id: clienteId } });
    await prisma.systemSetting.deleteMany({ where: { key: 'llamadas.config', companyId: EMP } });
    process.env = previo;
    await prisma?.$disconnect();
  });

  it('la configuración de fábrica encuentra a las personas que dictó Adam y nace apagada', async () => {
    const c = await ll.config(EMP);
    expect(c.activo).toBe(false);
    expect(c.carriles.SOPORTE[0].userIds.sort()).toEqual([13, 15]);
    expect(c.carriles.COMERCIAL.map((t) => t.userIds.sort((a, b) => a - b))).toEqual([[5, 6], [8]]);
    expect(c.carriles.DIRECCION[0].userIds).toEqual([1]);
    await expect(ll.llamar(carolina, EMP, { userIds: [8] })).rejects.toThrow('no están activadas');
    expect(await ll.estadoPortal(sesion())).toEqual({ activas: false });
  });

  it('solo dirección la enciende', async () => {
    const c = await ll.config(EMP);
    await expect(ll.guardarConfig(carolina, EMP, { ...c, activo: true })).rejects.toThrow('Solo dirección');
    const r = await ll.guardarConfig(christian, EMP, { ...c, activo: true });
    // Dirección puede ponerse a sí misma en un área; quien solo consulta no recibe la lista.
    expect(r.equipo.map((p) => p.id)).toContain(christian.id);
    expect((await ll.verConfig(carolina, EMP)).equipo).toEqual([]);
    expect(r.config.activo).toBe(true);
    expect((await ll.estado(carolina, EMP)).activo).toBe(true);
    expect(await ll.estadoPortal(sesion())).toEqual({ activas: true });
  });

  it('cuenta clave: solo dirección la marca', async () => {
    await expect(ll.marcarCuentaClave(carolina, EMP, clienteId, true)).rejects.toThrow('Solo dirección');
    await ll.marcarCuentaClave(christian, EMP, clienteId, true);
    const v = await ll.cuentasClave(christian, EMP);
    expect(v.clientes.find((c) => c.id === clienteId)?.cuentaClave).toBe(true);
    await ll.marcarCuentaClave(christian, EMP, clienteId, false);
  });

  it('llamada interna: suena, se contesta, abre su reunión y termina cuando queda uno', async () => {
    const v = await ll.llamar(carolina, EMP, { userIds: [8], video: true });
    llamadaIds.push(v.id);
    expect(v.estado).toBe('SONANDO');
    expect(v.pase?.token).toBeTruthy();
    expect(eventos.some((e) => e.uid === 8 && e.ev === 'llamada:entrante')).toBe(true);
    expect(pushes.some((p) => p.uid === 8 && p.p.event === 'llamada-entrante' && p.p.priority === 'high')).toBe(true);
    // Alguien que no está en la llamada no la ve.
    await expect(ll.contestar(daniela, v.id)).rejects.toThrow('no encontrada');

    const c = await ll.contestar(david, v.id);
    expect(c.estado).toBe('EN_CURSO');
    expect(c.pase?.url).toBe('wss://video.prueba.test');
    const m = await prisma.operationalMeeting.findUniqueOrThrow({ where: { id: c.meetingId! }, include: { asistentes: true } });
    expect(m.tipo).toBe('EXTRAORDINARIA');
    expect(m.facilitadorId).toBe(13);
    expect(m.asistentes.map((a) => a.userId).sort((a, b) => a - b)).toEqual([8, 13]);

    const fin = await ll.colgar(david, v.id);
    expect(fin.estado).toBe('TERMINADA');
    expect((await prisma.operationalMeeting.findUniqueOrThrow({ where: { id: m.id } })).estado).toBe('REALIZADA');
  });

  it('cliente: las reglas lo mandan a Soporte, contesta Carolina y se la pasa directo a David', async () => {
    const i = await ll.iniciarCliente(sesion());
    llamadaIds.push(i.id);
    expect(i.estado).toBe('RECEPCION');
    expect(i.respuesta).toMatch(/NEXARA/i);
    expect(i.pase).toBeNull();

    // Audio: lo transcribe nuestro servidor y deciden las reglas (sin IA).
    const t = await ll.turnoCliente(sesion(), i.id, {}, { buffer: Buffer.from('x'), mimetype: 'audio/webm', originalname: 'a.webm' });
    expect(t.estado).toBe('SONANDO');
    expect(t.carril).toBe('SOPORTE');
    expect(t.pase?.token).toBeTruthy(); // el cliente espera dentro de la sala
    const sonando = await prisma.llamadaParticipante.findMany({ where: { llamadaId: i.id, estado: 'SONANDO' } });
    expect(sonando.map((p) => p.userId).sort((a, b) => a! - b!)).toEqual([13, 15]);

    await ll.contestar(carolina, i.id);
    const ale = await prisma.llamadaParticipante.findFirstOrThrow({ where: { llamadaId: i.id, userId: 15 } });
    expect(ale.estado).toBe('NO_CONTESTO');
    expect(eventos.some((e) => e.uid === 15 && e.ev === 'llamada:cancelada' && e.p.id === i.id)).toBe(true);

    // El cliente ve solo el nombre de pila de quien lo atiende.
    const vc = await ll.estadoCliente(sesion(), i.id);
    expect(vc.estado).toBe('EN_CURSO');
    expect(vc.atiende[0].nombre).toBe('Carolina');

    await ll.sumar(carolina, EMP, i.id, { userId: 8, modo: 'directo', nota: 'pide cotizar 4 cámaras más' });
    const notaDavid = await prisma.llamadaParticipante.findFirstOrThrow({ where: { llamadaId: i.id, userId: 8 } });
    expect(notaDavid.nota).toMatch(/^Te la pasa Carolina Juárez: pide cotizar/);
    await ll.contestar(david, i.id);
    const caro = await prisma.llamadaParticipante.findFirstOrThrow({ where: { llamadaId: i.id, userId: 13 } });
    expect(caro.estado).toBe('SALIO');

    // El cliente cuelga; David sigue dentro, la llamada no se corta hasta que él cuelga.
    await ll.colgarCliente(sesion(), i.id);
    expect((await prisma.llamada.findUniqueOrThrow({ where: { id: i.id } })).estado).toBe('EN_CURSO');
    await ll.colgar(david, i.id);
    const l = await prisma.llamada.findUniqueOrThrow({ where: { id: i.id }, include: { meeting: { include: { asistentes: true } } } });
    expect(l.estado).toBe('TERMINADA');
    expect(l.meeting?.asistentes.map((a) => a.userId).sort((a, b) => a - b)).toEqual([8, 13]);
    expect(JSON.stringify(l.meeting?.invitadosExternos)).toContain('Farmacia Prueba');

    // Resumen para el cliente: lo ve quien atendió; lo manda a su hilo de sucursal, con el guardia de envío.
    const enviados: any[] = [];
    const asistente: any[] = [];
    const chat = {
      postMessage: async (channelId: number, userId: number, input: any) => {
        enviados.push({ channelId, userId, ...input });
        return { id: 777 };
      },
      publicarComoAsistente: async (...args: any[]) => asistente.push(args),
    };
    const sumados: any[] = [];
    const sala = {
      sumarAlCarril: async (...args: any[]) => sumados.push(args),
      asegurarSala: async () => ({
        channelId: 55,
        carriles: [
          { id: 1, clave: 'cliente', nombre: 'Cliente directo' },
          { id: 2, clave: `sucursal:${sucursalId}`, nombre: 'Sucursal Centro' },
          { id: 4, clave: 'administracion', nombre: 'Administración' },
        ],
      }),
    };
    const rc = new ResumenClienteService(prisma as any, chat as any, sala as any);
    await expect(rc.ver(alejandro, EMP, i.id)).rejects.toThrow('Solo quien atendió');
    const v = await rc.ver(david, EMP, i.id);
    expect(v.borrador).toMatch(/^Te compartimos el resumen de tu llamada con NEXARA del /);
    await expect(rc.enviar(david, EMP, i.id, { texto: 'corto' })).rejects.toThrow('Escribe el resumen');
    const r = await rc.enviar(david, EMP, i.id, { texto: v.borrador });
    expect(r.mensajeId).toBe(777);
    expect(enviados[0]).toMatchObject({ channelId: 55, userId: 8, audienciaId: 2, confirmarGuardia: false });
    expect(sumados[0]).toEqual([EMP, clienteId, `sucursal:${sucursalId}`, 8]); // David entra solo a ese carril
    expect(asistente[0][4]).toBe(4); // la liga a la minuta interna, en Administración
    await expect(rc.enviar(david, EMP, i.id, { texto: v.borrador })).rejects.toThrow('ya se mandó');
  });

  it('cliente: si nadie contesta, pasa a la siguiente tanda y al final queda perdida con aviso al área', async () => {
    const i = await ll.iniciarCliente(sesion());
    llamadaIds.push(i.id);
    await ll.carrilCliente(sesion(), i.id, 'COMERCIAL');
    await ll.rechazar(daniela, i.id);
    await ll.rechazar(monica, i.id);
    const davidSuena = await prisma.llamadaParticipante.findFirst({ where: { llamadaId: i.id, userId: 8, estado: 'SONANDO' } });
    expect(davidSuena).toBeTruthy();
    pushes.length = 0;
    await ll.rechazar(david, i.id);
    expect((await prisma.llamada.findUniqueOrThrow({ where: { id: i.id } })).estado).toBe('PERDIDA');
    expect(pushes.filter((p) => p.p.event === 'llamada-perdida').map((p) => p.uid).sort((a, b) => a - b)).toEqual([5, 6, 8]);
  });

  it('a quien está en otra llamada no le suena', async () => {
    const interna = await ll.llamar(alejandro, EMP, { userIds: [13] });
    llamadaIds.push(interna.id);
    await ll.contestar(carolina, interna.id);
    // La lista para «Agregar» y «Pasar» trae el área de cada quien y marca a quien está en otra llamada.
    const equipo = await ll.colegas(david, EMP);
    expect(equipo.some((p) => p.id === 8)).toBe(false);
    expect(equipo.find((p) => p.id === 13)).toMatchObject({ area: 'SOPORTE', areaNombre: 'Soporte', enLlamada: true });
    expect(equipo.find((p) => p.id === 6)).toMatchObject({ area: 'COMERCIAL', enLlamada: false });
    expect(equipo.find((p) => p.id === 1)?.area).toBe('DIRECCION');
    const i = await ll.iniciarCliente(sesion());
    llamadaIds.push(i.id);
    await ll.turnoCliente(sesion(), i.id, { texto: 'tengo una falla con el ticket' });
    const sonando = await prisma.llamadaParticipante.findMany({ where: { llamadaId: i.id, estado: 'SONANDO' } });
    expect(sonando).toEqual([]); // los dos de Soporte están ocupados entre sí
    expect((await prisma.llamada.findUniqueOrThrow({ where: { id: i.id } })).estado).toBe('PERDIDA');
    await ll.colgar(carolina, interna.id);
  });

  it('reunión con videollamada: suena a su hora, el invitado espera y entra cuando lo dejan pasar', async () => {
    const ahora = new Date();
    const hora = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ahora);
    const m = await prisma.operationalMeeting.create({
      data: {
        companyId: EMP,
        tipo: 'EXTRAORDINARIA',
        titulo: 'Revisión ARTA',
        fecha: workDateColumn(ahora),
        horaInicio: hora,
        facilitadorId: 1,
        asistentes: { create: [{ userId: 8 }, { userId: 6 }] },
      },
    });
    meetingId = m.id;
    await expect(ll.videollamadaReunion(david, EMP, m.id, true)).rejects.toThrow('Solo quien conduce');
    const v = await ll.videollamadaReunion(christian, EMP, m.id, true);
    expect(v.salaCodigo).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/);

    // Antes de que empiece, el invitado no hace sonar a nadie.
    await expect(ll.entrarInvitado(v.salaCodigo!, { nombre: 'Ana de ARTA', empresa: 'ARTA' })).rejects.toThrow('aún no empieza');

    pushes.length = 0;
    await ll.barrido(); // los timbres y cierres; la reunión se toca con la misma hora para no depender del minuto
    await (ll as any).sonarReuniones(ahora);
    const llamada = await prisma.llamada.findUniqueOrThrow({ where: { meetingId: m.id } });
    llamadaIds.push(llamada.id);
    expect(llamada.origen).toBe('REUNION');
    expect(pushes.map((p) => p.uid).sort((a, b) => a - b)).toEqual([1, 6, 8]);

    const pub = await ll.salaPublica(v.salaCodigo!.toLowerCase());
    expect(pub).toMatchObject({ titulo: 'Revisión ARTA', vigente: true, empezo: true });
    const g = await ll.entrarInvitado(v.salaCodigo!, { nombre: 'Ana de ARTA', empresa: 'ARTA' });
    expect(g.estado).toBe('ESPERANDO');
    expect(await ll.estadoInvitado(v.salaCodigo!, g.participanteId, g.clave)).not.toHaveProperty('token');
    await expect(ll.estadoInvitado(v.salaCodigo!, g.participanteId, 'x'.repeat(32))).rejects.toThrow('Vuelve a entrar');

    const dentro = await ll.entrarReunion(christian, EMP, m.id);
    expect(dentro.estado).toBe('EN_CURSO');
    await ll.admitir(christian, llamada.id, g.participanteId, true);
    const ya = await ll.estadoInvitado(v.salaCodigo!, g.participanteId, g.clave);
    expect(ya).toHaveProperty('token');
    const mm = await prisma.operationalMeeting.findUniqueOrThrow({ where: { id: m.id }, include: { asistentes: true } });
    expect(JSON.stringify(mm.invitadosExternos)).toContain('Ana de ARTA');
    expect(mm.asistentes.find((a) => a.userId === 1)?.asistio).toBe(true);
    await ll.colgar(christian, llamada.id);
  });

  it('historial: cada quien ve las suyas; dirección todas', async () => {
    const deDaniela = await ll.historial(daniela, EMP);
    const deChristian = await ll.historial(christian, EMP);
    expect(deChristian.length).toBeGreaterThan(deDaniela.length);
    expect(deDaniela.every((h) => h.personas.some((p) => p.nombre.startsWith('Daniela')))).toBe(true);
  });
});
