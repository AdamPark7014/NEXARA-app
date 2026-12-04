/**
 * Historial de un registro (el «expediente»): quién cambió qué, con su antes y su después.
 *
 * API (`apps/api/src/common/expediente`), con la sesión de siempre:
 * - `GET  expediente/:tipo/:id?limite=100`   las entradas, de la más reciente a la más vieja
 * - `POST expediente/:tipo/:id/notas`        cuerpo `{ nota }` (1 a 500 caracteres); responde la entrada creada.
 *                                            Con la cabecera `Idempotency-Key` la API no guarda dos veces la misma
 *                                            nota de la misma persona: contesta la ya guardada (ver «Clave de envío»)
 *
 * `:tipo` es la clave del registro: `Activity`, `Cotizacion`, `OperationalProject`, `VehicleAsset`…
 * - `POST expediente/:tipo/:id/entradas/:entradaId/deshacer`  devuelve los datos de un cambio a como estaban
 *                                            (tras `piloto.historial_deshacer`; apagado responde 404 y la web
 *                                            esconde el botón). Ver `deshacerEntrada`.
 *
 * Los textos de las entradas (fechas, nombres, dinero) ya llegan listos para mostrar: aquí no se
 * vuelven a formatear. Lo único que se calcula en el cliente es el día y la hora de las entradas,
 * siempre en hora de México, para agruparlas.
 */
import { apiRequest } from "@/lib/api-base";
import { MENSAJE_SIN_CONEXION } from "@/lib/red-caida";

/* ─────────────────────────────── Tipos del contrato ─────────────────────────────── */

export type ClaseEntrada = "cambio" | "alta" | "comentario" | "sistema";
export type OrigenEntrada = "web" | "app" | "regla" | "ia" | "sistema";

/** Los registros que tienen historial. Acepta otra clave por si la API suma tipos. */
export type TipoExpediente =
  | "Activity"
  | "Cotizacion"
  | "OperationalProject"
  | "ServiceClient"
  | "VehicleAsset"
  | "Viatico"
  | "Expense"
  | "EmployeePayment"
  | "User"
  | (string & {});

export type CampoEntrada = {
  campo: string;
  /** «Entrega», «La lleva»: lo que ve la persona. */
  etiqueta: string;
  antes: string | null;
  despues: string | null;
};

export type EntradaHistorial = {
  id: number;
  /** ISO 8601 en UTC. */
  at: string;
  clase: ClaseEntrada;
  origen: OrigenEntrada;
  /** `null`: lo hizo el sistema («Nexara»). */
  autor: { id: number; nombre: string } | null;
  /** La frase sin el nombre: «cambió la entrega», «comentó», «la reasignó sola». */
  titulo: string;
  campos: CampoEntrada[];
  /** El texto del comentario o la explicación del sistema. */
  nota: string | null;
  /** La regla o función automática que lo hizo («R7»). */
  motor: string | null;
  /** En la entrada que deshace otra: el id de la que deshizo. */
  deshaceId?: number;
  /** En la entrada deshecha: el id de la entrada que la deshizo. */
  deshechaPorId?: number;
};

export type Historial = {
  tipo: string;
  registroId: number;
  /** Si quien consulta puede agregar una nota. */
  puedeComentar: boolean;
  entradas: EntradaHistorial[];
};

/** Cuántas entradas se piden. Si llegan tantas, puede haber más viejas que no se muestran. */
export const LIMITE_HISTORIAL = 100;
/** Largo máximo de una nota, igual que la API (`NOTA_MAX`). */
export const NOTA_MAX = 500;

/* ─────────────────────────────── Errores ─────────────────────────────── */

export type MotivoError =
  | "sin-sesion"
  | "sin-permiso"
  | "no-existe"
  | "sin-historial"
  | "muchas-notas"
  | "nota-invalida"
  | "servidor"
  | "red";

/** Un fallo de la API ya traducido a una frase que cualquiera entiende. */
export class ErrorExpediente extends Error {
  readonly motivo: MotivoError;
  /** Código HTTP, o `null` si no hubo respuesta. */
  readonly estado: number | null;

  constructor(motivo: MotivoError, mensaje: string, estado: number | null = null) {
    super(mensaje);
    this.name = "ErrorExpediente";
    this.motivo = motivo;
    this.estado = estado;
  }
}

const MENSAJE_SERVIDOR = "El servidor tuvo un problema. Vuelve a intentarlo en un momento.";

/** El mensaje legible que manda la API (`{ message }`), si lo hay. Nunca HTML ni rutas internas. */
function mensajeDelCuerpo(texto: string): string | null {
  try {
    const cuerpo = JSON.parse(texto) as { message?: unknown };
    const m = Array.isArray(cuerpo?.message)
      ? cuerpo.message.filter((x): x is string => typeof x === "string").join(" ")
      : cuerpo?.message;
    return typeof m === "string" && m.trim() ? m.trim() : null;
  } catch {
    return null;
  }
}

/** Código HTTP + qué se estaba haciendo → la frase y el motivo. */
export function errorDeRespuesta(estado: number, texto: string, accion: "leer" | "agregar"): ErrorExpediente {
  if (estado === 401) return new ErrorExpediente("sin-sesion", "Tu sesión venció. Vuelve a entrar.", estado);
  if (estado === 403) {
    return accion === "agregar"
      ? new ErrorExpediente("sin-permiso", "No tienes permiso para agregar notas aquí.", estado)
      : new ErrorExpediente("sin-permiso", "No tienes permiso para ver este historial.", estado);
  }
  // Sin permiso, no existe, es de otra empresa o se borró: la API no distingue, nosotros tampoco.
  if (estado === 404) {
    return new ErrorExpediente("no-existe", "No encontramos este registro o no tienes permiso para verlo.", estado);
  }
  if (estado === 400) {
    return accion === "agregar"
      ? new ErrorExpediente("nota-invalida", mensajeDelCuerpo(texto) ?? `La nota debe tener de 1 a ${NOTA_MAX} caracteres.`, estado)
      : new ErrorExpediente("sin-historial", "Este tipo de registro no tiene historial.", estado);
  }
  if (estado === 429) {
    return new ErrorExpediente("muchas-notas", "Agregaste muchas notas seguidas. Espera un minuto y vuelve a intentarlo.", estado);
  }
  return new ErrorExpediente("servidor", MENSAJE_SERVIDOR, estado);
}

function esAborto(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError";
}

/** Un fallo de `fetch` sin respuesta (sin red, servidor caído): frase de siempre. El aborto se deja pasar. */
function errorDeRed(e: unknown): never {
  if (e instanceof ErrorExpediente || esAborto(e)) throw e;
  throw new ErrorExpediente("red", MENSAJE_SIN_CONEXION);
}

/* ─────────────────────────────── Lectura segura de la respuesta ─────────────────────────────── */

const CLASES: readonly ClaseEntrada[] = ["cambio", "alta", "comentario", "sistema"];
const ORIGENES: readonly OrigenEntrada[] = ["web", "app", "regla", "ia", "sistema"];

function textoONulo(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return typeof v === "string" ? v : String(v);
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Una entrada de la API → una entrada segura para pintar. Si falta lo indispensable (id o fecha) se
 * descarta: una versión nueva de la API que sume campos o clases no rompe esta pantalla.
 */
export function normalizarEntrada(crudo: unknown): EntradaHistorial | null {
  if (!esObjeto(crudo)) return null;
  const id = Number(crudo.id);
  const at = typeof crudo.at === "string" ? crudo.at : "";
  if (!Number.isFinite(id) || Number.isNaN(new Date(at).getTime())) return null;

  const autorCrudo = esObjeto(crudo.autor) ? crudo.autor : null;
  const nombre = autorCrudo && typeof autorCrudo.nombre === "string" ? autorCrudo.nombre.trim() : "";
  const autor = autorCrudo && nombre ? { id: Number(autorCrudo.id), nombre } : null;

  const campos: CampoEntrada[] = [];
  if (Array.isArray(crudo.campos)) {
    for (const c of crudo.campos) {
      if (!esObjeto(c) || typeof c.etiqueta !== "string" || !c.etiqueta.trim()) continue;
      campos.push({
        campo: typeof c.campo === "string" ? c.campo : c.etiqueta,
        etiqueta: c.etiqueta.trim(),
        antes: textoONulo(c.antes),
        despues: textoONulo(c.despues),
      });
    }
  }

  const nota = textoONulo(crudo.nota);
  const motor = textoONulo(crudo.motor);
  const titulo = typeof crudo.titulo === "string" ? crudo.titulo.trim() : "";

  return {
    id,
    at,
    clase: CLASES.includes(crudo.clase as ClaseEntrada) ? (crudo.clase as ClaseEntrada) : "cambio",
    origen: ORIGENES.includes(crudo.origen as OrigenEntrada) ? (crudo.origen as OrigenEntrada) : "sistema",
    autor,
    titulo: titulo || "hizo un cambio",
    campos,
    nota: nota && nota.trim() ? nota : null,
    motor: motor && motor.trim() ? motor.trim() : null,
    ...(idDeEntrada(crudo.deshaceId) ? { deshaceId: Number(crudo.deshaceId) } : {}),
    ...(idDeEntrada(crudo.deshechaPorId) ? { deshechaPorId: Number(crudo.deshechaPorId) } : {}),
  };
}

function idDeEntrada(v: unknown): boolean {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isInteger(n) && n > 0;
}

/** El historial de la API → uno seguro para pintar. `null` si no tiene la forma del contrato. */
export function normalizarHistorial(crudo: unknown): Historial | null {
  if (!esObjeto(crudo) || !Array.isArray(crudo.entradas)) return null;
  const entradas: EntradaHistorial[] = [];
  for (const e of crudo.entradas) {
    const entrada = normalizarEntrada(e);
    if (entrada) entradas.push(entrada);
  }
  return {
    tipo: typeof crudo.tipo === "string" ? crudo.tipo : "",
    registroId: Number(crudo.registroId),
    puedeComentar: crudo.puedeComentar === true,
    entradas,
  };
}

/* ─────────────────────────────── Clave de envío de una nota ─────────────────────────────── */

/**
 * La cabecera con la que la API (`ExpedienteService.comentar`) reconoce un reenvío: la misma persona con la
 * misma clave para el mismo registro recibe la nota ya guardada (mismo cuerpo y 201), sin límite de tiempo.
 * Las apps de Android e iOS la mandan igual.
 */
export const CABECERA_CLAVE_NOTA = "Idempotency-Key";

/** Lo que la API acepta: de 8 a 120 caracteres seguros (letras, números y `. _ : ~ @ + = / -`). Otra cosa la ignora. */
const CLAVE_NOTA_SEGURA = /^[A-Za-z0-9._:~@+=/-]{8,120}$/;

/** ¿Esta clave la aceptaría la API? Así nunca sale una cabecera que el navegador rechace o que se ignore en silencio. */
export function esClaveDeNota(clave: unknown): clave is string {
  return typeof clave === "string" && CLAVE_NOTA_SEGURA.test(clave);
}

let clavesGeneradas = 0;

/**
 * Una clave nueva e irrepetible para un intento de nota: un UUID. `crypto.randomUUID` solo existe en
 * páginas seguras (https o localhost); al abrir la web por una IP con http no está, y entonces se arma
 * el UUID con `crypto.getRandomValues` y, sin ninguna de las dos, con la hora y un azar. Nunca lanza.
 */
export function nuevaClaveDeNota(): string {
  const c = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  try {
    if (c && typeof c.randomUUID === "function") {
      const id = c.randomUUID();
      if (esClaveDeNota(id)) return id;
    }
  } catch {
    /* sin randomUUID que sirva: sigue el respaldo */
  }
  try {
    if (c && typeof c.getRandomValues === "function") {
      const b = c.getRandomValues(new Uint8Array(16));
      b[6] = (b[6]! & 0x0f) | 0x40; // versión 4
      b[8] = (b[8]! & 0x3f) | 0x80; // variante RFC 4122
      const x = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
      const id = `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
      if (esClaveDeNota(id)) return id;
    }
  } catch {
    /* sin getRandomValues que sirva: sigue el último respaldo */
  }
  clavesGeneradas += 1;
  return `web-${Date.now().toString(36)}-${clavesGeneradas.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Un intento de nota: el texto que se quiere guardar, el registro y la clave que lo identifica ante la API. */
export type IntentoDeNota = { clave: string; registro: string; nota: string };

/**
 * La clave de este intento. Es la misma mientras sea el MISMO intento (el mismo texto, sin contar los espacios
 * de los lados, para el mismo registro): un reenvío tras un corte de red o un segundo toque reusa la clave y la
 * API no guarda dos veces. Si el texto cambia o es otro registro, es otra nota y lleva clave nueva. Quien llama
 * debe soltar el intento (`null`) en cuanto la API responda que la guardó: la nota siguiente, aunque diga lo
 * mismo, es otra y necesita su propia clave.
 */
export function intentoDeNota(previo: IntentoDeNota | null | undefined, registro: string, nota: string): IntentoDeNota {
  const limpia = nota.trim();
  if (previo && previo.registro === registro && previo.nota === limpia && esClaveDeNota(previo.clave)) return previo;
  return { clave: nuevaClaveDeNota(), registro, nota: limpia };
}

/* ─────────────────────────────── Cliente HTTP ─────────────────────────────── */

function conSesion(token: string | null | undefined, init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return { ...init, credentials: "include", headers };
}

function rutaDe(tipo: string, registroId: number): string {
  if (!tipo.trim() || !Number.isInteger(registroId) || registroId <= 0) {
    throw new ErrorExpediente("no-existe", "No encontramos este registro.");
  }
  return `expediente/${encodeURIComponent(tipo)}/${registroId}`;
}

async function cuerpoDe(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

/** Las entradas de un registro, de la más reciente a la más vieja. */
export async function obtenerHistorial(
  token: string | null | undefined,
  tipo: TipoExpediente,
  registroId: number,
  opciones: { limite?: number; signal?: AbortSignal } = {},
): Promise<Historial> {
  const limite = opciones.limite ?? LIMITE_HISTORIAL;
  const ruta = `${rutaDe(tipo, registroId)}?limite=${encodeURIComponent(String(limite))}`;
  let res: Response;
  try {
    res = await apiRequest(ruta, conSesion(token, { signal: opciones.signal }));
  } catch (e) {
    return errorDeRed(e);
  }
  const texto = await cuerpoDe(res);
  if (!res.ok) throw errorDeRespuesta(res.status, texto, "leer");
  let crudo: unknown = null;
  try {
    crudo = texto ? JSON.parse(texto) : null;
  } catch {
    /* no era JSON: cae abajo */
  }
  const historial = normalizarHistorial(crudo);
  if (!historial) throw new ErrorExpediente("servidor", MENSAJE_SERVIDOR, res.status);
  return historial;
}

/**
 * Agrega una nota al historial. Devuelve la entrada creada, o `null` si la API la guardó pero su
 * respuesta no se pudo leer: quien llama debe volver a pedir el historial, no reenviar la nota.
 *
 * `claveEnvio` es la `Idempotency-Key` del intento (ver «Clave de envío»): con la misma clave la API
 * contesta la nota que ya guardó en vez de guardar otra. Sin clave, o con una que la API no acepta,
 * la nota sale como siempre y solo la frena la regla de «misma nota en 30 segundos».
 */
export async function agregarNota(
  token: string | null | undefined,
  tipo: TipoExpediente,
  registroId: number,
  nota: string,
  claveEnvio?: string | null,
): Promise<EntradaHistorial | null> {
  const ruta = `${rutaDe(tipo, registroId)}/notas`;
  let res: Response;
  try {
    res = await apiRequest(
      ruta,
      conSesion(token, {
        method: "POST",
        body: JSON.stringify({ nota: nota.trim() }),
        headers: esClaveDeNota(claveEnvio) ? { [CABECERA_CLAVE_NOTA]: claveEnvio } : undefined,
      }),
    );
  } catch (e) {
    return errorDeRed(e);
  }
  const texto = await cuerpoDe(res);
  if (!res.ok) throw errorDeRespuesta(res.status, texto, "agregar");
  try {
    return normalizarEntrada(texto ? JSON.parse(texto) : null);
  } catch {
    return null;
  }
}

/* ─────────────────────────────── Deshacer un cambio ─────────────────────────────── */

/** Los registros en los que la API sabe devolver un cambio (`deshacer-historial-tipos.ts`). */
export const TIPOS_DESHACIBLES: readonly string[] = ["Activity", "OperationalProject", "VehicleAsset"];

/** Lo que contesta la API cuando el interruptor `piloto.historial_deshacer` está apagado (404). */
const MENSAJE_DESHACER_APAGADO = "todavía no está disponible";

/**
 * ¿Se ofrece «Deshacer» en esta entrada? Solo en cambios de datos hechos por una persona, en un tipo que la API
 * sabe devolver, y que nadie haya deshecho ya. Quién puede y si el valor sigue igual lo decide la API.
 */
export function puedeOfrecerDeshacer(tipo: string, e: EntradaHistorial): boolean {
  return (
    TIPOS_DESHACIBLES.includes(tipo) &&
    e.clase === "cambio" &&
    e.autor !== null &&
    (e.origen === "web" || e.origen === "app") &&
    e.campos.length > 0 &&
    e.deshechaPorId === undefined
  );
}

/** «Deshacer» no se pudo: el texto de la API tal cual y cómo pintarlo. `apagado`: esconder el botón. */
export class ErrorDeshacer extends Error {
  readonly estado: number | null;
  readonly codigo: string | null;
  readonly apagado: boolean;
  /** `info`: está en prueba; `aviso`: cambió después o venció el plazo; `error`: lo demás. */
  readonly tono: "info" | "aviso" | "error";

  constructor(mensaje: string, estado: number | null, codigo: string | null, apagado = false) {
    super(mensaje);
    this.name = "ErrorDeshacer";
    this.estado = estado;
    this.codigo = codigo;
    this.apagado = apagado;
    this.tono = codigo === "DESHACER_EN_OBSERVAR" ? "info" : estado === 409 || estado === 410 ? "aviso" : "error";
  }
}

export type ResultadoDeshacer = { yaDeshecha: boolean; deshechaPorId: number | null };

/** Código HTTP + cuerpo de la API → el error de «Deshacer» con su frase. */
export function errorDeDeshacer(estado: number, texto: string): ErrorDeshacer {
  let codigo: string | null = null;
  try {
    const cuerpo = JSON.parse(texto) as { code?: unknown };
    if (typeof cuerpo?.code === "string" && /^[A-Z_]{3,40}$/.test(cuerpo.code)) codigo = cuerpo.code;
  } catch {
    /* sin cuerpo JSON */
  }
  const mensaje = mensajeDelCuerpo(texto);
  if (estado === 401) return new ErrorDeshacer("Tu sesión venció. Vuelve a entrar.", estado, codigo);
  if (estado === 404 && mensaje?.includes(MENSAJE_DESHACER_APAGADO)) return new ErrorDeshacer(mensaje, estado, codigo, true);
  if (estado === 429) return new ErrorDeshacer("Hiciste muchos cambios seguidos. Espera un minuto y vuelve a intentarlo.", estado, codigo);
  if (estado >= 500) return new ErrorDeshacer(MENSAJE_SERVIDOR, estado, codigo);
  return new ErrorDeshacer(mensaje ?? "No se pudo deshacer este cambio.", estado, codigo);
}

/**
 * Devuelve los datos de una entrada del Historial a como estaban (`POST …/entradas/:id/deshacer`). La API revisa
 * todo y, si ya estaba deshecha, contesta lo mismo sin volver a escribir: un segundo toque no deshace dos veces.
 */
export async function deshacerEntrada(
  token: string | null | undefined,
  tipo: TipoExpediente,
  registroId: number,
  entradaId: number,
): Promise<ResultadoDeshacer> {
  if (!Number.isInteger(entradaId) || entradaId <= 0) throw new ErrorDeshacer("No encontramos esa entrada del historial.", null, null);
  const ruta = `${rutaDe(tipo, registroId)}/entradas/${entradaId}/deshacer`;
  let res: Response;
  try {
    res = await apiRequest(ruta, conSesion(token, { method: "POST", body: JSON.stringify({}) }));
  } catch (e) {
    if (esAborto(e)) throw e;
    throw new ErrorDeshacer(MENSAJE_SIN_CONEXION, null, null);
  }
  const texto = await cuerpoDe(res);
  if (!res.ok) throw errorDeDeshacer(res.status, texto);
  try {
    const cuerpo = JSON.parse(texto) as { yaDeshecha?: unknown; deshechaPorId?: unknown };
    return {
      yaDeshecha: cuerpo?.yaDeshecha === true,
      deshechaPorId: idDeEntrada(cuerpo?.deshechaPorId) ? Number(cuerpo.deshechaPorId) : null,
    };
  } catch {
    return { yaDeshecha: false, deshechaPorId: null };
  }
}

/* ─────────────────────────────── Día y hora de México ─────────────────────────────── */

const ZONA_MX = "America/Mexico_City";
const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

type PartesMx = { anio: number; mes: number; dia: number; hora: number; minuto: number };

let formatoMx: Intl.DateTimeFormat | null = null;

/** Fecha y hora de pared en Ciudad de México; no depende de la zona del navegador. */
function partesEnMexico(iso: string | Date): PartesMx | null {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return null;
  formatoMx ??= new Intl.DateTimeFormat("en-US", {
    timeZone: ZONA_MX,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  });
  const p: Record<string, number> = {};
  for (const parte of formatoMx.formatToParts(d)) {
    if (parte.type !== "literal") p[parte.type] = Number(parte.value);
  }
  return { anio: p.year, mes: p.month, dia: p.day, hora: (p.hour ?? 0) % 24, minuto: p.minute ?? 0 };
}

const dosDigitos = (n: number) => String(n).padStart(2, "0");

/** El día de México de un instante, como `2026-11-28`. Vacío si la fecha no vale. */
export function diaDeMexico(iso: string | Date): string {
  const p = partesEnMexico(iso);
  return p ? `${p.anio}-${dosDigitos(p.mes)}-${dosDigitos(p.dia)}` : "";
}

/** La hora de México como se dice: «4:12 p.m.», «10:07 a.m.». */
export function horaDeMexico(iso: string | Date): string {
  const p = partesEnMexico(iso);
  if (!p) return "";
  return `${p.hora % 12 || 12}:${dosDigitos(p.minuto)} ${p.hora < 12 ? "a.m." : "p.m."}`;
}

const mayuscula = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

/**
 * El rótulo del día de una entrada: «Hoy, sábado 28 de noviembre», «Ayer, viernes 27 de noviembre»
 * y, de ahí para atrás, «Jueves 26 de noviembre» (con el año si no es el de hoy).
 */
export function rotuloDeDia(iso: string | Date, ahora: Date = new Date()): string {
  const f = partesEnMexico(iso);
  const h = partesEnMexico(ahora);
  if (!f || !h) return "";
  const dias = Math.round((Date.UTC(h.anio, h.mes - 1, h.dia) - Date.UTC(f.anio, f.mes - 1, f.dia)) / 86_400_000);
  const semana = DIAS_SEMANA[new Date(Date.UTC(f.anio, f.mes - 1, f.dia)).getUTCDay()]!;
  const fecha = `${semana} ${f.dia} de ${MESES[f.mes - 1]}`;
  // Con el reloj del equipo un poco atrasado, algo de «hoy» llega con la fecha de mañana: sigue siendo hoy.
  if (dias === 0 || dias === -1) return `Hoy, ${fecha}`;
  if (dias === 1) return `Ayer, ${fecha}`;
  return `${mayuscula(fecha)}${f.anio !== h.anio ? ` de ${f.anio}` : ""}`;
}

/* ─────────────────────────────── Filtros y grupos ─────────────────────────────── */

export type FiltroHistorial = "todo" | "cambio" | "comentario" | "sistema";

/**
 * A qué filtro pertenece una entrada (cada una cae en uno solo):
 * - Comentarios: lo que escribió una persona.
 * - Sistema: lo que hizo Nexara sola (sin autor, una regla, la IA o un aviso).
 * - Cambios: el resto, incluida la creación.
 */
export function categoriaDeEntrada(e: Pick<EntradaHistorial, "clase" | "origen" | "autor">): Exclude<FiltroHistorial, "todo"> {
  if (e.clase === "comentario") return "comentario";
  if (e.clase === "sistema" || e.autor === null || e.origen === "regla" || e.origen === "ia" || e.origen === "sistema") {
    return "sistema";
  }
  return "cambio";
}

export function filtrarEntradas(entradas: readonly EntradaHistorial[], filtro: FiltroHistorial): EntradaHistorial[] {
  return filtro === "todo" ? [...entradas] : entradas.filter((e) => categoriaDeEntrada(e) === filtro);
}

export type GrupoDeDia = { clave: string; rotulo: string; entradas: EntradaHistorial[] };

/** Las entradas agrupadas por día de México, en el orden en que llegan (la más reciente primero). */
export function agruparPorDia(entradas: readonly EntradaHistorial[], ahora: Date = new Date()): GrupoDeDia[] {
  const grupos = new Map<string, GrupoDeDia>();
  for (const e of entradas) {
    const clave = diaDeMexico(e.at);
    let grupo = grupos.get(clave);
    if (!grupo) {
      grupo = { clave, rotulo: rotuloDeDia(e.at, ahora), entradas: [] };
      grupos.set(clave, grupo);
    }
    grupo.entradas.push(e);
  }
  return [...grupos.values()];
}
