/**
 * Lo que la pantalla «Vehículos» y su ficha dicen de cada unidad (maqueta del 24-12-2026): estado en una palabra,
 * fechas en corto y qué fotos faltan. Solo presentación; las reglas viven en `apps/api/src/vehicles`.
 */
import type { EstatusVehiculos, FilaVehiculo } from "@/lib/gastos-panel-api";
import { ETIQUETA_SLOT, SLOTS_CHECKLIST, type AsignacionHistorial, type FotoChecklist, type VehiculoPedible } from "@/lib/vehiculos-api";
import { ETIQUETA_SLOT_GUIADO, VISTAS_VUELTA } from "@/lib/vehiculos-captura";

export type TonoVehiculo = "success" | "info" | "warning" | "danger" | "neutral";

export const estaPrestado = (v: FilaVehiculo) => v.estado === "PRESTADO" || v.estado === "APARTADO";
/** En el taller y con la llave en la oficina: no se cuenta como disponible. */
export const estaEnRevision = (v: FilaVehiculo) => v.estado !== "INACTIVO" && Boolean(v.revision);
export const estaDisponible = (v: FilaVehiculo) => v.estado === "DISPONIBLE" && !v.revision;

export function estadoDeVehiculo(v: FilaVehiculo): { tono: TonoVehiculo; texto: string } {
  if (v.estado === "INACTIVO") return { tono: "neutral", texto: "Desactivado" };
  if (v.atrasado) return { tono: "danger", texto: "Va tarde" };
  if (v.estado === "PRESTADO") return { tono: "info", texto: "Prestado" };
  if (v.revision) return { tono: "warning", texto: "En revisión" };
  if (v.estado === "APARTADO") return { tono: "info", texto: "Por salir" };
  return { tono: "success", texto: "Disponible" };
}

export type FiltroVehiculos = "todos" | "disponibles" | "prestados" | "revision" | "desactivados";

export const FILTROS_VEHICULOS: ReadonlyArray<{ id: FiltroVehiculos; label: string; tono: TonoVehiculo; pasa: (v: FilaVehiculo) => boolean }> = [
  { id: "todos", label: "Todos", tono: "neutral", pasa: (v) => v.estado !== "INACTIVO" },
  { id: "disponibles", label: "Disponibles", tono: "success", pasa: estaDisponible },
  { id: "prestados", label: "Prestados", tono: "info", pasa: estaPrestado },
  { id: "revision", label: "En revisión", tono: "warning", pasa: estaEnRevision },
  { id: "desactivados", label: "Desactivados", tono: "neutral", pasa: (v) => v.estado === "INACTIVO" },
];

/** Arriba lo que pide atención (va tarde, pide más tiempo), luego lo prestado y al final lo que descansa. */
export function ordenarVehiculos(filas: readonly FilaVehiculo[]): FilaVehiculo[] {
  const peso = (v: FilaVehiculo) => (v.atrasado ? 0 : v.extension ? 1 : v.estado === "PRESTADO" ? 2 : v.estado === "APARTADO" ? 3 : v.revision ? 4 : v.estado === "INACTIVO" ? 6 : 5);
  return [...filas].sort((a, b) => peso(a) - peso(b) || a.nombre.localeCompare(b.nombre, "es"));
}

export function buscarVehiculos(filas: readonly FilaVehiculo[], texto: string): FilaVehiculo[] {
  const llano = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = llano(texto.trim());
  if (!q) return [...filas];
  return filas.filter((v) => llano([v.nombre, v.placas, v.modelo, v.conQuien?.nombre, v.destinoNombre].filter(Boolean).join(" ")).includes(q));
}

export const contarVehiculos = (d: EstatusVehiculos | null) => {
  const filas = d?.vehiculos ?? [];
  return Object.fromEntries(FILTROS_VEHICULOS.map((f) => [f.id, filas.filter(f.pasa).length])) as Record<FiltroVehiculos, number>;
};

/* ── Fechas ──────────────────────────────────────────────────────────── */

const ZONA = "America/Mexico_City";
const DIA = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const LARGO = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, weekday: "short", day: "numeric", month: "short" });
const HORA = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hour12: true });

const limpio = (t: string) => t.replace(/[\u202f\u00a0]/g, " ").replace(/\./g, "").replace(/\b([ap]) ?m\b/i, (_, x: string) => `${x.toLowerCase()}.m.`);

export const horaDe = (iso: string | Date) => limpio(HORA.format(new Date(iso)));

/** «hoy», «mañana», «ayer» o «vie 18 dic». */
export function diaDe(iso: string | Date, ahora: Date = new Date()): string {
  const d = new Date(iso);
  const dias = Math.round((Date.parse(DIA.format(d)) - Date.parse(DIA.format(ahora))) / 86_400_000);
  if (dias === 0) return "hoy";
  if (dias === 1) return "mañana";
  if (dias === -1) return "ayer";
  return LARGO.format(d).replace(/[.,]/g, "").replace(/ de /g, " ");
}

/** «hoy, 7:00 p.m.» · «vie 18 dic, 9:00 a.m.» */
export const momentoDe = (iso: string | Date, ahora?: Date) => `${diaDe(iso, ahora)}, ${horaDe(iso)}`;

/** Cierra una frase que puede acabar en «p.m.» sin dejar dos puntos seguidos. */
export const conPunto = (frase: string) => (frase.endsWith(".") ? frase : `${frase}.`);

/** «mañana, de 7:00 a.m. a 6:00 p.m.» · «del mié 16 dic, 7:00 a.m. al vie 18 dic, 6:00 p.m.» */
export function periodoDe(desde: string | null, hasta: string | null, ahora: Date = new Date()): string {
  if (!desde && !hasta) return "sin fecha";
  if (!desde) return `hasta ${momentoDe(hasta!, ahora)}`;
  if (!hasta) return `desde ${momentoDe(desde, ahora)}`;
  if (diaDe(desde, ahora) === diaDe(hasta, ahora)) return `${diaDe(desde, ahora)}, de ${horaDe(desde)} a ${horaDe(hasta)}`;
  return `de ${momentoDe(desde, ahora)} a ${momentoDe(hasta, ahora)}`;
}

/** «Otra persona lo pidió: mañana, de 7:00 a.m. a 6:00 p.m. · sin autorizar». Null si nadie, si no se sabe para cuándo o si ya pasó. */
export function pedidaPorOtro(v: { pedidaPorOtro?: boolean; pedidaDesde?: string | null; pedidaHasta?: string | null; pedidaPor?: string | null; pedidaFirmada?: boolean }, ahora: Date = new Date()): string | null {
  if (!v.pedidaPorOtro || (!v.pedidaDesde && !v.pedidaHasta)) return null;
  if (v.pedidaHasta && new Date(v.pedidaHasta).getTime() < ahora.getTime()) return null;
  return `${v.pedidaPor?.trim() || "Otra persona"} lo pidió: ${periodoDe(v.pedidaDesde ?? null, v.pedidaHasta ?? null, ahora)} · ${v.pedidaFirmada ? "falta la firma final" : "sin autorizar"}`;
}

/** Valor de un `<input type="datetime-local">` con la hora de quien mira. */
export function aCampoFecha(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Un regreso razonable para empezar: hoy a las 6 de la tarde; si ya pasó, mañana. */
export function regresoSugerido(ahora: Date = new Date()): string {
  const d = new Date(ahora);
  d.setHours(18, 0, 0, 0);
  if (d.getTime() < ahora.getTime() + 3_600_000) d.setDate(d.getDate() + 1);
  return aCampoFecha(d);
}

/** Tres horas y un día más que el regreso que tiene (o que ahora, si ya se pasó). */
export function atajosDeExtension(hasta: string | null, ahora: Date = new Date()): Array<{ texto: string; valor: string }> {
  const base = new Date(Math.max(hasta ? new Date(hasta).getTime() : 0, ahora.getTime()));
  const mas = (h: number) => aCampoFecha(new Date(base.getTime() + h * 3_600_000));
  return [
    { texto: "3 horas más", valor: mas(3) },
    { texto: "Un día más", valor: mas(24) },
    { texto: "Una semana más", valor: mas(24 * 7) },
  ];
}

/** Lo que se propone al cambiar la hora de una solicitud vencida: la siguiente media hora, con lo que iba a durar. */
export function horarioSugerido(inicio: string | null | undefined, fin: string | null | undefined, ahora: Date = new Date()): { desde: string; hasta: string } {
  const media = 30 * 60_000;
  const desde = Math.ceil((ahora.getTime() + 60_000) / media) * media;
  const dura = inicio && fin ? new Date(fin).getTime() - new Date(inicio).getTime() : 0;
  return { desde: aCampoFecha(new Date(desde)), hasta: aCampoFecha(new Date(desde + (dura > 0 ? dura : 2 * 3_600_000))) };
}

/* ── Fotos del viaje ─────────────────────────────────────────────────── */

export type CasillaDeFoto = { slot: string; etiqueta: string; foto: FotoChecklist | null };

const ORDEN_GUIADO = VISTAS_VUELTA.map((v) => v.slot as string).concat(["asientos-delanteros", "asientos-traseros", "tablero", "km-gasolina"]);
/** En la tira cabe una palabra; el nombre completo lo dicen el visor y el checklist. */
const ETIQUETA_CORTA: Record<string, string> = {
  trasera: "Atrás",
  "lateral-izq": "Izquierda",
  "lateral-der": "Derecha",
  "interior-delantera": "Cabina",
  "interior-trasera": "Asientos",
};
const etiquetaDe = (slot: string) =>
  ETIQUETA_CORTA[slot] ?? (ETIQUETA_SLOT as Record<string, string>)[slot] ?? (ETIQUETA_SLOT_GUIADO as Record<string, string>)[slot] ?? slot.replace(/-/g, " ");

/**
 * Las casillas de un momento del viaje. La lista sale de las fotos que hay en cualquiera de los dos momentos: así el
 * regreso enseña los huecos de lo mismo que se tomó al salir. Sin ninguna, las siete obligatorias.
 */
export function casillasDeFotos(fotos: readonly FotoChecklist[], delOtroMomento: readonly FotoChecklist[] = []): CasillaDeFoto[] {
  const conocidas = [...new Set([...delOtroMomento, ...fotos].map((f) => f.slot))];
  const base: string[] = conocidas.length ? conocidas : [...SLOTS_CHECKLIST];
  const orden = [...SLOTS_CHECKLIST, ...ORDEN_GUIADO.filter((x) => !(SLOTS_CHECKLIST as readonly string[]).includes(x))] as string[];
  const lugar = (x: string) => (orden.includes(x) ? orden.indexOf(x) : orden.length);
  return base
    .sort((a, b) => lugar(a) - lugar(b))
    .map((slot) => ({ slot, etiqueta: etiquetaDe(slot), foto: fotos.find((f) => f.slot === slot) ?? null }));
}

/** El viaje que cuenta la ficha: el del préstamo de hoy o, si nadie lo trae, el último que terminó. */
export function viajeDeLaFicha(v: FilaVehiculo, historial: readonly AsignacionHistorial[]): { viaje: AsignacionHistorial | null; actual: boolean } {
  if (estaPrestado(v)) {
    const viaje = v.prestamoId
      ? historial.find((h) => h.origen === "solicitud" && h.id === v.prestamoId)
      : historial.find((h) => h.origen === "inventario" && !h.fotosDevolucion.length);
    return { viaje: viaje ?? null, actual: true };
  }
  const terminados = historial.filter((h) => h.fotosDevolucion.length || h.estatus === "Devuelto");
  const cuando = (h: AsignacionHistorial) => (h.fin ? new Date(h.fin).getTime() : 0);
  return { viaje: terminados.sort((a, b) => cuando(b) - cuando(a))[0] ?? null, actual: false };
}

/* ── Lo que uno pidió ────────────────────────────────────────────────── */

type Pedida = { estatusAprobacion: string; entregaEstatus: string; espera?: string | null };
type TonoSolicitud = "success" | "info" | "warning" | "danger" | "neutral";

/** En qué va una solicitud propia. `viva`: todavía falta algo; las demás se guardan abajo. */
export function estadoDeSolicitud(x: Pedida): { tono: TonoSolicitud; texto: string; viva: boolean } {
  const entrega = x.entregaEstatus.toLowerCase();
  if (x.estatusAprobacion === "Rechazado") return { tono: "danger", texto: "Rechazada", viva: false };
  if (x.estatusAprobacion === "Cancelado") return { tono: "neutral", texto: "Cancelada", viva: false };
  if (x.estatusAprobacion !== "Aprobado") return { tono: "warning", texto: x.espera ? `Espera a ${x.espera}` : "Por aprobar", viva: true };
  if (entrega === "devuelto") return { tono: "neutral", texto: "Devuelto", viva: false };
  if (entrega === "en uso") return { tono: "info", texto: "Lo traes", viva: true };
  return { tono: "success", texto: "Aprobada", viva: true };
}

/** La siguiente media hora en punto, para no empezar la salida en el pasado. */
export function salidaSugerida(ahora: Date = new Date()): string {
  const d = new Date(ahora);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return aCampoFecha(d);
}

/** Al elegir una actividad que toca otro día, la salida y el regreso caen ese día. Una de hoy o vencida no mueve nada. */
export function fechasDeActividad(fecha: string | null | undefined, ahora: Date = new Date()): { sale: string; regresa: string } | null {
  if (!fecha || Number.isNaN(Date.parse(fecha))) return null;
  const dia = DIA.format(new Date(fecha));
  if (dia <= DIA.format(ahora)) return null;
  return { sale: `${dia}T09:00`, regresa: `${dia}T18:00` };
}

/**
 * Salida y regreso de entrada: el día de la actividad si es otro; si no, la siguiente media hora y las seis de la tarde, o la entrega
 * de la actividad si es hoy más tarde (en la noche proponía regresar al día siguiente y apartaba la unidad de más).
 */
export function fechasSugeridas(fecha: string | null | undefined, ahora: Date = new Date()): { sale: string; regresa: string } {
  const otroDia = fechasDeActividad(fecha, ahora);
  if (otroDia) return otroDia;
  const entrega = entregaDeHoy(fecha, ahora);
  if (entrega) return { sale: salidaSugerida(ahora), regresa: entrega };
  return manana(ahora) ?? { sale: salidaSugerida(ahora), regresa: regresoSugerido(ahora) };
}

/** De noche o de madrugada nadie sale en media hora: se propone la mañana que sigue, de nueve a seis. */
function manana(ahora: Date): { sale: string; regresa: string } | null {
  if (ahora.getHours() >= 7 && ahora.getHours() < 20) return null;
  const dia = ahora.getDate() + (ahora.getHours() >= 20 ? 1 : 0);
  const a = (hora: number) => aCampoFecha(new Date(ahora.getFullYear(), ahora.getMonth(), dia, hora));
  return { sale: a(9), regresa: a(18) };
}

/** La entrega de hoy, a la media hora siguiente, si cae después de las seis y deja al menos media hora de uso. */
function entregaDeHoy(fecha: string | null | undefined, ahora: Date): string | null {
  const d = new Date(fecha ?? "");
  if (Number.isNaN(d.getTime()) || d.toDateString() !== ahora.toDateString() || d.getHours() < 18) return null;
  const media = 30 * 60_000;
  const fin = new Date(Math.ceil(d.getTime() / media) * media);
  return fin.getTime() >= ahora.getTime() + 2 * media ? aCampoFecha(fin) : null;
}

/** La flotilla como la ve quien asigna, en la misma forma en que la ve quien pide. */
export const comoPedible = (v: FilaVehiculo): VehiculoPedible => ({
  id: v.id,
  nombre: v.nombre,
  placas: v.placas,
  disponible: estaDisponible(v),
  enRevision: Boolean(v.revision),
  ocupadoHasta: v.estado === "PRESTADO" ? v.hasta : null,
  apartadoDesde: v.estado === "APARTADO" ? v.desde : null,
  apartadoHasta: v.estado === "APARTADO" ? v.hasta : null,
});

/** Ya es de otra persona en ese rato: se dice antes de mandarla, no después de que la rechacen. */
export function avisoDeApartado(v: Pick<VehiculoPedible, "nombre" | "apartadoDesde" | "apartadoHasta">, sale: string, regresa: string): string | null {
  if (!v.apartadoDesde || !sale) return null;
  const ms = (x: string) => new Date(x).getTime();
  if (ms(regresa || sale) <= ms(v.apartadoDesde) || (v.apartadoHasta && ms(sale) >= ms(v.apartadoHasta))) return null;
  return `${conPunto(`${v.nombre} está apartado ${periodoDe(v.apartadoDesde, v.apartadoHasta ?? null)}`)} Mueve las fechas o elige otro.`;
}
