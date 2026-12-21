/**
 * Mantenimiento e inventario por equipo (Adam, 21-12-2026): «que en el tema de los clientes de servicio haya…
 * mantenimiento como tipo de actividad, y tenga todos los parámetros para cuántos equipos… y qué tipo de equipos. Y se
 * les generan los campos para todos. Lo mismo con inventarios… inventarían todo y al mismo tiempo generan
 * mantenimiento de cada uno».
 *
 * Quien asigna dice cuántos equipos y de qué tipo (la lista de equipos de la actividad). Con eso:
 * - cada unidad pide sus fotos (antes y después) con lo que hay que revisar según su familia;
 * - cada unidad pide sus datos: los de su familia, más marca y modelo en un inventario, más «Estado» y «Qué se le
 *   hizo» (el mantenimiento) en los dos tipos.
 */
import { MAX_CAMPOS } from '../evidence/evidence-fields.helpers.js';
import { familiaEquipo, puntosDeEquipo, type CampoEquipo } from './familias-equipo.js';

export const TIPO_MANTENIMIENTO = 'servicios.mantenimiento';
export const TIPO_INVENTARIO = 'servicios.inventario';

/** ¿El tipo genera campos y fotos por cada equipo? */
export function esPorEquipo(tipoClave: string | null | undefined): boolean {
  return tipoClave === TIPO_MANTENIMIENTO || tipoClave === TIPO_INVENTARIO;
}

/** Lo que se revisa en el mantenimiento de cada familia. */
export const REVISION_POR_FAMILIA: Record<string, string[]> = {
  camaras: ['limpieza de lente y domo', 'enfoque y ángulo', 'conectores y alimentación', 'que grabe y se vea en el grabador'],
  grabacion: ['limpieza y ventilación', 'estado de los discos', 'días de grabación', 'fecha, hora y firmware'],
  acceso: ['lectura de tarjeta o huella', 'cerradura y botón de salida', 'registro de eventos'],
  alarmas: ['prueba de cada zona', 'batería de respaldo', 'sirena', 'comunicación con el monitoreo'],
  red: ['limpieza y ventilación', 'luces y puertos', 'peinado y etiquetas de cables'],
  computo: ['limpieza interna y externa', 'actualizaciones', 'antivirus', 'respaldo'],
  energia: ['prueba de autonomía', 'estado de baterías', 'conexiones'],
  cableado: ['fijación y canalización', 'etiquetado', 'continuidad'],
  otros: ['limpieza', 'funcionamiento'],
};

const texto = (clave: string, etiqueta: string): CampoEquipo => ({ clave, etiqueta, tipo: 'texto' });
const MARCA = texto('marca', 'Marca');
const MODELO = texto('modelo', 'Modelo');
const ESTADO = texto('estado', 'Estado (bien, con falla o cambiar)');
const DIAGNOSTICO = texto('diagnostico', 'Diagnóstico (qué se encontró)');
const TRABAJO = texto('trabajo', 'Qué se le hizo');

/** Datos que se llenan de cada unidad, según la familia y el tipo de actividad. */
export function camposDeEquipo(familia: string, tipoClave?: string | null): CampoEquipo[] {
  const base = (familiaEquipo(familia) ?? familiaEquipo('otros')!).campos;
  if (!esPorEquipo(tipoClave)) return base;
  const inventario = tipoClave === TIPO_INVENTARIO ? [MARCA, MODELO] : [];
  const vistos = new Set<string>();
  return [...inventario, ...base, ESTADO, DIAGNOSTICO, TRABAJO].filter((c) => (vistos.has(c.clave) ? false : (vistos.add(c.clave), true)));
}

export type EquipoParaCampos = { nombre: string; familia: string; cantidad: number };
export type CampoGenerado = { nombre: string; momentos: Array<'ANTES' | 'DESPUES'>; notas: string; orden: number };

function nota(familia: string, tipoClave: string, varios: boolean): string {
  const revision = (REVISION_POR_FAMILIA[familia] ?? REVISION_POR_FAMILIA.otros).join(', ');
  const uno = varios ? 'cada uno' : 'el equipo';
  const inventario = tipoClave === TIPO_INVENTARIO ? `Antes: ${uno} completo y su etiqueta con la serie. ` : `Antes: ${uno} como lo encontraste. `;
  return `${inventario}Después: ${uno} ya revisado. Revisa: ${revision}.`.slice(0, 500);
}

/**
 * Campos de evidencia (fotos con nombre) para la lista de equipos: uno por unidad («Cámara domo 3») con antes y
 * después. Si las unidades pasan del máximo de campos, cada equipo va en un solo campo («Cámara domo (1 a 60)»).
 */
export function camposDeEvidenciaPorEquipo(equipos: EquipoParaCampos[], tipoClave: string | null | undefined): CampoGenerado[] {
  if (!esPorEquipo(tipoClave) || !equipos.length) return [];
  const total = equipos.reduce((s, e) => s + Math.max(1, Math.round(e.cantidad || 1)), 0);
  const porUnidad = total <= MAX_CAMPOS;
  const salida: CampoGenerado[] = [];
  for (const e of equipos) {
    const cantidad = Math.max(1, Math.round(e.cantidad || 1));
    if (porUnidad) {
      for (const nombre of puntosDeEquipo(e.nombre, cantidad)) {
        salida.push({ nombre: nombre.slice(0, 120), momentos: ['ANTES', 'DESPUES'], notas: nota(e.familia, tipoClave!, false), orden: salida.length });
      }
    } else {
      const nombre = cantidad === 1 ? e.nombre : `${e.nombre} (1 a ${cantidad})`;
      salida.push({ nombre: nombre.slice(0, 120), momentos: ['ANTES', 'DESPUES'], notas: nota(e.familia, tipoClave!, cantidad > 1), orden: salida.length });
    }
    if (salida.length >= MAX_CAMPOS) break;
  }
  // Nombres repetidos (dos filas con el mismo equipo) chocarían con la llave única (actividad, nombre).
  const vistos = new Set<string>();
  return salida.filter((c) => {
    const k = c.nombre.toLowerCase();
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/**
 * Web y apps ya mandan un punto por unidad al guardar los campos (sin notas). En mantenimiento e inventario esos
 * puntos los pone la API: se quitan los que mandó el cliente que son de equipos y se ponen los generados (con lo que se
 * revisa). Lo que escribió quien asigna aparte («Rack general») se queda primero.
 */
export function unirConCamposPorEquipo<C extends { nombre: string }>(
  campos: C[],
  equipos: EquipoParaCampos[],
  tipoClave: string | null | undefined,
): Array<C | (CampoGenerado & { id: null })> {
  if (!esPorEquipo(tipoClave) || !equipos.length) return campos;
  const generados = camposDeEvidenciaPorEquipo(equipos, tipoClave);
  const deEquipo = new Set<string>(generados.map((g) => g.nombre.toLowerCase()));
  for (const e of equipos) for (const n of puntosDeEquipo(e.nombre, e.cantidad)) deEquipo.add(n.slice(0, 120).toLowerCase());
  const propios = campos.filter((c) => !deEquipo.has(c.nombre.trim().toLowerCase()));
  const juntos: Array<C | (CampoGenerado & { id: null })> = [...propios, ...generados.map((g) => ({ ...g, id: null as null }))];
  return juntos.slice(0, MAX_CAMPOS).map((c, orden) => ({ ...c, orden }));
}
