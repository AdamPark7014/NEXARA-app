/**
 * Operativo (Adam, 13-12-2026): la tercera vertiente. Solo dos tipos de actividad:
 * - **Comercial**: ventas sueltas a un cliente final («aunque sea una computadora») y lo comercial interno de la
 *   empresa (buscar licitaciones).
 * - **Tarea**: lo de la oficina o para la oficina (recolecciones, un Excel, acomodar algo).
 *
 * Una actividad es de Operativo cuando no es de un proyecto ni de un cliente de servicio. Lo administrativo viejo sin
 * proyecto se lee como tarea: no hay un tercer tipo.
 */

export type TipoOperativo = 'comercial' | 'tarea';

export const TIPOS_OPERATIVO: readonly TipoOperativo[] = ['comercial', 'tarea'];

/** `coreKind` que cuenta como cada tipo al leer. Al crear solo se escriben `comercial` y `tarea`. */
export const CORE_KIND_DE: Record<TipoOperativo, readonly string[]> = {
  comercial: ['comercial'],
  tarea: ['tarea', 'administrativa'],
};

export function tipoDeCoreKind(coreKind: string | null | undefined): TipoOperativo {
  return coreKind === 'comercial' ? 'comercial' : 'tarea';
}

export function esTipoOperativo(valor: unknown): valor is TipoOperativo {
  return valor === 'comercial' || valor === 'tarea';
}

/** Estados que ya no piden nada. El resto está abierto. */
const CERRADOS = new Set(['finalizada', 'cancelada', 'cancelado', 'rechazada']);

export function estaAbierta(estatus: string | null | undefined): boolean {
  return !CERRADOS.has(String(estatus ?? '').trim().toLowerCase());
}

export const ESTATUS_CERRADOS_DB = ['Finalizada', 'Cancelada', 'Cancelado', 'Rechazada'];

export type ClienteFinalEntrada = {
  nombre?: unknown;
  contacto?: unknown;
  telefono?: unknown;
  correo?: unknown;
  rfc?: unknown;
  notas?: unknown;
};

export type ClienteFinalLimpio = {
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  rfc: string | null;
  notas: string | null;
};

function texto(valor: unknown, max: number): string | null {
  if (valor == null) return null;
  const limpio = String(valor).replace(/\s+/g, ' ').trim();
  return limpio ? limpio.slice(0, max) : null;
}

/** Nombres que no son un cliente: se usaban para poder cotizar sin dar de alta a nadie. */
const NOMBRES_DE_RELLENO = new Set(['n/a', 'na', 'varios', 'a quien corresponda', 'sin cliente', 'cliente', 'x']);

export function esNombreDeRelleno(nombre: string): boolean {
  return NOMBRES_DE_RELLENO.has(nombre.trim().toLowerCase());
}

/**
 * Valida y limpia un cliente final. Devuelve el error en palabras de la persona que captura, o los datos listos.
 * `parcial` (al editar) deja pasar lo que no se mandó.
 */
export function limpiarClienteFinal(
  entrada: ClienteFinalEntrada,
  parcial = false,
): { error: string } | { datos: Partial<ClienteFinalLimpio> } {
  const datos: Partial<ClienteFinalLimpio> = {};
  if (!parcial || entrada.nombre !== undefined) {
    const nombre = texto(entrada.nombre, 200);
    if (!nombre) return { error: 'Escribe el nombre del cliente.' };
    if (esNombreDeRelleno(nombre)) return { error: `«${nombre}» no es un cliente. Escribe a quién se le vende.` };
    datos.nombre = nombre;
  }
  if (!parcial || entrada.contacto !== undefined) datos.contacto = texto(entrada.contacto, 160);
  if (!parcial || entrada.telefono !== undefined) {
    const tel = texto(entrada.telefono, 40);
    if (tel && tel.replace(/\D/g, '').length < 7) return { error: 'El teléfono lleva al menos 7 dígitos.' };
    datos.telefono = tel;
  }
  if (!parcial || entrada.correo !== undefined) {
    const correo = texto(entrada.correo, 200)?.toLowerCase() ?? null;
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { error: 'El correo no se ve bien escrito.' };
    datos.correo = correo;
  }
  if (!parcial || entrada.rfc !== undefined) {
    const rfc = texto(entrada.rfc, 20)?.toUpperCase().replace(/\s/g, '') ?? null;
    if (rfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)) return { error: 'El RFC no tiene la forma de un RFC.' };
    datos.rfc = rfc;
  }
  if (!parcial || entrada.notas !== undefined) {
    const notas = entrada.notas == null ? null : String(entrada.notas).trim().slice(0, 2000);
    datos.notas = notas || null;
  }
  return { datos };
}

export type ActividadOperativaEntrada = {
  tipo?: unknown;
  titulo?: unknown;
  descripcion?: unknown;
  responsableId?: unknown;
  fecha?: unknown;
  clienteFinalId?: unknown;
  cotizacionId?: unknown;
};

export type ActividadOperativaLimpia = {
  tipo: TipoOperativo;
  titulo: string;
  descripcion: string | null;
  responsableId: number | null;
  fecha: string | null;
  clienteFinalId: number | null;
  cotizacionId: number | null;
};

function entero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

export function limpiarActividadOperativa(e: ActividadOperativaEntrada): { error: string } | { datos: ActividadOperativaLimpia } {
  if (!esTipoOperativo(e.tipo)) return { error: 'Elige si es comercial o tarea.' };
  const titulo = texto(e.titulo, 200);
  if (!titulo || titulo.length < 4) return { error: 'Escribe qué hay que hacer (al menos 4 letras).' };
  const responsableId = entero(e.responsableId);
  const clienteFinalId = entero(e.clienteFinalId);
  const cotizacionId = entero(e.cotizacionId);
  if ([responsableId, clienteFinalId, cotizacionId].some((n) => Number.isNaN(n))) return { error: 'Hay un dato que no se entiende.' };
  if (e.tipo === 'tarea' && (clienteFinalId || cotizacionId)) return { error: 'Una tarea es de la oficina: no lleva cliente ni cotización.' };
  let fecha: string | null = null;
  if (e.fecha != null && e.fecha !== '') {
    fecha = String(e.fecha).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(`${fecha}T12:00:00Z`))) return { error: 'La fecha no es válida.' };
  }
  const descripcion = e.descripcion == null ? null : String(e.descripcion).trim().slice(0, 4000) || null;
  return { datos: { tipo: e.tipo, titulo, descripcion, responsableId, fecha, clienteFinalId, cotizacionId } };
}
