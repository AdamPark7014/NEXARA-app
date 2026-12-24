import { ConflictException } from '@nestjs/common';
import { IncidenciasTableroService } from './incidencias-tablero.service.js';

const GENTE: Record<number, any> = {
  1: { id: 1, nombre: 'Dirección Prueba', email: 'd@x.mx', roleKey: 'ceo' },
  5: { id: 5, nombre: 'Persona Prueba', email: 'p@x.mx', roleKey: 'ing_campo' },
  8: { id: 8, nombre: 'Jefa Prueba', email: 'j@x.mx', roleKey: 'coord_operaciones' },
  9: { id: 9, nombre: 'Ajeno Prueba', email: 'a@x.mx', roleKey: 'ing_campo' },
  24: { id: 24, nombre: 'RH Prueba', email: 'rh@x.mx', roleKey: 'rh' },
};
const base = {
  id: 70, companyId: 2, userId: 5, fecha: new Date('2026-12-23'), tipo: 'OTRO', concepto: 'Sin checada de entrada', cantidad: 1, monto: null, estado: 'REGISTRADA', semanaNomina: '2026-12-21',
  nominaDescuentoId: null, creadoPorId: null, creadoPor: null, origen: 'ASISTENCIA', asunto: 'SIN_CHECADA', clave: 'SIN_CHECADA:5:2026-12-23', referenciaId: null, decision: null, decisionNota: null,
  decididaPorId: null, decididaAt: null, medidaId: null, montoPropuesto: null, causaDescuento: null, direccion: null, direccionPorId: null, direccionAt: null, versionPedidaAt: null, version: null, versionAt: null,
  justificanteUrl: null, updatedAt: new Date('2026-12-24'),
  user: { id: 5, nombre: 'Persona Prueba', avatarUrl: null, puesto: 'Técnico', isActive: true, manager: { id: 8, nombre: 'Jefa Prueba' } },
};

function crear(cambios: object = {}, o: { cargo?: any; sueldo?: number | null; medida?: any; descuento?: any; cerradas?: string[] } = {}) {
  let fila: any = { ...base, ...cambios };
  const guarda = (data: any) => { fila = { ...fila, ...data }; };
  const prisma: any = {
    user: {
      findFirst: jest.fn((a: any) => Promise.resolve(GENTE[a.where.id] ?? null)),
      findMany: jest.fn((a: any) => Promise.resolve((a.where.id?.in ?? []).map((id: number) => GENTE[id]))),
    },
    incidenciaPersonal: {
      findFirst: jest.fn((a: any) => Promise.resolve(a.where.id === fila.id ? { ...fila } : null)),
      findMany: jest.fn(() => Promise.resolve([{ ...fila }])),
      count: jest.fn().mockResolvedValue(1),
      update: jest.fn((a: any) => { guarda(a.data); return Promise.resolve(fila); }),
      updateMany: jest.fn((a: any) => {
        if (a.where.estado && a.where.estado !== fila.estado) return Promise.resolve({ count: 0 });
        guarda(a.data);
        return Promise.resolve({ count: 1 });
      }),
    },
    cargoPorPerdida: { findMany: jest.fn().mockResolvedValue(o.cargo ? [{ incidenciaId: 70, ...o.cargo }] : []) },
    medidaDisciplinaria: { findFirst: jest.fn().mockResolvedValue(o.medida ?? null) },
    userProfile: { findUnique: jest.fn().mockResolvedValue({ sueldoSemanal: o.sueldo === undefined ? 3500 : o.sueldo }) },
    attendanceJustification: { findFirst: jest.fn().mockResolvedValue({ id: 33 }) },
    nominaSemana: {
      upsert: jest.fn((a: any) => Promise.resolve({ id: a.create.inicio.toISOString().slice(0, 10), fin: new Date() })),
      updateMany: jest.fn((a: any) => Promise.resolve({ count: (o.cerradas ?? []).includes(a.where.id) ? 0 : 1 })),
    },
    nominaDescuento: { findFirst: jest.fn().mockResolvedValue(o.descuento ?? null), create: jest.fn().mockResolvedValue({ id: 900 }), deleteMany: jest.fn() },
  };
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const pizarra: any = { resolveScope: jest.fn((v: any) => Promise.resolve({ scoped: v.id === 8 ? [GENTE[8], GENTE[5]] : [GENTE[v.id]] })) };
  const medidas: any = { crear: jest.fn().mockResolvedValue({ id: 44 }), actualizarEstado: jest.fn() };
  const justificaciones: any = { justify: jest.fn().mockResolvedValue({}), remove: jest.fn() };
  const aprobaciones: any = { idsRh: jest.fn().mockResolvedValue([24]), idsDireccion: jest.fn().mockResolvedValue([1]), supervisorGeneral: jest.fn().mockResolvedValue(null) };
  const avisos: any = { createNotification: jest.fn().mockResolvedValue({}) };
  const jerarquia: any = { pedirDecisionADireccion: jest.fn().mockResolvedValue(undefined), decisionTomada: jest.fn().mockResolvedValue(undefined) };
  const servicio = new IncidenciasTableroService(prisma, { de: jest.fn().mockResolvedValue([]) } as any, pizarra, medidas, justificaciones, aprobaciones, avisos, jerarquia);
  return { servicio, prisma, medidas, justificaciones, avisos, jerarquia, fila: () => fila };
}

describe('quién ve qué', () => {
  it('RH decide pero no autoriza; dirección hace las dos', async () => {
    const { servicio } = crear();
    expect((await servicio.detalle({ id: 24 }, 2, 70)).puede).toMatchObject({ decidir: true, pedirVersion: true, autorizar: false, escribirVersion: false });
    const d = crear({ decision: 'DESCUENTO', direccion: 'PENDIENTE', causaDescuento: 'DIA_NO_TRABAJADO', decididaPorId: 24 });
    expect((await d.servicio.detalle({ id: 1 }, 2, 70)).puede).toMatchObject({ decidir: false, autorizar: true, reabrir: true });
  });

  it('la persona ve la suya y puede escribir; su jefa la consulta sin montos ni botones; nadie más', async () => {
    const { servicio } = crear({ monto: 500 });
    const mia = await servicio.detalle({ id: 5 }, 2, 70);
    expect(mia.puede).toEqual({ decidir: false, pedirVersion: false, autorizar: false, reabrir: false, cargoPorPerdida: false, editar: false, escribirVersion: true });
    expect(mia.monto).toBe(500);
    const jefa = await servicio.detalle({ id: 8 }, 2, 70);
    expect(Object.values(jefa.puede).some(Boolean)).toBe(false);
    expect(jefa.monto).toBeNull();
    await expect(servicio.detalle({ id: 9 }, 2, 70)).rejects.toThrow('No encontré');
    // Un préstamo es entre la persona, RH y dirección: su jefa no lo ve ni en la lista ni abriéndolo.
    const prestamo = crear({ tipo: 'PRESTAMO', origen: 'RH', asunto: 'OTRO', monto: 500, decision: 'SOLO_REGISTRO' });
    await expect(prestamo.servicio.detalle({ id: 8 }, 2, 70)).rejects.toThrow('No encontré');
    expect((await prestamo.servicio.detalle({ id: 5 }, 2, 70)).monto).toBe(500);
    await prestamo.servicio.mias({ id: 8 }, 2, '2026-12');
    expect(prestamo.prisma.incidenciaPersonal.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tipo: { notIn: ['PRESTAMO'] } }) }));
    await expect(servicio.tablero({ id: 8 }, 2)).rejects.toThrow('Recursos Humanos');
    await expect(servicio.detalle({ id: 5, isClient: true }, 2, 70)).rejects.toThrow('personal interno');
  });

  it('dice quiénes la ven, sin repetir y con «tú»', async () => {
    const { servicio } = crear();
    expect((await servicio.detalle({ id: 24 }, 2, 70)).laVen).toEqual(['Persona Prueba', 'Jefa Prueba', 'tú', 'Dirección']);
    expect((await servicio.detalle({ id: 1 }, 2, 70)).laVen).toEqual(['Persona Prueba', 'Jefa Prueba', 'RH Prueba', 'tú']);
  });

  it('nadie decide la suya', async () => {
    const { servicio } = crear({ userId: 24, user: { ...base.user, id: 24 } });
    await expect(servicio.decidir({ id: 24 }, 2, 70, { medida: 'SIN_EFECTO', nota: 'porque sí' })).rejects.toThrow('otra persona');
  });
});

describe('decidir', () => {
  it('sin efecto pide el motivo y avisa a quien ya se le había preguntado', async () => {
    const { servicio, fila, avisos } = crear({ versionPedidaAt: new Date() });
    await expect(servicio.decidir({ id: 24 }, 2, 70, { medida: 'SIN_EFECTO' })).rejects.toThrow('Cuenta por qué');
    await servicio.decidir({ id: 24 }, 2, 70, { medida: 'SIN_EFECTO', nota: 'Falló el lector' });
    expect(fila()).toMatchObject({ estado: 'CANCELADA', decision: 'SIN_EFECTO', decididaPorId: 24 });
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({ userId: 5, type: 'INCIDENCIA_RESUELTA', relatedUrl: '/erp/mis-incidencias?id=70' });
  });

  it('la llamada de atención crea la hoja; si no se puede crear, todo queda como estaba', async () => {
    const bien = crear({ version: 'Se me hizo tarde' });
    await bien.servicio.decidir({ id: 24 }, 2, 70, { medida: 'LLAMADA_ATENCION' });
    expect(bien.medidas.crear.mock.calls[0][2]).toMatchObject({ userId: 5, tipo: 'AMONESTACION_ESCRITA', descargo: 'Se me hizo tarde', hechos: 'Sin checada de entrada (23/12/2026).' });
    expect(bien.fila()).toMatchObject({ decision: 'LLAMADA_ATENCION', medidaId: 44 });
    const mal = crear();
    mal.medidas.crear.mockRejectedValue(new Error('no'));
    await expect(mal.servicio.decidir({ id: 24 }, 2, 70, { medida: 'LLAMADA_ATENCION' })).rejects.toThrow('no');
    expect(mal.fila()).toMatchObject({ decision: null, decididaPorId: null, medidaId: null });
  });

  it('justificar usa la regla de Asistencia, aunque ya estuviera justificada', async () => {
    const { servicio, justificaciones, fila } = crear();
    justificaciones.justify.mockRejectedValue(new ConflictException('Ese día ya está justificado'));
    await servicio.decidir({ id: 24 }, 2, 70, { medida: 'JUSTIFICADA', nota: 'Trajo su receta del IMSS' });
    expect(justificaciones.justify.mock.calls[0][1]).toEqual({ userId: 5, fecha: '2026-12-23', motivo: 'Trajo su receta del IMSS' });
    expect(fila()).toMatchObject({ decision: 'JUSTIFICADA', tipo: 'FALTA_JUSTIFICADA' });
  });

  it('RH propone el descuento y espera a dirección, sin tocar la nómina', async () => {
    const { servicio, fila, jerarquia, prisma } = crear();
    await servicio.decidir({ id: 24 }, 2, 70, { medida: 'DESCUENTO', causa: 'DIA_NO_TRABAJADO' });
    expect(fila()).toMatchObject({ decision: 'DESCUENTO', direccion: 'PENDIENTE', estado: 'REGISTRADA', monto: null });
    expect(jerarquia.pedirDecisionADireccion).toHaveBeenCalledTimes(1);
    expect(prisma.nominaDescuento.create).not.toHaveBeenCalled();
  });

  it('un retardo no se descuenta ni por dirección', async () => {
    const { servicio, fila } = crear({ asunto: 'RETARDO', tipo: 'RETARDO' });
    await expect(servicio.decidir({ id: 1 }, 2, 70, { medida: 'DESCUENTO', causa: 'ADEUDO', monto: 100, nota: 'por llegar tarde' })).rejects.toThrow('art. 107');
    expect(fila().decision).toBeNull();
  });

  it('lo que ya se decidió no se decide dos veces, salvo lo leve que dejó el sistema', async () => {
    const ya = crear({ decision: 'SOLO_REGISTRO', decididaPorId: 24 });
    await expect(ya.servicio.decidir({ id: 1 }, 2, 70, { medida: 'LLAMADA_ATENCION' })).rejects.toThrow('ya se decidió');
    const leve = crear({ asunto: 'RETARDO', tipo: 'RETARDO', decision: 'SOLO_REGISTRO' });
    await leve.servicio.decidir({ id: 24 }, 2, 70, { medida: 'LLAMADA_ATENCION' });
    expect(leve.fila()).toMatchObject({ decision: 'LLAMADA_ATENCION' });
  });

  it('con un cargo por pérdida en curso no se decide aquí', async () => {
    const { servicio } = crear({ asunto: 'HERRAMIENTA_TARDE' }, { cargo: { id: 3, estado: 'BORRADOR' } });
    await expect(servicio.decidir({ id: 24 }, 2, 70, { medida: 'SOLO_REGISTRO' })).rejects.toThrow('cargo por pérdida');
  });
});

describe('dirección', () => {
  const pendiente = { decision: 'DESCUENTO', direccion: 'PENDIENTE', causaDescuento: 'DIA_NO_TRABAJADO', decididaPorId: 24 };

  it('al autorizar una falta entra a la nómina de su semana como sugerencia aceptada, un día de sueldo', async () => {
    const { servicio, prisma, fila, avisos } = crear(pendiente);
    await servicio.decideDireccion({ id: 1 }, 2, 70, { accion: 'autorizar' });
    expect(prisma.nominaDescuento.create.mock.calls[0][0].data).toMatchObject({ semanaId: '2026-12-21', monto: 500, sugerido: true, concepto: expect.stringContaining('Falta injustificada') });
    expect(fila()).toMatchObject({ estado: 'APLICADA', direccion: 'AUTORIZADO', monto: 500, nominaDescuentoId: 900, tipo: 'FALTA_INJUSTIFICADA' });
    expect(avisos.createNotification.mock.calls.map((c: any) => c[0].userId)).toEqual([5, 24]);
  });

  it('si nómina ya había aceptado esa falta, la liga en vez de cobrarla dos veces', async () => {
    const { servicio, prisma, fila } = crear(pendiente, { descuento: { id: 77 } });
    await servicio.decideDireccion({ id: 1 }, 2, 70, { accion: 'autorizar' });
    expect(prisma.nominaDescuento.create).not.toHaveBeenCalled();
    expect(fila().nominaDescuentoId).toBe(77);
  });

  it('sin sueldo capturado o con más de lo que permite la ley, explica y no descuenta', async () => {
    const sin = crear(pendiente, { sueldo: null });
    await expect(sin.servicio.decideDireccion({ id: 1 }, 2, 70, { accion: 'autorizar' })).rejects.toThrow('sueldo semanal');
    const mucho = crear({ ...pendiente, asunto: null, causaDescuento: 'ADEUDO', montoPropuesto: 5000 });
    await expect(mucho.servicio.decideDireccion({ id: 1 }, 2, 70, { accion: 'autorizar' })).rejects.toThrow('art. 110');
    expect(mucho.prisma.nominaDescuento.create).not.toHaveBeenCalled();
  });

  it('si dirección propone y no se puede, no queda a medias', async () => {
    const { servicio, fila } = crear({}, { sueldo: null });
    await expect(servicio.decidir({ id: 1 }, 2, 70, { medida: 'DESCUENTO', causa: 'DIA_NO_TRABAJADO' })).rejects.toThrow('sueldo semanal');
    expect(fila()).toMatchObject({ decision: null, direccion: null, causaDescuento: null, estado: 'REGISTRADA' });
  });

  it('no autorizar la regresa a RH con el motivo', async () => {
    const { servicio, fila, avisos } = crear(pendiente);
    await expect(servicio.decideDireccion({ id: 1 }, 2, 70, { accion: 'rechazar' })).rejects.toThrow('Escribe por qué');
    const d = await servicio.decideDireccion({ id: 1 }, 2, 70, { accion: 'rechazar', motivo: 'Avisó a tiempo' });
    expect(fila()).toMatchObject({ decision: null, direccion: null });
    expect(d.notaAnterior).toContain('Avisó a tiempo');
    expect(d.situacion.clave).toBe('POR_DECIDIR');
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({ userId: 24 });
  });

  it('RH no autoriza', async () => {
    const { servicio } = crear(pendiente);
    await expect(servicio.decideDireccion({ id: 24 }, 2, 70, { accion: 'autorizar' })).rejects.toThrow('solo lo autoriza Dirección');
  });
});

describe('abrir de nuevo', () => {
  it('anula la hoja en borrador, pero no la que ya se notificó', async () => {
    const f = { decision: 'LLAMADA_ATENCION', decididaPorId: 24, medidaId: 44 };
    const bien = crear(f, { medida: { id: 44, estado: 'BORRADOR' } });
    await bien.servicio.reabrir({ id: 24 }, 2, 70);
    expect(bien.medidas.actualizarEstado).toHaveBeenCalledWith(expect.anything(), 2, 44, 'ANULADA');
    expect(bien.fila()).toMatchObject({ decision: null, medidaId: null });
    const no = crear(f, { medida: { id: 44, estado: 'NOTIFICADA' } });
    await expect(no.servicio.reabrir({ id: 24 }, 2, 70)).rejects.toThrow('ya se le notificó'.replace('ya', 'Ya'));
  });

  it('quita el descuento de una semana abierta; de una cerrada, no', async () => {
    const f = { estado: 'APLICADA', decision: 'DESCUENTO', direccion: 'AUTORIZADO', causaDescuento: 'DIA_NO_TRABAJADO', decididaPorId: 24, nominaDescuentoId: 900, monto: 500, tipo: 'FALTA_INJUSTIFICADA' };
    const bien = crear(f, { descuento: { id: 900, semana: { estado: 'BORRADOR' } } });
    await expect(bien.servicio.reabrir({ id: 24 }, 2, 70)).rejects.toThrow('solo Dirección');
    await bien.servicio.reabrir({ id: 1 }, 2, 70);
    expect(bien.prisma.nominaDescuento.deleteMany).toHaveBeenCalled();
    expect(bien.fila()).toMatchObject({ estado: 'REGISTRADA', monto: null, nominaDescuentoId: null, tipo: 'OTRO' });
    const cerrada = crear(f, { descuento: { id: 900, semana: { estado: 'CERRADA' } } });
    await expect(cerrada.servicio.reabrir({ id: 1 }, 2, 70)).rejects.toThrow('ya se cerró');
  });

  it('quitar una justificación también la quita de Asistencia', async () => {
    const { servicio, justificaciones } = crear({ decision: 'JUSTIFICADA', tipo: 'FALTA_JUSTIFICADA', decididaPorId: 24 });
    await servicio.reabrir({ id: 24 }, 2, 70);
    expect(justificaciones.remove).toHaveBeenCalledWith(expect.objectContaining({ id: 24 }), 33, 2);
  });
});

describe('su versión', () => {
  it('se le pide una vez y, cuando contesta, le llega a RH', async () => {
    const { servicio, avisos, fila } = crear();
    await servicio.pedirVersion({ id: 24 }, 2, 70);
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({ userId: 5, type: 'INCIDENCIA_VERSION_PEDIDA' });
    await servicio.escribirVersion({ id: 5 }, 2, 70, { texto: 'El lector no tomó mi huella' });
    expect(fila().version).toBe('El lector no tomó mi huella');
    expect(avisos.createNotification.mock.calls[1][0]).toMatchObject({ userId: 24, type: 'INCIDENCIA_VERSION_RECIBIDA' });
    await expect(servicio.pedirVersion({ id: 24 }, 2, 70)).rejects.toThrow('Ya escribió');
  });

  it('nadie escribe por otro ni después de decidida', async () => {
    const { servicio } = crear();
    await expect(servicio.escribirVersion({ id: 8 }, 2, 70, { texto: 'yo digo que sí vino' })).rejects.toThrow('No encontré');
    const ya = crear({ decision: 'LLAMADA_ATENCION', decididaPorId: 24 });
    await expect(ya.servicio.escribirVersion({ id: 5 }, 2, 70, { texto: 'llegué a tiempo' })).rejects.toThrow('ya se decidió');
  });

  it('que un aviso no salga no deshace lo decidido', async () => {
    const { servicio, avisos, fila } = crear();
    avisos.createNotification.mockRejectedValue(new Error('sin red'));
    await servicio.decidir({ id: 24 }, 2, 70, { medida: 'LLAMADA_ATENCION' });
    expect(fila().decision).toBe('LLAMADA_ATENCION');
  });
});
