import { DOMAIN_EVENTS } from '../../domain-events/domain-event.types';
import { generaPasaje, trayectoDto } from './trayectos';
import { TrayectosService } from './trayectos.service';

const T0 = new Date('2026-12-16T16:00:00Z');
const despues = (min: number) => new Date(T0.getTime() + min * 60_000);
// Línea este-oeste sobre la 19.04 (ver `ruta-plan.spec.ts`).
const POLILINEA = (() => {
  // Codificada a mano con el mismo algoritmo: (19.04,-98.22) → (19.04,-98.20).
  const cod = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  return cod(1904000) + cod(-9822000) + cod(0) + cod(2000);
})();

const PLAN = {
  minutos: 35,
  km: 8.4,
  fuente: 'google',
  modo: 'TRANSPORTE',
  pasos: [
    { tipo: 'CAMINAR', minutos: 5, metros: 350, texto: 'Camina 5 min (350 m)' },
    { tipo: 'CAMION', minutos: 25, metros: 7800, texto: 'Toma L2 en Paseo Bravo y baja en CAPU (9 paradas, 25 min)', linea: 'L2' },
    { tipo: 'CAMION', minutos: 5, metros: 900, texto: 'Toma 72A en CAPU y baja en Estadio (2 paradas, 5 min)', linea: '72A' },
  ],
  polilinea: POLILINEA,
  abordajes: 2,
  tarifaGoogle: null,
};

const ACT = {
  id: 9,
  companyId: 1,
  estatus: 'En Proceso',
  responsableId: 3,
  creadoPorId: 8,
  destino: { lat: 19.0712, lng: -98.2309, nombre: 'Bodega norte' },
  trasladoModo: 'TRANSPORTE',
  assignees: [{ userId: 3 }],
};

const TRAMO = {
  id: 77,
  activityId: 9,
  userId: 3,
  companyId: 1,
  tipo: 'IDA',
  modo: 'TRANSPORTE',
  startedAt: T0,
  endedAt: null,
  finMotivo: null,
  estimadoMin: 35,
  estimadoFuente: 'google',
  rutaPolilinea: POLILINEA,
  rutaPasos: PLAN.pasos,
  rutaKm: 8.4,
  pasaje: 17,
  pasajeFuente: 'tarifa',
  pasajeAbordajes: 2,
  desvioSeguidos: 0,
  desvioAvisos: 0,
  desvioAvisoAt: null,
  desvioMaxM: null,
  viaticoId: null,
};

function armar(opciones: { actividad?: Record<string, unknown> | null; parametros?: Record<string, number>; abierto?: Record<string, unknown> | null } = {}) {
  const valores: Record<string, number> = { 'traslados.pasaje_tarifa': 8.5, 'traslados.pasaje_a_viaticos': 1, 'traslados.desvio_metros': 300, ...opciones.parametros };
  const prisma = {
    activity: { findFirst: jest.fn().mockResolvedValue(opciones.actividad === undefined ? ACT : opciones.actividad) },
    activityTrayecto: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(opciones.abierto === undefined ? TRAMO : opciones.abierto),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 77, endedAt: null, finMotivo: null, desvioAvisos: 0, desvioMaxM: null, viaticoId: null, ...data })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...TRAMO, ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const bus = { subscribe: jest.fn(), publish: jest.fn() };
  const parametros = { numero: jest.fn(async (clave: string) => valores[clave]) };
  const avisos = { createNotification: jest.fn().mockResolvedValue({ id: 1 }) };
  const service = new TrayectosService(prisma as never, bus as never, parametros as never, avisos as never);
  const planear = jest.fn().mockResolvedValue(PLAN);
  (service as unknown as { planear: unknown }).planear = planear;
  return { service, prisma, bus, parametros, avisos, planear };
}

describe('trayecto con ruta · antes de salir', () => {
  it('enseña la ruta desde donde está la persona, con pasos, minutos y lo que cuesta', async () => {
    const { service, planear, prisma } = armar();
    const r = await service.ruta({ id: 3 }, 1, 9, { tipo: 'IDA', lat: 19.04, lng: -98.2 });
    expect(planear).toHaveBeenCalledWith({ lat: 19.04, lng: -98.2 }, { lat: 19.0712, lng: -98.2309 }, 'TRANSPORTE', expect.anything());
    expect(r).toMatchObject({
      tipo: 'IDA',
      modo: 'TRANSPORTE',
      minutos: 35,
      km: 8.4,
      fuente: 'google',
      aproximada: false,
      polilinea: POLILINEA,
      pasaje: { monto: 17, fuente: 'tarifa', abordajes: 2 },
      caminataMin: 5,
    });
    expect(r.pasos).toHaveLength(3);
    expect(prisma.activityTrayecto.create).not.toHaveBeenCalled();
  });

  it('sin ubicación del teléfono la ida sale de la oficina y el regreso del sitio', async () => {
    const { service, planear } = armar();
    await service.ruta({ id: 3 }, 1, 9, { tipo: 'REGRESO' });
    const [origen, destino] = planear.mock.calls[0];
    expect(origen).toEqual({ lat: 19.0712, lng: -98.2309 });
    expect(destino.lat).toBeCloseTo(19.074, 2);
  });

  it('una actividad sin lugar lo dice claro', async () => {
    const { service } = armar({ actividad: { ...ACT, destino: null } });
    await expect(service.ruta({ id: 3 }, 1, 9, { tipo: 'IDA' })).rejects.toThrow('no tiene un lugar');
  });

  it('quien no participa no ve la ruta', async () => {
    const { service } = armar();
    await expect(service.ruta({ id: 50 }, 1, 9, { tipo: 'IDA' })).rejects.toThrow('No participas');
  });

  it('sin ruta de Google lo marca como aproximada', async () => {
    const { service, planear } = armar();
    planear.mockResolvedValue({ ...PLAN, fuente: 'osrm', pasos: [], polilinea: null, abordajes: null });
    const r = await service.ruta({ id: 3 }, 1, 9, { tipo: 'IDA' });
    expect(r).toMatchObject({ aproximada: true, pasaje: { monto: 8.5, fuente: 'aproximado', abordajes: 1 } });
  });
});

describe('trayecto con ruta · al salir', () => {
  it('guarda la ruta que se enseñó, su pasaje y el estimado', async () => {
    const { service, prisma } = armar();
    const dto = await service.iniciar({ id: 3 }, 1, 9, { tipo: 'IDA', lat: 19.04, lng: -98.2 });
    expect(prisma.activityTrayecto.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ modo: 'TRANSPORTE', estimadoMin: 35, estimadoFuente: 'google', rutaPolilinea: POLILINEA, rutaPasos: PLAN.pasos, rutaKm: 8.4, pasaje: 17, pasajeFuente: 'tarifa', pasajeAbordajes: 2 }),
      }),
    );
    expect(dto).toMatchObject({ pasaje: 17, pasajeFuente: 'tarifa', km: 8.4, polilinea: POLILINEA, desviado: false, viaticoId: null });
    expect(dto.pasos).toHaveLength(3);
  });

  it('si la ruta falla, el trayecto empieza igual (sin estimado)', async () => {
    const { service, planear, prisma } = armar();
    planear.mockRejectedValue(new Error('sin red'));
    await service.iniciar({ id: 3 }, 1, 9, { tipo: 'IDA' });
    expect(prisma.activityTrayecto.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ estimadoMin: null, rutaPolilinea: null, pasaje: null }) }));
  });

  it('en auto no guarda pasaje', async () => {
    const { service, planear, prisma } = armar({ actividad: { ...ACT, trasladoModo: 'AUTO' } });
    planear.mockResolvedValue({ ...PLAN, modo: 'AUTO', abordajes: 0 });
    await service.iniciar({ id: 3 }, 1, 9, { tipo: 'IDA' });
    expect(prisma.activityTrayecto.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ modo: 'AUTO', pasaje: null }) }));
  });
});

describe('trayecto con ruta · desvío', () => {
  const lejos = { lat: 19.04 + 0.006, lng: -98.21 }; // ~670 m al norte de la ruta
  const cerca = { lat: 19.0402, lng: -98.21 };

  it('un punto lejos todavía no avisa; el segundo seguido sí, una sola vez', async () => {
    const { service, prisma, avisos } = armar();
    const uno = await service.revisarPunto({ userId: 3, companyId: 1, ...lejos, at: despues(5) });
    expect(uno).toMatchObject({ trayectoId: 77, fuera: true, avisado: false });
    expect(uno!.metros).toBeGreaterThan(600);
    expect(avisos.createNotification).not.toHaveBeenCalled();
    expect(prisma.activityTrayecto.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 77 }, data: expect.objectContaining({ desvioSeguidos: 1 }) }));

    prisma.activityTrayecto.findFirst.mockResolvedValue({ ...TRAMO, desvioSeguidos: 1, desvioMaxM: 668 });
    const dos = await service.revisarPunto({ userId: 3, companyId: 1, ...lejos, at: despues(7) });
    expect(dos).toMatchObject({ fuera: true, avisado: true });
    expect(avisos.createNotification).toHaveBeenCalledTimes(1);
    expect(avisos.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 3, title: 'Te saliste de la ruta', priority: 'high', relatedEntityId: 9, relatedUrl: '/erp/actividades/9', companyId: 1 }),
    );
    expect(prisma.activityTrayecto.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ desvioSeguidos: 2, desvioAvisos: { increment: 1 }, desvioAvisoAt: despues(7), desvioRevisadoAt: despues(7) }) }),
    );
  });

  it('dos ubicaciones del mismo instante cuentan una sola', async () => {
    const { service, prisma, avisos } = armar({ abierto: { ...TRAMO, desvioSeguidos: 1, desvioRevisadoAt: despues(7) } });
    const r = await service.revisarPunto({ userId: 3, companyId: 1, ...lejos, at: new Date(despues(7).getTime() + 10_000) });
    expect(r).toMatchObject({ fuera: true, avisado: false });
    expect(prisma.activityTrayecto.update).not.toHaveBeenCalled();
    expect(avisos.createNotification).not.toHaveBeenCalled();
  });

  it('de vuelta en la ruta se limpia la cuenta', async () => {
    const { service, prisma, avisos } = armar({ abierto: { ...TRAMO, desvioSeguidos: 1 } });
    const r = await service.revisarPunto({ userId: 3, companyId: 1, ...cerca, at: despues(9) });
    expect(r).toMatchObject({ fuera: false, avisado: false });
    expect(prisma.activityTrayecto.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ desvioSeguidos: 0 }) }));
    expect(avisos.createNotification).not.toHaveBeenCalled();
  });

  it('sin trayecto abierto con ruta, o con el aviso apagado, no hace nada', async () => {
    const sinTramo = armar({ abierto: null });
    expect(await sinTramo.service.revisarPunto({ userId: 3, companyId: 1, ...lejos, at: T0 })).toBeNull();
    const apagado = armar({ parametros: { 'traslados.desvio_metros': 0 } });
    expect(await apagado.service.revisarPunto({ userId: 3, companyId: 1, ...lejos, at: T0 })).toBeNull();
    expect(apagado.prisma.activityTrayecto.findFirst).not.toHaveBeenCalled();
  });

  it('escucha los puntos del GPS de jornada', () => {
    const { service, bus } = armar();
    service.onModuleInit();
    expect(bus.subscribe).toHaveBeenCalledWith(DOMAIN_EVENTS.GPS_PUNTO, expect.any(Function));
  });
});

describe('trayecto con ruta · el pasaje a viáticos', () => {
  it('solo cuenta un tramo en transporte al que sí llegó', () => {
    const base = { modo: 'TRANSPORTE', pasaje: 17, viaticoId: null, tipo: 'IDA' };
    expect(generaPasaje({ ...base, finMotivo: 'LLEGADA' })).toBe(true);
    expect(generaPasaje({ ...base, finMotivo: 'INICIO' })).toBe(true);
    expect(generaPasaje({ ...base, tipo: 'REGRESO', finMotivo: 'SALIDA' })).toBe(true);
    // Checó su salida sin haber llegado al sitio, o empezó otro tramo: no se sabe si viajó.
    expect(generaPasaje({ ...base, finMotivo: 'SALIDA' })).toBe(false);
    expect(generaPasaje({ ...base, finMotivo: 'NUEVO' })).toBe(false);
    expect(generaPasaje({ ...base, finMotivo: null })).toBe(false);
    expect(generaPasaje({ ...base, modo: 'AUTO', finMotivo: 'LLEGADA' })).toBe(false);
    expect(generaPasaje({ ...base, pasaje: 0, finMotivo: 'LLEGADA' })).toBe(false);
    expect(generaPasaje({ ...base, pasaje: null, finMotivo: 'LLEGADA' })).toBe(false);
    expect(generaPasaje({ ...base, viaticoId: 4, finMotivo: 'LLEGADA' })).toBe(false);
  });

  it('«Llegué» en transporte pide su pasaje en viáticos', async () => {
    const { service, bus } = armar();
    await service.terminar({ id: 3 }, 1, 9, { lat: 19.07, lng: -98.23 });
    expect(bus.publish).toHaveBeenCalledWith(DOMAIN_EVENTS.TRASLADO_PASAJE, { trayectoId: 77, userId: 3, companyId: 1, activityId: 9, tipo: 'IDA', monto: 17, fuente: 'tarifa', abordajes: 2 });
  });

  it('con el parámetro apagado solo se calcula', async () => {
    const { service, bus } = armar({ parametros: { 'traslados.pasaje_a_viaticos': 0 } });
    await service.terminar({ id: 3 }, 1, 9, {});
    expect(bus.publish).not.toHaveBeenCalled();
  });

  it('al iniciar la actividad, la ida en transporte que se cierra sola también lo pide', async () => {
    const { service, prisma, bus } = armar();
    prisma.activityTrayecto.findMany.mockResolvedValue([{ ...TRAMO }]);
    await service.cerrarAbiertos({ userId: 3, companyId: 1, at: despues(40), motivo: 'INICIO', activityId: 9, tipo: 'IDA' });
    expect(bus.publish).toHaveBeenCalledWith(DOMAIN_EVENTS.TRASLADO_PASAJE, expect.objectContaining({ trayectoId: 77, monto: 17 }));
  });

  it('un tramo que se cierra porque empezó otro no pide pasaje', async () => {
    const { service, prisma, bus } = armar();
    prisma.activityTrayecto.findMany.mockResolvedValue([{ ...TRAMO }]);
    await service.cerrarAbiertos({ userId: 3, companyId: 1, at: despues(40), motivo: 'NUEVO' });
    expect(bus.publish).not.toHaveBeenCalled();
  });
});

describe('trayecto con ruta · lo que ve la app', () => {
  it('el DTO trae la ruta, el pasaje y si se desvió', () => {
    const dto = trayectoDto({ ...TRAMO, endedAt: despues(30), finMotivo: 'LLEGADA', desvioAvisos: 1, desvioMaxM: 640, viaticoId: 12, pasaje: '17.00' as never, rutaKm: '8.4' as never }, despues(60));
    expect(dto).toMatchObject({ km: 8.4, pasaje: 17, pasajeFuente: 'tarifa', pasajeAbordajes: 2, desviado: true, desvioMaxM: 640, viaticoId: 12, polilinea: POLILINEA });
    expect(dto.pasos).toHaveLength(3);
  });

  it('un tramo viejo, sin ruta, sale limpio', () => {
    const dto = trayectoDto({ id: 1, activityId: 9, userId: 3, tipo: 'IDA', modo: 'AUTO', startedAt: T0, endedAt: null, finMotivo: null, estimadoMin: null, estimadoFuente: null }, T0);
    expect(dto).toMatchObject({ km: null, pasos: [], polilinea: null, pasaje: null, desviado: false, viaticoId: null });
  });
});
