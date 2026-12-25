import { getApiBase } from "./api-base";

/**
 * La clave con la que sale cada cambio DESDE EL PRIMER ENVÍO (gemelo de `ClavesDeEnvio.kt` y `ClavesDeEnvio.swift`).
 *
 * Si el servidor guardó y lo que se perdió fue la respuesta, la pantalla dice «no se pudo», la persona toca «Guardar» otra
 * vez y quedan dos gastos. Aquí el mismo envío repetido (misma ruta y mismo contenido) lleva la misma clave, y el servidor
 * contesta lo que ya había guardado; un doble clic, también. En cuanto hay respuesta la clave se olvida: el siguiente
 * envío, aunque diga lo mismo, es otro.
 */
export const PREFIJO_ENVIO = "envio-";
/** Pasado este rato, repetir lo mismo ya es otra decisión. */
export const VIDA_CLAVE_MS = 5 * 60_000;

const CUERPO_MAX = 1_000_000;
const ARCHIVOS_MAX = 15_000_000;
const CAMBIAN = new Set(["POST", "PUT", "PATCH", "DELETE"]);
/** Las mismas de las apps: ni la sesión ni lo que sale solo cada rato. */
const SIN_CLAVE = ["/auth/", "/login", "/devices/", "/gps/", "/trayectos/punto", "/read", "/vista-previa", "/llamadas"];
const ARCHIVO_SIN_CLAVE = ["/voz/", "leer-foto", "/grabaciones-reuniones/"];

export function llevaClave(metodo: string, ruta: string, conArchivos: boolean): boolean {
  return CAMBIAN.has(metodo.toUpperCase()) && !SIN_CLAVE.some((r) => ruta.includes(r)) && !(conArchivos && ARCHIVO_SIN_CLAVE.some((r) => ruta.includes(r)));
}

export class ClavesDeEnvio {
  private guardadas = new Map<string, { clave: string; vence: number }>();

  constructor(
    private readonly ahora: () => number = Date.now,
    private readonly nueva: () => string = () => PREFIJO_ENVIO + uuid(),
  ) {}

  para(huella: string): string {
    const t = this.ahora();
    for (const [h, g] of this.guardadas) if (g.vence <= t) this.guardadas.delete(h);
    const clave = this.guardadas.get(huella)?.clave ?? this.nueva();
    this.guardadas.set(huella, { clave, vence: t + VIDA_CLAVE_MS });
    return clave;
  }

  /** Llegó respuesta: si el servidor ya decidió, la clave se olvida. Un 5xx, 408, 425 o 429 deja la duda y se conserva. */
  contesto(huella: string, estado: number): void {
    if (estado >= 500 || estado === 408 || estado === 425 || estado === 429) return;
    this.guardadas.delete(huella);
  }
}

function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(datos: BufferSource): Promise<string> {
  const suma = await crypto.subtle.digest("SHA-256", datos);
  return Array.from(new Uint8Array(suma), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Lo que hace igual a dos envíos: método, dirección y contenido (de un formulario, cada parte con sus archivos). `null` = sin clave. */
export async function huellaDeEnvio(metodo: string, url: string, cuerpo: BodyInit | null | undefined): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  const partes: string[] = [`${metodo.toUpperCase()} ${url}`];
  if (typeof cuerpo === "string" || cuerpo instanceof URLSearchParams) {
    const texto = String(cuerpo);
    if (texto.length > CUERPO_MAX) return null;
    partes.push(texto);
  } else if (typeof FormData !== "undefined" && cuerpo instanceof FormData) {
    const campos = [...cuerpo.entries()];
    const peso = campos.reduce((n, [, v]) => n + (typeof v === "string" ? v.length : v.size), 0);
    if (peso > ARCHIVOS_MAX) return null;
    for (const [nombre, v] of campos) {
      partes.push(typeof v === "string" ? JSON.stringify([nombre, v]) : JSON.stringify([nombre, v.name, v.type, await sha256(new Uint8Array(await v.arrayBuffer()))]));
    }
  } else if (cuerpo != null) {
    return null;
  }
  return sha256(new TextEncoder().encode(partes.join("\n")));
}

/** La ruta de nuestra API, o `null` si la llamada es a otro servicio. */
function rutaDeLaApi(url: URL): string | null {
  const base = getApiBase();
  const propia = url.origin === window.location.origin ? url.pathname.startsWith("/api/") : Boolean(base) && url.href.startsWith(base);
  return propia ? url.pathname : null;
}

const MARCA = "__nxClavesDeEnvio";

/** Envuelve `window.fetch` una sola vez y le pone su clave a cada cambio que va a nuestra API. Si algo falla aquí, el envío sale como siempre. */
export function ponerClavesDeEnvio(claves = new ClavesDeEnvio()): () => void {
  if (typeof window === "undefined" || typeof window.fetch !== "function") return () => undefined;
  const ventana = window as typeof window & { [MARCA]?: boolean };
  if (ventana[MARCA]) return () => undefined;
  const original = window.fetch;
  const conClave = async function (this: unknown, ...args: Parameters<typeof fetch>): Promise<Response> {
    const enviar = (...a: Parameters<typeof fetch>) => original.apply(this === undefined ? window : (this as typeof window), a);
    const [entrada, init] = args;
    const metodo = init?.method ?? "GET";
    if (!CAMBIAN.has(metodo.toUpperCase()) || (typeof entrada !== "string" && !(entrada instanceof URL))) return enviar(...args);

    let huella: string | null = null;
    const cabeceras = new Headers(init?.headers);
    try {
      const url = new URL(String(entrada), window.location.href);
      const ruta = rutaDeLaApi(url);
      const conArchivos = typeof FormData !== "undefined" && init?.body instanceof FormData;
      if (ruta && !cabeceras.has("Idempotency-Key") && llevaClave(metodo, ruta, conArchivos)) {
        huella = await huellaDeEnvio(metodo, url.href, init?.body);
        if (huella) cabeceras.set("Idempotency-Key", claves.para(huella));
      }
    } catch {
      huella = null;
    }
    if (!huella) return enviar(...args);
    // Si truena la red, la clave se queda: el siguiente toque la vuelve a usar.
    const res = await enviar(entrada, { ...init, headers: cabeceras });
    claves.contesto(huella, res.status);
    return res;
  } as typeof fetch;
  window.fetch = conClave;
  ventana[MARCA] = true;
  return () => {
    if (window.fetch === conClave) window.fetch = original;
    ventana[MARCA] = false;
  };
}
