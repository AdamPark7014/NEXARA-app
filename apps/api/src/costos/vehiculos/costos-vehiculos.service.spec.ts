import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EdicionSimultaneaError } from '../../common/edicion-simultanea/edicion-simultanea';
import { CostosTarifasService } from '../costos-tarifas.service';
import { LibroCostosService } from '../libro-costos.service';
import { CostosVehiculosService, OMISIONES_COSTO, PLAN_ESTANDAR, estandarDesde, limitesDelMes } from './costos-vehiculos.service';
import { VehiculosMotorService } from './vehiculos-motor.service';

const CEO = { id: 1, roleKey: 'ceo' };
const TECNICO = { id: 7, roleKey: 'ing_campo' };

/** Prisma de mentiras con lo que usan estos servicios. */
function prismaFalso(semilla: Partial<Record<string, any[]>> = {}) {
  const t: Record<string, any[]> = {
    assets: [],
    especs: [],
    planes: [],
    servicios: [],
    cargas: [],
    controles: [],
    documentos: [],
    fichas: [],
    ajustes: [],
    movimientos: [],
    ligas: [],
    actividades: [],
    proyectos: [],
    cotizaciones: [],
    // Cada prueba con su copia (también de cada fila): una carga registrada aquí, o un vehículo que se edita, no debe
    // verlo la siguiente.
    ...Object.fromEntries(Object.entries(semilla).map(([k, v]) => [k, (v ?? []).map((fila) => ({ ...fila }))])),
  };
  let siguiente = 100;
  const coincide = (fila: any, where: any = {}) =>
    Object.entries(where).every(([k, v]: [string, any]) => {
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        if ('in' in v) return v.in.includes(fila[k]);
        if ('not' in v) return v.not === null ? fila[k] != null : fila[k] !== v.not;
      }
      return fila[k] === v;
    });
  const tabla = (nombre: string, propias: Record<string, unknown> = {}) => ({
    findMany: jest.fn(async ({ where }: any = {}) => t[nombre].filter((f) => coincide(f, where))),
    findFirst: jest.fn(async ({ where }: any = {}) => t[nombre].find((f) => coincide(f, where)) ?? null),
    count: jest.fn(async ({ where }: any = {}) => t[nombre].filter((f) => coincide(f, where)).length),
    create: jest.fn(async ({ data }: any) => {
      const fila = { id: siguiente++, createdAt: new Date('2026-06-30T12:00:00Z'), activo: true, ...data };
      t[nombre].push(fila);
      return fila;
    }),
    update: jest.fn(async ({ where, data }: any) => {
      const fila = t[nombre].find((f) => f.id === where.id);
      Object.assign(fila, data);
      return fila;
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      for (const f of t[nombre].filter((x) => coincide(x, where))) Object.assign(f, data);
    }),
    delete: jest.fn(async ({ where }: any) => {
      t[nombre] = t[nombre].filter((f) => f.id !== where.id);
    }),
    ...propias,
  });
  const prisma: any = {
    t,
    vehicleAsset: tabla('assets'),
    vehiculoEspecificacion: tabla('especs', {
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const previo = t.especs.find((e) => e.vehicleId === where.vehicleId);
        if (previo) Object.assign(previo, update);
        else t.especs.push({ id: siguiente++, createdAt: new Date('2026-06-30T12:00:00Z'), ...create });
      }),
    }),
    vehiculoServicioPlan: tabla('planes'),
    vehiculoServicio: tabla('servicios'),
    vehiculoCarga: tabla('cargas'),
    vehicleControl: tabla('controles'),
    vehiculoDocumento: tabla('documentos'),
    costoFichaEquipo: tabla('fichas'),
    costoMovimiento: tabla('movimientos'),
    costoParametros: { findFirst: jest.fn(async () => null) },
    systemSetting: tabla('ajustes'),
    costoActividadLiga: tabla('ligas'),
    activity: tabla('actividades'),
    operationalProject: tabla('proyectos'),
    cotizacion: tabla('cotizaciones'),
    user: { findMany: jest.fn(async () => []) },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };
  return prisma;
}

function armar(semilla: Partial<Record<string, any[]>> = {}, extras: { reglas?: unknown; expediente?: unknown } = {}) {
  const prisma = prismaFalso(semilla);
  const motor = new VehiculosMotorService(prisma);
  const tarifas = new CostosTarifasService(prisma);
  const libro = { sincronizar: jest.fn(async () => ({})) } as unknown as LibroCostosService;
  return { prisma, libro, servicio: new CostosVehiculosService(prisma, motor, tarifas, libro, extras.reglas as never, extras.expediente as never) };
}

const ASSET = { id: 2, companyId: 1, nombre: 'Nissan Frontier 2026', placas: 'TXA-12-34', estatus: 'Disponible', activo: true, updatedAt: new Date('2026-06-30') };
const ESPEC = {
  id: 3,
  companyId: 1,
  vehicleId: 2,
  marca: 'Nissan',
  rendimientoOficial: 11.91,
  tanqueLitros: 80,
  fechaCompra: new Date('2026-06-30'),
  odometroAlta: 5000,
  createdAt: new Date('2026-06-30T12:00:00Z'),
  fuentes: { tanqueLitros: { tipo: 'MANUAL', pagina: 418 } },
};
/** La camioneta de los casos a mano. Con estos números: $7.43 por km a 8.6 km/L. */
const FICHA = {
  id: 9,
  companyId: 1,
  tipo: 'VEHICULO',
  vehicleId: 2,
  activo: true,
  valor: 480000,
  valorLlantas: 12000,
  rescatePct: 0.3,
  vidaUnidades: 200000,
  unidadesAnio: 30000,
  tasaInteres: 0.12,
  primaSeguro: 0.04,
  ko: 0.6,
  rendimiento: null,
  precioCombustible: 24.5,
  costoAceite: 1200,
  aceiteCadaUnidades: 10000,
  vidaLlantasUnidades: 50000,
  otrosAnuales: 0,
};
const carga = (id: number, fecha: string, odometro: number, litros = 50, tanqueLleno = true) => ({
  id,
  companyId: 1,
  vehicleId: 2,
  fecha: new Date(`${fecha}T18:00:00Z`),
  odometro,
  litros,
  importe: litros * 24.5,
  tanqueLleno,
  ticketUrl: null,
  tableroUrl: null,
});
const CARGAS = [carga(1, '2026-08-01', 10000), carga(2, '2026-08-15', 10430), carga(3, '2026-09-01', 10860), carga(4, '2026-09-30', 11290)];
const salida = (id: number, actividadId: number, ini: number, fin: number, dia: string, foto = true) => ({
  id,
  companyId: 1,
  vehicleId: 2,
  actividadId,
  odometroInicio: ini,
  odometroFin: fin,
  fechaInicio: new Date(`${dia}T14:00:00Z`),
  fechaFin: new Date(`${dia}T22:00:00Z`),
  fechaSolicitud: new Date(`${dia}T12:00:00Z`),
  fotoTableroDevolucionUrl: foto ? '/uploads/vehicles/t.jpg' : null,
  actividad: { id: actividadId, anNumber: `AN-${actividadId}`, titulo: `Trabajo ${actividadId}` },
});

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-11-15T18:00:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
});
afterEach(() => jest.useRealTimers());

describe('límites del mes', () => {
  it('va del día 1 al siguiente en hora de México', () => {
    const { desde, hasta } = limitesDelMes('2026-10');
    expect(desde.toISOString()).toBe('2026-10-01T06:00:00.000Z');
    expect(hasta.toISOString()).toBe('2026-11-01T06:00:00.000Z');
    expect(limitesDelMes('2026-12').hasta.toISOString()).toBe('2027-01-01T06:00:00.000Z');
  });

  it('un mes mal escrito se rechaza', () => {
    expect(() => limitesDelMes('2026-13')).toThrow(BadRequestException);
    expect(() => limitesDelMes('octubre')).toThrow(BadRequestException);
  });
});

describe('ficha del vehículo', () => {
  const semilla = {
    assets: [ASSET],
    especs: [ESPEC],
    fichas: [FICHA],
    cargas: CARGAS,
    controles: [salida(11, 40, 11290, 11446, '2026-10-28')],
    servicios: [
      { id: 21, companyId: 1, vehicleId: 2, fecha: new Date('2026-09-05'), odometro: 10020, concepto: 'Aceite y filtro', costo: 4200, planIds: [31] },
    ],
    planes: [{ id: 31, companyId: 1, vehicleId: 2, concepto: 'Aceite y filtro', cadaKm: 10000, cadaMeses: 6, activo: true, orden: 0 }],
    actividades: [{ id: 40, companyId: 1, projectId: 5, cotizacionId: null }],
    proyectos: [{ id: 5, companyId: 1, title: 'CCTV Bodega Norte', cotizacionId: null }],
    movimientos: [{ origen: 'VEHICULO:11', companyId: 1, importe: 1159.08 }],
  };

  it('el CEO ve costo por km, de qué se compone, valor y lo gastado en servicios', async () => {
    const { servicio } = armar(semilla);
    const f = await servicio.ficha(1, 2, CEO);
    expect(f.costos?.porKm).toBe(7.43);
    expect(f.costos?.desglose[0]).toEqual({ clave: 'co', nombre: 'Gasolina', importe: 2.8488 });
    expect(f.costos?.mantenimiento.gastado).toBe(4200);
    expect(f.odometro).toEqual({ km: 11446, fecha: '2026-10-28' });
    expect(f.rendimiento).toMatchObject({ fuente: 'REAL', usado: 8.6, oficial: 11.91, tanques: 3 });
    expect(f.autonomiaKm).toBe(688);
    expect(f.viajes[0]).toMatchObject({
      km: 156,
      importe: 1159.08,
      destino: { tipo: 'PROYECTO', id: 5, nombre: 'CCTV Bodega Norte' },
      actividad: { folio: 'AN-40' },
    });
    expect(f.proximoServicio).toMatchObject({ km: 20020, conceptos: ['Aceite y filtro'] });
    expect(f.especificacion?.fuentes).toEqual({ tanqueLitros: { tipo: 'MANUAL', pagina: 418 } });
  });

  it('un técnico ve kilómetros y rendimiento, pero ningún importe', async () => {
    const { servicio } = armar(semilla);
    const f = await servicio.ficha(1, 2, TECNICO);
    expect(f.costos).toBeNull();
    expect(f.viajes[0].importe).toBeNull();
    expect(f.viajes[0].km).toBe(156);
    expect(f.servicios[0].costo).toBeNull();
    expect(f.rendimiento.usado).toBe(8.6);
    expect(f.acceso.veCostos).toBe(false);
  });

  // Punto 7.5. Adam, 13-12-2026: «hacer un versus de cuánto gasta versus cuánto gastaría».
  it('dice cuánto gastó de gasolina y cuánto habría gastado al rendimiento oficial', async () => {
    const { servicio } = armar(semilla);
    const f = await servicio.ficha(1, 2, CEO);
    // Tres tanques de 430 km con 50 L a $24.50; a 11.91 km/L habrían sido 108.31 L.
    expect(f.gasolina).toEqual({ tanques: 3, km: 1290, litrosReales: 150, litrosEsperados: 108.31, gastoReal: 3675, gastoEsperado: 2653.65, diferencia: 1021.35 });
  });

  it('esa comparación es dinero: un técnico no la recibe', async () => {
    const { servicio } = armar(semilla);
    expect((await servicio.ficha(1, 2, TECNICO)).gasolina).toBeNull();
  });

  it('un vehículo sin ficha también abre, y dice lo que le falta', async () => {
    const { servicio } = armar({ assets: [ASSET] });
    const f = await servicio.ficha(1, 2, CEO);
    expect(f.tieneFicha).toBe(false);
    expect(f.costos).toBeNull();
    expect(f.gasolina).toBeNull();
    expect(f.avisos).toMatchObject({ sinFichaDeCosto: true, sinSalidas: true });
  });

  it('un vehículo de otra empresa no existe', async () => {
    const { servicio } = armar({ assets: [{ ...ASSET, companyId: 99 }] });
    await expect(servicio.ficha(1, 2, CEO)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('flotilla del mes', () => {
  /**
   * Octubre: del odómetro 11,290 al 11,750 son 460 km.
   * Con salida: 156 a proyecto, 62 a cotización, 38 a oficina, 104 sin ligar. Sin salida: 100.
   */
  const semilla = {
    assets: [ASSET],
    especs: [ESPEC],
    fichas: [FICHA],
    cargas: [...CARGAS, carga(5, '2026-10-30', 11750, 30, false)],
    controles: [
      salida(11, 40, 11290, 11446, '2026-10-05'),
      salida(12, 41, 11446, 11508, '2026-10-10'),
      salida(13, 42, 11508, 11546, '2026-10-15', false),
      salida(14, 43, 11546, 11650, '2026-10-20'),
    ],
    actividades: [
      { id: 40, companyId: 1, projectId: 5, cotizacionId: null },
      { id: 41, companyId: 1, projectId: null, cotizacionId: 8 },
      { id: 42, companyId: 1, projectId: null, cotizacionId: null },
      { id: 43, companyId: 1, projectId: null, cotizacionId: null },
    ],
    ligas: [{ companyId: 1, activityId: 42, tipo: 'INTERNA', proyectoId: null, cotizacionId: null }],
    proyectos: [{ id: 5, companyId: 1, title: 'CCTV Bodega Norte', cotizacionId: null }],
    cotizaciones: [{ id: 8, companyId: 1, quoteNumber: 'NEX-0042' }],
  };

  it('reparte el mes por destino, con la cuenta a mano', async () => {
    const { servicio } = armar(semilla);
    const r = await servicio.flotilla(1, '2026-10', CEO);
    expect(r.vehiculos[0]).toMatchObject({ kmDelMes: 460, porKm: 7.43, rendimientoReal: 8.6, rendimientoOficial: 11.91 });
    expect(r.reparto.proyectos).toEqual({ km: 156, importe: 1159.08 });
    expect(r.reparto.cotizaciones).toEqual({ km: 62, importe: 460.66 });
    expect(r.reparto.oficina).toEqual({ km: 38, importe: 282.34 });
    expect(r.reparto.sinLigar).toEqual({ km: 204, importe: 1515.72 });
    // 30,000 km × 31/365 = 2,547.95 de plan; 2,087.95 km parados × ($1.224 + $0.408).
    expect(r.reparto.parado).toBe(3407.53);
    expect(r.resumen).toEqual({ km: 460, costoMes: 6825.33, porKm: 7.43, aIndirectos: 3689.87 });
  });

  it('lo que el libro ya costeó manda sobre la tarifa de hoy', async () => {
    const { servicio } = armar({ ...semilla, movimientos: [{ origen: 'VEHICULO:11', companyId: 1, importe: 1000 }] });
    const r = await servicio.flotilla(1, '2026-10', CEO);
    expect(r.reparto.proyectos).toEqual({ km: 156, importe: 1000 });
  });

  it('avisa la salida sin foto y los km que el odómetro avanzó sin salida', async () => {
    const { servicio } = armar(semilla);
    const { avisos } = await servicio.flotilla(1, '2026-10', CEO);
    expect(avisos.map((a) => a.titulo)).toEqual(
      expect.arrayContaining(['Nissan Frontier 2026: 1 salida sin foto del tablero', 'Nissan Frontier 2026: 100 km sin salida']),
    );
  });

  it('avisa servicio vencido primero, y el documento por vencer', async () => {
    const { servicio } = armar({
      ...semilla,
      planes: [{ id: 31, companyId: 1, vehicleId: 2, concepto: 'Aceite y filtro', cadaKm: 1000, cadaMeses: null, activo: true, orden: 0 }],
      documentos: [{ id: 1, companyId: 1, vehicleId: 2, tipo: 'POLIZA', nombre: 'Póliza', url: '/uploads/vehicles/p.pdf', venceEl: new Date('2026-11-27'), createdAt: new Date() }],
    });
    const { avisos } = await servicio.flotilla(1, '2026-10', CEO);
    expect(avisos[0]).toMatchObject({ tono: 'danger', titulo: 'Nissan Frontier 2026: servicio vencido' });
    expect(avisos.map((a) => a.titulo)).toContain('Nissan Frontier 2026: Póliza por vencer');
  });

  it('un técnico ve kilómetros sin un solo peso', async () => {
    const { servicio } = armar(semilla);
    const r = await servicio.flotilla(1, '2026-10', TECNICO);
    expect(r.vehiculos[0]).toMatchObject({ kmDelMes: 460, porKm: null, rendimientoReal: 8.6 });
    expect(r.reparto.proyectos).toEqual({ km: 156, importe: null });
    expect(r.reparto.parado).toBeNull();
    expect(r.resumen).toEqual({ km: 460, costoMes: null, porKm: null, aIndirectos: null });
  });

  it('sin ficha no hay costo, pero sí se cuentan los km y se avisa', async () => {
    const { servicio } = armar({ ...semilla, especs: [], fichas: [] });
    const r = await servicio.flotilla(1, '2026-10', CEO);
    expect(r.resumen.costoMes).toBe(0);
    expect(r.vehiculos[0].porKm).toBeNull();
    expect(r.avisos.map((a) => a.titulo)).toContain('Nissan Frontier 2026: sin ficha');
  });

  it('el mes en curso solo cuenta el plan hasta hoy', async () => {
    const { servicio } = armar(semilla);
    const r = await servicio.flotilla(1, '2026-11', CEO);
    // Del 1 a las 06:00 UTC al 15 a las 18:00 UTC: 14.5 días. 30,000 × 14.5/365 × $1.632.
    expect(r.reparto.parado).toBeCloseTo(1944.99, 1);
  });
});

describe('alta y edición', () => {
  const datos = {
    marca: 'Nissan',
    modelo: 'Frontier',
    anio: 2026,
    placas: ' TXA-12-34 ',
    tanqueLitros: 80,
    rendimientoOficial: 11.91,
    odometroAlta: 12480,
    fechaCompra: '2026-06-30',
    fuentes: { tanqueLitros: { tipo: 'MANUAL', pagina: 418 } },
    plan: [{ concepto: 'Aceite y filtro', cadaKm: 10000, cadaMeses: 6, paginaManual: 431 }],
    costo: { valor: 480000 },
    manual: { url: '/uploads/vehicles/m.pdf', nombre: 'Manual Frontier.pdf', paginas: 612 },
  };

  it('crea todo junto: vehículo, ficha, programa, costo y manual', async () => {
    const { prisma, servicio } = armar();
    const f = await servicio.guardar(1, null, datos, CEO);
    expect(prisma.t.assets[0]).toMatchObject({ nombre: 'Nissan Frontier 2026', placas: 'TXA-12-34', estatus: 'Disponible' });
    expect(prisma.t.especs[0]).toMatchObject({ tanqueLitros: 80, odometroAlta: 12480 });
    expect(prisma.t.planes[0]).toMatchObject({ concepto: 'Aceite y filtro', paginaManual: 431 });
    expect(prisma.t.documentos[0]).toMatchObject({ tipo: 'MANUAL', paginas: 612 });
    // Con los valores iniciales y el rendimiento oficial: $6.64 por km.
    expect(prisma.t.fichas[0]).toMatchObject({ tipo: 'VEHICULO', unidad: 'KM', valor: 480000, vidaUnidades: 200000, unidadesAnio: 30000 });
    expect(f.costos?.porKm).toBeCloseTo(6.64, 2);
  });

  it('el costo lo captura dirección o contabilidad', async () => {
    const { prisma, servicio } = armar();
    await expect(servicio.guardar(1, null, datos, TECNICO)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.t.assets).toHaveLength(0);
  });

  it('sin costo también se puede dar de alta, pero no sale tarifa', async () => {
    const { servicio } = armar();
    const { costo: _sinCosto, ...resto } = datos;
    const f = await servicio.guardar(1, null, resto, { ...TECNICO, roleKey: 'dir_operaciones' });
    expect(f.tieneFicha).toBe(true);
    expect(f.costos).toBeNull();
  });

  it('pide marca y modelo, precio, y un intervalo para cada servicio', async () => {
    const { servicio } = armar();
    await expect(servicio.guardar(1, null, { placas: 'X' }, CEO)).rejects.toThrow('marca y el modelo');
    await expect(servicio.guardar(1, null, { ...datos, costo: {} }, CEO)).rejects.toThrow('precio de compra');
    await expect(servicio.guardar(1, null, { ...datos, plan: [{ concepto: 'Bujías' }] }, CEO)).rejects.toThrow('cada cuánto');
  });

  it('solo acepta un manual que se subió aquí', async () => {
    const { servicio } = armar();
    await expect(
      servicio.guardar(1, null, { ...datos, manual: { url: 'https://otro.com/m.pdf', nombre: 'm' } }, CEO),
    ).rejects.toThrow('no se subió aquí');
  });

  it('completar la ficha de un vehículo que ya estaba no crea otro', async () => {
    const { prisma, servicio } = armar({ assets: [ASSET] });
    await servicio.guardar(1, 2, { ...datos, nombre: undefined }, CEO);
    expect(prisma.t.assets).toHaveLength(1);
    expect(prisma.t.especs[0].vehicleId).toBe(2);
    expect(prisma.t.fichas[0].vehicleId).toBe(2);
  });

  it('editar la ficha de costo conserva lo capturado que no venga', async () => {
    const { prisma, servicio } = armar({ assets: [ASSET], especs: [ESPEC], fichas: [{ ...FICHA, vidaUnidades: 300000 }] });
    await servicio.guardar(1, 2, { costo: { valor: 500000 } }, CEO);
    expect(prisma.t.fichas).toHaveLength(1);
    expect(prisma.t.fichas[0]).toMatchObject({ valor: 500000, vidaUnidades: 300000 });
  });

  it('volver a costear los viajes solo cuando se pide', async () => {
    const { libro, servicio } = armar({ assets: [ASSET], especs: [ESPEC], fichas: [FICHA] });
    await servicio.guardar(1, 2, { costo: { valor: 500000 } }, CEO);
    expect(libro.sincronizar).not.toHaveBeenCalled();
    await servicio.guardar(1, 2, { costo: { valor: 500000 } }, CEO, { recostear: true });
    expect(libro.sincronizar).toHaveBeenCalledWith(1, { vehicleId: 2 });
  });

  it('el programa conserva ids, agrega lo nuevo y apaga lo que ya no viene', async () => {
    const planes = [
      { id: 31, companyId: 1, vehicleId: 2, concepto: 'Aceite', cadaKm: 10000, cadaMeses: null, activo: true, orden: 0 },
      { id: 32, companyId: 1, vehicleId: 2, concepto: 'Bujías', cadaKm: 100000, cadaMeses: null, activo: true, orden: 1 },
    ];
    const { prisma, servicio } = armar({ assets: [ASSET], planes });
    await servicio.guardarPlan(1, 2, [{ id: 31, concepto: 'Aceite y filtro', cadaKm: 15000 }, { concepto: 'Filtro de aire', cadaKm: 20000 }], CEO);
    expect(prisma.t.planes.find((p: any) => p.id === 31)).toMatchObject({ concepto: 'Aceite y filtro', cadaKm: 15000, activo: true });
    expect(prisma.t.planes.find((p: any) => p.id === 32).activo).toBe(false);
    expect(prisma.t.planes.find((p: any) => p.concepto === 'Filtro de aire').activo).toBe(true);
  });
});

describe('gasolina', () => {
  const semilla = { assets: [ASSET], especs: [ESPEC], fichas: [FICHA], cargas: [carga(1, '2026-10-20', 12030)] };

  it('registrar un tanque lleno da el rendimiento de ese tanque', async () => {
    const { servicio } = armar(semilla);
    const f = await servicio.registrarCarga(1, 2, { odometro: 12480, litros: 52.3, importe: 1281.35, tanqueLleno: true }, TECNICO);
    expect(f.tanques).toEqual([expect.objectContaining({ km: 450, kmPorLitro: 8.6 })]);
    expect(f.odometro?.km).toBe(12480);
  });

  it('una carga de hoy no puede traer menos km que lo último leído', async () => {
    const { servicio } = armar(semilla);
    await expect(servicio.registrarCarga(1, 2, { odometro: 12000, litros: 50, importe: 1200, tanqueLleno: true }, TECNICO)).rejects.toThrow('12,030');
  });

  it('una vieja capturada tarde sí, y no mueve el odómetro vigente', async () => {
    const { servicio } = armar(semilla);
    const f = await servicio.registrarCarga(1, 2, { fecha: '2026-10-01', odometro: 11000, litros: 50, importe: 1200, tanqueLleno: true }, TECNICO);
    expect(f.odometro?.km).toBe(12030);
  });

  it('rechaza lo que no cuadra y una fecha futura', async () => {
    const { servicio } = armar(semilla);
    const base = { odometro: 13000, litros: 50, importe: 1200, tanqueLleno: true };
    await expect(servicio.registrarCarga(1, 2, { ...base, litros: 0 }, TECNICO)).rejects.toThrow('litros');
    await expect(servicio.registrarCarga(1, 2, { ...base, importe: 99999 }, TECNICO)).rejects.toThrow('importe');
    await expect(servicio.registrarCarga(1, 2, { ...base, odometro: 1.5 }, TECNICO)).rejects.toThrow('odómetro');
    await expect(servicio.registrarCarga(1, 2, { ...base, fecha: '2027-01-01' }, TECNICO)).rejects.toThrow('futura');
  });

  it('solo acepta fotos que se subieron aquí', async () => {
    const { servicio } = armar(semilla);
    await expect(
      servicio.registrarCarga(1, 2, { odometro: 13000, litros: 50, importe: 1200, tanqueLleno: true, ticketUrl: 'https://x/y.jpg' }, TECNICO),
    ).rejects.toThrow('no se subió aquí');
  });

  it('quitar una carga de otro vehículo no se puede', async () => {
    const { servicio } = armar(semilla);
    await expect(servicio.quitarCarga(1, 3, 1, CEO)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('servicios y documentos', () => {
  const planes = [{ id: 31, companyId: 1, vehicleId: 2, concepto: 'Aceite y filtro', cadaKm: 10000, cadaMeses: 6, activo: true, orden: 0 }];
  const semilla = { assets: [ASSET], especs: [ESPEC], fichas: [FICHA], planes };

  it('un servicio hecho mueve el programa', async () => {
    const { servicio } = armar(semilla);
    const f = await servicio.registrarServicio(
      1,
      2,
      { fecha: '2026-09-05', odometro: 10020, concepto: 'Servicio de 10,000', costo: 1550, planIds: [31] },
      CEO,
    );
    expect(f.programa[0]).toMatchObject({ ultimoKm: 10020, proximoKm: 20020, proximaFecha: '2027-03-05' });
    expect(f.costos?.mantenimiento.gastado).toBe(1550);
    expect(f.desgaste.vida.km).toBe(10020);
  });

  it('no acepta conceptos de otro vehículo', async () => {
    const { servicio } = armar(semilla);
    await expect(
      servicio.registrarServicio(1, 2, { fecha: '2026-09-05', concepto: 'X', planIds: [999] }, CEO),
    ).rejects.toThrow('programa de este vehículo');
  });

  it('pide qué se hizo y cuándo', async () => {
    const { servicio } = armar(semilla);
    await expect(servicio.registrarServicio(1, 2, { fecha: '2026-09-05', concepto: ' ' }, CEO)).rejects.toThrow('qué se le hizo');
    await expect(servicio.registrarServicio(1, 2, { fecha: '', concepto: 'X' }, CEO)).rejects.toThrow('fecha');
  });

  it('un documento dice si está vigente, por vencer o vencido', async () => {
    const { servicio } = armar(semilla);
    const subir = (venceEl: string | null, nombre: string) =>
      servicio.agregarDocumento(1, 2, { tipo: 'POLIZA', nombre, url: '/uploads/vehicles/p.pdf', venceEl }, CEO);
    await subir('2027-06-30', 'Vigente');
    await subir('2026-11-20', 'Pronto');
    await subir('2026-10-01', 'Vencido');
    const f = await subir(null, 'Sin fecha');
    const estado = Object.fromEntries(f.documentos.map((d) => [d.nombre, d.estado]));
    expect(estado).toEqual({ Vigente: 'VIGENTE', Pronto: 'PRONTO', Vencido: 'VENCIDO', 'Sin fecha': 'SIN_FECHA' });
  });

  it('rechaza un tipo de documento que no existe', async () => {
    const { servicio } = armar(semilla);
    await expect(servicio.agregarDocumento(1, 2, { tipo: 'RECIBO', nombre: 'x', url: '/uploads/vehicles/p.pdf' }, CEO)).rejects.toThrow('Tipo de documento');
  });
});

describe('estándar de vehículos', () => {
  const CLAVE = 'vehiculos.estandar';
  const guardado = (datos: unknown) => ({ id: 90, companyId: 1, key: CLAVE, value: JSON.stringify(datos), category: 'costos' });

  it('sin nada guardado arranca con los valores de fábrica', () => {
    expect(estandarDesde(null)).toEqual({ ...OMISIONES_COSTO, plan: PLAN_ESTANDAR });
  });

  it('un dato dañado no tumba el alta: se queda lo de fábrica en lo que no se entienda', () => {
    expect(estandarDesde('{no es json')).toEqual({ ...OMISIONES_COSTO, plan: PLAN_ESTANDAR });
    const mezcla = estandarDesde(JSON.stringify({ vidaKm: 250000, kmAnio: 'mucho', plan: [{ concepto: 'Sin intervalo' }, { concepto: 'Bujías', cadaKm: 40000 }] }));
    expect(mezcla.vidaKm).toBe(250000);
    expect(mezcla.kmAnio).toBe(OMISIONES_COSTO.kmAnio);
    expect(mezcla.plan).toEqual([{ concepto: 'Bujías', cadaKm: 40000, cadaMeses: null }]);
  });

  it('un programa vaciado a propósito se respeta', () => {
    expect(estandarDesde(JSON.stringify({ plan: [] })).plan).toEqual([]);
  });

  it('dirección guarda el estándar, por empresa, y lo vuelve a leer', async () => {
    const { servicio, prisma } = armar({ ajustes: [{ id: 80, companyId: 2, key: CLAVE, value: JSON.stringify({ vidaKm: 111111 }), category: 'costos' }] });
    const salida = await servicio.guardarEstandar(1, { vidaKm: 250000, plan: [{ concepto: ' Bujías ', cadaKm: 40000 }, { concepto: '   ' }] }, CEO);
    expect(salida.vidaKm).toBe(250000);
    expect(salida.kmAnio).toBe(OMISIONES_COSTO.kmAnio);
    expect(salida.plan).toEqual([{ concepto: 'Bujías', cadaKm: 40000, cadaMeses: null }]);
    expect(prisma.t.ajustes.filter((f: any) => f.companyId === 1)).toHaveLength(1);

    await servicio.guardarEstandar(1, { kmAnio: 40000 }, CEO);
    expect(prisma.t.ajustes.filter((f: any) => f.companyId === 1)).toHaveLength(1);
    const leido = await servicio.omisiones(1, CEO);
    expect(leido).toMatchObject({ vidaKm: 250000, kmAnio: 40000 });
    expect(leido.plan).toEqual([{ concepto: 'Bujías', cadaKm: 40000, cadaMeses: null }]);
    // La otra empresa conserva el suyo.
    expect(await servicio.omisiones(2, CEO)).toMatchObject({ vidaKm: 111111 });
  });

  it('un técnico no lo cambia, y al leerlo no ve dinero', async () => {
    const { servicio } = armar({ ajustes: [guardado({ precioCombustible: 30 })] });
    await expect(servicio.guardarEstandar(1, { vidaKm: 1000 }, TECNICO)).rejects.toThrow(ForbiddenException);
    const leido = await servicio.omisiones(1, TECNICO);
    expect(Object.keys(leido)).toEqual(['plan']);
  });

  it('un renglón sin intervalo no se guarda', async () => {
    const { servicio } = armar();
    await expect(servicio.guardarEstandar(1, { plan: [{ concepto: 'Bujías' }] }, CEO)).rejects.toThrow(BadRequestException);
  });

  it('la ficha de costo usa el estándar en lo que no se capturó, y no toca las ya guardadas', async () => {
    const { servicio, prisma } = armar({ assets: [ASSET], ajustes: [guardado({ vidaKm: 250000, otrosAnuales: 5000 })] });
    await servicio.guardar(1, 2, { costo: { valor: 480000 } }, CEO);
    expect(prisma.t.fichas[0]).toMatchObject({ vidaUnidades: 250000, otrosAnuales: 5000, unidadesAnio: OMISIONES_COSTO.kmAnio });

    prisma.t.ajustes[0].value = JSON.stringify({ vidaKm: 300000 });
    await servicio.guardar(1, 2, { marca: 'Nissan' }, CEO);
    await servicio.guardar(1, 2, { costo: { valor: 500000 } }, CEO);
    expect(prisma.t.fichas[0]).toMatchObject({ valor: 500000, vidaUnidades: 250000 });
  });

  it('el programa devuelve la página del manual, para que editar la ficha no la borre', async () => {
    const { servicio } = armar({
      assets: [ASSET],
      planes: [{ id: 31, companyId: 1, vehicleId: 2, concepto: 'Aceite y filtro', cadaKm: 10000, cadaMeses: 12, costoEstimado: null, paginaManual: 431, activo: true, orden: 0 }],
    });
    const f = await servicio.ficha(1, 2, CEO);
    expect(f.programa[0]).toMatchObject({ id: 31, paginaManual: 431 });
  });
});

/**
 * Edición simultánea de la ficha (`PUT /vehicles/ficha/:id`, la que usa la web): `versionEsperada` es el
 * `vehiculo.updatedAt` que cargó quien edita. Sin el campo todo es como hoy; con la regla en aprendizaje solo se
 * cuenta; con la regla activa un choque da 409 y no se escribe nada. El campo nunca llega a la base.
 */
describe('edición simultánea de la ficha del vehículo', () => {
  const T0 = new Date('2026-06-30T00:00:00.000Z'); // la versión del vehículo en la base (ASSET.updatedAt)
  const T1 = new Date('2026-06-30T00:05:00.250Z'); // la que deja otra persona al guardar primero
  const AJENA = '2026-06-29T10:00:00.000Z';
  const AHORA = '2026-11-15T18:00:00.000Z'; // el reloj de estas pruebas

  type Modo = 'apagada' | 'aprendizaje' | 'activa';

  /** Prisma de verdad en lo que importa: con `updatedAt` en el `where` solo escribe si la versión coincide; si no, devuelve null. */
  function armarEdicion(modo: Modo | null, semilla: Partial<Record<string, any[]>> = {}) {
    const reglas =
      modo === null
        ? undefined
        : { decidir: jest.fn(async (_clave: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })) };
    const expediente = { historial: jest.fn(async () => ({ entradas: [] as unknown[] })) };
    const r = armar({ assets: [{ ...ASSET }], especs: [ESPEC], fichas: [FICHA], ...semilla }, { reglas, expediente });
    r.prisma.vehicleAsset.update.mockImplementation(async ({ where, data }: any) => {
      const fila = r.prisma.t.assets.find((f: any) => f.id === where.id);
      if (!fila) return null;
      if (where.updatedAt && new Date(where.updatedAt).getTime() !== new Date(fila.updatedAt).getTime()) return null;
      Object.assign(fila, data);
      return fila;
    });
    return { ...r, reglas, expediente };
  }

  it('la ficha trae la versión del vehículo (texto ISO con milisegundos) y guardar devuelve la nueva', async () => {
    const { servicio } = armarEdicion('aprendizaje');
    const antes = await servicio.ficha(1, 2, CEO);
    expect(antes.vehiculo.updatedAt).toBe(T0.toISOString());
    const despues = await servicio.guardar(1, 2, { placas: 'TXA-99-99' }, CEO);
    expect(despues.vehiculo.updatedAt).toBe(AHORA);
    expect(despues.vehiculo.updatedAt).not.toBe(antes.vehiculo.updatedAt);
  });

  it('sin versionEsperada (apps viejas): la regla ni se consulta y la escritura es la de hoy', async () => {
    for (const modo of ['aprendizaje', 'activa'] as const) {
      const { servicio, prisma, reglas } = armarEdicion(modo);
      await servicio.guardar(1, 2, { placas: ' TXA-99-99 ', nombre: 'Frontier de obra' }, CEO);
      expect(reglas!.decidir).not.toHaveBeenCalled();
      expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { nombre: 'Frontier de obra', placas: 'TXA-99-99', updatedAt: expect.any(Date) },
      });
    }
  });

  it('para el uso legítimo (una sola petición, sin versionEsperada) lo guardado y lo contestado es idéntico con la regla en cualquier modo, o sin ella', async () => {
    const cuerpo = { nombre: 'Frontier de obra', placas: 'TXA-99-99', marca: 'Nissan', tanqueLitros: 82, odometroAlta: 13000, plan: [{ concepto: 'Aceite y filtro', cadaKm: 10000 }] };
    const sinRegla = armarEdicion(null);
    const base = await sinRegla.servicio.guardar(1, 2, cuerpo, CEO);
    const tablas = JSON.stringify(sinRegla.prisma.t);
    for (const modo of ['apagada', 'aprendizaje', 'activa'] as const) {
      const otro = armarEdicion(modo);
      expect(await otro.servicio.guardar(1, 2, cuerpo, CEO)).toEqual(base);
      expect(JSON.stringify(otro.prisma.t)).toBe(tablas);
    }
  });

  it('editar solo la ficha técnica (sin nombre ni placas) también mueve la versión del vehículo, y ya no escribe en vacío', async () => {
    const { servicio, prisma } = armarEdicion('aprendizaje');
    const f = await servicio.guardar(1, 2, { marca: 'Nissan', tanqueLitros: 85 }, CEO);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { updatedAt: expect.any(Date) } });
    expect(f.vehiculo.updatedAt).toBe(AHORA);
    expect(f.vehiculo.nombre).toBe(ASSET.nombre);
    expect(f.vehiculo.placas).toBe(ASSET.placas);
  });

  it('sin la regla inyectada (como en las pruebas viejas) tampoco comprueba, aunque llegue el campo', async () => {
    const { servicio, prisma } = armarEdicion(null);
    await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: AJENA }, CEO);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { placas: 'TXA-99-99', updatedAt: expect.any(Date) } });
  });

  it('versión igual en aprendizaje: pasa, la escritura no cambia y se cuenta «sin choque»', async () => {
    const { servicio, prisma, reglas } = armarEdicion('aprendizaje');
    await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: T0.toISOString() }, CEO);
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 1, chocaria: false });
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { placas: 'TXA-99-99', updatedAt: expect.any(Date) } });
  });

  it('versión igual con la regla activa: pasa y la escritura exige la versión que se leyó', async () => {
    const { servicio, prisma } = armarEdicion('activa');
    const f = await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: T0.toISOString() }, CEO);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 2, updatedAt: T0 }, data: { placas: 'TXA-99-99', updatedAt: expect.any(Date) } });
    expect(f.vehiculo.placas).toBe('TXA-99-99');
  });

  it('versión distinta en aprendizaje: la edición pasa igual que hoy y el choque se cuenta', async () => {
    const { servicio, prisma, reglas } = armarEdicion('aprendizaje');
    const f = await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: AJENA }, CEO);
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 1, chocaria: true });
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { placas: 'TXA-99-99', updatedAt: expect.any(Date) } });
    expect(f.vehiculo.placas).toBe('TXA-99-99');
  });

  it('versión distinta con la regla activa: 409 con el cuerpo del contrato y no se escribe NADA (ni la ficha, ni el programa, ni el costo)', async () => {
    const { servicio, prisma, libro } = armarEdicion('activa');
    const antes = JSON.stringify(prisma.t);
    const falla = await servicio
      .guardar(1, 2, { placas: 'TXA-99-99', plan: [{ concepto: 'Bujías', cadaKm: 100000 }], costo: { valor: 500000 }, versionEsperada: AJENA }, CEO, { recostear: true })
      .catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.getStatus()).toBe(409);
    expect(falla.cuerpo).toEqual({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      // La hora actual es la que tiene el vehículo en la base (T0), no la que traía quien editaba.
      actual: { updatedAt: T0.toISOString(), cambiadoPor: null },
    });
    expect(prisma.vehicleAsset.update).not.toHaveBeenCalled();
    expect(prisma.vehiculoEspecificacion.upsert).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(libro.sincronizar).not.toHaveBeenCalled();
    expect(JSON.stringify(prisma.t)).toBe(antes);
  });

  it('el 409 dice quién cambió cuando la última entrada del expediente es de ese cambio', async () => {
    const { servicio, expediente } = armarEdicion('activa');
    expediente.historial.mockResolvedValue({ entradas: [{ at: new Date(T0.getTime() + 800).toISOString(), clase: 'cambio', autor: { id: 2, nombre: 'Ana' } }] });
    const falla = await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: AJENA }, CEO).catch((e) => e);
    expect(falla.cuerpo.actual.cambiadoPor).toEqual({ id: 2, nombre: 'Ana' });
    expect(expediente.historial).toHaveBeenCalledWith('VehicleAsset', 2, 1, 20);
  });

  it('con la regla activa, si alguien guardó entre la lectura y la escritura: 409 con la hora nueva, y la transacción no deja nada', async () => {
    const { servicio, prisma } = armarEdicion('activa');
    const original = prisma.vehicleAsset.update.getMockImplementation()!;
    // La otra persona guarda justo después de que esta leyó la versión y antes de que escriba.
    prisma.vehicleAsset.update.mockImplementationOnce(async (args: any) => {
      prisma.t.assets[0].updatedAt = T1;
      return original(args);
    });
    const falla = await servicio
      .guardar(1, 2, { placas: 'TXA-99-99', marca: 'Otra', plan: [{ concepto: 'Bujías', cadaKm: 100000 }], versionEsperada: T0.toISOString() }, CEO)
      .catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.cuerpo.actual.updatedAt).toBe(T1.toISOString());
    // Lo primero que se escribe es el vehículo con su versión: al perder, no se tocó la ficha ni el programa.
    expect(prisma.vehiculoEspecificacion.upsert).not.toHaveBeenCalled();
    expect(prisma.t.planes).toHaveLength(0);
    expect(prisma.t.assets[0].placas).toBe(ASSET.placas);
  });

  it('lo mismo si Prisma contesta P2025 en vez de null', async () => {
    const { servicio, prisma } = armarEdicion('activa');
    prisma.vehicleAsset.update.mockImplementationOnce(async () => {
      prisma.t.assets[0].updatedAt = T1;
      throw Object.assign(new Error('Record to update not found.'), { code: 'P2025' });
    });
    const falla = await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: T0.toISOString() }, CEO).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.cuerpo.actual.updatedAt).toBe(T1.toISOString());
  });

  it('con la regla activa y el vehículo borrado entre la lectura y la escritura: 404, no 409', async () => {
    const { servicio, prisma } = armarEdicion('activa');
    prisma.vehicleAsset.update.mockImplementationOnce(async () => {
      prisma.t.assets.length = 0;
      return null;
    });
    await expect(servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: T0.toISOString() }, CEO)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sin la regla activa, un vehículo que desaparece en medio también da 404 (antes tronaba con un error de programa)', async () => {
    const { servicio, prisma } = armarEdicion('aprendizaje');
    prisma.vehicleAsset.update.mockImplementationOnce(async () => null);
    await expect(servicio.guardar(1, 2, { placas: 'TXA-99-99' }, CEO)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('`versionEsperada` nunca llega a la base, con o sin choque, en cualquier modo', async () => {
    for (const modo of ['apagada', 'aprendizaje', 'activa'] as const) {
      for (const version of [T0.toISOString(), AJENA, 'basura', null]) {
        const { servicio, prisma } = armarEdicion(modo);
        await servicio.guardar(1, 2, { placas: 'TXA-99-99', marca: 'Nissan', plan: [{ concepto: 'Aceite', cadaKm: 10000 }], versionEsperada: version }, CEO).catch(() => undefined);
        for (const tabla of Object.values(prisma) as any[]) {
          for (const fn of [tabla?.create, tabla?.update, tabla?.upsert, tabla?.updateMany]) {
            for (const [args] of fn?.mock?.calls ?? []) expect(JSON.stringify(args)).not.toContain('versionEsperada');
          }
        }
      }
    }
  });

  it('una versión que no es fecha se trata como si no llegara', async () => {
    const { servicio, prisma, reglas } = armarEdicion('activa');
    await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: 'ayer' }, CEO);
    expect(reglas!.decidir).not.toHaveBeenCalled();
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { placas: 'TXA-99-99', updatedAt: expect.any(Date) } });
  });

  it('el alta no tiene versión que pisar: se ignora el campo y la regla ni se consulta', async () => {
    const { servicio, prisma, reglas } = armarEdicion('activa', { assets: [] });
    const f = await servicio.guardar(1, null, { marca: 'Nissan', modelo: 'NP300', anio: 2027, versionEsperada: AJENA }, CEO);
    expect(reglas!.decidir).not.toHaveBeenCalled();
    expect(prisma.t.assets).toHaveLength(1);
    expect(f.vehiculo.nombre).toBe('Nissan NP300 2027');
  });

  it('los errores de permiso y de validación mandan sobre el 409', async () => {
    const { servicio, prisma } = armarEdicion('activa');
    // 403: el costo lo captura dirección o contabilidad.
    await expect(servicio.guardar(1, 2, { costo: { valor: 500000 }, versionEsperada: AJENA }, TECNICO)).rejects.toBeInstanceOf(ForbiddenException);
    // 400: un manual que no se subió aquí.
    await expect(servicio.guardar(1, 2, { manual: { url: 'https://otro.com/m.pdf', nombre: 'm' }, versionEsperada: AJENA }, CEO)).rejects.toBeInstanceOf(BadRequestException);
    // 404: un vehículo que no existe (o de otra empresa).
    await expect(servicio.guardar(1, 999, { placas: 'X', versionEsperada: AJENA }, CEO)).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.guardar(2, 2, { placas: 'X', versionEsperada: AJENA }, CEO)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.vehicleAsset.update).not.toHaveBeenCalled();
  });

  it('si la regla falla por dentro, la edición sigue como hoy', async () => {
    const { servicio, prisma, reglas } = armarEdicion('activa');
    reglas!.decidir.mockRejectedValueOnce(new Error('base de reglas caída'));
    await servicio.guardar(1, 2, { placas: 'TXA-99-99', versionEsperada: AJENA }, CEO);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { placas: 'TXA-99-99', updatedAt: expect.any(Date) } });
  });
});
