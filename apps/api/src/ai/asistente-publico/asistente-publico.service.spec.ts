import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { AsistentePublicoService } from './asistente-publico.service.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import { workDayStart } from '../../common/time/workday.js';

function armar(opts: { donde?: string; topeVisitante?: number; topeDia?: number; adicional?: string; bitacora?: any[] } = {}) {
  const prisma = {
    companyProfile: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) },
    asistentePublicoMensaje: {
      create: jest.fn().mockResolvedValue({ id: 1 }),
      findMany: jest.fn().mockResolvedValue(opts.bitacora ?? []),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  } as any;
  const claude = {
    disponible: jest.fn().mockReturnValue(true),
    json: jest.fn().mockResolvedValue({
      datos: { fueraDeTema: false, respuesta: 'Sí, hacemos proyectos en toda la República.', enlace: 'cobertura', pedirDatos: false },
    }),
  } as any;
  const conocimiento = { paraIA: jest.fn().mockResolvedValue(opts.adicional ?? '') } as any;
  const parametros = {
    texto: jest.fn().mockResolvedValue(opts.donde ?? 'privado, grupos, publico'),
    numero: jest.fn().mockImplementation(async (clave: string) =>
      clave === 'asistente.publico_tope_visitante_dia' ? (opts.topeVisitante ?? 25) : (opts.topeDia ?? 400),
    ),
  } as any;
  const contactos = { crearProspectoDeAsistente: jest.fn().mockResolvedValue({ id: 70, nuevo: true }) } as any;
  const mesa = { abrirHilo: jest.fn().mockResolvedValue({ channelId: 70, audienciaId: 500 }) } as any;
  const svc = new AsistentePublicoService(prisma, claude, conocimiento, parametros, contactos, mesa);
  return { svc, prisma, claude, conocimiento, parametros, contactos, mesa };
}

const IP = '189.203.10.20';
const ABIERTA = '¿Atienden proyectos en Mérida?';

describe('AsistentePublicoService', () => {
  it('apagado no existe: ni contesta ni recibe datos; con vista previa sí, para revisarlo antes de encender', async () => {
    const { svc, claude } = armar({ donde: 'privado, grupos' });
    expect(await svc.estado(false)).toMatchObject({ activo: false });
    await expect(svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.contacto(IP, { nombre: 'Ana', telefono: '2221234567', sesion: 'abc12345' })).rejects.toBeInstanceOf(NotFoundException);
    expect(claude.json).not.toHaveBeenCalled();
    expect(await svc.estado(true)).toMatchObject({ activo: true, vistaPrevia: true });
    const r = await svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345', vistaPrevia: true });
    expect(r.texto).toContain('toda la República');
  });

  it('las reglas contestan sin IA y quedan en la bitácora', async () => {
    const { svc, claude, prisma } = armar();
    const r = await svc.responder(IP, { texto: '¿Cuánto cuesta un sistema de 8 cámaras?', sesion: 'abc12345', pagina: '/servicios' });
    expect(r).toMatchObject({ fuente: 'codigo', pedirDatos: true, enlace: null, limite: false });
    expect(r.texto).toMatch(/No manejamos lista de precios/);
    expect(claude.json).not.toHaveBeenCalled();
    expect(prisma.asistentePublicoMensaje.create.mock.calls[0][0].data).toMatchObject({
      companyId: 1, sesion: 'abc12345', pregunta: '¿Cuánto cuesta un sistema de 8 cámaras?', quiereCotizar: true, pagina: '/servicios',
    });
  });

  it('lo demás va a la IA solo con lo público y lo que dirección autorizó para clientes', async () => {
    const { svc, claude, conocimiento } = armar({ adicional: '## Mérida\nSe atiende con visita programada.' });
    const r = await svc.responder(IP, {
      texto: ABIERTA,
      sesion: 'abc12345',
      historial: [{ rol: 'visitante', texto: '¿Qué servicios ofrecen?' }],
    });
    expect(r).toMatchObject({ fuente: 'ia', enlace: { href: '/cobertura', etiqueta: 'Ver cobertura' }, pedirDatos: false, fueraDeTema: false });
    expect(conocimiento.paraIA).toHaveBeenCalledWith(1, 'CLIENTES', ['TODOS']);
    const peticion = claude.json.mock.calls[0][0];
    expect(peticion).toMatchObject({ proceso: 'asistente-publico', companyId: 1, modelo: 'claude-haiku-5-5' });
    expect(peticion.sistema[1]).toContain('visita programada');
    expect(peticion.usuario).toContain('Visitante: ¿Qué servicios ofrecen?');
  });

  it('fuera de tema se contesta con texto fijo; una cifra de dinero de la IA no llega al visitante', async () => {
    const fuera = armar();
    fuera.claude.json.mockResolvedValue({ datos: { fueraDeTema: true, respuesta: 'x', enlace: null, pedirDatos: false } });
    const r1 = await fuera.svc.responder(IP, { texto: '¿quién ganó el mundial?', sesion: 'abc12345' });
    expect(r1).toMatchObject({ fueraDeTema: true, fuente: 'ia' });
    expect(r1.texto).toMatch(/Solo te ayudo con NEXARA/);
    expect(fuera.prisma.asistentePublicoMensaje.create.mock.calls[0][0].data.fueraDeTema).toBe(true);

    const precio = armar();
    precio.claude.json.mockResolvedValue({ datos: { fueraDeTema: false, respuesta: 'Sale en $12,000.', enlace: null, pedirDatos: false } });
    const r2 = await precio.svc.responder(IP, { texto: '¿qué incluye la videovigilancia?', sesion: 'abc12345' });
    expect(r2.texto).not.toMatch(/12,000/);
    expect(r2.pedirDatos).toBe(true);
  });

  it('tope por visitante: al llegar ya no llama a la IA y ofrece WhatsApp', async () => {
    const { svc, claude } = armar({ topeVisitante: 2 });
    await svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    await svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    const r = await svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    expect(claude.json).toHaveBeenCalledTimes(2);
    expect(r).toMatchObject({ limite: true, pedirDatos: true, fuente: 'codigo' });
    expect(r.texto).toMatch(/WhatsApp/);
    // Otra sesión del navegador desde la misma IP no da cupo nuevo.
    await svc.responder(IP, { texto: ABIERTA, sesion: 'zzz99999' });
    expect(claude.json).toHaveBeenCalledTimes(2);
  });

  it('tope del día de toda la página; en vista previa (apagado) el tope es corto', async () => {
    const { svc, claude } = armar({ topeDia: 50 });
    for (let i = 0; i < 51; i += 1) await svc.responder(`10.0.0.${i}`, { texto: ABIERTA, sesion: 'abc12345' });
    expect(claude.json).toHaveBeenCalledTimes(50);
    const previa = armar({ donde: 'privado', topeDia: 400 });
    for (let i = 0; i < 70; i += 1) await previa.svc.responder(`10.0.1.${i}`, { texto: ABIERTA, sesion: 'abc12345', vistaPrevia: true });
    expect(previa.claude.json).toHaveBeenCalledTimes(60);
  });

  it('si la IA no está o falla, contesta en español y ofrece contacto; lo que no se cobró no gasta cupo', async () => {
    const sin = armar();
    sin.claude.disponible.mockReturnValue(false);
    const r = await sin.svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    expect(r).toMatchObject({ fuente: 'codigo', pedirDatos: true });
    const cae = armar({ topeVisitante: 1 });
    cae.claude.json.mockRejectedValueOnce(new IaNoDisponibleException('La IA no está disponible por ahora', null, true));
    await cae.svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    const r2 = await cae.svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    expect(r2.fuente).toBe('ia');
  });

  it('lo que la IA no pudo contestar también queda en la bitácora: es lo que lee quien atiende al prospecto', async () => {
    const sin = armar();
    sin.claude.disponible.mockReturnValue(false);
    await sin.svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345', pagina: '/servicios' });
    expect(sin.prisma.asistentePublicoMensaje.create).toHaveBeenCalledTimes(1);
    expect(sin.prisma.asistentePublicoMensaje.create.mock.calls[0][0].data).toMatchObject({ sesion: 'abc12345', pregunta: ABIERTA, pagina: '/servicios', quiereCotizar: true });

    const cae = armar();
    cae.claude.json.mockRejectedValueOnce(new Error('sin red'));
    await cae.svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    expect(cae.prisma.asistentePublicoMensaje.create).toHaveBeenCalledTimes(1);
    expect(cae.prisma.asistentePublicoMensaje.create.mock.calls[0][0].data.pregunta).toBe(ABIERTA);
  });

  it('sin IA, las preguntas siguen contando contra el tope del visitante: nadie llena la bitácora a golpes', async () => {
    const { svc, claude, prisma } = armar({ topeVisitante: 2 });
    claude.disponible.mockReturnValue(false);
    for (let i = 0; i < 2; i += 1) await svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    const r = await svc.responder(IP, { texto: ABIERTA, sesion: 'abc12345' });
    expect(r.limite).toBe(true);
    expect(prisma.asistentePublicoMensaje.create).toHaveBeenCalledTimes(2);
  });

  it('una pregunta vacía o enorme no rompe: vacía saluda, enorme se recorta a 500', async () => {
    const { svc, claude } = armar();
    expect((await svc.responder(IP, { texto: '   ', sesion: 'abc12345' })).fuente).toBe('codigo');
    await svc.responder(IP, { texto: `¿Qué incluye? ${'a'.repeat(3000)}`, sesion: 'abc12345' });
    expect(claude.json.mock.calls[0][0].usuario.length).toBeLessThan(700);
  });

  describe('dejar sus datos', () => {
    it('crea el prospecto con nombre, WhatsApp y lo que preguntó en esa visita', async () => {
      const { svc, contactos, prisma } = armar({
        bitacora: [{ pregunta: '¿Qué incluye la videovigilancia?' }, { pregunta: '¿Atienden en Tlaxcala?' }],
      });
      const r = await svc.contacto(IP, { nombre: '  Ana  López ', telefono: '+52 (222) 123-4567', sesion: 'abc12345', pagina: '/servicios' });
      expect(r).toMatchObject({ ok: true });
      expect(r.texto).toMatch(/Ana/);
      const d = contactos.crearProspectoDeAsistente.mock.calls[0][0];
      expect(d).toMatchObject({ nombre: 'Ana López', telefono: '2221234567', correo: null, pagina: '/servicios' });
      expect(d.notas).toContain('¿Qué incluye la videovigilancia?');
      expect(d.notas).toContain('¿Atienden en Tlaxcala?');
      expect(prisma.asistentePublicoMensaje.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 1, sesion: 'abc12345' });
    });

    it('abre el hilo del prospecto en la mesa de clientes del chat, con lo que preguntó', async () => {
      const { svc, mesa } = armar({ bitacora: [{ pregunta: '¿Qué alcance tienen en mi ciudad?' }] });
      await svc.contacto(IP, { nombre: 'Ana López', telefono: '2221234567', sesion: 'abc12345', pagina: '/servicios' });
      expect(mesa.abrirHilo).toHaveBeenCalledTimes(1);
      const [empresa, lead, d] = mesa.abrirHilo.mock.calls[0];
      expect(empresa).toBe(1);
      expect(lead).toEqual({ id: 70, nombre: 'Ana López', telefono: '2221234567', correo: null });
      expect(d).toMatchObject({ pagina: '/servicios', nuevo: true });
      expect(d.notas).toContain('¿Qué alcance tienen en mi ciudad?');
    });

    it('si la mesa de clientes falla, el visitante recibe su confirmación igual: el prospecto ya quedó guardado', async () => {
      const { svc, mesa, contactos } = armar();
      mesa.abrirHilo.mockRejectedValue(new Error('chat caído'));
      await expect(svc.contacto(IP, { nombre: 'Ana', telefono: '2221234567', sesion: 'abc12345' })).resolves.toMatchObject({ ok: true });
      expect(contactos.crearProspectoDeAsistente).toHaveBeenCalledTimes(1);
    });

    it('pide un nombre y un WhatsApp o un correo que sirvan', async () => {
      const { svc, contactos } = armar();
      await expect(svc.contacto(IP, { nombre: 'A', telefono: '2221234567', sesion: 'abc12345' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc.contacto(IP, { nombre: 'Ana', telefono: '12345', sesion: 'abc12345' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc.contacto(IP, { nombre: 'Ana', correo: 'no-es-correo', sesion: 'abc12345' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc.contacto(IP, { nombre: 'Ana https://spam.example', telefono: '2221234567', sesion: 'abc12345' })).rejects.toBeInstanceOf(BadRequestException);
      expect(contactos.crearProspectoDeAsistente).not.toHaveBeenCalled();
      await svc.contacto(IP, { nombre: 'Ana', correo: 'Ana@Empresa.mx', sesion: 'abc12345' });
      expect(contactos.crearProspectoDeAsistente.mock.calls[0][0]).toMatchObject({ telefono: null, correo: 'ana@empresa.mx' });
    });

    it('no más de 3 envíos por visitante en 10 minutos; el campo trampa de los bots no crea nada', async () => {
      const { svc, contactos } = armar();
      for (let i = 0; i < 3; i += 1) await svc.contacto(IP, { nombre: 'Ana', telefono: '2221234567', sesion: 'abc12345' });
      await expect(svc.contacto(IP, { nombre: 'Ana', telefono: '2221234567', sesion: 'abc12345' })).rejects.toBeInstanceOf(HttpException);
      expect(contactos.crearProspectoDeAsistente).toHaveBeenCalledTimes(3);
      const bot = armar();
      expect(await bot.svc.contacto('9.9.9.9', { nombre: 'Bot', telefono: '2221234567', sesion: 'abc12345', sitio: 'http://x' })).toMatchObject({ ok: true });
      expect(bot.contactos.crearProspectoDeAsistente).not.toHaveBeenCalled();
      expect(bot.mesa.abrirHilo).not.toHaveBeenCalled();
    });
  });
  it('para dirección: «hoy» cuenta lo que quedó guardado hoy en la base, no el tope de la IA que vive en memoria', async () => {
    const { svc, prisma } = armar({ bitacora: [{ id: 9 }, { id: 8 }] });
    prisma.asistentePublicoMensaje.count = jest.fn().mockResolvedValue(7);
    const r = await svc.conversaciones(2, { limite: 1 });
    expect(r).toMatchObject({ hayMas: true, hoy: 7 });
    expect(r.mensajes).toEqual([{ id: 9 }]);
    const where = prisma.asistentePublicoMensaje.count.mock.calls[0][0].where;
    expect(where.companyId).toBe(2);
    expect(where.createdAt.gte).toEqual(workDayStart(new Date()));
  });
});
