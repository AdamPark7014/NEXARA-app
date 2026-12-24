import { erpFetch } from "@/lib/erp-api";
import { apiErrorMessage } from "@/lib/ops-activities-api";

/**
 * «Corregir»: deshacer o pedir que se deshaga un error, igual en cada módulo.
 * Qué se puede hacer, quién y hasta cuándo lo decide la API (`apps/api/src/correcciones`); aquí solo se pinta.
 */
export type ModuloCorreccion = "asistencia" | "comida" | "actividad" | "vehiculo" | "herramienta" | "kit" | "ticket" | "reunion" | "permiso" | "extra" | "documento" | "recepcion";

export type CampoCorreccion = {
  clave: "hora" | "fecha" | "regreso";
  tipo: "hora" | "fecha";
  etiqueta: string;
  obligatorio: boolean;
  valor: string | null;
};

export type OpcionCorreccion = {
  clave: string;
  titulo: string;
  detalle: string;
  boton: string;
  destructiva: boolean;
  /** `directo` se aplica al momento; `pedir` se manda a quien puede hacerlo. */
  modo: "directo" | "pedir";
  aQuien: string | null;
  pideMotivo: boolean;
  campos: CampoCorreccion[];
};

export type SolicitudCorreccion = {
  id: number;
  clave: string;
  titulo: string;
  estado: "pendiente" | "aplicada" | "rechazada" | "cancelada" | "vencida";
  motivo: string | null;
  respuesta: string | null;
  creada: string;
};

export type Correcciones = {
  titulo: string;
  motivoMinimo: number;
  opciones: OpcionCorreccion[];
  solicitudes: SolicitudCorreccion[];
};

export type ResultadoCorreccion = { estado: "hecho" | "pedida"; mensaje: string };

export type BorradorCorreccion = { motivo: string; campos: Record<string, string> };

const ruta = (modulo: ModuloCorreccion, registro: string | number) =>
  `correcciones/${modulo}/${encodeURIComponent(String(registro))}`;

export async function verCorrecciones(token: string, modulo: ModuloCorreccion, registro: string | number): Promise<Correcciones> {
  const r = await erpFetch<Partial<Correcciones> | null>(ruta(modulo, registro), token);
  // Una respuesta incompleta no debe tirar la pantalla donde vive el botón.
  return { titulo: r?.titulo ?? "Corregir", motivoMinimo: r?.motivoMinimo ?? 10, opciones: r?.opciones ?? [], solicitudes: r?.solicitudes ?? [] };
}

export function corregir(
  token: string,
  modulo: ModuloCorreccion,
  registro: string | number,
  cuerpo: Record<string, string>,
): Promise<ResultadoCorreccion> {
  return erpFetch<ResultadoCorreccion>(ruta(modulo, registro), token, { method: "POST", body: JSON.stringify(cuerpo) });
}

export function cancelarSolicitud(token: string, id: number): Promise<unknown> {
  return erpFetch(`correcciones/solicitudes/${id}/cancelar`, token, { method: "POST" });
}

export function porQueNoSeCorrigio(e: unknown): string {
  return apiErrorMessage(e, "No se pudo corregir. Revisa tu conexión e inténtalo otra vez.");
}

/** Hoy y los seis días anteriores, para corregir la jornada o la comida del día que haga falta. */
export function diasParaCorregir(hoy: string): Array<{ valor: string; etiqueta: string }> {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${hoy}T12:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - i);
    const largo = d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    return { valor: d.toISOString().slice(0, 10), etiqueta: i === 0 ? "Hoy" : i === 1 ? `Ayer, ${largo}` : largo[0].toUpperCase() + largo.slice(1) };
  });
}

/** Se enseña el botón solo si hay algo que corregir o una petición que seguir. */
export function hayAlgoQueCorregir(c: Correcciones | null): boolean {
  return Boolean(c && (c.opciones.length > 0 || c.solicitudes.some((s) => s.estado === "pendiente" || s.estado === "rechazada")));
}

/** Con una sola cosa que corregir se abre directo su formulario: un toque menos. */
export function opcionDirecta(c: Correcciones | null): OpcionCorreccion | null {
  if (!c || c.opciones.length !== 1) return null;
  return c.solicitudes.some((s) => s.estado === "pendiente" || s.estado === "rechazada") ? null : c.opciones[0];
}

/** Los campos llegan ya llenos con lo registrado: casi siempre solo se corrige un número. */
export function borradorDe(opcion: OpcionCorreccion): BorradorCorreccion {
  return { motivo: "", campos: Object.fromEntries(opcion.campos.map((c) => [c.clave, c.valor ?? ""])) };
}

/** Qué falta, por campo. Vacío = se puede enviar. */
export function faltaEnCorreccion(opcion: OpcionCorreccion, b: BorradorCorreccion, minimo: number): Record<string, string> {
  const falta: Record<string, string> = {};
  for (const c of opcion.campos) {
    if (c.obligatorio && !b.campos[c.clave]?.trim()) falta[c.clave] = c.tipo === "hora" ? "Pon la hora." : "Pon la fecha.";
  }
  if (opcion.pideMotivo && b.motivo.trim().length < minimo) falta.motivo = `Cuenta qué pasó en al menos ${minimo} letras.`;
  return falta;
}

export function cuerpoDeCorreccion(opcion: OpcionCorreccion, b: BorradorCorreccion): Record<string, string> {
  const cuerpo: Record<string, string> = { clave: opcion.clave };
  if (opcion.pideMotivo) cuerpo.motivo = b.motivo.trim();
  for (const c of opcion.campos) {
    const valor = b.campos[c.clave]?.trim();
    if (valor) cuerpo[c.clave] = valor;
  }
  return cuerpo;
}
