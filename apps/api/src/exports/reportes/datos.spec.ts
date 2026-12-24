import { agrupar, horasLegibles, num, numONada } from './armado.js';
import { estadoDelDia, armarActividades } from './datos-personas.js';
import { aQueSeCarga, armarCotizaciones, armarFacturas, armarProyectos, armarVehiculos, armarViaticos, cuantasFotos, mesLegible } from './datos-dinero.js';
import { fotosEnOrden } from './datos-evidencias.js';
import { vivioEnElPeriodo } from './reportes.service.js';

const DICIEMBRE = { desde: '2026-12-01', hasta: '2026-12-31' };
const conTablas = (tablas: Record<string, unknown[]>) =>
  new Proxy({}, { get: (_t, tabla: string) => ({ findMany: async () => tablas[tabla] ?? [] }) }) as any;
const hoja = (r: { hojas: Array<{ hoja: string; filas: any[]; columnas: any[] }> }, nombre: string) => r.hojas.find((h) => h.hoja === nombre)!;

describe('piezas', () => {
  it('horas, números y grupos', () => {
    expect([horasLegibles(0), horasLegibles(45), horasLegibles(120), horasLegibles(150)]).toEqual(['-', '45 min', '2 h', '2 h 30 min']);
    expect(num({ toNumber: () => 12.5 })).toBe(12.5);
    expect(num('no')).toBe(0);
    expect(numONada(null)).toBeNull();
    expect(agrupar([{ q: 'B', n: 1 }, { q: 'A', n: 3 }, { q: 'B', n: 4 }], (f) => f.q, (f) => ({ n: f.n }), 'n')).toEqual([{ nombre: 'B', n: 5 }, { nombre: 'A', n: 3 }]);
    expect(mesLegible('2026-12')).toBe('Diciembre 2026');
  });
});

describe('asistencia', () => {
  const dia = { fecha: '2026-12-10', laborable: true, conJornada: true, retardo: false, abierta: false, sinSalida: false, sinChecada: false, faltaJustificada: false } as any;
  it.each([
    [{}, 'A tiempo'],
    [{ retardo: true }, 'Retardo'],
    [{ abierta: true }, 'En jornada'],
    [{ sinSalida: true }, 'Sin salida'],
    [{ conJornada: false, sinChecada: true }, 'No checó'],
    [{ conJornada: false, faltaJustificada: true }, 'Justificado'],
    [{ laborable: false }, 'Trabajó en descanso'],
    [{ conJornada: false }, 'Pendiente'],
  ])('%j se lee «%s»', (cambio, esperado) => {
    expect(estadoDelDia({ ...dia, ...cambio }, '2026-12-24')).toBe(esperado);
  });
});

describe('actividades', () => {
  const sesion = (userId: number, nombre: string, horas: number) => ({ userId, startedAt: new Date('2026-12-10T15:00:00Z'), endedAt: new Date(Date.parse('2026-12-10T15:00:00Z') + horas * 3_600_000), user: { nombre } });
  const actividad = {
    anNumber: 'AN-1', titulo: 'Colocar cámaras', estatus: 'Finalizada', prioridad: null, ticketType: 'INSTALACION', ticketTypeCustom: null, tipoClave: null, coreKind: 'proyecto',
    cotizacionId: null, cctvDisenoId: null, projectId: 9, clientId: null, clienteFinalId: null, fechaAsignacion: new Date('2026-12-10T15:00:00Z'), fechaEntregaEsperada: new Date('2026-12-10T23:00:00Z'),
    fechaInicio: null, fechaFinalizacion: new Date('2026-12-10T20:00:00Z'), tiempoEstimadoMin: 120, responsableId: 1, responsable: { nombre: 'Ana' }, project: { title: 'Bodega', client: { id: 2, name: 'Cliente' } },
    client: null, clienteFinal: null, assignees: [{ userId: 1, user: { nombre: 'Ana' } }, { userId: 2, user: { nombre: 'Beto' } }], workSessions: [sesion(1, 'Ana', 2), sesion(2, 'Beto', 1)], _count: { activityEvidences: 1 },
  };

  it('cada quien con sus propias horas, y la actividad cuenta una vez', async () => {
    const r = await armarActividades(conTablas({ activity: [actividad] }), 2, DICIEMBRE, null);
    expect(r.filas).toBe(1);
    expect(hoja(r, 'Actividades').filas[0]).toMatchObject({ donde: 'Bodega', deQueEs: 'Proyecto', equipo: 'Beto', minutos: 180, aTiempo: 'Sí' });
    expect(hoja(r, 'Por persona').filas.map((f) => [f.nombre, f.minutos])).toEqual([['Ana', 120], ['Beto', 60]]);
    expect(r.pdf!.cifras[3].value).toBe('3 h');
  });

  it('a un encargado no le aparecen en «Por persona» quienes no son de su equipo', async () => {
    const r = await armarActividades(conTablas({ activity: [actividad] }), 2, DICIEMBRE, new Map([[2, 'Beto']]));
    expect(hoja(r, 'Por persona').filas.map((f) => f.nombre)).toEqual(['Beto']);
  });
});

describe('viáticos', () => {
  it('a qué se carga: lo elegido manda, luego la actividad, y si no Operativo', () => {
    expect(aQueSeCarga({ proyecto: { title: 'IPADE' }, destino: 'PROYECTO' })).toEqual({ tipo: 'Proyecto', nombre: 'IPADE' });
    expect(aQueSeCarga({ actividad: { titulo: 'Revisar', clientId: 3, client: { name: 'Hotel' } } })).toEqual({ tipo: 'Servicio', nombre: 'Hotel' });
    expect(aQueSeCarga({ destino: 'PROYECTO' })).toEqual({ tipo: 'Proyecto', nombre: 'Falta decir cuál' });
    expect(aQueSeCarga({ actividad: { titulo: 'Inventario' } })).toEqual({ tipo: 'Operativo', nombre: 'Operativo' });
  });

  it('lo autorizado sin ticket queda por comprobar', async () => {
    const viatico = { id: 7, usuarioId: 1, categoria: 'COMBUSTIBLE', motivo: null, estatus: 'Aprobado', montoSolicitado: 850, montoAprobado: 800, montoComprobado: null, fechaSolicitud: new Date('2026-12-10T18:00:00Z'), pagadoAt: null, foraneo: false, destino: 'PROYECTO', User: { nombre: 'Ana' }, proyecto: { title: 'IPADE' }, servicioCliente: null, Activity: null, tickets: [] };
    const r = await armarViaticos(conTablas({ viatico: [viatico] }), 2, DICIEMBRE);
    expect(hoja(r, 'Viáticos').filas[0]).toMatchObject({ solicitado: 850, aprobado: 800, porComprobar: 800, destino: 'Proyecto', nombre: 'IPADE' });
    expect(hoja(r, 'Por proyecto').filas[0]).toMatchObject({ nombre: 'Proyecto · IPADE', aprobado: 800 });
    expect(hoja(r, 'Por mes').filas[0].nombre).toBe('Diciembre 2026');
  });
});

describe('vehículos', () => {
  it('cuenta las fotos nuevas y las de antes', () => {
    expect(cuantasFotos({ fotos: [{ url: 'a' }, { url: 'b' }] }, '/t.jpg', null)).toBe(3);
    expect(cuantasFotos(null, null, '/vieja.jpg')).toBe(1);
    expect(cuantasFotos(null, null, null)).toBe(0);
  });

  it('la gasolina de cada unidad incluye la que se cargó sin préstamo, una sola vez', async () => {
    const prestamo = { id: 1, vehicleId: 5, nombreVehiculo: 'Van', placasVehiculo: 'X', motivoUso: null, estatusAprobacion: 'Aprobado', entregaEstatus: 'Devuelto', fechaSolicitud: new Date(), fechaInicio: new Date(), fechaFin: new Date(), odometroInicio: 100, odometroFin: 180, kmRecorridos: null, combustibleInicioPct: 50, combustibleFinPct: 40, costoUso: 300, fotosSalida: null, fotosDevolucion: null, fotoTableroSalidaUrl: null, fotoTableroDevolucionUrl: null, evidenciaEntregaUrl: null, evidenciaDevolucionUrl: null, destino: 'OPERATIVO', vehiculo: { nombre: 'Van', placas: 'X' }, solicitante: { nombre: 'Ana' }, encargado: null, proyecto: null, servicioCliente: null, actividad: null, cargas: [{ litros: 20, importe: 480 }] };
    const carga = (importe: number) => ({ vehicleId: 5, fecha: new Date(), odometro: 150, litros: 20, importe, tanqueLleno: true, ticketUrl: null, tableroUrl: null, registradoPorId: null });
    const r = await armarVehiculos(conTablas({ vehicleControl: [prestamo], vehiculoCarga: [carga(480), carga(500)], vehicleAsset: [{ id: 5, nombre: 'Van', placas: 'X' }] }), 2, DICIEMBRE);
    expect(hoja(r, 'Préstamos').filas[0]).toMatchObject({ km: 80, gasolina: 480, persona: 'Ana' });
    expect(hoja(r, 'Por vehículo').filas).toEqual([{ nombre: 'Van', placas: 'X', usos: 1, km: 80, litros: 40, gasolina: 980, costo: 300 }]);
  });
});

describe('cotizaciones', () => {
  const cot = (cambio: object) => ({ quoteNumber: 'C-1', issueDate: new Date(), validUntil: null, status: 'SENT', segmento: 'COMERCIAL', projectName: null, clientCompany: 'Hotel', clientName: null, currency: 'MXN', marginPercent: null, subtotal: 100, taxTotal: 16, total: 116, sentAt: null, aceptadaAt: null, signedAt: null, rejectedReason: null, archivadaAt: null, salesClient: null, createdBy: { nombre: 'Ana' }, asignadoA: null, servicioCliente: null, clienteFinal: null, proyecto: null, proyectos: [], items: [{ unitPrice: 100, unitCost: 80, qty: 1, discount: 0, marginPercent: null }], ...cambio });

  it('dice el margen y a dónde se mandó', async () => {
    const r = await armarCotizaciones(conTablas({ cotizacion: [cot({ proyecto: { id: 1, title: 'IPADE' } }), cot({})] }), 2, DICIEMBRE, { donde: {}, todas: true });
    expect(hoja(r, 'Cotizaciones').filas.map((f) => [f.margen, f.seMandoA, f.destino])).toEqual([[25, 'Proyecto', 'IPADE'], [25, 'Todavía a ningún lado', '']]);
  });

  it('nunca suma dólares con pesos', async () => {
    const r = await armarCotizaciones(conTablas({ cotizacion: [cot({}), cot({ currency: 'USD' })] }), 2, DICIEMBRE, { donde: {}, todas: false });
    expect(hoja(r, 'Cotizaciones').columnas.some((c) => c.total === 'suma')).toBe(false);
    expect(hoja(r, 'Por estado').filas).toHaveLength(2);
    expect(r.notas!.join(' ')).toContain('más de una moneda');
    expect(r.notas![0]).toContain('aquellas a las que te sumaron');
  });
});

describe('proyectos', () => {
  const proyecto = { title: 'Bodega', status: 'ACTIVE', startDate: null, endDate: null, cotizacion: { quoteNumber: 'C-9' }, resumen: { etiqueta: 'En tiempo', motivo: 'Va bien', diasDeRetraso: 0, avance: { porcentaje: 40, total: 5 } } };
  const titulos = (r: ReturnType<typeof armarProyectos>) => r.hojas[0].columnas.map((c) => c.titulo);

  it('a quien no ve dinero no le salen ni las columnas ni el folio de la cotización', () => {
    const r = armarProyectos([{ ...proyecto, dinero: null }], DICIEMBRE);
    expect(titulos(r).join(' ')).not.toMatch(/Costo|Venta|Margen|Cotización/);
    expect(JSON.stringify(r.hojas[0].filas)).not.toContain('C-9');
    expect(r.pdf!.cifras.map((c) => c.label)).not.toContain('Costo real');
  });

  it('quien lleva el proyecto ve costo contra presupuesto, sin la ganancia', () => {
    const r = armarProyectos([{ ...proyecto, dinero: { costo: 700, costoCotizado: 1000, venta: null, margenPct: null } }], DICIEMBRE);
    expect(titulos(r)).toEqual(expect.arrayContaining(['Costo presupuestado', 'Costo real', 'Queda del presupuesto']));
    expect(titulos(r).join(' ')).not.toMatch(/Venta|Margen/);
    expect(r.hojas[0].filas[0]).toMatchObject({ diferencia: 300 });
  });

  it('dirección ve además venta y margen', () => {
    expect(titulos(armarProyectos([{ ...proyecto, dinero: { costo: 700, costoCotizado: null, venta: 1500, margenPct: 53 } }], DICIEMBRE))).toEqual(expect.arrayContaining(['Venta sin IVA', 'Margen real']));
  });

  it('entran los que tuvieron vida en el periodo', () => {
    const base = { status: 'ACTIVE', createdAt: new Date('2026-06-01T18:00:00Z'), startDate: null, endDate: null, updatedAt: new Date('2026-12-20T18:00:00Z') };
    expect(vivioEnElPeriodo(base, DICIEMBRE)).toBe(true);
    expect(vivioEnElPeriodo({ ...base, status: 'COMPLETED', actualEndDate: new Date('2026-11-15T18:00:00Z') }, DICIEMBRE)).toBe(false);
    expect(vivioEnElPeriodo({ ...base, status: 'COMPLETED', actualEndDate: new Date('2026-12-03T18:00:00Z') }, DICIEMBRE)).toBe(true);
    expect(vivioEnElPeriodo({ ...base, createdAt: new Date('2027-01-05T18:00:00Z') }, DICIEMBRE)).toBe(false);
  });
});

describe('facturas', () => {
  const factura = (cambio: object) => ({ invoiceNumber: 'F-1', cfdiSerie: null, cfdiFolio: null, cfdiUuid: null, status: 'SENT', isCancelled: false, issueDate: new Date('2026-12-01T00:00:00Z'), dueDate: new Date('2026-12-10T00:00:00Z'), subtotal: 100, taxAmount: 16, totalAmount: 116, paidAmount: 16, currency: 'MXN', esAnticipo: false, receptorName: null, client: { name: 'Hotel' }, proyecto: null, cotizacion: null, ...cambio });
  const ahora = new Date('2026-12-24T18:00:00Z');

  it('lo vencido se calcula al leer y lo cancelado no se cobra ni se suma', async () => {
    const r = await armarFacturas(conTablas({ invoice: [factura({}), factura({ invoiceNumber: 'F-2', isCancelled: true })] }), 2, DICIEMBRE, ahora);
    expect(hoja(r, 'Emitidas').filas.map((f) => [f.estado, f.saldo, f.diasVencida])).toEqual([['Vencida', 100, 14], ['Cancelada', 0, null]]);
    expect(hoja(r, 'Por cobrar').filas).toHaveLength(1);
    expect(hoja(r, 'Por cliente').filas).toEqual([{ nombre: 'Hotel', moneda: 'MXN', facturas: 1, total: 116, cobrado: 16, saldo: 100, vencido: 100 }]);
    expect(hoja(r, 'Emitidas').columnas.find((c) => c.clave === 'total').total).toBeUndefined();
  });
});

describe('evidencias', () => {
  it('van en el orden del trabajo: llegó, cada pieza antes, durante y después, y salió', () => {
    const f = (momento: string, nombre: string, orden: number) => ({ momento, photoUrl: `/uploads/${nombre}-${momento}.jpg`, capturedAt: null, createdAt: new Date(), field: { nombre, orden } });
    const fotos = fotosEnOrden(
      { entryPhotoUrl: '/uploads/e.jpg', entryPhotoUploadedAt: null, evidencePhotos: ['/uploads/1.jpg', '/uploads/acta.pdf'], evidencePhotosUploadedAt: null, serviceSheetPdfUrl: null, serviceSheetUploadedAt: null, exitPhotoUrl: '/uploads/s.jpg', exitPhotoUploadedAt: null },
      [f('DESPUES', 'Cámara 1', 0), f('ANTES', 'Cámara 2', 1), f('EN_PROGRESO', 'Cámara 1', 0), f('ANTES', 'Cámara 1', 0)],
    );
    expect(fotos.map((x) => x.etiqueta)).toEqual(['Entrada', 'Antes · Cámara 1', 'Durante · Cámara 1', 'Después · Cámara 1', 'Antes · Cámara 2', 'Evidencia 1', 'Evidencia 2', 'Salida']);
    expect(fotos[6].tipo).toBe('pdf');
  });
});
