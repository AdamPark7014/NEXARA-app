/**
 * «Falta que te autoricen» (02-01-2027): lo que la persona pidió y nadie ha decidido. Su Inicio le decía qué actividad
 * seguía, pero callaba que el vehículo, la herramienta, el material o el viático para hacerla seguían sin autorizar.
 * No es trabajo suyo, así que no va en «Te toca»: es un renglón aparte que abre el módulo donde se ve a quién espera.
 *
 * Puro, con pruebas. Las consultas están en `que-sigue.service.ts`.
 */
import { diaDePrestamo } from '../tool-requests/plazo-prestamo.js';
import { horarioDeVehiculo } from './decisiones-extra.js';
import { dinero } from './que-sigue.js';

export type TipoEnEspera = 'vehiculo' | 'herramienta' | 'material' | 'viatico';

export type FilaEnEspera = {
  clave: string;
  tipo: TipoEnEspera;
  titulo: string;
  detalle: string | null;
  /**
   * La liga de la web donde se ve la solicitud, a quién espera y dónde se cambia o se cancela. Las apps abren el módulo de
   * esa ruta y, si trae `?tab=`, esa pestaña.
   */
  href: string;
};

/** `resumen`: todo en una línea, para el renglón del Inicio. `filas`: una por tipo, para quien lo abre. */
export type EnEspera = { resumen: string; filas: FilaEnEspera[] };

export type DatosEnEspera = {
  /** Del que sale primero al que sale después. */
  vehiculos: Array<{ id: number; unidad: string | null; inicio: Date | null; fin: Date | null }>;
  herramientas: Array<{ id: number; nombre: string | null; inicio: Date | null }>;
  material: Array<{ id: number; articulos: string[]; paraCuando: Date | null }>;
  viaticos: Array<{ id: number; monto: number; motivo: string | null }>;
  ahora: Date;
};

/** Herramienta y material se piden y se ven en el mismo módulo del teléfono. */
// La herramienta y el material viven en la misma pantalla: la pestaña va en `?tab=`, con los nombres de la web.
const HREF: Record<TipoEnEspera, string> = {
  vehiculo: '/erp/vehiculos',
  herramienta: '/erp/almacen/herramientas?tab=myloans',
  material: '/erp/almacen/herramientas?tab=material',
  viatico: '/erp/finance/viatics',
};

const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' });
const DIA_CORTO = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const limpio = (t: string | null | undefined) => (t ?? '').trim();
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «a», «a y b», «a, b y c». */
function enLista(partes: string[]): string {
  if (partes.length <= 1) return partes[0] ?? '';
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/** «a», «a y b», «a, b y 2 más»: sin vacíos ni repetidos. */
function nombres(todos: Array<string | null | undefined>): string | null {
  const unicos = [...new Set(todos.map(limpio).filter(Boolean))];
  if (!unicos.length) return null;
  return unicos.length > 3 ? `${unicos.slice(0, 2).join(', ')} y ${unicos.length - 2} más` : enLista(unicos);
}

/** «para hoy», «para mañana», «para el 5 ene»; si el día ya pasó, «era para ayer». Lo pactado es un día, no una hora. */
function paraElDia(fecha: Date | null, ahora: Date): string | null {
  const dia = diaDePrestamo(fecha);
  if (!dia) return null;
  const mediodia = (d: string) => Date.parse(`${d}T12:00:00.000Z`);
  const dias = Math.round((mediodia(dia) - mediodia(HOY.format(ahora))) / 86_400_000);
  const cual = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : dias === -1 ? 'ayer' : `el ${DIA_CORTO.format(new Date(mediodia(dia)))}`;
  return `${dias < 0 ? 'era para' : 'para'} ${cual}`;
}

type Pieza = {
  tipo: TipoEnEspera;
  id: number;
  titulo: string;
  /** Nombres o motivo, tal cual se escribieron. */
  nota: string | null;
  /** Para cuándo, en minúsculas: va después de un punto medio o, sola, con mayúscula. */
  cuando: string | null;
  /** Cómo se dice dentro de una lista de varias cosas. */
  corto: string;
};

function piezas(d: DatosEnEspera): Pieza[] {
  const lista: Pieza[] = [];

  const [vehiculo, ...masVehiculos] = d.vehiculos;
  if (vehiculo && !masVehiculos.length) {
    const unidad = limpio(vehiculo.unidad);
    lista.push({
      tipo: 'vehiculo',
      id: vehiculo.id,
      titulo: unidad || 'Vehículo',
      nota: null,
      cuando: horarioDeVehiculo(vehiculo.inicio, vehiculo.fin, d.ahora),
      corto: unidad || 'un vehículo',
    });
  } else if (vehiculo) {
    const cuantos = `${d.vehiculos.length} vehículos`;
    lista.push({ tipo: 'vehiculo', id: vehiculo.id, titulo: cuantos, nota: nombres(d.vehiculos.map((v) => v.unidad)), cuando: null, corto: cuantos });
  }

  const [herramienta, ...masHerramientas] = d.herramientas;
  if (herramienta && !masHerramientas.length) {
    const nombre = limpio(herramienta.nombre);
    lista.push({
      tipo: 'herramienta',
      id: herramienta.id,
      titulo: nombre || 'Herramienta',
      nota: null,
      cuando: paraElDia(herramienta.inicio, d.ahora),
      corto: nombre || 'una herramienta',
    });
  } else if (herramienta) {
    const cuantas = `${d.herramientas.length} herramientas`;
    lista.push({ tipo: 'herramienta', id: herramienta.id, titulo: cuantas, nota: nombres(d.herramientas.map((h) => h.nombre)), cuando: null, corto: cuantas });
  }

  const [material, ...masMaterial] = d.material;
  if (material && !masMaterial.length) {
    lista.push({
      tipo: 'material',
      id: material.id,
      titulo: 'Material de almacén',
      nota: nombres(material.articulos),
      cuando: paraElDia(material.paraCuando, d.ahora),
      corto: 'material de almacén',
    });
  } else if (material) {
    const cuantos = `${d.material.length} pedidos de material`;
    lista.push({ tipo: 'material', id: material.id, titulo: cuantos, nota: null, cuando: null, corto: cuantos });
  }

  const [viatico, ...masViaticos] = d.viaticos;
  if (viatico && !masViaticos.length) {
    lista.push({
      tipo: 'viatico',
      id: viatico.id,
      titulo: `Viático de ${dinero(viatico.monto)}`,
      nota: limpio(viatico.motivo) || null,
      cuando: null,
      corto: `un viático de ${dinero(viatico.monto)}`,
    });
  } else if (viatico) {
    const cuantos = `${d.viaticos.length} viáticos`;
    lista.push({
      tipo: 'viatico',
      id: viatico.id,
      titulo: cuantos,
      nota: `Suman ${dinero(d.viaticos.reduce((suma, v) => suma + v.monto, 0))}`,
      cuando: null,
      corto: cuantos,
    });
  }

  return lista;
}

/** `null` si no espera nada: el Inicio no pinta el renglón. */
export function armarEnEspera(d: DatosEnEspera): EnEspera | null {
  const lista = piezas(d);
  const [unica, ...mas] = lista;
  if (!unica) return null;
  const filas = lista.map((p) => ({
    clave: `${p.tipo}:${p.id}`,
    tipo: p.tipo,
    titulo: p.titulo,
    detalle: [p.nota, p.cuando && (p.nota ? p.cuando : mayuscula(p.cuando))].filter(Boolean).join(' · ') || null,
    href: HREF[p.tipo],
  }));
  // Una sola cosa cabe entera en el renglón; varias, solo sus nombres.
  const resumen = mas.length ? mayuscula(enLista(lista.map((p) => p.corto))) : [unica.titulo, unica.nota, unica.cuando].filter(Boolean).join(' · ');
  return { resumen, filas };
}
