/**
 * Reportes con dinero: viáticos, vehículos, cotizaciones, proyectos y facturas. Cada consulta recibe ya resuelto lo que
 * esa persona puede ver; aquí ningún monto sale sin esa regla.
 */
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { companyWhere } from '../../common/tenant/tenant-scope.js';
import { workDateKey, workDateRange } from '../../common/time/workday.js';
import { CAMPOS_PAPEL } from '../../gestion-viaticos/mismo-gasto.js';
import { armarReporte, cifrasDeViatico, type Totales } from '../../gestion-viaticos/reporte-viaticos.js';
import { deQuienEs, dondeVive, type ActividadConLugar } from '../../panel-actividades/quien-hace-que.js';
import { SELECT_PARTIDA_MARGEN, aDondeSeMando } from '../../cotizaciones/cotizaciones.service.js';
import { margenDeCotizacion } from '../../workflow/approval-thresholds.js';
import {
  ETIQUETA_CATEGORIA_VIATICO,
  ETIQUETA_ESTADO_COTIZACION,
  ETIQUETA_ESTATUS_FACTURA,
  ETIQUETA_ESTATUS_PROYECTO,
  ETIQUETA_ESTATUS_VIATICO,
  ETIQUETA_SEGMENTO_COTIZACION,
  etiquetaDe,
} from '../../common/excel/etiquetas.js';
import type { ColumnaReporte } from '../../common/excel/reporte-excel.js';
import { pdfMoney, pdfFecha } from '../../common/pdf/nexara-pdf-theme.js';
import { esSuyaLaCotizacion, sinSuMargen } from '../../cotizaciones/margen-ajeno.js';
import { periodoLegible, type Periodo } from './catalogo.js';
import { TOPE_DETALLE_PDF, TOPE_FILAS, agrupar, avisoDeTope, centavos, notaDeDetalle, num, numONada, type ReporteArmado } from './armado.js';

const SUMA_DINERO = { tipo: 'dinero', total: 'suma' } as const;

const SELECT_LUGAR = {
  titulo: true,
  projectId: true,
  clientId: true,
  clienteFinalId: true,
  coreKind: true,
  tipoClave: true,
  cotizacionId: true,
  cctvDisenoId: true,
  project: { select: { title: true, client: { select: { id: true, name: true } } } },
  client: { select: { name: true } },
  clienteFinal: { select: { nombre: true } },
} satisfies Prisma.ActivitySelect;

/** A qué se carga un viático o un préstamo: lo que se eligió al pedirlo y, en los viejos, lo que diga su actividad. */
export function aQueSeCarga(x: {
  destino?: string | null;
  proyecto?: { title: string } | null;
  servicioCliente?: { nombre: string } | null;
  actividad?: ActividadConLugar | null;
}): { tipo: string; nombre: string } {
  if (x.proyecto) return { tipo: 'Proyecto', nombre: x.proyecto.title };
  if (x.servicioCliente) return { tipo: 'Servicio', nombre: x.servicioCliente.nombre };
  if (x.actividad) {
    const vertiente = dondeVive(x.actividad).vertiente;
    const quien = deQuienEs(x.actividad);
    const nombre = quien.proyecto ?? quien.cliente;
    if (nombre) return { tipo: vertiente === 'PROYECTO' ? 'Proyecto' : vertiente === 'SERVICIO' ? 'Servicio' : 'Operativo', nombre };
  }
  if (x.destino === 'PROYECTO') return { tipo: 'Proyecto', nombre: 'Falta decir cuál' };
  if (x.destino === 'SERVICIO') return { tipo: 'Servicio', nombre: 'Falta decir cuál' };
  return { tipo: 'Operativo', nombre: 'Operativo' };
}

// ── Viáticos ──────────────────────────────────────────────────────────────────

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function mesLegible(clave: string): string {
  const [y, m] = clave.split('-');
  const nombre = MESES[Number(m) - 1];
  return nombre ? `${nombre[0].toUpperCase()}${nombre.slice(1)} ${y}` : clave;
}

const COLUMNAS_CIFRAS: ColumnaReporte<any>[] = [
  { clave: 'viaticos', titulo: 'Viáticos', tipo: 'entero', total: 'suma', ancho: 10 },
  { clave: 'solicitado', titulo: 'Pedido', ...SUMA_DINERO },
  { clave: 'aprobado', titulo: 'Autorizado', ...SUMA_DINERO },
  { clave: 'comprobado', titulo: 'Comprobado', ...SUMA_DINERO },
  { clave: 'enRevision', titulo: 'En revisión', ...SUMA_DINERO },
  { clave: 'porComprobar', titulo: 'Por comprobar', ...SUMA_DINERO },
  { clave: 'excedente', titulo: 'De más', ...SUMA_DINERO },
  { clave: 'enTramite', titulo: 'Espera firma', ...SUMA_DINERO },
];

export async function armarViaticos(prisma: PrismaService, companyId: number, p: Periodo): Promise<ReporteArmado> {
  const viaticos = await prisma.viatico.findMany({
    where: { ...companyWhere(companyId), deletedAt: null, fechaSolicitud: workDateRange(p.desde, p.hasta) },
    orderBy: [{ fechaSolicitud: 'desc' }, { id: 'desc' }],
    take: TOPE_FILAS,
    select: {
      id: true,
      usuarioId: true,
      categoria: true,
      motivo: true,
      estatus: true,
      montoSolicitado: true,
      montoAprobado: true,
      montoComprobado: true,
      fechaSolicitud: true,
      pagadoAt: true,
      foraneo: true,
      destino: true,
      User: { select: { nombre: true } },
      proyecto: { select: { title: true } },
      servicioCliente: { select: { nombre: true } },
      Activity: { select: { anNumber: true, ...SELECT_LUGAR } },
      tickets: { select: CAMPOS_PAPEL },
    },
  });
  const paraCuentas = viaticos.map((v) => ({ ...v, nombre: v.User?.nombre ?? null }));
  const filas = viaticos.map((v, i) => {
    const c = cifrasDeViatico(paraCuentas[i]);
    const lugar = aQueSeCarga({ ...v, actividad: v.Activity });
    return {
      folio: `V-${v.id}`,
      fecha: v.fechaSolicitud,
      persona: v.User?.nombre ?? '',
      categoria: etiquetaDe(ETIQUETA_CATEGORIA_VIATICO, v.categoria),
      motivo: v.motivo ?? '',
      destino: lugar.tipo,
      nombre: lugar.nombre,
      actividad: v.Activity?.anNumber ?? '',
      foraneo: v.foraneo,
      estatus: etiquetaDe(ETIQUETA_ESTATUS_VIATICO, v.estatus),
      viaticos: 1,
      solicitado: c.solicitado / 100,
      aprobado: c.aprobado / 100,
      comprobado: c.comprobado / 100,
      enRevision: c.enRevision / 100,
      porComprobar: c.porComprobar / 100,
      excedente: c.excedente / 100,
      enTramite: c.enTramite / 100,
      tickets: v.tickets.length,
      pagado: v.pagadoAt,
    };
  });
  type Fila = (typeof filas)[number];
  const reporte = armarReporte(paraCuentas, p.desde, p.hasta);
  const lugares = agrupar(
    filas,
    (f) => (f.destino === 'Operativo' && f.nombre === 'Operativo' ? 'Operativo' : `${f.destino} · ${f.nombre}`),
    (f) => ({
      viaticos: 1,
      solicitado: f.solicitado,
      aprobado: f.aprobado,
      comprobado: f.comprobado,
      enRevision: f.enRevision,
      porComprobar: f.porComprobar,
      excedente: f.excedente,
      enTramite: f.enTramite,
    }),
    'aprobado',
  );
  const subtitulo = periodoLegible(p);
  const t = reporte.totales;
  const columnasPdf = (titulo: string, nombre: (f: any) => string) => [
    { titulo, ancho: 34, valor: nombre },
    { titulo: 'Viáticos', ancho: 9, alinear: 'right' as const, valor: (f: Totales) => String(f.viaticos) },
    { titulo: 'Pedido', ancho: 14, alinear: 'right' as const, valor: (f: Totales) => pdfMoney(f.solicitado) },
    { titulo: 'Autorizado', ancho: 14, alinear: 'right' as const, valor: (f: Totales) => pdfMoney(f.aprobado) },
    { titulo: 'Comprobado', ancho: 14, alinear: 'right' as const, valor: (f: Totales) => pdfMoney(f.comprobado) },
    { titulo: 'Por comprobar', ancho: 14, alinear: 'right' as const, valor: (f: Totales) => pdfMoney(f.porComprobar) },
  ];
  return {
    filas: filas.length,
    notas: [
      'Cada viático cuenta en el día en que se pidió.',
      'Comprobado es la suma de sus tickets no rechazados. Por comprobar es lo autorizado que todavía no tiene ticket: se comprueba o se devuelve.',
      ...avisoDeTope(filas.length),
    ],
    hojas: [
      {
        hoja: 'Viáticos',
        titulo: 'Viáticos',
        subtitulo,
        filas,
        columnas: [
          { clave: 'folio', titulo: 'Folio', ancho: 10 },
          { clave: 'fecha', titulo: 'Pedido el', tipo: 'fecha' },
          { clave: 'persona', titulo: 'Persona', ancho: 28 },
          { clave: 'categoria', titulo: 'Categoría', ancho: 14 },
          { clave: 'motivo', titulo: 'Motivo', ancho: 34 },
          { clave: 'destino', titulo: 'Se carga a', ancho: 12 },
          { clave: 'nombre', titulo: 'Proyecto o servicio', ancho: 34 },
          { clave: 'actividad', titulo: 'Actividad', ancho: 14 },
          { clave: 'foraneo', titulo: 'Fuera de la ciudad', tipo: 'booleano', ancho: 12 },
          { clave: 'estatus', titulo: 'Estatus', ancho: 22 },
          { clave: 'solicitado', titulo: 'Pedido', ...SUMA_DINERO },
          { clave: 'aprobado', titulo: 'Autorizado', ...SUMA_DINERO },
          { clave: 'comprobado', titulo: 'Comprobado', ...SUMA_DINERO },
          { clave: 'enRevision', titulo: 'En revisión', ...SUMA_DINERO },
          { clave: 'porComprobar', titulo: 'Por comprobar', ...SUMA_DINERO },
          { clave: 'excedente', titulo: 'De más', ...SUMA_DINERO },
          { clave: 'tickets', titulo: 'Tickets', tipo: 'entero', total: 'suma', ancho: 9 },
          { clave: 'pagado', titulo: 'Depositado', tipo: 'fechaHora' },
        ],
      },
      { hoja: 'Por persona', titulo: 'Viáticos por persona', subtitulo, filas: reporte.personas, columnas: [{ clave: 'nombre', titulo: 'Persona', ancho: 30 }, ...COLUMNAS_CIFRAS, { clave: 'porcentaje', titulo: 'Comprobado', tipo: 'porcentaje', ancho: 12 }] },
      { hoja: 'Por proyecto', titulo: 'Viáticos por proyecto o servicio', subtitulo, filas: lugares, columnas: [{ clave: 'nombre', titulo: 'Se cargó a', ancho: 44 }, ...COLUMNAS_CIFRAS] },
      { hoja: 'Por mes', titulo: 'Viáticos por mes', subtitulo, filas: reporte.meses.map((m) => ({ ...m, nombre: mesLegible(m.mes) })), columnas: [{ clave: 'nombre', titulo: 'Mes', ancho: 20 }, ...COLUMNAS_CIFRAS] },
    ],
    pdf: {
      acento: 'viatics',
      cifras: [
        { label: 'Pedido', value: pdfMoney(t.solicitado) },
        { label: 'Autorizado', value: pdfMoney(t.aprobado) },
        { label: 'Comprobado', value: pdfMoney(t.comprobado) },
        { label: 'Por comprobar', value: pdfMoney(t.porComprobar) },
      ],
      secciones: [
        { titulo: 'Por persona', filas: reporte.personas, columnas: columnasPdf('Persona', (f) => f.nombre) },
        { titulo: 'Por proyecto o servicio', filas: lugares, columnas: columnasPdf('Se cargó a', (f) => f.nombre) },
        {
          titulo: 'Viáticos',
          nota: notaDeDetalle(filas.length),
          filas: filas.slice(0, TOPE_DETALLE_PDF),
          columnas: [
            { titulo: 'Folio', ancho: 8, valor: (f: Fila) => f.folio },
            { titulo: 'Pedido el', ancho: 10, valor: (f: Fila) => pdfFecha(f.fecha) },
            { titulo: 'Persona', ancho: 20, valor: (f: Fila) => f.persona },
            { titulo: 'Categoría', ancho: 12, valor: (f: Fila) => f.categoria },
            { titulo: 'Se carga a', ancho: 24, valor: (f: Fila) => f.nombre },
            { titulo: 'Estatus', ancho: 14, valor: (f: Fila) => f.estatus },
            { titulo: 'Pedido', ancho: 11, alinear: 'right', valor: (f: Fila) => pdfMoney(f.solicitado) },
            { titulo: 'Autorizado', ancho: 11, alinear: 'right', valor: (f: Fila) => pdfMoney(f.aprobado) },
            { titulo: 'Comprobado', ancho: 11, alinear: 'right', valor: (f: Fila) => pdfMoney(f.comprobado) },
          ],
        },
      ],
    },
  };
}

// ── Vehículos ─────────────────────────────────────────────────────────────────

/** Fotos guardadas de una entrega o devolución: las de cada lado y la del tablero. */
export function cuantasFotos(payload: unknown, tablero: string | null | undefined, vieja: string | null | undefined): number {
  const crudo = Array.isArray(payload) ? payload : (payload as { fotos?: unknown } | null)?.fotos;
  const lados = Array.isArray(crudo) ? crudo.filter(Boolean).length : 0;
  return lados + (tablero ? 1 : 0) + (!lados && !tablero && vieja ? 1 : 0);
}

const ETIQUETA_PRESTAMO: Record<string, string> = { 'En uso': 'En uso', Devuelto: 'Devuelto', Pendiente: 'Por salir' };

export async function armarVehiculos(prisma: PrismaService, companyId: number, p: Periodo): Promise<ReporteArmado> {
  const rango = workDateRange(p.desde, p.hasta);
  const [prestamos, cargas, unidades] = await Promise.all([
    prisma.vehicleControl.findMany({
      // Cuenta por el día en que salió; el que no ha salido, por el día en que lo pidieron.
      where: { ...companyWhere(companyId), OR: [{ fechaInicio: rango }, { fechaInicio: null, fechaSolicitud: rango }] },
      orderBy: [{ fechaSolicitud: 'desc' }, { id: 'desc' }],
      take: TOPE_FILAS,
      select: {
        id: true,
        vehicleId: true,
        nombreVehiculo: true,
        placasVehiculo: true,
        motivoUso: true,
        estatusAprobacion: true,
        entregaEstatus: true,
        fechaSolicitud: true,
        fechaInicio: true,
        fechaFin: true,
        odometroInicio: true,
        odometroFin: true,
        kmRecorridos: true,
        combustibleInicioPct: true,
        combustibleFinPct: true,
        costoUso: true,
        fotosSalida: true,
        fotosDevolucion: true,
        fotoTableroSalidaUrl: true,
        fotoTableroDevolucionUrl: true,
        evidenciaEntregaUrl: true,
        evidenciaDevolucionUrl: true,
        destino: true,
        vehiculo: { select: { nombre: true, placas: true } },
        solicitante: { select: { nombre: true } },
        encargado: { select: { nombre: true } },
        proyecto: { select: { title: true } },
        servicioCliente: { select: { nombre: true } },
        actividad: { select: { anNumber: true, ...SELECT_LUGAR } },
        cargas: { select: { litros: true, importe: true } },
      },
    }),
    prisma.vehiculoCarga.findMany({
      where: { ...companyWhere(companyId), fecha: rango },
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
      take: TOPE_FILAS,
      select: { vehicleId: true, fecha: true, odometro: true, litros: true, importe: true, tanqueLleno: true, ticketUrl: true, tableroUrl: true, registradoPorId: true },
    }),
    prisma.vehicleAsset.findMany({ where: { ...companyWhere(companyId) }, select: { id: true, nombre: true, placas: true } }),
  ]);
  const quienes = [...new Set(cargas.map((c) => c.registradoPorId).filter((v): v is number => v != null))];
  const personas = quienes.length ? await prisma.user.findMany({ where: { id: { in: quienes } }, select: { id: true, nombre: true } }) : [];
  const nombreDe = new Map(personas.map((x) => [x.id, x.nombre]));
  const unidad = new Map(unidades.map((u) => [u.id, u]));

  const filas = prestamos.map((c) => {
    const lugar = aQueSeCarga(c);
    const km = c.kmRecorridos ?? (c.odometroInicio != null && c.odometroFin != null && c.odometroFin >= c.odometroInicio ? c.odometroFin - c.odometroInicio : null);
    return {
      vehicleId: c.vehicleId,
      vehiculo: c.vehiculo?.nombre ?? c.nombreVehiculo ?? 'Sin vehículo asignado',
      placas: c.vehiculo?.placas ?? c.placasVehiculo ?? '',
      persona: c.encargado?.nombre ?? c.solicitante?.nombre ?? '',
      motivo: c.motivoUso ?? '',
      destino: lugar.tipo,
      nombre: lugar.nombre,
      actividad: c.actividad?.anNumber ?? '',
      estado: c.estatusAprobacion === 'Aprobado' || c.estatusAprobacion === 'Aprobada' ? etiquetaDe(ETIQUETA_PRESTAMO, c.entregaEstatus) : etiquetaDe({ Pendiente: 'Por aprobar', Rechazada: 'Rechazado' }, c.estatusAprobacion),
      pedido: c.fechaSolicitud,
      salida: c.fechaInicio,
      regreso: c.fechaFin,
      kmSalida: c.odometroInicio,
      kmRegreso: c.odometroFin,
      km,
      tanqueSalida: c.combustibleInicioPct,
      tanqueRegreso: c.combustibleFinPct,
      litros: c.cargas.length ? centavos(c.cargas.reduce((s, g) => s + num(g.litros), 0)) : null,
      gasolina: c.cargas.length ? centavos(c.cargas.reduce((s, g) => s + num(g.importe), 0)) : null,
      costo: numONada(c.costoUso),
      fotosSalida: cuantasFotos(c.fotosSalida, c.fotoTableroSalidaUrl, c.evidenciaEntregaUrl),
      fotosRegreso: cuantasFotos(c.fotosDevolucion, c.fotoTableroDevolucionUrl, c.evidenciaDevolucionUrl),
    };
  });

  const porUnidad = new Map<string, { nombre: string; placas: string; usos: number; km: number; litros: number; gasolina: number; costo: number }>();
  const grupo = (id: number | null | undefined, nombre: string, placas: string) => {
    const llave = id != null ? `#${id}` : nombre;
    const g = porUnidad.get(llave) ?? { nombre, placas, usos: 0, km: 0, litros: 0, gasolina: 0, costo: 0 };
    porUnidad.set(llave, g);
    return g;
  };
  for (const f of filas) {
    if (!f.salida) continue;
    const g = grupo(f.vehicleId, f.vehiculo, f.placas);
    g.usos += 1;
    g.km += f.km ?? 0;
    g.costo = centavos(g.costo + (f.costo ?? 0));
  }
  // La gasolina se cuenta de las cargas, no de los préstamos: así entra también la que se cargó sin préstamo.
  for (const c of cargas) {
    const u = unidad.get(c.vehicleId);
    const g = grupo(c.vehicleId, u?.nombre ?? 'Vehículo dado de baja', u?.placas ?? '');
    g.litros = centavos(g.litros + num(c.litros));
    g.gasolina = centavos(g.gasolina + num(c.importe));
  }
  const subtitulo = periodoLegible(p);
  return {
    filas: filas.length + cargas.length,
    notas: [
      'Cada préstamo cuenta el día en que salió el vehículo; el que no ha salido, el día en que se pidió.',
      'En «Por vehículo», la gasolina incluye las cargas hechas sin préstamo.',
      ...avisoDeTope(Math.max(filas.length, cargas.length)),
    ],
    hojas: [
      {
        hoja: 'Préstamos',
        titulo: 'Uso de vehículos',
        subtitulo,
        filas,
        columnas: [
          { clave: 'vehiculo', titulo: 'Vehículo', ancho: 24 },
          { clave: 'placas', titulo: 'Placas', ancho: 12 },
          { clave: 'persona', titulo: 'Quién lo llevó', ancho: 26 },
          { clave: 'motivo', titulo: 'Para qué', ancho: 34 },
          { clave: 'destino', titulo: 'De qué es', ancho: 12 },
          { clave: 'nombre', titulo: 'Proyecto o servicio', ancho: 32 },
          { clave: 'actividad', titulo: 'Actividad', ancho: 14 },
          { clave: 'estado', titulo: 'Cómo va', ancho: 13 },
          { clave: 'pedido', titulo: 'Pedido el', tipo: 'fechaHora' },
          { clave: 'salida', titulo: 'Salió', tipo: 'fechaHora' },
          { clave: 'regreso', titulo: 'Regresó', tipo: 'fechaHora' },
          { clave: 'kmSalida', titulo: 'Km al salir', tipo: 'entero', ancho: 12 },
          { clave: 'kmRegreso', titulo: 'Km al regresar', tipo: 'entero', ancho: 12 },
          { clave: 'km', titulo: 'Km recorridos', tipo: 'entero', total: 'suma', ancho: 12 },
          { clave: 'tanqueSalida', titulo: 'Tanque al salir', tipo: 'porcentaje', ancho: 12 },
          { clave: 'tanqueRegreso', titulo: 'Tanque al regresar', tipo: 'porcentaje', ancho: 12 },
          { clave: 'litros', titulo: 'Litros cargados', tipo: 'numero', total: 'suma', ancho: 12 },
          { clave: 'gasolina', titulo: 'Gasolina', ...SUMA_DINERO },
          { clave: 'costo', titulo: 'Costo del uso', ...SUMA_DINERO },
          { clave: 'fotosSalida', titulo: 'Fotos al salir', tipo: 'entero', ancho: 11 },
          { clave: 'fotosRegreso', titulo: 'Fotos al regresar', tipo: 'entero', ancho: 11 },
        ],
      },
      {
        hoja: 'Por vehículo',
        titulo: 'Uso por vehículo',
        subtitulo,
        filas: [...porUnidad.values()].sort((a, b) => b.km - a.km || a.nombre.localeCompare(b.nombre, 'es')),
        columnas: [
          { clave: 'nombre', titulo: 'Vehículo', ancho: 26 },
          { clave: 'placas', titulo: 'Placas', ancho: 12 },
          { clave: 'usos', titulo: 'Salidas', tipo: 'entero', total: 'suma', ancho: 10 },
          { clave: 'km', titulo: 'Km recorridos', tipo: 'entero', total: 'suma', ancho: 13 },
          { clave: 'litros', titulo: 'Litros', tipo: 'numero', total: 'suma', ancho: 11 },
          { clave: 'gasolina', titulo: 'Gasolina', ...SUMA_DINERO },
          { clave: 'costo', titulo: 'Costo del uso', ...SUMA_DINERO },
        ],
      },
      {
        hoja: 'Gasolina',
        titulo: 'Cargas de gasolina',
        subtitulo,
        filas: cargas.map((c) => ({
          fecha: c.fecha,
          vehiculo: unidad.get(c.vehicleId)?.nombre ?? 'Vehículo dado de baja',
          placas: unidad.get(c.vehicleId)?.placas ?? '',
          persona: c.registradoPorId ? nombreDe.get(c.registradoPorId) ?? '' : '',
          km: c.odometro,
          litros: num(c.litros),
          importe: num(c.importe),
          precio: num(c.litros) > 0 ? centavos(num(c.importe) / num(c.litros)) : null,
          lleno: c.tanqueLleno,
          foto: Boolean(c.ticketUrl || c.tableroUrl),
        })),
        columnas: [
          { clave: 'fecha', titulo: 'Fecha', tipo: 'fechaHora' },
          { clave: 'vehiculo', titulo: 'Vehículo', ancho: 24 },
          { clave: 'placas', titulo: 'Placas', ancho: 12 },
          { clave: 'persona', titulo: 'La registró', ancho: 26 },
          { clave: 'km', titulo: 'Km del tablero', tipo: 'entero', ancho: 13 },
          { clave: 'litros', titulo: 'Litros', tipo: 'numero', total: 'suma', ancho: 10 },
          { clave: 'importe', titulo: 'Importe', ...SUMA_DINERO },
          { clave: 'precio', titulo: 'Precio por litro', tipo: 'dinero' },
          { clave: 'lleno', titulo: 'Tanque lleno', tipo: 'booleano', ancho: 11 },
          { clave: 'foto', titulo: 'Con foto', tipo: 'booleano', ancho: 10 },
        ],
      },
    ],
  };
}

// ── Cotizaciones ──────────────────────────────────────────────────────────────

const VERTIENTE: Record<'PROYECTO' | 'SERVICIO' | 'OPERATIVO', string> = { PROYECTO: 'Proyecto', SERVICIO: 'Servicio', OPERATIVO: 'Cliente comercial' };

export async function armarCotizaciones(prisma: PrismaService, companyId: number, p: Periodo, visibles: { donde: Prisma.CotizacionWhereInput; todas: boolean; margenSoloDe?: number }): Promise<ReporteArmado> {
  const cotizaciones = await prisma.cotizacion.findMany({
    where: { AND: [{ ...companyWhere(companyId), deletedAt: null, issueDate: workDateRange(p.desde, p.hasta) }, visibles.donde] },
    orderBy: [{ issueDate: 'desc' }, { id: 'desc' }],
    take: TOPE_FILAS,
    select: {
      createdById: true,
      asignadoAId: true,
      quoteNumber: true,
      issueDate: true,
      validUntil: true,
      status: true,
      segmento: true,
      projectName: true,
      clientCompany: true,
      clientName: true,
      currency: true,
      marginPercent: true,
      marginMode: true,
      subtotal: true,
      taxTotal: true,
      total: true,
      sentAt: true,
      aceptadaAt: true,
      signedAt: true,
      rejectedReason: true,
      archivadaAt: true,
      salesClient: { select: { name: true } },
      createdBy: { select: { nombre: true } },
      asignadoA: { select: { nombre: true } },
      servicioCliente: { select: { id: true, nombre: true } },
      clienteFinal: { select: { id: true, nombre: true } },
      proyecto: { select: { id: true, title: true } },
      proyectos: { where: { deletedAt: null }, select: { id: true, title: true }, orderBy: { id: 'asc' }, take: 1 },
      items: { select: SELECT_PARTIDA_MARGEN },
    },
  });
  const filas = cotizaciones.map((q) => {
    const lugar = aDondeSeMando(q);
    const ajena = Boolean(visibles.margenSoloDe && !esSuyaLaCotizacion(q, visibles.margenSoloDe));
    // Con el margen fuera del subtotal, el total lo delataría.
    const importes = ajena ? sinSuMargen({ marginPercent: q.marginPercent, marginMode: q.marginMode, subtotal: q.subtotal, taxTotal: q.taxTotal }) : q;
    return {
      folio: q.quoteNumber,
      fecha: q.issueDate,
      cliente: q.salesClient?.name ?? q.clientCompany ?? q.clientName ?? 'Sin cliente',
      proyecto: q.projectName ?? '',
      segmento: etiquetaDe(ETIQUETA_SEGMENTO_COTIZACION, q.segmento),
      estado: etiquetaDe(ETIQUETA_ESTADO_COTIZACION, q.status),
      elaboro: q.createdBy?.nombre ?? '',
      laLleva: q.asignadoA?.nombre ?? '',
      moneda: (q.currency || 'MXN').toUpperCase(),
      subtotal: num(importes.subtotal),
      iva: num(importes.taxTotal),
      total: num(q.total),
      margen: ajena ? null : margenDeCotizacion(q.items, q.marginPercent).porcentaje,
      seMandoA: lugar ? VERTIENTE[lugar.tipo] : 'Todavía a ningún lado',
      destino: lugar?.nombre ?? '',
      enviada: q.sentAt,
      vence: q.validUntil,
      aceptada: q.aceptadaAt ?? q.signedAt,
      motivo: q.rejectedReason ?? '',
      archivada: Boolean(q.archivadaAt),
    };
  });
  const porEstado = new Map<string, { nombre: string; moneda: string; cotizaciones: number; total: number }>();
  for (const f of filas) {
    const llave = `${f.estado}|${f.moneda}`;
    const g = porEstado.get(llave) ?? { nombre: f.estado, moneda: f.moneda, cotizaciones: 0, total: 0 };
    g.cotizaciones += 1;
    g.total = centavos(g.total + f.total);
    porEstado.set(llave, g);
  }
  // Con dos monedas juntas una suma mentiría: el total por moneda está en «Por estado».
  const unaMoneda = new Set(filas.map((f) => f.moneda)).size <= 1;
  const dinero = (clave: string, titulo: string): ColumnaReporte<any> => ({ clave, titulo, tipo: 'dinero', monedaDe: 'moneda', ...(unaMoneda ? { total: 'suma' as const } : {}) });
  const subtitulo = periodoLegible(p);
  return {
    filas: filas.length,
    notas: [
      visibles.todas ? 'Trae todas las cotizaciones, por su fecha de emisión.' : 'Trae las que hiciste, las que llevas y aquellas a las que te sumaron, por su fecha de emisión.',
      `El margen es sobre el costo. Sale vacío cuando alguna partida no tiene costo capturado${visibles.margenSoloDe ? ' y en las que lleva otra persona' : ''}.`,
      ...(unaMoneda ? [] : ['Hay más de una moneda: los totales por moneda están en la hoja «Por estado».']),
      ...avisoDeTope(filas.length),
    ],
    hojas: [
      {
        hoja: 'Cotizaciones',
        titulo: 'Cotizaciones',
        subtitulo,
        filas,
        columnas: [
          { clave: 'folio', titulo: 'Folio', ancho: 22 },
          { clave: 'fecha', titulo: 'Emitida', tipo: 'fecha' },
          { clave: 'cliente', titulo: 'Cliente', ancho: 30 },
          { clave: 'proyecto', titulo: 'Trabajo', ancho: 34 },
          { clave: 'segmento', titulo: 'Segmento', ancho: 13 },
          { clave: 'estado', titulo: 'Estado', ancho: 12 },
          { clave: 'elaboro', titulo: 'La hizo', ancho: 24 },
          { clave: 'laLleva', titulo: 'La lleva', ancho: 24 },
          { clave: 'moneda', titulo: 'Moneda', ancho: 9 },
          dinero('subtotal', 'Subtotal'),
          dinero('iva', 'IVA'),
          dinero('total', 'Total'),
          { clave: 'margen', titulo: 'Margen', tipo: 'porcentaje', ancho: 10 },
          { clave: 'seMandoA', titulo: 'Se mandó a', ancho: 20 },
          { clave: 'destino', titulo: 'Proyecto, servicio o cliente', ancho: 32 },
          { clave: 'enviada', titulo: 'Enviada al cliente', tipo: 'fechaHora' },
          { clave: 'vence', titulo: 'Vence', tipo: 'fecha' },
          { clave: 'aceptada', titulo: 'Aceptada', tipo: 'fecha' },
          { clave: 'motivo', titulo: 'Por qué se rechazó', ancho: 34 },
          { clave: 'archivada', titulo: 'Archivada', tipo: 'booleano', ancho: 10 },
        ],
      },
      {
        hoja: 'Por estado',
        titulo: 'Cotizaciones por estado',
        subtitulo,
        filas: [...porEstado.values()].sort((a, b) => b.cotizaciones - a.cotizaciones),
        columnas: [
          { clave: 'nombre', titulo: 'Estado', ancho: 16 },
          { clave: 'moneda', titulo: 'Moneda', ancho: 10 },
          { clave: 'cotizaciones', titulo: 'Cotizaciones', tipo: 'entero', total: 'suma', ancho: 13 },
          dinero('total', 'Total'),
        ],
      },
    ],
  };
}

// ── Proyectos ─────────────────────────────────────────────────────────────────

export type ProyectoParaReporte = {
  title: string;
  status: string;
  startDate: Date | null;
  endDate: Date | null;
  actualStartDate?: Date | null;
  actualEndDate?: Date | null;
  client?: { name: string } | null;
  responsable?: { nombre: string } | null;
  cotizacion?: { quoteNumber: string } | null;
  resumen: { etiqueta: string; motivo: string; diasDeRetraso: number; avance: { porcentaje: number | null; terminadas?: number; total: number } };
};

/** Lo que sabe Costos de un proyecto; `null` si a esta persona no le toca ver su dinero. */
export type DineroDeProyecto = { costo: number; costoCotizado: number | null; venta: number | null; margenPct: number | null } | null;

export function armarProyectos(proyectos: ReadonlyArray<ProyectoParaReporte & { dinero: DineroDeProyecto }>, p: Periodo): ReporteArmado {
  const conGanancia = proyectos.some((x) => x.dinero?.venta != null);
  const conDinero = proyectos.some((x) => x.dinero);
  const filas = proyectos.map((x) => {
    const d = x.dinero;
    return {
      proyecto: x.title,
      cliente: x.client?.name ?? '',
      responsable: x.responsable?.nombre ?? 'Sin responsable',
      cotizacion: d ? x.cotizacion?.quoteNumber ?? '' : '',
      estado: etiquetaDe(ETIQUETA_ESTATUS_PROYECTO, x.status),
      avance: x.resumen.avance.porcentaje,
      actividades: x.resumen.avance.total,
      salud: x.resumen.etiqueta,
      motivo: x.resumen.motivo,
      retraso: x.resumen.diasDeRetraso || null,
      inicio: x.actualStartDate ?? x.startDate,
      finPlaneado: x.endDate,
      cierre: x.actualEndDate ?? null,
      costoCotizado: d?.costoCotizado == null ? null : centavos(d.costoCotizado),
      costo: d ? centavos(d.costo) : null,
      diferencia: d?.costoCotizado == null ? null : centavos(d.costoCotizado - d.costo),
      venta: d?.venta ?? null,
      margen: d?.margenPct ?? null,
    };
  });
  type Fila = (typeof filas)[number];
  const subtitulo = periodoLegible(p);
  const columnasDinero: ColumnaReporte<Fila>[] = conDinero
    ? [
        { clave: 'costoCotizado', titulo: 'Costo presupuestado', ...SUMA_DINERO },
        { clave: 'costo', titulo: 'Costo real', ...SUMA_DINERO },
        { clave: 'diferencia', titulo: 'Queda del presupuesto', ...SUMA_DINERO },
      ]
    : [];
  const columnasGanancia: ColumnaReporte<Fila>[] = conGanancia
    ? [
        { clave: 'venta', titulo: 'Venta sin IVA', ...SUMA_DINERO },
        { clave: 'margen', titulo: 'Margen real', tipo: 'porcentaje', ancho: 11 },
      ]
    : [];
  const activos = proyectos.filter((x) => x.status === 'ACTIVE').length;
  const enRiesgo = filas.filter((f) => f.retraso).length;
  const pesos = (v: number | null) => (v === null ? '-' : pdfMoney(v));
  return {
    filas: filas.length,
    notas: [
      'Entran los proyectos que tuvieron vida en el periodo. El avance, el costo y la salud son los de hoy.',
      ...(conDinero ? ['El costo presupuestado sale de las partidas de la cotización. El dinero de un proyecto solo aparece si te toca verlo.'] : []),
    ],
    hojas: [
      {
        hoja: 'Proyectos',
        titulo: 'Proyectos',
        subtitulo,
        filas,
        columnas: [
          { clave: 'proyecto', titulo: 'Proyecto', ancho: 38 },
          { clave: 'cliente', titulo: 'Cliente', ancho: 26 },
          { clave: 'responsable', titulo: 'Lo lleva', ancho: 26 },
          ...(conDinero ? [{ clave: 'cotizacion', titulo: 'Cotización', ancho: 20 } as ColumnaReporte<Fila>] : []),
          { clave: 'estado', titulo: 'Estado', ancho: 12 },
          { clave: 'avance', titulo: 'Avance', tipo: 'porcentaje', ancho: 10 },
          { clave: 'actividades', titulo: 'Actividades', tipo: 'entero', total: 'suma', ancho: 12 },
          { clave: 'salud', titulo: 'Cómo va', ancho: 16 },
          { clave: 'motivo', titulo: 'Por qué', ancho: 40 },
          { clave: 'inicio', titulo: 'Empezó', tipo: 'fecha' },
          { clave: 'finPlaneado', titulo: 'Fin planeado', tipo: 'fecha' },
          { clave: 'cierre', titulo: 'Cerró', tipo: 'fecha' },
          { clave: 'retraso', titulo: 'Días de retraso', tipo: 'entero', ancho: 11 },
          ...columnasDinero,
          ...columnasGanancia,
        ],
      },
    ],
    pdf: {
      acento: 'ops',
      cifras: [
        { label: 'Proyectos', value: String(filas.length) },
        { label: 'En curso', value: String(activos) },
        { label: 'Con retraso', value: String(enRiesgo) },
        ...(conDinero ? [{ label: 'Costo real', value: pdfMoney(filas.reduce((s, f) => s + (f.costo ?? 0), 0)) }] : []),
      ],
      secciones: [
        {
          titulo: 'Proyectos',
          filas,
          columnas: [
            { titulo: 'Proyecto', ancho: 30, valor: (f: Fila) => f.proyecto },
            { titulo: 'Cliente', ancho: 18, valor: (f: Fila) => f.cliente || '-' },
            { titulo: 'Lo lleva', ancho: 18, valor: (f: Fila) => f.responsable },
            { titulo: 'Estado', ancho: 10, valor: (f: Fila) => f.estado },
            { titulo: 'Avance', ancho: 8, alinear: 'right', valor: (f: Fila) => (f.avance == null ? '-' : `${Math.round(f.avance)} %`) },
            { titulo: 'Cómo va', ancho: 12, valor: (f: Fila) => f.salud },
            { titulo: 'Fin planeado', ancho: 11, valor: (f: Fila) => (f.finPlaneado ? pdfFecha(f.finPlaneado) : '-') },
            { titulo: 'Cerró', ancho: 10, valor: (f: Fila) => (f.cierre ? pdfFecha(f.cierre) : '-') },
            ...(conDinero
              ? [
                  { titulo: 'Presupuestado', ancho: 13, alinear: 'right' as const, valor: (f: Fila) => pesos(f.costoCotizado) },
                  { titulo: 'Costo real', ancho: 13, alinear: 'right' as const, valor: (f: Fila) => pesos(f.costo) },
                ]
              : []),
          ],
        },
      ],
    },
  };
}

// ── Facturas ──────────────────────────────────────────────────────────────────

const ABIERTAS = new Set(['SENT', 'PARTIALLY_PAID', 'OVERDUE']);

const FORMA_DE_PAGO: Record<string, string> = {
  CASH: 'Efectivo',
  BANK_TRANSFER: 'Transferencia',
  CHECK: 'Cheque',
  CREDIT_CARD: 'Tarjeta de crédito',
  SPEI: 'SPEI',
  DOMICILIACION: 'Domiciliación',
  CARD_DEBIT: 'Tarjeta de débito',
  DIGITAL_WALLET: 'Monedero digital',
  COMPENSATION: 'Compensación',
  OTHER: 'Otra',
};

export async function armarFacturas(prisma: PrismaService, companyId: number, p: Periodo, ahora = new Date()): Promise<ReporteArmado> {
  // `issueDate`, `dueDate` y `paymentDate` son días sin hora: se comparan a medianoche UTC.
  const rango = { gte: new Date(`${p.desde}T00:00:00Z`), lte: new Date(`${p.hasta}T00:00:00Z`) };
  const hoy = workDateKey(ahora);
  const [facturas, cobros] = await Promise.all([
    prisma.invoice.findMany({
      where: { ...companyWhere(companyId), deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', issueDate: rango },
      orderBy: [{ issueDate: 'desc' }, { id: 'desc' }],
      take: TOPE_FILAS,
      select: {
        invoiceNumber: true,
        cfdiSerie: true,
        cfdiFolio: true,
        cfdiUuid: true,
        status: true,
        isCancelled: true,
        issueDate: true,
        dueDate: true,
        subtotal: true,
        taxAmount: true,
        totalAmount: true,
        paidAmount: true,
        currency: true,
        esAnticipo: true,
        receptorName: true,
        client: { select: { name: true } },
        proyecto: { select: { title: true } },
        cotizacion: { select: { quoteNumber: true } },
      },
    }),
    prisma.payment.findMany({
      where: { ...companyWhere(companyId), paymentDate: rango, invoice: { type: 'ACCOUNTS_RECEIVABLE', deletedAt: null } },
      orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
      take: TOPE_FILAS,
      select: {
        paymentDate: true,
        amount: true,
        method: true,
        reference: true,
        bankAccount: { select: { name: true } },
        invoice: { select: { invoiceNumber: true, currency: true, receptorName: true, client: { select: { name: true } } } },
      },
    }),
  ]);
  const filas = facturas.map((f) => {
    const cancelada = f.isCancelled || f.status === 'CANCELLED';
    const total = num(f.totalAmount);
    const cobrado = num(f.paidAmount);
    const saldo = !cancelada && ABIERTAS.has(f.status) ? Math.max(0, centavos(total - cobrado)) : 0;
    const vence = f.dueDate.toISOString().slice(0, 10);
    const vencida = saldo > 0 && vence < hoy;
    return {
      folio: f.cfdiFolio ? [f.cfdiSerie, f.cfdiFolio].filter(Boolean).join('-') : f.invoiceNumber,
      emitida: f.issueDate.toISOString().slice(0, 10),
      cliente: f.client?.name ?? f.receptorName ?? 'Sin cliente',
      proyecto: f.proyecto?.title ?? '',
      cotizacion: f.cotizacion?.quoteNumber ?? '',
      estado: cancelada ? 'Cancelada' : vencida ? 'Vencida' : etiquetaDe(ETIQUETA_ESTATUS_FACTURA, f.status),
      anticipo: f.esAnticipo,
      moneda: (f.currency || 'MXN').toUpperCase(),
      subtotal: num(f.subtotal),
      iva: num(f.taxAmount),
      total,
      cobrado,
      saldo,
      vence,
      diasVencida: vencida ? Math.round((Date.parse(`${hoy}T00:00:00Z`) - f.dueDate.getTime()) / 86_400_000) : null,
      uuid: f.cfdiUuid ?? '',
      cancelada,
    };
  });
  const cobrosFilas = cobros.map((c) => ({
    fecha: c.paymentDate.toISOString().slice(0, 10),
    folio: c.invoice.invoiceNumber,
    cliente: c.invoice.client?.name ?? c.invoice.receptorName ?? '',
    forma: etiquetaDe(FORMA_DE_PAGO, c.method),
    cuenta: c.bankAccount?.name ?? '',
    referencia: c.reference ?? '',
    moneda: (c.invoice.currency || 'MXN').toUpperCase(),
    importe: num(c.amount),
  }));
  const vivas = filas.filter((f) => !f.cancelada);
  const clientes = new Map<string, { nombre: string; moneda: string; facturas: number; total: number; cobrado: number; saldo: number; vencido: number }>();
  for (const f of vivas) {
    const llave = `${f.cliente}|${f.moneda}`;
    const g = clientes.get(llave) ?? { nombre: f.cliente, moneda: f.moneda, facturas: 0, total: 0, cobrado: 0, saldo: 0, vencido: 0 };
    g.facturas += 1;
    g.total = centavos(g.total + f.total);
    g.cobrado = centavos(g.cobrado + f.cobrado);
    g.saldo = centavos(g.saldo + f.saldo);
    if (f.diasVencida) g.vencido = centavos(g.vencido + f.saldo);
    clientes.set(llave, g);
  }
  const unaMoneda = new Set([...filas, ...cobrosFilas].map((f) => f.moneda)).size <= 1;
  // Una cancelada no cuenta en las sumas: con alguna en la lista, la suma por cliente es la buena.
  const sinCanceladas = vivas.length === filas.length;
  const dinero = (clave: string, titulo: string, suma: boolean): ColumnaReporte<any> => ({ clave, titulo, tipo: 'dinero', monedaDe: 'moneda', ...(suma && unaMoneda ? { total: 'suma' as const } : {}) });
  const subtitulo = periodoLegible(p);
  const columnasFactura: ColumnaReporte<any>[] = [
    { clave: 'folio', titulo: 'Folio', ancho: 16 },
    { clave: 'emitida', titulo: 'Emitida', tipo: 'fecha' },
    { clave: 'cliente', titulo: 'Cliente', ancho: 32 },
    { clave: 'proyecto', titulo: 'Proyecto', ancho: 32 },
    { clave: 'cotizacion', titulo: 'Cotización', ancho: 18 },
    { clave: 'estado', titulo: 'Estado', ancho: 14 },
    { clave: 'anticipo', titulo: 'Anticipo', tipo: 'booleano', ancho: 10 },
    { clave: 'moneda', titulo: 'Moneda', ancho: 9 },
  ];
  const porCobrar = vivas.filter((f) => f.saldo > 0).sort((a, b) => a.vence.localeCompare(b.vence));
  return {
    filas: filas.length + cobrosFilas.length,
    notas: [
      'Las facturas entran por su fecha de emisión y los cobros por el día en que entró el dinero.',
      ...(sinCanceladas ? [] : ['Hay facturas canceladas en la lista: los totales sin ellas están en «Por cliente».']),
      ...(unaMoneda ? [] : ['Hay más de una moneda: por eso no se suman entre sí.']),
      ...avisoDeTope(Math.max(filas.length, cobrosFilas.length)),
    ],
    hojas: [
      {
        hoja: 'Emitidas',
        titulo: 'Facturas emitidas',
        subtitulo,
        filas,
        columnas: [
          ...columnasFactura,
          dinero('subtotal', 'Subtotal', sinCanceladas),
          dinero('iva', 'IVA', sinCanceladas),
          dinero('total', 'Total', sinCanceladas),
          dinero('cobrado', 'Cobrado', sinCanceladas),
          dinero('saldo', 'Por cobrar', true),
          { clave: 'vence', titulo: 'Vence', tipo: 'fecha' },
          { clave: 'uuid', titulo: 'Folio fiscal', ancho: 38 },
        ],
      },
      {
        hoja: 'Por cobrar',
        titulo: 'Facturas por cobrar',
        subtitulo,
        filas: porCobrar,
        columnas: [
          ...columnasFactura,
          dinero('total', 'Total', true),
          dinero('cobrado', 'Cobrado', true),
          dinero('saldo', 'Por cobrar', true),
          { clave: 'vence', titulo: 'Vence', tipo: 'fecha' },
          { clave: 'diasVencida', titulo: 'Días vencida', tipo: 'entero', ancho: 12 },
        ],
      },
      {
        hoja: 'Cobros',
        titulo: 'Cobros recibidos',
        subtitulo,
        filas: cobrosFilas,
        columnas: [
          { clave: 'fecha', titulo: 'Fecha', tipo: 'fecha' },
          { clave: 'folio', titulo: 'Factura', ancho: 16 },
          { clave: 'cliente', titulo: 'Cliente', ancho: 32 },
          { clave: 'forma', titulo: 'Forma de pago', ancho: 18 },
          { clave: 'cuenta', titulo: 'Cuenta', ancho: 22 },
          { clave: 'referencia', titulo: 'Referencia', ancho: 22 },
          { clave: 'moneda', titulo: 'Moneda', ancho: 9 },
          dinero('importe', 'Importe', true),
        ],
      },
      {
        hoja: 'Por cliente',
        titulo: 'Facturación por cliente',
        subtitulo,
        filas: [...clientes.values()].sort((a, b) => b.total - a.total),
        columnas: [
          { clave: 'nombre', titulo: 'Cliente', ancho: 34 },
          { clave: 'moneda', titulo: 'Moneda', ancho: 9 },
          { clave: 'facturas', titulo: 'Facturas', tipo: 'entero', total: 'suma', ancho: 10 },
          dinero('total', 'Facturado', true),
          dinero('cobrado', 'Cobrado', true),
          dinero('saldo', 'Por cobrar', true),
          dinero('vencido', 'Vencido', true),
        ],
      },
    ],
  };
}
