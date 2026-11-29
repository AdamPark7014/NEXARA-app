/**
 * Edición simultánea (Nexara Piloto, ola 4, motor 3): qué hace la web cuando otra persona
 * guardó el mismo registro mientras tú lo editabas.
 *
 * Contrato con la API (fijo):
 *  - Al guardar la edición de una actividad, un proyecto o un vehículo, el cuerpo lleva el campo
 *    opcional `versionEsperada` = el `updatedAt` del registro que se cargó, el texto ISO tal cual llegó.
 *  - Si alguien más lo cambió, la API responde 409 con `codigo: 'EDICION_SIMULTANEA'` y
 *    `actual: { updatedAt, cambiadoPor: { id, nombre } | null }`.
 *  - Cualquier otro 409 (clientes repetidos, jornada sin abrir…) NO es esto y se trata como siempre.
 *
 * Aquí vive solo la lógica pura: leer el 409, armar el texto, la hora de México y el campo de versión.
 * Cada formulario pone su aviso con el componente `Alert` y sus dos acciones.
 */

export const CODIGO_EDICION_SIMULTANEA = "EDICION_SIMULTANEA";

export type ConflictoEdicion = {
  /** El `updatedAt` que tiene ahora el registro en el servidor. `null`: la API no lo dijo. */
  versionNueva: string | null;
  /** Quién guardó el cambio ajeno. `null`: nadie con nombre (cambio del sistema o dato ausente). */
  cambiadoPor: { id: number | null; nombre: string } | null;
};

/** Las palabras de las dos acciones y de la confirmación, iguales en los tres formularios. */
export const TEXTOS_CONFLICTO = {
  verLoNuevo: "Ver lo nuevo",
  guardarDeTodosModos: "Guardar de todos modos",
  confirmaVerLoNuevo: {
    title: "Ver lo nuevo",
    message: "Lo que escribiste en este formulario se pierde. ¿Ver lo nuevo?",
    confirmLabel: "Ver lo nuevo",
  },
} as const;

type Cuerpo = Record<string, unknown>;

function esObjeto(valor: unknown): valor is Cuerpo {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** Un objeto, o el objeto que va dentro de un texto JSON. Cualquier otra cosa: `null`. */
function comoObjeto(valor: unknown): Cuerpo | null {
  if (esObjeto(valor)) return valor;
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (!texto.startsWith("{")) return null;
  try {
    const leido: unknown = JSON.parse(texto);
    return esObjeto(leido) ? leido : null;
  } catch {
    return null;
  }
}

/** El código que trae un cuerpo de error: `codigo` es el del contrato; `code` y `errorCode` son los del filtro global. */
function codigoDe(cuerpo: Cuerpo): string | null {
  for (const clave of ["codigo", "code", "errorCode"]) {
    const valor = cuerpo[clave];
    if (typeof valor === "string") return valor;
  }
  return null;
}

function textoNoVacio(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor : null;
}

/**
 * ¿Este error es un 409 de edición simultánea? Si lo es, devuelve lo que dijo la API.
 *
 * Los clientes de la web tiran un `Error` y dejan el cuerpo en `cuerpo` o `body` (los que ya
 * lo guardan) o, los demás, como texto JSON en `message`. Se prueba cada sitio. Un estado que no
 * sea 409 jamás cuenta, aunque el cuerpo traiga el código.
 */
export function leerConflicto(error: unknown): ConflictoEdicion | null {
  if (!esObjeto(error)) return null;
  for (const candidato of [error.cuerpo, error.body, error.message, error]) {
    const cuerpo = comoObjeto(candidato);
    if (!cuerpo || codigoDe(cuerpo) !== CODIGO_EDICION_SIMULTANEA) continue;
    const estados = [error.status, error.statusCode, cuerpo.statusCode];
    if (estados.some((e) => typeof e === "number" && e !== 409)) return null;
    const actual = esObjeto(cuerpo.actual) ? cuerpo.actual : null;
    const quien = actual && esObjeto(actual.cambiadoPor) ? actual.cambiadoPor : null;
    const nombre = quien ? textoNoVacio(quien.nombre)?.trim() ?? null : null;
    const id = quien && quien.id != null && Number.isFinite(Number(quien.id)) ? Number(quien.id) : null;
    return {
      versionNueva: actual ? textoNoVacio(actual.updatedAt) : null,
      cambiadoPor: nombre ? { id, nombre } : null,
    };
  }
  return null;
}

/* ─────────────────────────────── Hora de México ─────────────────────────────── */

const ZONA_MX = "America/Mexico_City";

let formatoHora: Intl.DateTimeFormat | null = null;

/** La hora de pared en Ciudad de México, sin depender de la zona del navegador. */
function horaMexico(iso: string | null | undefined): { hora12: number; texto: string } | null {
  if (!iso) return null;
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  formatoHora ??= new Intl.DateTimeFormat("en-US", {
    timeZone: ZONA_MX,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  });
  let hora = Number.NaN;
  let minuto = Number.NaN;
  for (const parte of formatoHora.formatToParts(fecha)) {
    if (parte.type === "hour") hora = Number(parte.value) % 24;
    if (parte.type === "minute") minuto = Number(parte.value);
  }
  if (Number.isNaN(hora) || Number.isNaN(minuto)) return null;
  const hora12 = hora % 12 || 12;
  return { hora12, texto: `${hora12}:${String(minuto).padStart(2, "0")} ${hora < 12 ? "a. m." : "p. m."}` };
}

/** «3:05 p. m.» en hora de México. `null` si la fecha no vale. */
export function horaDeMexico(iso: string | null | undefined): string | null {
  return horaMexico(iso)?.texto ?? null;
}

/**
 * La frase del aviso: «Ana cambió este registro a las 3:05 p. m. mientras lo editabas.»
 * Sin nombre dice «Alguien más»; sin hora, la omite. A la una va «a la», no «a las».
 */
export function textoConflicto(conflicto: ConflictoEdicion): string {
  const quien = conflicto.cambiadoPor?.nombre.trim() || "Alguien más";
  const hora = horaMexico(conflicto.versionNueva);
  const cuando = hora ? ` ${hora.hora12 === 1 ? "a la" : "a las"} ${hora.texto}` : "";
  return `${quien} cambió este registro${cuando} mientras lo editabas.`;
}

/* ─────────────────────────────── La versión que se manda ─────────────────────────────── */

/** El `updatedAt` de un registro cargado, tal cual llegó. `null` si no lo trae: entonces no se manda versión. */
export function versionDe(registro: unknown): string | null {
  return esObjeto(registro) ? textoNoVacio(registro.updatedAt) : null;
}

/**
 * Qué versión viaja al guardar. `undefined` es lo normal: la que se cargó. «Guardar de todos modos»
 * manda la nueva (`string`) o, si la API no la dijo, ninguna (`null`).
 */
export function elegirVersion(cargada: string | null | undefined, forzada?: string | null): string | null {
  return forzada === undefined ? (cargada ?? null) : forzada;
}

/**
 * Los datos a guardar, más `versionEsperada` si hay versión. Sin versión, o sin nada que guardar
 * (un guardado vacío no pisa a nadie), devuelve el MISMO objeto: queda exactamente como antes de este motor.
 */
export function conVersion<T extends object>(datos: T, version: string | null | undefined): T | (T & { versionEsperada: string }) {
  return version && Object.keys(datos).length > 0 ? { ...datos, versionEsperada: version } : datos;
}
