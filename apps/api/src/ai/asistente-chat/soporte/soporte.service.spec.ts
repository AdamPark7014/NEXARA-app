import { ForbiddenException } from '@nestjs/common';
import { SoporteService } from './soporte.service.js';
import { detectarReporte } from './soporte-intencion.js';
import { CONTROLES_PROTEGIDOS } from './controles-protegidos.js';
import { getTenantStore, runWithTenantAsync } from '../../../common/tenant/tenant-context.js';

// 16-12-2026 09:10 en México.
const AHORA = new Date('2026-12-16T15:10:00.000Z');
const MARIANA = { id: 5, nombre: 'Mariana Estrada Robles', email: 'mariana@demo.invalid', roleKey: 'tecnico' };
const ADAM = { id: 2, nombre: 'Adam', email: 'developer@nexara.com.mx', roleKey: 'super_admin' };

function armar(
  opts: {
    asistencias?: unknown[];
    bitacora?: unknown[];
    bitacoraDeTodos?: unknown[];
    rechazos?: unknown[];
    evidencias?: unknown[];
    casosDeOtros?: unknown[];
    casoReciente?: Record<string, unknown> | null;
    casos?: unknown[];
  } = {},
) {
  let consecutivo = 40;
  const prisma = {
    attendance: { findMany: jest.fn().mockResolvedValue(opts.asistencias ?? []) },
    attendanceRejection: { findMany: jest.fn().mockResolvedValue(opts.rechazos ?? []) },
    activityEvidence: { findMany: jest.fn().mockResolvedValue(opts.evidencias ?? []) },
    auditLog: {
      findMany: jest.fn().mockImplementation(async (q: any) => (q.where.userId === MARIANA.id ? (opts.bitacora ?? []) : (opts.bitacoraDeTodos ?? []))),
    },
    soporteCaso: {
      findMany: jest.fn().mockImplementation(async (q: any) => (q.distinct ? (opts.casosDeOtros ?? []) : (opts.casos ?? []))),
      findFirst: jest.fn().mockResolvedValue(opts.casoReciente ?? null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: ++consecutivo, ...data })),
      update: jest.fn().mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data })),
      count: jest.fn().mockResolvedValue(3),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: ADAM.id }) },
  } as any;
  const avisos = { createNotification: jest.fn().mockResolvedValue({ id: 1 }) } as any;
  return { svc: new SoporteService(prisma, avisos), prisma, avisos };
}

const entrada = detectarReporte('registré mi entrada pero no se vio en la plataforma')!;

describe('SoporteService · reporte de falla', () => {
  it('sin rastro: contesta con lo que muestran los registros, guarda el caso y no avisa', async () => {
    const { svc, prisma, avisos } = armar();
    const r = await svc.reporte(MARIANA, 1, 'registré mi entrada pero no se vio en la plataforma', entrada, AHORA);
    expect(r.veredicto).toBe('sin-rastro');
    expect(r.texto).toContain('no hay ninguna entrada tuya');
    expect(avisos.createNotification).not.toHaveBeenCalled();
    const caso = prisma.soporteCaso.create.mock.calls[0][0].data;
    expect(caso).toMatchObject({ companyId: 1, userId: 5, tipo: 'falla', tema: 'asistencia', veredicto: 'sin-rastro', avisado: false });
    expect(caso.evidencia.dia).toBe('2026-12-16');
  });

  it('solo mira lo de esa persona, de su empresa y de ese día de México', async () => {
    const { svc, prisma } = armar();
    await svc.reporte(MARIANA, 1, 'x', entrada, AHORA);
    const a = prisma.attendance.findMany.mock.calls[0][0].where;
    expect(a).toMatchObject({ companyId: 1, userId: 5, type: 'entrada' });
    const b = prisma.auditLog.findMany.mock.calls.find((c: any) => c[0].where.userId === 5)[0].where;
    expect(b.createdAt.gte.toISOString()).toBe('2026-12-16T06:00:00.000Z');
    expect(b.createdAt.lte.getTime()).toBeGreaterThan(new Date('2026-12-17T05:59:00.000Z').getTime());
    expect(b.entityType).toEqual({ in: ['attendance', 'lunch-breaks'] });
  });

  it('la bitácora de peticiones se guarda sin empresa: se lee sin el filtro automático y se acota aquí a la persona y a su empresa', async () => {
    // Encontrado en la prueba contra la plataforma real: las filas POST_OK / POST_FAIL llevan `companyId` nulo, así que
    // el filtro automático por empresa las escondía y un rechazo del servidor salía como «no llegó ningún intento».
    const { svc, prisma } = armar();
    const contextos: unknown[] = [];
    // Como Prisma: la consulta corre cuando alguien la espera, no cuando se crea.
    prisma.auditLog.findMany = jest.fn().mockImplementation(() => ({
      then(resolver: (filas: unknown[]) => unknown, rechazo?: (e: unknown) => unknown) {
        contextos.push(getTenantStore());
        return Promise.resolve([]).then(resolver, rechazo);
      },
    }));
    await runWithTenantAsync({ companyId: 1, bypass: false }, () => svc.reporte(MARIANA, 1, 'x', entrada, AHORA));
    expect(contextos).toHaveLength(2);
    for (const c of contextos) expect(c).toMatchObject({ bypass: true });
    const consultas = prisma.auditLog.findMany.mock.calls.map((c: any) => c[0].where);
    const propias = consultas.find((w: any) => w.userId === MARIANA.id);
    expect(propias.OR).toEqual([{ companyId: 1 }, { companyId: null }]);
    const ajenas = consultas.find((w: any) => w.userId?.not === MARIANA.id);
    expect(ajenas.OR).toEqual([{ companyId: 1 }, { companyId: null }]);
    // Lo de los demás solo cuenta si son de esta empresa: una fila sin empresa no puede cruzar de una a otra.
    expect(ajenas.user).toEqual({ companyMemberships: { some: { companyId: 1 } } });
  });

  it('registrado: enseña la entrada con su hora de México y su revisión', async () => {
    const { svc, avisos } = armar({
      asistencias: [{ type: 'entrada', timestamp: new Date('2026-12-16T14:57:00.000Z'), origen: 'ANDROID', offline: false, validacion: 'PENDIENTE', motivoValidacion: 'Fuera del sitio asignado', cierreAutomatico: false, registradaPorId: null }],
    });
    const r = await svc.reporte(MARIANA, 1, 'x', entrada, AHORA);
    expect(r.veredicto).toBe('registrado');
    expect(r.texto).toContain('08:57');
    expect(r.texto).toContain('Entrada desde la app de Android');
    expect(r.texto).toContain('Fuera del sitio asignado');
    expect(avisos.createNotification).not.toHaveBeenCalled();
  });

  it('error del servidor: es falla real, avisa a desarrollo y nunca guarda el cuerpo de la petición', async () => {
    const { svc, prisma, avisos } = armar({
      bitacora: [
        {
          createdAt: new Date('2026-12-16T14:55:00.000Z'),
          action: 'POST_FAIL',
          changes: { path: '/api/attendance', method: 'POST', status: 'error', httpStatus: 500, error: 'Error interno', interno: 'TypeError en attendance.register', request: { photo: 'data:image/png;base64,AAAA', lat: 19.04 } },
        },
      ],
    });
    const r = await svc.reporte(MARIANA, 1, 'registré mi entrada pero no se vio', entrada, AHORA);
    expect(r.veredicto).toBe('falla-servidor');
    expect(r.avisado).toBe(true);
    const caso = prisma.soporteCaso.create.mock.calls[0][0].data;
    // «Avisado» se marca solo cuando el aviso de verdad salió.
    expect(prisma.soporteCaso.update.mock.calls[0][0]).toMatchObject({ where: { id: 41 }, data: { avisado: true } });
    expect(JSON.stringify(caso.evidencia)).not.toContain('base64');
    expect(JSON.stringify(caso.evidencia)).not.toContain('19.04');
    expect(caso.evidencia.intentos[0]).toMatchObject({ hora: '08:55', ruta: '/api/attendance', httpStatus: 500, ok: false });
    // Lo interno va al caso (para quien lo arregla), nunca a la respuesta que lee la persona.
    expect(caso.evidencia.intentos[0].interno).toBe('TypeError en attendance.register');
    expect(r.texto).not.toContain('TypeError');
    const aviso = avisos.createNotification.mock.calls[0][0];
    expect(aviso).toMatchObject({ userId: ADAM.id, type: 'SOPORTE_CASO', priority: 'high', companyId: 1, relatedEntityId: 41 });
    expect(aviso.relatedUrl).toBe('/erp/chat/asistente?caso=41');
    expect(aviso.message).toContain('Mariana Estrada Robles');
  });

  it('la sesión real no trae el nombre: el aviso lo toma de la base, no dice «alguien del equipo»', async () => {
    const { svc, prisma, avisos } = armar({
      bitacora: [{ createdAt: new Date('2026-12-16T14:55:00.000Z'), action: 'POST_FAIL', changes: { path: '/api/attendance', method: 'POST', status: 'error', httpStatus: 500, error: 'Error interno' } }],
    });
    prisma.user.findUnique = jest.fn().mockResolvedValue({ nombre: 'Mariana Estrada Robles' });
    await svc.reporte({ id: MARIANA.id, email: MARIANA.email, roleKey: MARIANA.roleKey }, 1, 'registré mi entrada pero no se vio', entrada, AHORA);
    expect(prisma.user.findUnique.mock.calls[0][0].where).toEqual({ id: MARIANA.id });
    expect(avisos.createNotification.mock.calls[0][0].message).toMatch(/^Mariana Estrada Robles: /);
  });

  it('rechazado por regla: explica con el mensaje del servidor y no avisa', async () => {
    const { svc, avisos } = armar({
      bitacora: [
        { createdAt: new Date('2026-12-16T14:55:00.000Z'), action: 'POST_FAIL', changes: { path: '/api/attendance', method: 'POST', status: 'error', httpStatus: 422, codigo: 'UBICACION_APAGADA', error: 'Enciende la ubicación del teléfono.' } },
      ],
    });
    const r = await svc.reporte(MARIANA, 1, 'x', entrada, AHORA);
    expect(r.veredicto).toBe('rechazado');
    expect(r.texto).toContain('«Enciende la ubicación del teléfono.»');
    expect(avisos.createNotification).not.toHaveBeenCalled();
  });

  it('evidencia: lo que no es de evidencias no cuenta como intento', async () => {
    const { svc } = armar({
      bitacora: [
        { createdAt: new Date('2026-12-16T14:55:00.000Z'), action: 'PATCH_FAIL', changes: { path: '/api/activities/351/estado', method: 'PATCH', status: 'error', httpStatus: 500 } },
      ],
    });
    const r = await svc.reporte(MARIANA, 1, 'x', detectarReporte('subí mis evidencias y no se guardaron')!, AHORA);
    expect(r.veredicto).toBe('sin-rastro');
  });

  it('otro tema: lo que el servidor sí aceptó se enseña como registro', async () => {
    const { svc } = armar({
      bitacora: [{ createdAt: new Date('2026-12-16T15:02:00.000Z'), action: 'POST_OK', changes: { path: '/api/viatics', method: 'POST', status: 'ok' } }],
    });
    const r = await svc.reporte(MARIANA, 1, 'x', detectarReporte('no me aparece mi solicitud de viáticos')!, AHORA);
    expect(r.veredicto).toBe('registrado');
    expect(r.texto).toContain('09:02');
  });

  it('la plataforma falló a varias personas: avisa aunque esa persona no tenga rastro', async () => {
    const fallo = (userId: number) => ({ userId, changes: { path: '/api/attendance', httpStatus: 503 } });
    const { svc, avisos } = armar({ bitacoraDeTodos: [fallo(7), fallo(7), fallo(8), { userId: 9, changes: { path: '/api/attendance', httpStatus: 422 } }] });
    const r = await svc.reporte(MARIANA, 1, 'x', entrada, AHORA);
    expect(r.veredicto).toBe('falla-servidor');
    expect(r.texto).toContain('2 personas');
    expect(avisos.createNotification).toHaveBeenCalledTimes(1);
  });

  it('el mismo reporte repetido en minutos actualiza el caso, no abre otro', async () => {
    const { svc, prisma } = armar({ casoReciente: { id: 30, veredicto: 'sin-rastro', avisado: false } });
    const r = await svc.reporte(MARIANA, 1, 'otra vez: mi entrada no se vio', entrada, AHORA);
    expect(prisma.soporteCaso.create).not.toHaveBeenCalled();
    expect(prisma.soporteCaso.update.mock.calls[0][0].where).toEqual({ id: 30 });
    expect(r.casoId).toBe(30);
  });

  it('si no hay cuenta de desarrollo, el caso queda en la bandeja y no truena', async () => {
    const { svc, prisma } = armar({ bitacora: [{ createdAt: new Date('2026-12-16T14:55:00.000Z'), action: 'POST_FAIL', changes: { path: '/api/attendance', method: 'POST', httpStatus: 500 } }] });
    prisma.user.findFirst.mockResolvedValue(null);
    const r = await svc.reporte(MARIANA, 1, 'x', entrada, AHORA);
    expect(r.veredicto).toBe('falla-servidor');
    expect(r.avisado).toBe(false);
  });
});

describe('SoporteService · seguimiento', () => {
  it('con un reporte sin rastro de hace minutos, anota lo que agrega y avisa', async () => {
    const { svc, prisma, avisos } = armar({ casoReciente: { id: 30, tema: 'asistencia', veredicto: 'sin-rastro', resumen: 'Sin registro ni intento en el servidor.', detalle: null } });
    const r = await svc.seguimiento(MARIANA, 1, 'sí la registré, a las 8:50 desde mi Samsung', AHORA);
    expect(r?.texto).toContain('Anotado');
    expect(r?.texto).toContain('8:50');
    const cambio = prisma.soporteCaso.update.mock.calls[0][0];
    expect(cambio.where).toEqual({ id: 30 });
    expect(cambio.data).toMatchObject({ insistio: true, avisado: true, detalle: 'sí la registré, a las 8:50 desde mi Samsung' });
    expect(avisos.createNotification).toHaveBeenCalledTimes(1);
    const busqueda = prisma.soporteCaso.findFirst.mock.calls[0][0].where;
    expect(busqueda).toMatchObject({ companyId: 1, userId: 5, tipo: 'falla' });
  });

  it('si el servidor sí lo recibió y lo rechazó, no dice que «sigue sin mostrar ese intento»: pide revisar la regla', async () => {
    const { svc } = armar({ casoReciente: { id: 31, tema: 'asistencia', veredicto: 'rechazado', resumen: 'El servidor lo rechazó por regla a las 08:55.', detalle: null } });
    const r = await svc.seguimiento(MARIANA, 1, 'insisto, sí tomé la foto desde mi Samsung', AHORA);
    expect(r?.texto).toContain('Anotado');
    expect(r?.texto).not.toContain('siguen sin mostrar');
    expect(r?.texto).toContain('revise si la regla se aplicó bien');
  });

  it('sin reporte reciente no es seguimiento', async () => {
    const { svc } = armar();
    expect(await svc.seguimiento(MARIANA, 1, 'a las 8:50', AHORA)).toBeNull();
  });

  it('un mensaje cualquiera ni siquiera consulta la base', async () => {
    const { svc, prisma } = armar({ casoReciente: { id: 30 } });
    expect(await svc.seguimiento(MARIANA, 1, 'mis pendientes de hoy', AHORA)).toBeNull();
    expect(prisma.soporteCaso.findFirst).not.toHaveBeenCalled();
  });
});

describe('SoporteService · sugerencias', () => {
  it('quitar un control: no se pasa, explica por qué y queda registrado sin avisar', async () => {
    const { svc, prisma, avisos } = armar();
    const control = CONTROLES_PROTEGIDOS.find((c) => c.id === 'geolocalizacion')!;
    const r = await svc.sugerencia(MARIANA, 1, 'quita la geolocalización', control);
    expect(r.veredicto).toBe('quita-control');
    expect(r.texto).toContain(control.porque);
    expect(r.texto).toContain('no la paso como mejora');
    expect(prisma.soporteCaso.create.mock.calls[0][0].data).toMatchObject({ tipo: 'sugerencia', veredicto: 'quita-control', estado: 'descartado' });
    expect(avisos.createNotification).not.toHaveBeenCalled();
  });

  it('una mejora queda en la bandeja para quien administra la plataforma', async () => {
    const { svc, prisma } = armar();
    const r = await svc.sugerencia(MARIANA, 1, 'sugiero ver la ruta en camión entre sitios', null);
    expect(r.veredicto).toBe('mejora');
    expect(r.texto).toContain('quedó anotada');
    expect(prisma.soporteCaso.create.mock.calls[0][0].data).toMatchObject({ tipo: 'sugerencia', veredicto: 'mejora', estado: 'nuevo', texto: 'sugiero ver la ruta en camión entre sitios' });
  });
});

describe('SoporteService · bandeja', () => {
  it('solo dirección y desarrollo la ven', async () => {
    const { svc } = armar();
    expect(svc.puedeVerBandeja(MARIANA)).toBe(false);
    expect(svc.puedeVerBandeja(ADAM)).toBe(true);
    await expect(svc.bandeja(MARIANA, 1, {})).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.marcar(MARIANA, 1, 30, { estado: 'atendido' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cada caso llega con el texto listo para copiar', async () => {
    const { svc, prisma } = armar({
      casos: [
        {
          id: 41, tipo: 'falla', tema: 'asistencia', veredicto: 'falla-servidor', texto: 'registré mi entrada pero no se vio', respuesta: 'Tienes razón…',
          resumen: 'El servidor falló (500).', evidencia: null, detalle: null, insistio: false, avisado: true, estado: 'nuevo', nota: null,
          createdAt: new Date('2026-12-16T15:10:00.000Z'), atendidoAt: null, user: { id: 5, nombre: 'Mariana Estrada Robles', puesto: 'Técnico' },
        },
      ],
    });
    const r = await svc.bandeja(ADAM, 1, { estado: 'nuevo' });
    expect(prisma.soporteCaso.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 1, estado: 'nuevo' });
    expect(r.casos[0].paraClaude).toContain('Caso de soporte #41 de NEXARA');
    expect(r.casos[0].paraClaude).toContain('16-12-2026 09:10');
    expect(r.nuevos).toBe(3);
  });

  it('marcar un caso pide un estado válido y deja quién lo atendió', async () => {
    const { svc, prisma } = armar({ casoReciente: { id: 30 } });
    await expect(svc.marcar(ADAM, 1, 30, { estado: 'borrado' })).rejects.toThrow('Estado no válido');
    await svc.marcar(ADAM, 1, 30, { estado: 'atendido', nota: 'Corregido en a1b2c3' });
    expect(prisma.soporteCaso.findFirst.mock.calls[0][0].where).toEqual({ id: 30, companyId: 1 });
    expect(prisma.soporteCaso.update.mock.calls[0][0].data).toMatchObject({ estado: 'atendido', nota: 'Corregido en a1b2c3', atendidoPorId: ADAM.id });
  });
});
