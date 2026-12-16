import { TrasladosEquipoService } from './traslados-equipo.service.js';

/** Hora de México (UTC−6). */
const M = (hhmm: string, dia = '16') => new Date(`2026-12-${dia}T${hhmm}:00-06:00`);
const AHORA = M('10:30');

const ivan = { id: 20, nombre: 'Iván Camargo', email: 'ivan@nexara.com.mx', roleKey: 'ing_campo', avatarUrl: '/f/ivan.jpg', puesto: null, managerId: 10 };
const israel = { id: 21, nombre: 'Israel Ramos', email: 'israel@nexara.com.mx', roleKey: 'ing_campo', avatarUrl: null, puesto: null, managerId: 10 };
const carolina = { id: 22, nombre: 'Carolina Juárez', email: 'carolina@nexara.com.mx', roleKey: 'ing_campo', avatarUrl: null, puesto: null, managerId: 10 };

const actividad = (id: number, titulo: string, over: Record<string, unknown> = {}) => ({
  id,
  titulo,
  destino: { nombre: `Sitio ${id}`, lat: 19, lng: -98 },
  project: { title: `Proyecto ${id}` },
  client: null,
  ...over,
});

const tramo = (over: Record<string, unknown>) => ({
  id: 1,
  activityId: 100,
  userId: 20,
  companyId: 2,
  tipo: 'IDA',
  modo: 'TRANSPORTE',
  startedAt: M('10:10'),
  endedAt: null,
  finMotivo: null,
  estimadoMin: 32,
  estimadoFuente: 'google',
  rutaKm: '7.4',
  rutaPasos: [{ tipo: 'CAMINAR', minutos: 4, metros: 280, texto: 'Camina a la parada' }],
  rutaPolilinea: 'abc',
  pasaje: '8.50',
  pasajeFuente: 'google',
  pasajeAbordajes: 1,
  desvioSeguidos: 0,
  desvioAvisos: 0,
  desvioMaxM: null,
  viaticoId: null,
  activity: actividad(100, 'Traslado a Clínica Santa Fe'),
  ...over,
});

function build(over: { tramosHoy?: any[]; tramosMes?: any[]; porSalir?: any[]; scoped?: any[] } = {}) {
  const prisma: any = {
    activityTrayecto: {
      findMany: jest
        .fn()
        .mockResolvedValueOnce(over.tramosHoy ?? [])
        .mockResolvedValueOnce(over.tramosMes ?? []),
    },
    activity: { findMany: jest.fn().mockResolvedValue(over.porSalir ?? []) },
  };
  const teamBoard: any = {
    resolveScope: jest.fn().mockResolvedValue({ companyWide: false, scoped: over.scoped ?? [ivan, israel, carolina], now: AHORA }),
    resolveRange: jest.fn().mockReturnValue({ desde: M('00:00'), hasta: M('23:59') }),
  };
  const parametros: any = {
    numero: jest.fn(async (clave: string) => (clave === 'traslados.desvio_metros' ? 300 : clave === 'traslados.pasaje_tarifa' ? 8.5 : 1)),
  };
  return { service: new TrasladosEquipoService(prisma, teamBoard, parametros), prisma, teamBoard };
}

const viewer = { id: 10, roleKey: 'coord_operaciones', email: 'jefe@nexara.com.mx', isSuperAdmin: false };

describe('TrasladosEquipoService.hoy', () => {
  it('arma cada traslado con su persona, proyecto, ruta, llegada estimada y pasaje', async () => {
    const { service } = build({ tramosHoy: [tramo({})] });
    const r = await service.hoy(viewer, 2, AHORA);
    expect(r.fecha).toBe('2026-12-16');
    expect(r.traslados).toHaveLength(1);
    const t = r.traslados[0];
    expect(t).toMatchObject({
      activityId: 100,
      trayectoId: 1,
      persona: { id: 20, nombre: 'Iván Camargo', avatarUrl: '/f/ivan.jpg' },
      titulo: 'Traslado a Clínica Santa Fe',
      destino: 'Sitio 100',
      proyecto: 'Proyecto 100',
      modo: 'TRANSPORTE',
      estado: 'en_ruta',
      minutos: 20,
      estimadoMin: 32,
      pasaje: 8.5,
      km: 7.4,
    });
    expect(t.llegadaEstimadaAt).toBe(M('10:42').toISOString());
    expect(t.pasos).toHaveLength(1);
    expect(r.reglas).toEqual({ desvioMetros: 300, tarifa: 8.5 });
  });

  it('solo lee tramos de su gente, de su empresa y de hoy', async () => {
    const { service, prisma } = build();
    await service.hoy(viewer, 2, AHORA);
    const where = prisma.activityTrayecto.findMany.mock.calls[0][0].where;
    expect(where.userId).toEqual({ in: [20, 21, 22] });
    expect(where.companyId).toBe(2);
    expect(where.startedAt).toEqual({ gte: M('00:00'), lte: M('23:59') });
  });

  it('una ida y su regreso son un solo renglón: manda el último tramo y los pasajes se suman', async () => {
    const { service } = build({
      tramosHoy: [
        tramo({ id: 1, endedAt: M('10:40'), finMotivo: 'LLEGADA' }),
        tramo({ id: 2, tipo: 'REGRESO', startedAt: M('13:00'), pasaje: '8.50' }),
      ],
    });
    const r = await service.hoy(viewer, 2, M('13:10'));
    expect(r.traslados).toHaveLength(1);
    expect(r.traslados[0]).toMatchObject({ trayectoId: 2, tipo: 'REGRESO', estado: 'en_ruta', pasaje: 17 });
    expect(r.resumen.pasajesHoy).toBe(17);
  });

  it('marca fuera de ruta y lo pone primero', async () => {
    const { service } = build({
      tramosHoy: [
        tramo({ id: 1 }),
        tramo({ id: 2, activityId: 101, userId: 21, desvioAvisos: 1, desvioSeguidos: 4, desvioMaxM: 420, activity: actividad(101, 'Traslado a Agencia') }),
      ],
    });
    const r = await service.hoy(viewer, 2, AHORA);
    expect(r.traslados.map((t) => [t.persona.nombre, t.estado, t.desvioMaxM])).toEqual([
      ['Israel Ramos', 'fuera_de_ruta', 420],
      ['Iván Camargo', 'en_ruta', null],
    ]);
    expect(r.resumen.fueraDeRuta).toBe(1);
  });

  it('los traslados de hoy que aún no salen aparecen «por salir», solo si su título es de traslado', async () => {
    const { service, prisma } = build({
      tramosHoy: [tramo({})],
      porSalir: [
        { ...actividad(100, 'Traslado a Clínica Santa Fe'), responsableId: 20, fechaInicio: M('10:00') },
        { ...actividad(102, 'Traslado Tlaxcala'), responsableId: 22, fechaInicio: M('12:30') },
        { ...actividad(103, 'Revisión de trasladores de cable'), responsableId: 22, fechaInicio: M('12:30') },
      ],
    });
    const r = await service.hoy(viewer, 2, AHORA);
    const porSalir = r.traslados.filter((t) => t.estado === 'por_salir');
    expect(porSalir.map((t) => [t.activityId, t.persona.nombre, t.salioAt])).toEqual([[102, 'Carolina Juárez', null]]);
    const where = prisma.activity.findMany.mock.calls[0][0].where;
    expect(where.companyId).toBe(2);
    expect(where.responsableId).toEqual({ in: [20, 21, 22] });
    expect(where.deletedAt).toBeNull();
  });

  it('el porcentaje del mes cuenta solo idas que sí llegaron y tenían estimado', async () => {
    const { service } = build({
      tramosMes: [
        // 30 min contra 32: a tiempo.
        tramo({ id: 5, startedAt: M('09:00', '03'), endedAt: M('09:30', '03'), finMotivo: 'LLEGADA' }),
        // 60 min contra 32 (más del 25 % de tolerancia): tarde.
        tramo({ id: 6, startedAt: M('09:00', '04'), endedAt: M('10:00', '04'), finMotivo: 'INICIO' }),
        // Se cerró con la salida de jornada: no prueba que llegó, no cuenta.
        tramo({ id: 7, startedAt: M('09:00', '05'), endedAt: M('19:00', '05'), finMotivo: 'SALIDA' }),
      ],
    });
    const r = await service.hoy(viewer, 2, AHORA);
    expect(r.resumen.llegadasATiempoMes).toBe(50);
  });

  it('sin gente a su cargo no consulta nada y regresa vacío', async () => {
    const { service, prisma } = build({ scoped: [] });
    const r = await service.hoy(viewer, 2, AHORA);
    expect(r.traslados).toEqual([]);
    expect(prisma.activityTrayecto.findMany).not.toHaveBeenCalled();
  });

  it('deja fuera a quien no lleva actividades (RH, dirección)', async () => {
    const tere = { id: 30, nombre: 'Tere García', email: 'tere.garcia@nexara.com.mx', roleKey: 'rh', avatarUrl: null, puesto: null, managerId: 10 };
    const { service, prisma } = build({ scoped: [ivan, tere] });
    await service.hoy(viewer, 2, AHORA);
    expect(prisma.activityTrayecto.findMany.mock.calls[0][0].where.userId).toEqual({ in: [20] });
  });
});
