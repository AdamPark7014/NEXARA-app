import { BadRequestException } from '@nestjs/common';
import { AsistenteChatService } from './asistente-chat.service.js';
import { AVISO_ACCION, AVISO_PERSONAL } from './destino-respuesta.js';
import { CONFIG_ASISTENTE_LARGO } from './asistente-chat-ia.js';

const CANAL = { id: 77, name: 'obras', slug: 'obras', type: 'GROUP', members: [{ userId: 5 }] };

function armar(
  opts: {
    canal?: unknown;
    asignadas?: unknown[];
    alcance?: { isOmniscient: boolean; reportIds: number[] };
    donde?: string;
    tope?: number;
    previos?: Array<{ rol: 'persona' | 'asistente'; texto: string }>;
    persona?: Record<string, unknown> | null;
    rh?: { id: number; nombre: string } | null;
    conocimiento?: string;
    tarjetas?: Record<string, unknown>;
    seguimiento?: { texto: string; veredicto: string; casoId: number; avisado: boolean } | null;
    /** Personas a su cargo (`puedeAsignarConIa`). */
    aCargo?: number;
  } = {},
) {
  const persona =
    opts.persona === undefined
      ? {
          nombre: 'Laura Méndez',
          puesto: 'Ingeniero de Campo',
          fechaIngreso: new Date('2024-03-04T12:00:00Z'),
          department: { nombre: 'Operaciones' },
          manager: { id: 9, nombre: 'Luis Aguilar', isActive: true, companyMemberships: [{ companyId: 1 }] },
        }
      : opts.persona;
  const prisma = {
    chatChannel: { findFirst: jest.fn().mockResolvedValue(opts.canal === undefined ? CANAL : opts.canal) },
    activityAssignee: { findMany: jest.fn().mockResolvedValue(opts.asignadas ?? []) },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockImplementation(async (q: any) => (q?.where?.roleKey ? (opts.rh ?? null) : persona)),
      count: jest.fn().mockResolvedValue(opts.aCargo ?? 0),
    },
    attendance: { findMany: jest.fn().mockResolvedValue([]) },
    leaveRequest: { findMany: jest.fn().mockResolvedValue([]) },
  } as any;
  const chat = {
    resolveChatScope: jest.fn().mockResolvedValue(opts.alcance ?? { isOmniscient: false, reportIds: [] }),
    publicarComoAsistente: jest.fn().mockResolvedValue({ id: 900, asistente: true, authorId: 0 }),
  } as any;
  const ligas = { resolver: jest.fn().mockResolvedValue(opts.tarjetas ?? {}) } as any;
  const claude = {
    disponible: jest.fn().mockReturnValue(true),
    json: jest.fn().mockResolvedValue({
      datos: { fueraDeTema: false, tema: null, base: 'empresa', derivar: null, respuesta: 'Son 12 días el primer año.' },
    }),
  } as any;
  const actividades = { interpretar: jest.fn() } as any;
  const memoria = {
    recientes: jest.fn().mockResolvedValue(opts.previos ?? []),
    guardarIntercambio: jest.fn().mockResolvedValue({ preguntaId: 10, respuestaId: 11 }),
    usadasHoy: jest.fn(),
  } as any;
  const conocimiento = { paraIA: jest.fn().mockResolvedValue(opts.conocimiento ?? '') } as any;
  const parametros = {
    texto: jest.fn().mockResolvedValue(opts.donde ?? 'privado, grupos'),
    numero: jest.fn().mockResolvedValue(opts.tope ?? 20),
  } as any;
  const soporte = {
    reporte: jest.fn().mockResolvedValue({ texto: 'Revisé los registros de la plataforma: hoy no hay ninguna entrada tuya.', veredicto: 'sin-rastro', casoId: 41, avisado: false }),
    sugerencia: jest.fn().mockResolvedValue({ texto: 'Gracias, quedó anotada tu sugerencia.', veredicto: 'mejora', casoId: 42, avisado: false }),
    seguimiento: jest.fn().mockResolvedValue(opts.seguimiento ?? null),
  } as any;
  const svc = new AsistenteChatService(prisma, chat, ligas, claude, actividades, memoria, conocimiento, parametros, soporte);
  return { svc, prisma, chat, ligas, claude, actividades, memoria, conocimiento, parametros, soporte };
}

const yo = { id: 5, nombre: 'Laura Méndez', email: 'laura@nexara.com.mx', roleKey: 'ing_campo', permissions: [] };
const ABIERTA = '¿Cuántos días de vacaciones me tocan el primer año?';

describe('AsistenteChatService · chat privado', () => {
  it('una respuesta de reglas se guarda en su conversación y no necesita canal', async () => {
    const { svc, prisma, memoria, chat, claude } = armar();
    const r = await svc.responder(yo, 1, { texto: 'mis pendientes de hoy', modo: 'privado' });
    expect(r).toMatchObject({ intencion: 'pendientes', fuente: 'codigo', id: 11, privado: true, publicado: false });
    expect(prisma.chatChannel.findFirst).not.toHaveBeenCalled();
    expect(memoria.guardarIntercambio).toHaveBeenCalledWith(1, 5, {
      pregunta: 'mis pendientes de hoy',
      respuesta: r.texto,
      fuente: 'codigo',
      intencion: 'pendientes',
      canalId: null,
    });
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
    expect(claude.json).not.toHaveBeenCalled();
  });

  it('una pregunta abierta va a la IA con la conversación, sus datos y los textos de su audiencia', async () => {
    const { svc, claude, conocimiento, memoria } = armar({
      previos: [
        { rol: 'persona', texto: '¿Cómo pido vacaciones?' },
        { rol: 'asistente', texto: 'En Mi perfil › Permisos.' },
      ],
      conocimiento: '## Vacaciones\n12 días el primer año.',
    });
    const r = await svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(r).toMatchObject({ fuente: 'ia', texto: 'Son 12 días el primer año.', base: 'empresa', privado: true, id: 11 });
    expect(conocimiento.paraIA).toHaveBeenCalledWith(1, 'PERSONAL', ['TODOS']);
    const peticion = claude.json.mock.calls[0][0];
    expect(peticion).toMatchObject({ proceso: 'chat-asistente-privado', companyId: 1, modelo: 'claude-haiku-5-5' });
    expect(peticion.sistema).toHaveLength(2);
    expect(peticion.sistema[1]).toContain('12 días el primer año.');
    expect(peticion.usuario).toContain('Persona: ¿Cómo pido vacaciones?');
    expect(peticion.usuario).toContain('Asistente: En Mi perfil › Permisos.');
    expect(peticion.usuario).toContain('Puesto: Ingeniero de Campo');
    expect(peticion.usuario).toContain('Jefe directo: Luis Aguilar');
    expect(peticion.usuario).toContain(`Pregunta: ${ABIERTA}`);
    expect(memoria.guardarIntercambio).toHaveBeenCalledWith(1, 5, expect.objectContaining({ fuente: 'ia', canalId: null }));
  });

  it('un jefe con equipo también lee los textos para jefes; RH, los de RH', async () => {
    const jefe = armar({ alcance: { isOmniscient: false, reportIds: [8] } });
    await jefe.svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(jefe.conocimiento.paraIA).toHaveBeenCalledWith(1, 'PERSONAL', ['TODOS', 'JEFES']);
    const rh = armar();
    await rh.svc.responder({ ...yo, roleKey: 'rh' }, 1, { texto: ABIERTA, modo: 'privado' });
    expect(rh.conocimiento.paraIA).toHaveBeenCalledWith(1, 'PERSONAL', ['TODOS', 'RH']);
  });

  it('una pregunta larga usa el modelo grande y, si falla, cae al chico', async () => {
    const larga = `${ABIERTA} `.repeat(8).trim();
    const { svc, claude } = armar();
    await svc.responder(yo, 1, { texto: larga, modo: 'privado' });
    expect(claude.json.mock.calls[0][0].modelo).toBe(CONFIG_ASISTENTE_LARGO.modelo);

    const cae = armar();
    cae.claude.json
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ datos: { fueraDeTema: false, tema: null, base: 'oficio', derivar: null, respuesta: 'Revisa el PoE.' } });
    const r = await cae.svc.responder(yo, 1, { texto: larga, modo: 'privado' });
    expect(cae.claude.json).toHaveBeenCalledTimes(2);
    expect(cae.claude.json.mock.calls[1][0].modelo).toBe('claude-haiku-5-5');
    expect(r).toMatchObject({ fuente: 'ia', texto: 'Revisa el PoE.', base: 'oficio' });
  });

  it('cuando la IA no tiene el dato y deriva al jefe, regresa a quién preguntarle', async () => {
    const { svc, claude } = armar();
    claude.json.mockResolvedValue({
      datos: { fueraDeTema: false, tema: null, base: null, derivar: 'jefe', respuesta: 'No tengo ese dato.' },
    });
    const r = await svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(r.contacto).toEqual({ id: 9, nombre: 'Luis Aguilar', motivo: 'jefe' });
  });

  it('derivar a RH busca a la persona de RH de la empresa; sin nadie, no hay contacto', async () => {
    const con = armar({ rh: { id: 30, nombre: 'Tere García' } });
    con.claude.json.mockResolvedValue({ datos: { fueraDeTema: false, tema: null, base: null, derivar: 'rh', respuesta: 'No tengo ese dato.' } });
    expect((await con.svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' })).contacto).toEqual({ id: 30, nombre: 'Tere García', motivo: 'rh' });
    const sin = armar({ rh: null });
    sin.claude.json.mockResolvedValue({ datos: { fueraDeTema: false, tema: null, base: null, derivar: 'rh', respuesta: 'No tengo ese dato.' } });
    expect((await sin.svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' })).contacto).toBeNull();
  });

  it('el tope de preguntas abiertas sale de Parámetros', async () => {
    const { svc, claude, parametros } = armar({ tope: 2 });
    for (let i = 0; i < 3; i += 1) await svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(parametros.numero).toHaveBeenCalledWith('asistente.tope_persona_dia', 1);
    expect(claude.json).toHaveBeenCalledTimes(2);
    const estado = await svc.estado(yo, 1);
    expect(estado).toMatchObject({ disponible: true, privado: true, grupos: true, tope: 2, restantes: 0 });
  });

  it('una pregunta vacía no se guarda ni se contesta', async () => {
    const { svc, memoria } = armar();
    await expect(svc.responder(yo, 1, { texto: '   ', modo: 'privado' })).rejects.toBeInstanceOf(BadRequestException);
    expect(memoria.guardarIntercambio).not.toHaveBeenCalled();
  });
});

describe('AsistenteChatService · @Asistente en un grupo', () => {
  it('una duda de uso se publica en el grupo como Asistente y no se guarda en privado', async () => {
    const { svc, chat, memoria } = armar();
    const r = await svc.responder(yo, 1, { texto: '[@Asistente](user:0) ¿cómo subo evidencias?', channelId: 77, modo: 'grupo' });
    expect(r).toMatchObject({ publicado: true, privado: false, mensaje: { id: 900 } });
    expect(chat.publicarComoAsistente).toHaveBeenCalledWith(77, 5, r.texto, 1);
    expect(memoria.guardarIntercambio).not.toHaveBeenCalled();
  });

  it('«mis pendientes» no se publica: va solo a quien preguntó y queda en su chat privado', async () => {
    const { svc, chat, memoria } = armar();
    const r = await svc.responder(yo, 1, { texto: '@asistente mis pendientes de hoy', channelId: 77, modo: 'grupo' });
    expect(r).toMatchObject({ publicado: false, privado: true, aviso: AVISO_PERSONAL, id: 11 });
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
    expect(memoria.guardarIntercambio).toHaveBeenCalledWith(1, 5, expect.objectContaining({ canalId: 77, intencion: 'pendientes' }));
  });

  it('una asignación tampoco se publica', async () => {
    const { svc, chat } = armar();
    const r = await svc.responder(yo, 1, { texto: '@asistente asígnale a Raúl revisar cámaras', channelId: 77, modo: 'grupo' });
    expect(r).toMatchObject({ publicado: false, privado: true, aviso: AVISO_ACCION });
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
  });

  it('un folio se publica como liga sin estado ni montos: cada quien ve su tarjeta', async () => {
    const { svc, chat } = armar({
      tarjetas: {
        'folio:NEX-LJ75100126-0007': {
          acceso: true, folio: 'NEX-LJ75100126-0007', titulo: 'CCTV IPADE', estado: 'Enviada', detalle: ['Daniela'],
          monto: { total: 185000, moneda: 'MXN' }, href: '/erp/cotizaciones/101',
        },
      },
    });
    const r = await svc.responder(yo, 1, { texto: '@asistente cómo va NEX-LJ75100126-0007', channelId: 77, modo: 'grupo' });
    expect(r.publicado).toBe(true);
    expect(r.texto).toContain('[NEX-LJ75100126-0007](/erp/cotizaciones/101)');
    expect(r.texto).not.toMatch(/185|Enviada|IPADE|Daniela/);
    expect(chat.publicarComoAsistente).toHaveBeenCalledWith(77, 5, r.texto, 1);
  });

  it('un folio al que quien pregunta no tiene acceso no se confirma en el grupo', async () => {
    const { svc } = armar({ tarjetas: { 'folio:NEX-LJ75100126-0007': { acceso: false, motivo: 'Sin acceso' } } });
    const r = await svc.responder(yo, 1, { texto: '@asistente cómo va NEX-LJ75100126-0007', channelId: 77, modo: 'grupo' });
    expect(r.texto).not.toContain('/erp/');
    expect(r.texto).toMatch(/No encontré ese folio/);
  });

  it('la IA en un grupo solo lee los textos para todos y no recibe datos de quien pregunta ni conversación', async () => {
    const { svc, claude, conocimiento, memoria, chat } = armar({
      alcance: { isOmniscient: true, reportIds: [8] },
      previos: [{ rol: 'persona', texto: 'algo privado' }],
    });
    const r = await svc.responder({ ...yo, roleKey: 'rh' }, 1, { texto: `@asistente ${ABIERTA}`, channelId: 77, modo: 'grupo' });
    expect(conocimiento.paraIA).toHaveBeenCalledWith(1, 'PERSONAL', ['TODOS']);
    const peticion = claude.json.mock.calls[0][0];
    expect(peticion.proceso).toBe('chat-asistente-grupo');
    expect(peticion.usuario).not.toMatch(/Puesto:|Jefe directo:|algo privado/);
    expect(memoria.recientes).not.toHaveBeenCalled();
    expect(r.publicado).toBe(true);
    expect(r.contacto ?? null).toBeNull();
    expect(chat.publicarComoAsistente).toHaveBeenCalled();
  });

  it('fuera de tema o sin IA no ensucia el grupo: el aviso es solo para quien preguntó', async () => {
    const { svc, chat, memoria } = armar();
    const r = await svc.responder(yo, 1, { texto: '@asistente cuéntame un chiste', channelId: 77, modo: 'grupo' });
    expect(r).toMatchObject({ publicado: false, privado: true });
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
    expect(memoria.guardarIntercambio).not.toHaveBeenCalled();

    const sinIA = armar();
    sinIA.claude.disponible.mockReturnValue(false);
    const r2 = await sinIA.svc.responder(yo, 1, { texto: `@asistente ${ABIERTA}`, channelId: 77, modo: 'grupo' });
    expect(r2).toMatchObject({ publicado: false, privado: true, fuente: 'codigo' });
    expect(sinIA.chat.publicarComoAsistente).not.toHaveBeenCalled();
  });

  it('no contesta en un canal donde quien pregunta no es miembro', async () => {
    const { svc, chat } = armar({ canal: { ...CANAL, members: [] } });
    await expect(svc.responder(yo, 1, { texto: '@asistente hola', channelId: 77, modo: 'grupo' })).rejects.toBeInstanceOf(BadRequestException);
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
  });
});

describe('AsistenteChatService · interruptor y compatibilidad', () => {
  it('apagado en grupos: la mención no contesta; apagado en privado: el chat privado tampoco', async () => {
    const soloPrivado = armar({ donde: 'privado' });
    await expect(soloPrivado.svc.responder(yo, 1, { texto: '@asistente hola', channelId: 77, modo: 'grupo' })).rejects.toBeInstanceOf(BadRequestException);
    expect((await soloPrivado.svc.estado(yo, 1)).grupos).toBe(false);
    const soloGrupos = armar({ donde: 'grupos, publico' });
    await expect(soloGrupos.svc.responder(yo, 1, { texto: 'hola', modo: 'privado' })).rejects.toBeInstanceOf(BadRequestException);
    expect(await soloGrupos.svc.estado(yo, 1)).toMatchObject({ privado: false, grupos: true });
  });

  it('una app anterior (sin modo) recibe la respuesta en privado como antes: nada se publica ni se guarda', async () => {
    const { svc, chat, memoria } = armar();
    const r = await svc.responder(yo, 1, { texto: '@asistente ¿cómo subo evidencias?', channelId: 77 });
    expect(r.fuente).toBe('codigo');
    expect(r.publicado).toBeUndefined();
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
    expect(memoria.guardarIntercambio).not.toHaveBeenCalled();
  });
});

describe('AsistenteChatService · soporte (Adam, 16-12-2026)', () => {
  const REPORTE = 'registré mi entrada pero no se vio en la plataforma';

  it('en privado, un reporte se comprueba contra los registros y no gasta IA', async () => {
    const { svc, soporte, claude, memoria } = armar();
    const r = await svc.responder(yo, 1, { texto: REPORTE, modo: 'privado' });
    expect(r).toMatchObject({ intencion: 'reporte-falla', fuente: 'codigo', privado: true });
    expect(r.texto).toContain('Revisé los registros de la plataforma');
    expect(soporte.reporte).toHaveBeenCalledWith(yo, 1, REPORTE, expect.objectContaining({ tema: 'asistencia', marca: 'entrada' }));
    expect(claude.json).not.toHaveBeenCalled();
    expect(memoria.guardarIntercambio).toHaveBeenCalledWith(1, 5, expect.objectContaining({ intencion: 'reporte-falla' }));
  });

  it('en un grupo, el reporte se contesta solo a quien lo dijo', async () => {
    const { svc, chat } = armar();
    const r = await svc.responder(yo, 1, { texto: `@asistente ${REPORTE}`, modo: 'grupo', channelId: 77 });
    expect(r).toMatchObject({ intencion: 'reporte-falla', publicado: false, privado: true });
    expect(r.aviso).toMatch(/solo tú/i);
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
  });

  it('una sugerencia queda anotada y tampoco sale al grupo', async () => {
    const { svc, soporte, chat } = armar();
    const r = await svc.responder(yo, 1, { texto: '@asistente sugiero que la app muestre la ruta en camión', modo: 'grupo', channelId: 77 });
    expect(r).toMatchObject({ intencion: 'sugerencia', publicado: false, privado: true });
    expect(soporte.sugerencia).toHaveBeenCalledWith(yo, 1, 'sugiero que la app muestre la ruta en camión', null);
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
  });

  it('quitar un control llega al servicio con ese control', async () => {
    const { svc, soporte } = armar();
    await svc.responder(yo, 1, { texto: 'quita la geolocalización', modo: 'privado' });
    expect(soporte.sugerencia.mock.calls[0][3]).toMatchObject({ id: 'geolocalizacion' });
  });

  it('la respuesta a «dime a qué hora» sigue el reporte abierto en vez de ir a la IA', async () => {
    const { svc, soporte, claude } = armar({ seguimiento: { texto: 'Anotado: dices que fue a las 8:50.', veredicto: 'sin-rastro', casoId: 41, avisado: true } });
    const r = await svc.responder(yo, 1, { texto: 'sí la registré, a las 8:50 desde mi Samsung', modo: 'privado' });
    expect(r).toMatchObject({ intencion: 'reporte-falla', fuente: 'codigo', texto: 'Anotado: dices que fue a las 8:50.' });
    expect(soporte.seguimiento).toHaveBeenCalled();
    expect(claude.json).not.toHaveBeenCalled();
  });

  it('un seguimiento dicho en un grupo tampoco se publica', async () => {
    const { svc, chat } = armar({ seguimiento: { texto: 'Anotado.', veredicto: 'sin-rastro', casoId: 41, avisado: true } });
    const r = await svc.responder(yo, 1, { texto: '@asistente sí la registré a las 8:50', modo: 'grupo', channelId: 77 });
    expect(r).toMatchObject({ publicado: false, privado: true });
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
  });

  it('sin reporte abierto, una pregunta abierta sigue yendo a la IA', async () => {
    const { svc, claude } = armar();
    await svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(claude.json).toHaveBeenCalled();
  });

  it('si buscar el reporte abierto falla, la pregunta de siempre se contesta igual', async () => {
    const { svc, soporte, claude } = armar();
    soporte.seguimiento.mockRejectedValue(new Error('base caída'));
    const r = await svc.responder(yo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(r.intencion).toBe('ia');
    expect(claude.json).toHaveBeenCalled();
  });

  it('si no se pueden leer los registros, lo dice y no inventa un veredicto ni truena', async () => {
    const { svc, soporte } = armar();
    soporte.reporte.mockRejectedValue(new Error('base caída'));
    const r = await svc.responder(yo, 1, { texto: REPORTE, modo: 'privado' });
    expect(r).toMatchObject({ intencion: 'reporte-falla', fuente: 'codigo' });
    expect(r.texto).toContain('No pude revisar tus registros');
    expect(r.texto).not.toMatch(/no hay ninguna|sí quedó|falló/i);
  });

  it('si la sugerencia no se pudo guardar, no dice que quedó anotada', async () => {
    const { svc, soporte } = armar();
    soporte.sugerencia.mockRejectedValue(new Error('base caída'));
    const r = await svc.responder(yo, 1, { texto: 'sugiero que la app muestre la ruta en camión', modo: 'privado' });
    expect(r.intencion).toBe('sugerencia');
    expect(r.texto).toContain('No pude guardar tu sugerencia');
    expect(r.texto).not.toMatch(/quedó anotada/i);
  });
});


describe('AsistenteChatService · según el perfil de quien pregunta (Adam, 18-12-2026)', () => {
  const ceo = { id: 1, nombre: 'Christian', email: 'gerencia@nexara.com.mx', roleKey: 'ceo', permissions: [] };
  const jefe = { id: 7, nombre: 'David', email: 'david@nexara.com.mx', roleKey: 'coord_operaciones', permissions: [] };

  it('al CEO que pregunta cómo subir evidencias le dice que no las sube y cómo revisarlas, sin IA', async () => {
    const { svc, claude } = armar({ alcance: { isOmniscient: true, reportIds: [] } });
    const r = await svc.responder(ceo, 1, { texto: '¿Cómo subo evidencias?', modo: 'privado' });
    expect(r).toMatchObject({ intencion: 'ayuda', fuente: 'codigo' });
    expect(r.texto).toMatch(/no subes evidencias/i);
    expect(r.texto).toContain('[Abrir Por revisar](/erp/pizarra?vista=revision)');
    expect(r.texto).not.toContain('foto de entrada');
    expect(r.sugerencias).not.toContain('¿Cómo subo evidencias?');
    expect(claude.json).not.toHaveBeenCalled();
  });

  it('al técnico le da los pasos para subirlas, como siempre', async () => {
    const { svc } = armar();
    const r = await svc.responder(yo, 1, { texto: '¿Cómo subo evidencias?', modo: 'privado' });
    expect(r.texto).toContain('foto de entrada');
    expect(r.texto).not.toContain('Por revisar');
  });

  it('en un grupo también contesta según quien preguntó', async () => {
    const { svc, chat } = armar({ alcance: { isOmniscient: true, reportIds: [] } });
    const r = await svc.responder(ceo, 1, { texto: '[@Asistente](user:0) ¿cómo subo evidencias?', channelId: 77, modo: 'grupo' });
    expect(r.publicado).toBe(true);
    expect(chat.publicarComoAsistente.mock.calls[0][2]).toMatch(/no subes evidencias/i);
  });

  it('la IA recibe lo que su puesto hace y no hace, en privado y en grupos', async () => {
    const { svc, claude } = armar({ alcance: { isOmniscient: true, reportIds: [] } });
    await svc.responder(ceo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(claude.json.mock.calls[0][0].usuario).toMatch(/Qué hace en la plataforma: .*no lleva actividades propias/);
    await svc.responder(ceo, 1, { texto: `[@Asistente](user:0) ${ABIERTA}`, channelId: 77, modo: 'grupo' });
    expect(claude.json.mock.calls[1][0].usuario).toMatch(/Qué hace en la plataforma: .*no checa/);
  });

  it('si la IA sugiere un tema, la liga es la que le sirve a quien pregunta', async () => {
    const { svc, claude } = armar({ alcance: { isOmniscient: true, reportIds: [] } });
    claude.json.mockResolvedValue({ datos: { fueraDeTema: false, tema: 'evidencias', base: 'plataforma', derivar: null, respuesta: 'Las revisas tú.' } });
    const r = await svc.responder(ceo, 1, { texto: ABIERTA, modo: 'privado' });
    expect(r.texto).toBe('Las revisas tú.\n[Abrir Por revisar](/erp/pizarra?vista=revision)');
  });

  it('el estado trae las preguntas para empezar de su perfil', async () => {
    const delCeo = await armar({ alcance: { isOmniscient: true, reportIds: [] } }).svc.estado(ceo, 1);
    expect(delCeo.paraEmpezar).toEqual(['¿Quién está en jornada?', '¿Quién no ha checado?', '¿Cómo reviso evidencias?', '¿Cómo asigno una actividad?']);
    const delJefe = await armar({ alcance: { isOmniscient: false, reportIds: [8] }, aCargo: 1 }).svc.estado(jefe, 1);
    expect(delJefe.paraEmpezar).toContain('¿Cómo reviso evidencias?');
    expect(delJefe.paraEmpezar).toContain('¿Qué tengo pendiente hoy?');
    expect(delCeo.bienvenida).not.toContain('qué tienes pendiente');
    const delTecnico = await armar().svc.estado(yo, 1);
    expect(delTecnico.paraEmpezar).not.toContain('¿Quién está en jornada?');
    expect(delTecnico.bienvenida).toContain('qué tienes pendiente');
  });

  it('si no se puede leer el perfil, contesta lo general (como antes) y no truena', async () => {
    const { svc, chat } = armar();
    chat.resolveChatScope.mockRejectedValue(new Error('base caída'));
    const r = await svc.responder(ceo, 1, { texto: '¿Cómo subo evidencias?', modo: 'privado' });
    expect(r.texto).toContain('foto de entrada');
    const hola = await svc.responder(ceo, 1, { texto: 'hola', modo: 'privado' });
    expect(hola.sugerencias).toEqual(['Mis pendientes de hoy', '¿Quién está en jornada?', '¿Cómo subo evidencias?']);
  });

  it('«qué puedes hacer» no le ofrece al CEO sus pendientes ni su asistencia', async () => {
    const { svc } = armar({ alcance: { isOmniscient: true, reportIds: [] } });
    const r = await svc.responder(ceo, 1, { texto: '¿Qué puedes hacer?', modo: 'privado' });
    expect(r.texto).not.toContain('Tus pendientes');
    expect(r.texto).not.toContain('Tu asistencia de hoy');
    expect(r.texto).toContain('Quién está en jornada');
    const delTecnico = await armar().svc.responder(yo, 1, { texto: '¿Qué puedes hacer?', modo: 'privado' });
    expect(delTecnico.texto).toContain('Tus pendientes');
    expect(delTecnico.texto).not.toContain('Quién está en jornada');
  });

  it('«asígnale a…» de un jefe le dice dónde asignar; de un técnico, que se auto-asigne', async () => {
    const { svc } = armar({ alcance: { isOmniscient: false, reportIds: [8] }, aCargo: 1 });
    const r = await svc.responder(jefe, 1, { texto: 'asígnale a Raúl revisar cámaras', modo: 'privado' });
    expect(r.texto).toMatch(/solo del CEO/);
    expect(r.texto).toContain('«Asignar con IA»');
    const t = await armar().svc.responder(yo, 1, { texto: 'asígnale a Raúl revisar cámaras', modo: 'privado' });
    expect(t.texto).toContain('«Auto-asignarme»');
    expect(t.texto).not.toContain('＋ Asignar');
  });

  it('«mis pendientes» de quien no lleva actividades le dice dónde está lo suyo', async () => {
    const { svc } = armar({ alcance: { isOmniscient: true, reportIds: [] } });
    const r = await svc.responder({ ...ceo, email: 'tere@nexara.com.mx', roleKey: 'rh' }, 1, { texto: 'mis pendientes de hoy', modo: 'privado' });
    expect(r.texto).toMatch(/no llevas actividades propias/i);
    expect(r.texto).toContain('[Abrir Por revisar](/erp/pizarra?vista=revision)');
  });
});
