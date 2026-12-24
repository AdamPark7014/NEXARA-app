/**
 * Portada de Contabilidad («¿Qué hay que hacer hoy?»): lo que decide qué sale, en qué orden y con qué palabras.
 * Sin base ni Nest, para probarlo solo. Las fechas son días de calendario en México (`YYYY-MM-DD`).
 */
import { contarEs } from '../../common/contar-es.js';
import { cents, diasNaturales, fechaCorta, nombreMes } from './por-facturar.js';

export type TipoPendiente = 'COBRO' | 'PAGO' | 'NOMINA' | 'TIMBRE' | 'FACTURAR' | 'BANCO' | 'CIERRE';

export interface PendienteHoy {
  clave: string;
  tipo: TipoPendiente;
  titulo: string;
  detalle: string;
  importe: number | null;
  moneda: string;
  /** Lo que dice el botón; sin permiso para hacerlo, «Ver». */
  accion: string;
  href: string;
  /** El botón resuelve algo que ya se atrasó. */
  urgente: boolean;
}

/** Lo que cada quien puede hacer aquí, según los mismos permisos que piden las rutas que escriben. */
export interface AccesoHoy {
  /** Registrar cobros y pagos, y hacer facturas. */
  facturar: boolean;
  /** Ver bancos y movimientos. */
  verBanco: boolean;
  cuadrar: boolean;
  cerrar: boolean;
  /** Ver cuánto se paga al personal. */
  nomina: boolean;
}

export interface FacturaHoy {
  id: number;
  tipo: 'COBRAR' | 'PAGAR';
  folio: string;
  quien: string | null;
  proyecto: string | null;
  pendiente: number;
  moneda: string;
  vence: string | null;
  /** Compra que todavía no se coteja con su orden: el servidor no deja pagarla. */
  porCotejar: boolean;
}

export interface NominaHoy {
  desde: string;
  hasta: string;
  importe: number;
  personas: number;
}

export interface BancoHoy {
  cuentaId: number;
  cuenta: string;
  movimientos: number;
  desde: string;
  hasta: string;
}

export interface PeriodoHoy {
  id: number;
  nombre: string;
  inicio: string;
  fin: string;
  cerrado: boolean;
}

/** De cada grupo se ven las más viejas; el resto se junta en un renglón para no tapar lo demás. */
export const FACTURAS_A_LA_VISTA = 3;
/** Un mes terminado se reclama hasta que pasaron estos días: antes todavía llegan facturas. */
export const DIAS_PARA_CERRAR = 5;

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «Venció ayer», «Venció hace 6 días», «Vence hoy», «Vence en 3 días». */
export function cuandoVence(vence: string | null, hoy: string): string {
  if (!vence) return 'Sin fecha de vencimiento';
  if (vence === hoy) return 'Vence hoy';
  if (vence > hoy) {
    const faltan = diasNaturales(hoy, vence);
    return faltan === 1 ? 'Vence mañana' : `Vence en ${faltan} días`;
  }
  const pasaron = diasNaturales(vence, hoy);
  return pasaron === 1 ? 'Venció ayer' : `Venció hace ${pasaron} días`;
}

const ultimoDia = (ymd: string) => {
  const [y, m] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** «del 9 al 15 dic», «del 28 nov al 3 dic», «del 9 dic». */
export function deTalATal(desde: string, hasta: string): string {
  if (desde === hasta) return `del ${fechaCorta(desde)}`;
  if (desde.slice(0, 7) === hasta.slice(0, 7)) return `del ${Number(desde.slice(8))} al ${fechaCorta(hasta)}`;
  return `del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`;
}

/** El periodo como lo dice quien paga: quincena o mes si caen exactos; si no, sus fechas. */
export function nombreDeNomina(desde: string, hasta: string): string {
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7);
  const mes = nombreMes(Number(hasta.slice(5, 7)));
  const [d1, d2] = [Number(desde.slice(8)), Number(hasta.slice(8))];
  if (mismoMes && d1 === 1 && d2 === 15) return `Nómina de la 1.ª quincena de ${mes}`;
  if (mismoMes && d1 === 16 && d2 === ultimoDia(hasta)) return `Nómina de la 2.ª quincena de ${mes}`;
  if (mismoMes && d1 === 1 && d2 === ultimoDia(hasta)) return `Nómina de ${mes}`;
  return `Nómina ${deTalATal(desde, hasta)}`;
}

/** «Noviembre» si el periodo es un mes completo; si no, el nombre con que se dio de alta. */
export function nombreDePeriodo(p: Pick<PeriodoHoy, 'nombre' | 'inicio' | 'fin'>): string {
  const mesExacto = p.inicio.slice(0, 7) === p.fin.slice(0, 7) && p.inicio.endsWith('-01') && Number(p.fin.slice(8)) === ultimoDia(p.fin);
  return mesExacto ? mayuscula(nombreMes(Number(p.fin.slice(5, 7)))) : p.nombre;
}

/** El último periodo que ya terminó: es el que toca cerrar o el que ya se cerró. */
export function ultimoTerminado(periodos: PeriodoHoy[], hoy: string): PeriodoHoy | null {
  return periodos.filter((p) => p.fin < hoy).sort((a, b) => (a.fin < b.fin ? 1 : -1))[0] ?? null;
}

const porVencimiento = (a: FacturaHoy, b: FacturaHoy) => {
  const x = a.vence ?? '9999';
  const y = b.vence ?? '9999';
  return x === y ? b.pendiente - a.pendiente : x < y ? -1 : 1;
};

function renglonesDeFacturas(facturas: FacturaHoy[], hoy: string, acceso: AccesoHoy): PendienteHoy[] {
  const cobrar = facturas[0]?.tipo === 'COBRAR';
  const lista = [...facturas].sort(porVencimiento);
  const ruta = cobrar ? '/erp/contabilidad/cuentas-por-cobrar' : '/erp/contabilidad/cuentas-por-pagar';
  // Con una sola de más no se ahorra renglón: se ve completa.
  const caben = lista.length <= FACTURAS_A_LA_VISTA + 1 ? lista.length : FACTURAS_A_LA_VISTA;
  const filas = lista.slice(0, caben).map((f): PendienteHoy => {
    const puede = acceso.facturar && !f.porCotejar;
    return {
      clave: `${f.tipo}:${f.id}`,
      tipo: cobrar ? 'COBRO' : 'PAGO',
      titulo: [f.quien, `factura ${f.folio}`].filter(Boolean).join(' · '),
      detalle: [cuandoVence(f.vence, hoy), f.porCotejar ? 'falta cotejarla con su orden de compra' : f.proyecto].filter(Boolean).join(' · '),
      importe: f.pendiente,
      moneda: f.moneda,
      accion: puede ? (cobrar ? 'Cobrar' : 'Pagar') : f.porCotejar && acceso.facturar ? 'Cotejar' : 'Ver',
      href: f.porCotejar && acceso.facturar ? `/erp/invoicing/${f.id}` : `${ruta}?factura=${f.id}${puede ? '&registrar=1' : ''}`,
      urgente: true,
    };
  });
  const resto = lista.slice(caben);
  if (resto.length) {
    const enPesos = resto.filter((f) => f.moneda === 'MXN');
    filas.push({
      clave: `${facturas[0].tipo}:resto`,
      tipo: cobrar ? 'COBRO' : 'PAGO',
      titulo: `${resto.length} facturas más ${cobrar ? 'vencidas' : 'por pagar'}`,
      detalle: `La que sigue: ${resto[0].quien ?? resto[0].folio} · ${cuandoVence(resto[0].vence, hoy).toLowerCase()}`,
      importe: enPesos.length ? cents(enPesos.reduce((s, f) => s + f.pendiente, 0)) : null,
      moneda: 'MXN',
      accion: 'Ver todas',
      href: cobrar ? `${ruta}?estado=vencidas` : ruta,
      urgente: false,
    });
  }
  return filas;
}

export interface DatosHoy {
  hoy: string;
  acceso: AccesoHoy;
  facturas: FacturaHoy[];
  nomina: NominaHoy[] | null;
  banco: BancoHoy[];
  sinTimbrar: { cuantas: number; importe: number };
  porFacturarTarde: { cuantos: number; importe: number; diasHabiles: number };
  periodos: PeriodoHoy[];
}

/** Lo que no puede esperar, en el orden en que duele: cobrar, pagar, nómina, facturar, banco y cierre. */
export function pendientesDeHoy(d: DatosHoy): PendienteHoy[] {
  const { hoy, acceso } = d;
  const vencidas = d.facturas.filter((f) => f.tipo === 'COBRAR' && f.vence !== null && f.vence < hoy);
  // Un proveedor se paga el día que vence; a un cliente se le cobra cuando ya se pasó.
  const porPagar = d.facturas.filter((f) => f.tipo === 'PAGAR' && f.vence !== null && f.vence <= hoy);

  const filas = [...renglonesDeFacturas(vencidas, hoy, acceso), ...renglonesDeFacturas(porPagar, hoy, acceso)];

  for (const n of acceso.nomina ? (d.nomina ?? []) : []) {
    filas.push({
      clave: `NOMINA:${n.desde}:${n.hasta}`,
      tipo: 'NOMINA',
      titulo: nombreDeNomina(n.desde, n.hasta),
      detalle: `En borrador · ${contarEs(n.personas, 'persona')}`,
      importe: n.importe,
      moneda: 'MXN',
      accion: 'Revisar',
      href: '/erp/contabilidad/pre-nomina',
      urgente: false,
    });
  }

  if (d.sinTimbrar.cuantas > 0) {
    filas.push({
      clave: 'TIMBRE',
      tipo: 'TIMBRE',
      titulo: `${contarEs(d.sinTimbrar.cuantas, 'factura emitida', 'facturas emitidas')} sin timbrar`,
      detalle: 'Ante el SAT todavía no existen',
      importe: d.sinTimbrar.importe,
      moneda: 'MXN',
      accion: 'Revisar',
      href: '/erp/contabilidad/facturas',
      urgente: false,
    });
  }

  if (d.porFacturarTarde.cuantos > 0) {
    filas.push({
      clave: 'FACTURAR',
      tipo: 'FACTURAR',
      titulo: `${contarEs(d.porFacturarTarde.cuantos, 'trabajo listo', 'trabajos listos')} sin factura`,
      detalle: `El más viejo espera ${contarEs(d.porFacturarTarde.diasHabiles, 'día hábil', 'días hábiles')}`,
      importe: d.porFacturarTarde.importe || null,
      moneda: 'MXN',
      accion: acceso.facturar ? 'Facturar' : 'Ver',
      href: '/erp/contabilidad/por-facturar',
      urgente: false,
    });
  }

  for (const b of acceso.verBanco ? d.banco : []) {
    filas.push({
      clave: `BANCO:${b.cuentaId}`,
      tipo: 'BANCO',
      titulo: `${contarEs(b.movimientos, 'movimiento')} del banco sin cuadrar`,
      detalle: `${b.cuenta} · ${deTalATal(b.desde, b.hasta)}`,
      importe: null,
      moneda: 'MXN',
      accion: acceso.cuadrar ? 'Cuadrar banco' : 'Ver',
      href: `/erp/contabilidad/conciliacion?cuenta=${b.cuentaId}`,
      urgente: false,
    });
  }

  const mes = ultimoTerminado(d.periodos, hoy);
  if (acceso.cerrar && mes && !mes.cerrado) {
    const dias = diasNaturales(mes.fin, hoy);
    if (dias > DIAS_PARA_CERRAR) {
      filas.push({
        clave: `CIERRE:${mes.id}`,
        tipo: 'CIERRE',
        titulo: `${nombreDePeriodo(mes)} sigue abierto`,
        detalle: `Terminó hace ${dias} días y sus cifras todavía se pueden mover`,
        importe: null,
        moneda: 'MXN',
        accion: 'Cerrar el mes',
        href: '/erp/contabilidad/cierres',
        urgente: false,
      });
    }
  }
  return filas;
}

export interface AtajoHoy {
  clave: 'cobrar' | 'pagar' | 'banco' | 'facturas' | 'polizas' | 'cierre';
  titulo: string;
  detalle: string;
  href: string;
}

export interface DatosAtajos {
  hoy: string;
  acceso: AccesoHoy;
  facturas: FacturaHoy[];
  movimientosSinCuadrar: number;
  cuentasDeBanco: number;
  porFacturar: number;
  borradores: number;
  polizas: { delPeriodo: number; enBorrador: number };
  periodos: PeriodoHoy[];
}

/** Las seis puertas del día, cada una con lo que hay detrás en este momento. */
export function atajosDeHoy(d: DatosAtajos): AtajoHoy[] {
  const porCobrar = d.facturas.filter((f) => f.tipo === 'COBRAR').length;
  const porPagar = d.facturas.filter((f) => f.tipo === 'PAGAR');
  const estaSemana = porPagar.filter((f) => f.vence !== null && diasNaturales(d.hoy, f.vence) <= 7).length;
  const mes = ultimoTerminado(d.periodos, d.hoy);

  const facturas = d.porFacturar
    ? { detalle: `${d.porFacturar} por facturar`, href: '/erp/contabilidad/por-facturar' }
    : { detalle: d.borradores ? `${d.borradores} en borrador` : 'Hacer una o buscar otra', href: '/erp/contabilidad/facturas' };

  const lista: Array<AtajoHoy & { visible: boolean }> = [
    {
      clave: 'cobrar',
      titulo: 'Cobrar',
      detalle: porCobrar ? `${contarEs(porCobrar, 'factura')} por cobrar` : 'Nadie te debe',
      href: '/erp/contabilidad/cuentas-por-cobrar',
      visible: true,
    },
    {
      clave: 'pagar',
      titulo: 'Pagar',
      detalle: estaSemana ? `${estaSemana} por pagar esta semana` : porPagar.length ? `${porPagar.length} para más adelante` : 'No debes nada',
      href: '/erp/contabilidad/cuentas-por-pagar',
      visible: true,
    },
    {
      clave: 'banco',
      titulo: 'Cuadrar banco',
      detalle: !d.cuentasDeBanco ? 'Falta dar de alta la cuenta' : d.movimientosSinCuadrar ? `${d.movimientosSinCuadrar} sin cuadrar` : 'Todo cuadrado',
      href: d.cuentasDeBanco ? '/erp/contabilidad/conciliacion' : '/erp/banking',
      visible: d.acceso.verBanco,
    },
    { clave: 'facturas', titulo: 'Facturas', ...facturas, visible: true },
    {
      clave: 'polizas',
      titulo: 'Pólizas',
      detalle: [
        d.polizas.delPeriodo ? `${d.polizas.delPeriodo} del periodo` : 'Ninguna en el periodo',
        d.polizas.enBorrador ? `${d.polizas.enBorrador} en borrador` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      href: '/erp/contabilidad/polizas',
      visible: true,
    },
    {
      clave: 'cierre',
      titulo: 'Cerrar el mes',
      detalle: !d.periodos.length ? 'Falta abrir el primer mes' : !mes ? 'El mes todavía no termina' : mes.cerrado ? `${nombreDePeriodo(mes)} ya cerrado` : `Falta cerrar ${nombreDePeriodo(mes).toLowerCase()}`,
      href: '/erp/contabilidad/cierres',
      visible: true,
    },
  ];
  return lista.filter((a) => a.visible).map(({ visible: _visible, ...a }) => a);
}

/** Pesos en una cifra; lo de otras monedas aparte, porque sumarlo sería inventar un número. */
export function sumaPorMoneda(filas: Array<{ importe: number; moneda: string | null | undefined }>): { total: number; otras: Array<{ moneda: string; total: number }> } {
  const por = new Map<string, number>();
  for (const f of filas) {
    const m = (f.moneda || 'MXN').toUpperCase();
    por.set(m, (por.get(m) ?? 0) + f.importe);
  }
  const total = cents(por.get('MXN') ?? 0);
  por.delete('MXN');
  return { total, otras: [...por].filter(([, t]) => Math.abs(t) > 0.009).map(([moneda, t]) => ({ moneda, total: cents(t) })) };
}
