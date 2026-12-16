import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  avisoJefeSinEntrada,
  esperaAsignacion,
  CATEGORIAS,
  TOPE_MOTIVOS_POR_DIA,
  callados,
  esExcusa,
  pausaHasta,
  puedeDecidir,
  validarMotivo,
} from './motivos-aviso';
import { MotivosAvisoService } from './motivos-aviso.service';

// Datos ficticios: ninguna persona real. México está en UTC−6.
const mx = (hm: string) => new Date(`2026-12-03T${hm}:00-06:00`);
const FIN_DEL_DIA = new Date('2026-12-04T05:59:59.999Z');

const pedido = (over: Record<string, unknown> = {}) => ({
  aviso: 'sin_entrada',
  categoria: 'turno_nocturno',
  detalle: 'Esta semana cubro el turno de 22:00 a 06:00 en la caseta de la obra',
  autorizoId: null,
  ...over,
});

describe('motivos de los avisos: la regla', () => {
  it('rechaza las excusas de «lo hago al rato» y de olvido', () => {
    for (const t of [
      'ahorita lo agrego, ya voy saliendo',
      'Al rato la registro porque estoy ocupado',
      'la subo más tarde que ando ocupado',
      'Se me olvidó checar en la mañana, perdón',
      'me olvidé de registrar la entrada hoy',
      'no me acordé de abrir la app temprano',
    ]) {
      expect(esExcusa(t)).toBe(true);
    }
  });

  it('llegar tarde no es motivo de «sin entrada», pero ir en camino a un sitio sí puede ser traslado', () => {
    expect(esExcusa('ya casi llego, hubo mucho tráfico en la autopista', 'sin_entrada')).toBe(true);
    expect(esExcusa('se me hizo tarde por el tráfico de la recta', 'sin_entrada')).toBe(true);
    expect(esExcusa('voy en camino a la obra de Cholula con material', 'sin_actividad')).toBe(false);
  });

  it('acepta motivos concretos aunque digan «luego» o «después»', () => {
    expect(esExcusa('Estoy en traslado a Cholula, luego hago la instalación del NVR')).toBe(false);
    expect(esExcusa('Junta con el cliente de la torre médica, después inicio la revisión')).toBe(false);
  });

  it('valida la lista cerrada, el largo, el relleno y quién lo autorizó', () => {
    const ctx = { userId: 7, motivosHoy: 0 };
    expect(validarMotivo(pedido(), ctx)).toMatchObject({ ok: true, motivo: { categoria: 'turno_nocturno' } });
    expect(validarMotivo(pedido({ aviso: 'otra' }), ctx)).toEqual({ ok: false, error: 'Indica de qué aviso es el motivo' });
    expect(validarMotivo(pedido({ categoria: 'vacaciones_inventadas' }), ctx)).toEqual({
      ok: false,
      error: 'Elige un motivo de la lista',
    });
    expect(validarMotivo(pedido({ detalle: 'turno noche' }), ctx).ok).toBe(false);
    expect(validarMotivo(pedido({ detalle: 'aaaaaaaaaaaaaaaaaaaaaaaa' }), ctx).ok).toBe(false);
    expect(validarMotivo(pedido({ detalle: 'nada nada nada nada nada nada' }), ctx).ok).toBe(false);
    // «Otro» pide más detalle.
    expect(validarMotivo(pedido({ categoria: 'otro', detalle: 'Fui a una cita médica' }), ctx).ok).toBe(false);

    const libre = pedido({ categoria: 'dia_libre_otorgado', detalle: 'Mi jefe me dio el día por cubrir el sábado pasado' });
    expect(validarMotivo(libre, ctx)).toEqual({ ok: false, error: 'Indica quién te lo autorizó' });
    expect(validarMotivo({ ...libre, autorizoId: 7 }, ctx)).toEqual({ ok: false, error: 'No puedes autorizarte a ti mismo' });
    expect(validarMotivo({ ...libre, autorizoId: 3 }, ctx)).toMatchObject({ ok: true, motivo: { autorizoId: 3 } });
  });

  it(`tope de ${TOPE_MOTIVOS_POR_DIA} motivos del mismo aviso por día`, () => {
    expect(validarMotivo(pedido(), { userId: 7, motivosHoy: TOPE_MOTIVOS_POR_DIA }).ok).toBe(false);
  });

  it('«sin entrada» calla el día; «sin actividad» la pausa de su categoría, sin pasar del fin del día', () => {
    expect(pausaHasta('sin_entrada', 'turno_nocturno', mx('10:20'), FIN_DEL_DIA)).toBeNull();
    expect(pausaHasta('sin_actividad', 'junta', mx('11:00'), FIN_DEL_DIA)).toEqual(mx('13:00'));
    expect(pausaHasta('sin_actividad', 'otro', mx('11:00'), FIN_DEL_DIA)).toEqual(mx('11:30'));
    expect(pausaHasta('sin_actividad', 'capacitacion', mx('22:00'), FIN_DEL_DIA)).toEqual(FIN_DEL_DIA);
    for (const c of CATEGORIAS.sin_actividad) expect(c.pausaMaxMin).toBeGreaterThan(0);
  });

  it('callan los pendientes y aceptados vigentes del mismo aviso; nunca los objetados', () => {
    const ahora = mx('12:00');
    const m = (userId: number, estado: string, aviso = 'sin_actividad', hasta: Date | null = mx('12:30')) => ({
      userId,
      aviso,
      estado,
      hasta,
    });
    const ids = callados(
      [m(1, 'pendiente'), m(2, 'aceptado'), m(3, 'objetado'), m(4, 'pendiente', 'sin_entrada'), m(5, 'aceptado', 'sin_actividad', mx('11:59'))],
      'sin_actividad',
      ahora,
    );
    expect([...ids].sort()).toEqual([1, 2]);
    expect([...callados([m(4, 'pendiente', 'sin_entrada', null)], 'sin_entrada', ahora)]).toEqual([4]);
  });

  it('decide su jefe directo o dirección; nunca la misma persona', () => {
    expect(puedeDecidir({ decideId: 3, personaId: 7, jefeDirectoId: 3, esDireccion: false })).toBe(true);
    expect(puedeDecidir({ decideId: 9, personaId: 7, jefeDirectoId: 3, esDireccion: false })).toBe(false);
    expect(puedeDecidir({ decideId: 1, personaId: 7, jefeDirectoId: 3, esDireccion: true })).toBe(true);
    expect(puedeDecidir({ decideId: 7, personaId: 7, jefeDirectoId: 7, esDireccion: true })).toBe(false);
  });
});

describe('MotivosAvisoService', () => {
  function armar(opts: { fila?: Record<string, unknown> | null; jefe?: number | null; contar?: number } = {}) {
    const creadas: any[] = [];
    const prisma = {
      motivoAviso: {
        count: jest.fn().mockResolvedValue(opts.contar ?? 0),
        create: jest.fn(async ({ data }: any) => {
          const f = { id: 50, estado: 'pendiente', decididoPorId: null, decididoAt: null, nota: null, createdAt: mx('10:20'), ...data };
          creadas.push(f);
          return f;
        }),
        findFirst: jest.fn().mockResolvedValue(opts.fila ?? null),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ nombre: 'Persona Prueba', managerId: opts.jefe ?? 3 }),
        findFirst: jest.fn().mockResolvedValue({ id: 3 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const notifications = { createNotification: jest.fn().mockResolvedValue({ id: 1 }) };
    return { service: new MotivosAvisoService(prisma as never, notifications as never), prisma, notifications, creadas };
  }

  it('registra el motivo de hoy, calla el día y avisa al jefe directo', async () => {
    const { service, notifications, creadas } = armar();
    const dto = await service.registrar({ id: 7 }, pedido(), 1, mx('10:20'));
    expect(dto).toMatchObject({ userId: 7, aviso: 'sin_entrada', estado: 'pendiente', hasta: null, etiqueta: expect.any(String) });
    expect(creadas[0]).toMatchObject({ companyId: 1, userId: 7, categoria: 'turno_nocturno' });
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 3, entityType: 'MotivoAviso', triggerUserId: 7, title: expect.stringContaining('Persona') }),
    );
  });

  // Adam (16-12-2026): «si dicen todavía no me asignan nada, pues les dices que sean proactivos y busquen… vaciar sus pendientes».
  it('«no me asignan nada» no calla el aviso: le enseña sus pendientes para que empiece por uno', async () => {
    const { service, prisma } = armar();
    (prisma as any).activity = {
      findMany: jest.fn().mockResolvedValue([
        { anNumber: 'AN-0410', titulo: 'Subir evidencias del NVR' },
        { anNumber: 'AN-0412', titulo: 'Revisar cámaras del acceso' },
      ]),
    };
    const sinAsignar = pedido({ aviso: 'sin_actividad', categoria: 'otro', detalle: 'Todavía no me asignan nada, estoy esperando a que me digan' });
    const error = await service.registrar({ id: 7 }, sinAsignar, 1, mx('11:00')).catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: 'SIN_ASIGNAR',
      message:
        'Eso no justifica estar sin actividad: sé proactivo. Tienes 2 pendientes: AN-0410 «Subir evidencias del NVR» y AN-0412 «Revisar cámaras del acceso». Inicia uno ahora.',
    });
    expect((prisma as any).activity.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ responsableId: 7, companyId: 1 }) }));
    expect(prisma.motivoAviso.create).not.toHaveBeenCalled();
  });

  it('«no tengo nada que hacer» sin pendientes: que se asigne una o pida trabajo a su jefe', async () => {
    const { service, prisma } = armar();
    (prisma as any).activity = { findMany: jest.fn().mockResolvedValue([]) };
    const error = await service
      .registrar({ id: 7 }, pedido({ aviso: 'sin_actividad', categoria: 'otro', detalle: 'no tengo nada que hacer, no hay actividades para mi' }), 1)
      .catch((e) => e);
    expect(error.getResponse()).toMatchObject({
      code: 'SIN_ASIGNAR',
      message: 'Eso no justifica estar sin actividad: sé proactivo. No tienes pendientes abiertos: asígnate una con «Asignarme» o pídele trabajo a tu jefe.',
    });
  });

  it('una excusa responde 400 y no guarda nada', async () => {
    const { service, prisma } = armar();
    await expect(service.registrar({ id: 7 }, pedido({ detalle: 'ahorita lo agrego, estoy desayunando' }), 1)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.motivoAviso.create).not.toHaveBeenCalled();
  });

  it('el jefe directo objeta con nota y a la persona le llega el aviso; sin nota, 400', async () => {
    const fila = {
      id: 50,
      userId: 7,
      fecha: new Date('2026-12-03T00:00:00Z'),
      aviso: 'sin_actividad',
      categoria: 'junta',
      detalle: 'Junta con el cliente de la torre médica',
      autorizoId: null,
      hasta: mx('13:00'),
      estado: 'pendiente',
      decididoPorId: null,
      decididoAt: null,
      nota: null,
      createdAt: mx('11:00'),
    };
    const { service, prisma, notifications } = armar({ fila, jefe: 3 });
    await expect(service.decidir({ id: 3 }, 50, { decision: 'objetar' }, 1)).rejects.toBeInstanceOf(BadRequestException);
    const dto = await service.decidir({ id: 3 }, 50, { decision: 'objetar', nota: 'No hubo junta hoy' }, 1, mx('11:10'));
    expect(dto.estado).toBe('objetado');
    expect(prisma.motivoAviso.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 50, estado: 'pendiente' } }),
    );
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 7, triggerUserId: 3, title: 'Tu jefe no aceptó tu motivo' }),
    );
  });

  it('otra persona del equipo no decide (403); la misma persona tampoco', async () => {
    const fila = { id: 50, userId: 7, estado: 'pendiente', aviso: 'sin_entrada', categoria: 'turno_nocturno' };
    const { service } = armar({ fila, jefe: 3 });
    await expect(service.decidir({ id: 9 }, 50, { decision: 'aceptar' }, 1)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.decidir({ id: 7, isSuperAdmin: true }, 50, { decision: 'aceptar' }, 1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('sin decir quién autorizó, queda a nombre de su jefe directo', async () => {
    const { service, creadas } = armar({ jefe: 3 });
    const libre = pedido({ categoria: 'dia_libre_otorgado', detalle: 'Me dio el día por cubrir el sábado en la obra' });
    await service.registrar({ id: 7 }, libre, 1, mx('10:20'));
    expect(creadas[0]).toMatchObject({ autorizoId: 3 });
  });
});

describe('aviso al jefe sin entrada (16-12-2026: los avisos ya no son cada 2 minutos)', () => {
  it('no promete una frecuencia que ya no rige', () => {
    const { message } = avisoJefeSinEntrada({ nombre: 'Ana', horario: '10:00 a. m.', minutosTarde: 30 });
    expect(message).toBe('Su horario empezó a las 10:00 a. m. (van 30 min) y no ha dejado motivo. Le seguirán llegando avisos hasta que la registre.');
  });
});

describe('esperaAsignacion: «no me asignan nada» y parecidas', () => {
  it('las reconoce sin acentos ni mayúsculas', () => {
    for (const t of ['Todavía no me asignan nada', 'no me han asignado actividades', 'No tengo nada que hacer', 'no hay nada que hacer hoy', 'estoy esperando que me asignen', 'sin asignación todavía', 'no tengo actividades asignadas']) {
      expect(esperaAsignacion(t)).toBe(true);
    }
  });
  it('no confunde un motivo real', () => {
    expect(esperaAsignacion('Esperando al cliente para que nos abra el site, llegó a las 11')).toBe(false);
    expect(esperaAsignacion('En junta con Luis por el arranque de IPADE')).toBe(false);
  });
});

