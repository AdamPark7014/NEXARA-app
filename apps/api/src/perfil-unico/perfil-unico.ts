/**
 * Perfil único de instaladores y soporte (punto 6.6 de la reestructura).
 *
 * Adam, 13-12-2026: «todos los que son instaladores y de soporte pues ven todos de un perfil único… Como si fuera una
 * escuela y ellos son estudiantes». Lista: «perfil único con sus actividades, viáticos, vehículo, herramienta, kit y
 * rendimiento».
 *
 * Aquí solo se arma el resumen: cada dato lo sigue calculando su módulo (la etapa del viático, el índice de Desempeño,
 * el lugar de la actividad). Va en una sola respuesta para que el teléfono lo pinte con una llamada, con mala señal.
 * Lo que no se pudo leer se nombra en `sinLeer` y lo demás sale igual.
 */
import { dondeVive, type ActividadConLugar } from '../panel-actividades/quien-hace-que.js';

export type PartePerfil = 'actividades' | 'viaticos' | 'vehiculo' | 'herramienta' | 'kit' | 'rendimiento';

export type PersonaPerfil = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };

export type ActividadCruda = ActividadConLugar & {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  fechaEntregaEsperada: Date | null;
  /** Ya mandó su evidencia y espera a su jefe: no le queda nada por hacer, no cuenta como abierta ni como vencida. */
  enRevision?: boolean;
};

export type DatosPerfil = {
  persona: PersonaPerfil;
  /** Instalador o soporte (el rango «campo» de Desempeño): a ellos se les enseña como su perfil. */
  campo?: boolean;
  /** Las abiertas de la persona (pendientes, asignadas, en proceso y rechazadas). */
  actividades?: ActividadCruda[];
  /** Lo que devuelve `GET viatics/panel/mio`: sus viáticos con etapa y el vehículo que trae prestado. */
  viaticos?: {
    filas: Array<{ etapa: string; monto: number }>;
    prestamo: { nombreVehiculo: string | null; placasVehiculo: string | null; estatusAprobacion?: string | null; entregaEstatus: string | null; fechaFinAprobada: Date | null } | null;
  };
  /** Vehículo del inventario que salió a su nombre. `undefined`: no se leyó. */
  vehiculoAsignado?: { nombre: string; placas: string | null } | null;
  /** Préstamos de herramienta vivos (aprobados o en uso). */
  herramientas?: Array<{ id: number; toolName: string; expectedReturnDate: Date }>;
  /** Piezas de su kit. */
  kit?: Array<{ inventoryItem?: { toolName?: string | null } | null; proximaInspeccion: Date | null }>;
  /** El resumen que calcula Desempeño para el periodo. */
  rendimiento?: {
    desde: string;
    hasta: string;
    resumen: { indice: number | null; nivel: string | null; medidas: number; noCumplidas: number };
  };
};

export type ActividadDelPerfil = {
  id: number;
  folio: string;
  titulo: string;
  estatus: string;
  entrega: string | null;
  vencida: boolean;
  lugar: string;
};

export type PerfilUnico = {
  persona: PersonaPerfil;
  /** Instalador o soporte: la pantalla lo pone como su perfil; a los demás no les estorba. */
  campo: boolean;
  actividades: { abiertas: number; vencidas: number; enCurso: ActividadDelPerfil | null; proximas: ActividadDelPerfil[]; /** Entregadas que esperan a su jefe; solo si hay. */ enRevision?: number } | null;
  viaticos: { porComprobar: number; porComprobarCuantos: number; enTramite: number; /** Lo que suman las que están en trámite; solo si hay. */ enTramiteMonto?: number } | null;
  vehiculo: { nombre: string; placas: string | null; estado: 'EN_USO' | 'POR_RECOGER' | 'ASIGNADO'; hasta: string | null; /** Lo pidió y nadie lo ha aprobado: aparte del estado, para que las apps ya instaladas no lo lean como otra cosa. */ porAutorizar?: boolean } | null;
  herramienta: { enMiPoder: number; vencidas: number; piezas: Array<{ id: number; nombre: string; devolverEl: string; vencida: boolean }> } | null;
  kit: { piezas: number; nombres: string[]; proximaInspeccion: string | null; inspeccionVencida: boolean } | null;
  rendimiento: { desde: string; hasta: string; nivel: string | null; indice: number | null; medidas: number; noCumplidas: number } | null;
  /** Partes que no se pudieron leer: la pantalla lo dice en vez de enseñar un cero falso. */
  sinLeer: PartePerfil[];
};

/** Cuántas actividades siguientes, piezas prestadas y nombres del kit caben en el resumen. */
export const TOPE_LISTA = 5;
const TOPE_KIT = 6;

const centavos = (n: number) => Math.round(n * 100) / 100;
const esEnProceso = (estatus: string) => estatus.trim().toLowerCase().replace(/\s+/g, ' ') === 'en proceso';

function actividades(lista: ActividadCruda[], ahora: Date): NonNullable<PerfilUnico['actividades']> {
  const enRevision = lista.filter((a) => a.enRevision).length;
  const filas = lista.filter((a) => !a.enRevision).map((a) => ({
    id: a.id,
    folio: a.anNumber,
    titulo: a.titulo,
    estatus: a.estatus,
    entrega: a.fechaEntregaEsperada ? a.fechaEntregaEsperada.toISOString() : null,
    vencida: Boolean(a.fechaEntregaEsperada && a.fechaEntregaEsperada.getTime() < ahora.getTime()),
    lugar: dondeVive(a).lugar,
  }));
  const enCurso = filas.find((a) => esEnProceso(a.estatus)) ?? null;
  // Lo que sigue: por fecha de entrega; sin fecha, al final; empate, la más vieja primero.
  const proximas = filas
    .filter((a) => a !== enCurso)
    .sort((x, y) => (x.entrega ?? '9999').localeCompare(y.entrega ?? '9999') || x.id - y.id)
    .slice(0, TOPE_LISTA);
  return { abiertas: filas.length, vencidas: filas.filter((a) => a.vencida).length, enCurso, proximas, ...(enRevision ? { enRevision } : {}) };
}

function vehiculo(datos: DatosPerfil): PerfilUnico['vehiculo'] {
  const prestamo = datos.viaticos?.prestamo;
  if (prestamo) {
    return {
      nombre: prestamo.nombreVehiculo?.trim() || 'Vehículo',
      placas: prestamo.placasVehiculo ?? null,
      estado: prestamo.entregaEstatus === 'En uso' ? 'EN_USO' : 'POR_RECOGER',
      hasta: prestamo.fechaFinAprobada ? prestamo.fechaFinAprobada.toISOString() : null,
      ...(prestamo.entregaEstatus !== 'En uso' && prestamo.estatusAprobacion != null && prestamo.estatusAprobacion !== 'Aprobado' ? { porAutorizar: true } : {}),
    };
  }
  if (datos.vehiculoAsignado) {
    return { nombre: datos.vehiculoAsignado.nombre, placas: datos.vehiculoAsignado.placas ?? null, estado: 'ASIGNADO', hasta: null };
  }
  return null;
}

function herramienta(lista: NonNullable<DatosPerfil['herramientas']>, ahora: Date): NonNullable<PerfilUnico['herramienta']> {
  const piezas = lista
    .map((h) => ({
      id: h.id,
      nombre: h.toolName,
      devolverEl: h.expectedReturnDate.toISOString(),
      vencida: h.expectedReturnDate.getTime() < ahora.getTime(),
    }))
    .sort((x, y) => x.devolverEl.localeCompare(y.devolverEl) || x.id - y.id);
  return { enMiPoder: piezas.length, vencidas: piezas.filter((p) => p.vencida).length, piezas: piezas.slice(0, TOPE_LISTA) };
}

function kit(lista: NonNullable<DatosPerfil['kit']>, ahora: Date): PerfilUnico['kit'] {
  if (!lista.length) return null;
  const inspecciones = lista
    .map((k) => k.proximaInspeccion)
    .filter((d): d is Date => d != null)
    .sort((x, y) => x.getTime() - y.getTime());
  const proxima = inspecciones[0] ?? null;
  return {
    piezas: lista.length,
    nombres: lista
      .map((k) => k.inventoryItem?.toolName?.trim())
      .filter((n): n is string => Boolean(n))
      .slice(0, TOPE_KIT),
    proximaInspeccion: proxima ? proxima.toISOString() : null,
    inspeccionVencida: Boolean(proxima && proxima.getTime() < ahora.getTime()),
  };
}

export function armarPerfilUnico(datos: DatosPerfil, ahora: Date): PerfilUnico {
  const sinLeer: PartePerfil[] = [];
  const falta = (parte: PartePerfil) => {
    sinLeer.push(parte);
    return null;
  };

  const susActividades = datos.actividades ? actividades(datos.actividades, ahora) : falta('actividades');

  const filas = datos.viaticos?.filas;
  const porComprobar = (filas ?? []).filter((f) => f.etapa === 'POR_COMPROBAR');
  const enTramite = (filas ?? []).filter((f) => f.etapa === 'POR_APROBAR' || f.etapa === 'POR_PAGAR');
  const susViaticos = filas
    ? {
        porComprobar: centavos(porComprobar.reduce((suma, f) => suma + f.monto, 0)),
        porComprobarCuantos: porComprobar.length,
        enTramite: enTramite.length,
        ...(enTramite.length ? { enTramiteMonto: centavos(enTramite.reduce((suma, f) => suma + f.monto, 0)) } : {}),
      }
    : falta('viaticos');

  // El vehículo sale del préstamo (viene con los viáticos) o del inventario. Solo «falta» si no apareció ninguno y
  // alguna de las dos lecturas no se pudo hacer: ahí no se puede decir que no trae vehículo.
  const suVehiculo = vehiculo(datos);
  if (!suVehiculo && (datos.viaticos === undefined || datos.vehiculoAsignado === undefined)) sinLeer.push('vehiculo');

  const suHerramienta = datos.herramientas ? herramienta(datos.herramientas, ahora) : falta('herramienta');
  const suKit = datos.kit ? kit(datos.kit, ahora) : falta('kit');

  const r = datos.rendimiento;
  const suRendimiento = r
    ? { desde: r.desde, hasta: r.hasta, nivel: r.resumen.nivel, indice: r.resumen.indice, medidas: r.resumen.medidas, noCumplidas: r.resumen.noCumplidas }
    : falta('rendimiento');

  return {
    persona: datos.persona,
    campo: Boolean(datos.campo),
    actividades: susActividades,
    viaticos: susViaticos,
    vehiculo: suVehiculo,
    herramienta: suHerramienta,
    kit: suKit,
    rendimiento: suRendimiento,
    sinLeer,
  };
}
