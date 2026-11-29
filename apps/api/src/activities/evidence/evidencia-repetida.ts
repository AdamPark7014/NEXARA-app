/**
 * ¿Este envío de evidencia es el MISMO que ya se guardó?
 *
 * Por qué existe: la cola sin conexión de las apps y el doble toque reenvían algo que sí llegó. Hoy el segundo envío
 * rechaza («ya está guardada», «paso incorrecto», «en revisión») aunque la persona ya hizo bien su trabajo, y deja un
 * archivo huérfano en disco porque cada reenvío en base64 se escribe con un nombre nuevo. Aquí se decide si es el mismo
 * contenido, comparando la huella SHA-256 de los bytes (no la URL, que siempre es distinta).
 *
 * Solo decide «es el mismo». Quien responde éxito es el servicio, y solo si la regla `idempotencia_evidencia` está
 * activa y la evidencia no está aprobada ni devuelta a corregir (ver `respuestaSiYaGuardada`).
 *
 * Funciones puras salvo la lectura de archivos, que se inyecta (`LectorDeArchivos`) para las pruebas.
 */
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { getUploadSubdir } from '../../common/upload-paths';

/** Lo más grande que se lee para comparar: el máximo de un PDF (20 MB) con margen. Más que eso no se compara. */
export const MAX_BYTES_COMPARABLES = 25 * 1024 * 1024;

export type PasoRepetido = 'entrada' | 'fotos' | 'borrador' | 'hoja_pdf' | 'formulario' | 'salida';

/** El estado en que queda la evidencia cuando ese paso es el que toca. El borrador vive en el paso de fotos. */
export const PASO_STATUS = {
  entrada: 'ENTRY_PHOTO',
  fotos: 'EVIDENCE_PHOTOS',
  borrador: 'EVIDENCE_PHOTOS',
  hoja_pdf: 'SERVICE_SHEET_PDF',
  formulario: 'SERVICE_SHEET_DATA',
  salida: 'EXIT_PHOTO',
} as const satisfies Record<PasoRepetido, string>;

/** Orden de los estados de una evidencia. Los tipos de actividad que no tienen hoja PDF se saltan ese estado. */
const ORDEN_STATUS = ['ENTRY_PHOTO', 'EVIDENCE_PHOTOS', 'SERVICE_SHEET_PDF', 'SERVICE_SHEET_DATA', 'EXIT_PHOTO', 'COMPLETED'];

/**
 * ¿La evidencia ya va más adelante de ese paso? Solo así un reenvío puede ser «lo que ya se guardó»: si la persona
 * regresó al paso (volver-paso) o todavía no llega, su envío es el de siempre y se guarda o se rechaza como hoy.
 */
export function pasoYaPasado(paso: PasoRepetido, status: string | null | undefined): boolean {
  const actual = ORDEN_STATUS.indexOf(String(status ?? ''));
  return actual > ORDEN_STATUS.indexOf(PASO_STATUS[paso]);
}

export function huellaDeBytes(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Solo lo que el servidor mismo escribió en `uploads/activities`: `/activities/x`, `/uploads/activities/x`, con o sin `/api`. */
const RUTA_PROPIA = /^(?:\/api)?(?:\/uploads)?\/activities\/([A-Za-z0-9._-]{1,120})$/;

/**
 * La ruta en disco de un archivo guardado por el servidor, o `null` si la URL no es de esa forma. Nunca resuelve rutas
 * con `..`, con carpetas ni con direcciones de otro sitio: una URL de cualquier otra forma no se lee.
 */
export function rutaDeFotoGuardada(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const m = RUTA_PROPIA.exec(url);
  if (!m) return null;
  const nombre = m[1];
  // `.`, `..` y archivos ocultos no son nombres que el servidor genere.
  if (nombre.startsWith('.')) return null;
  try {
    const carpeta = path.resolve(getUploadSubdir(__dirname, 'activities'));
    const ruta = path.resolve(carpeta, nombre);
    return path.dirname(ruta) === carpeta ? ruta : null;
  } catch {
    return null;
  }
}

/** Cómo se lee un archivo guardado. `tamano` es opcional: sirve para descartar sin leer cuando los tamaños difieren. */
export type LectorDeArchivos = {
  leer: (url: string) => Promise<Buffer | null>;
  tamano?: (url: string) => Promise<number | null>;
};

/** El contenido de un archivo guardado, o `null` si no es una ruta propia, no existe, es muy grande o no se puede leer. */
export async function leerFotoGuardada(url: unknown): Promise<Buffer | null> {
  const ruta = rutaDeFotoGuardada(url);
  if (!ruta) return null;
  try {
    const { size } = await fs.promises.stat(ruta);
    if (size > MAX_BYTES_COMPARABLES) return null;
    return await fs.promises.readFile(ruta);
  } catch {
    return null;
  }
}

export async function tamanoDeFotoGuardada(url: unknown): Promise<number | null> {
  const ruta = rutaDeFotoGuardada(url);
  if (!ruta) return null;
  try {
    return (await fs.promises.stat(ruta)).size;
  } catch {
    return null;
  }
}

export const LECTOR_DE_DISCO: LectorDeArchivos = { leer: leerFotoGuardada, tamano: tamanoDeFotoGuardada };

/**
 * Compara archivos por huella. Guarda en memoria lo ya leído durante su vida, así que conviene crear uno por consulta:
 * comparar una foto nueva con ocho guardadas la lee una sola vez, y los archivos de distinto tamaño ni se abren.
 */
export function crearComparador(lector: LectorDeArchivos = LECTOR_DE_DISCO) {
  const huellas = new Map<string, Promise<string | null>>();
  const tamanos = new Map<string, Promise<number | null>>();

  const huella = (url: string) => {
    let p = huellas.get(url);
    if (!p) {
      p = lector
        .leer(url)
        .then((bytes) => (bytes ? huellaDeBytes(bytes) : null))
        .catch(() => null);
      huellas.set(url, p);
    }
    return p;
  };
  const tamano = (url: string) => {
    if (!lector.tamano) return Promise.resolve(null);
    let p = tamanos.get(url);
    if (!p) {
      p = lector.tamano(url).catch(() => null);
      tamanos.set(url, p);
    }
    return p;
  };

  return {
    /** Falso si falta alguno, o si alguno no se puede leer. Verdadero si es la misma URL (sin leer nada) o los mismos bytes. */
    async mismo(a: unknown, b: unknown): Promise<boolean> {
      if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
      if (a === b) return true;
      const [ta, tb] = await Promise.all([tamano(a), tamano(b)]);
      if (ta != null && tb != null && ta !== tb) return false;
      const [ha, hb] = await Promise.all([huella(a), huella(b)]);
      return ha != null && ha === hb;
    },
  };
}

export async function mismoArchivo(a: unknown, b: unknown, lector: LectorDeArchivos = LECTOR_DE_DISCO): Promise<boolean> {
  return crearComparador(lector).mismo(a, b);
}

const MAX_PROFUNDIDAD_DATOS = 40;

/** El mismo JSON con las llaves ordenadas, para que `{a,b}` y `{b,a}` den el mismo texto. `undefined` se omite como lo hace JSON. */
function canonico(valor: unknown, profundidad: number): unknown {
  if (profundidad > MAX_PROFUNDIDAD_DATOS) throw new Error('demasiado profundo');
  if (valor == null || typeof valor !== 'object') return valor;
  const conJson = valor as { toJSON?: () => unknown };
  if (typeof conJson.toJSON === 'function') return canonico(conJson.toJSON(), profundidad + 1);
  if (Array.isArray(valor)) return valor.map((v) => (v === undefined ? null : canonico(v, profundidad + 1)));
  const salida: Record<string, unknown> = {};
  for (const llave of Object.keys(valor as object).sort()) {
    const v = (valor as Record<string, unknown>)[llave];
    if (v !== undefined) salida[llave] = canonico(v, profundidad + 1);
  }
  return salida;
}

/** ¿El mismo formulario? Mismos datos sin importar el orden de las llaves. Sin datos en alguno de los dos, no. */
export function mismosDatos(a: unknown, b: unknown): boolean {
  if (a == null || b == null) return false;
  try {
    return JSON.stringify(canonico(a, 0)) === JSON.stringify(canonico(b, 0));
  } catch {
    return false;
  }
}

/** Lo que se necesita de la fila guardada (`ActivityEvidence`). */
export type FilaDeEvidencia = {
  status?: string | null;
  entryPhotoUrl?: string | null;
  exitPhotoUrl?: string | null;
  evidencePhotos?: readonly string[] | null;
  evidencePhotosUploadedAt?: Date | string | null;
  serviceSheetPdfUrl?: string | null;
  serviceSheetUploadedAt?: Date | string | null;
  serviceSheetData?: unknown;
  serviceSheetCompletedAt?: Date | string | null;
};

/** Lo que trae el envío nuevo. Las fotos ya son rutas: el controlador escribió el archivo antes de llamar al servicio. */
export type EnvioNuevo = {
  photoUrl?: string | null;
  photoUrls?: readonly string[] | null;
  pdfUrl?: string | null;
  data?: unknown;
};

const fotosGuardadas = (fila: FilaDeEvidencia): string[] =>
  (fila.evidencePhotos ?? []).filter((u): u is string => typeof u === 'string' && u !== '');

/**
 * ¿Ese paso ya tenía lo suyo guardado y la persona ya pasó de él? Es la condición para que valga la pena comparar el
 * contenido: un primer envío normal no es candidato, y con eso tampoco se lee ningún archivo.
 * El borrador es la excepción: se acepta en el paso de fotos y en los siguientes (su duplicado se evita donde está).
 */
export function candidataARepeticion(paso: PasoRepetido, fila: FilaDeEvidencia): boolean {
  switch (paso) {
    case 'entrada':
      return Boolean(fila.entryPhotoUrl) && pasoYaPasado('entrada', fila.status);
    case 'salida':
      return Boolean(fila.exitPhotoUrl) && pasoYaPasado('salida', fila.status);
    case 'fotos':
      return Boolean(fila.evidencePhotosUploadedAt) && pasoYaPasado('fotos', fila.status);
    case 'borrador': {
      const i = ORDEN_STATUS.indexOf(String(fila.status ?? ''));
      return fotosGuardadas(fila).length > 0 && i >= ORDEN_STATUS.indexOf(PASO_STATUS.borrador);
    }
    case 'hoja_pdf':
      return Boolean(fila.serviceSheetUploadedAt && fila.serviceSheetPdfUrl) && pasoYaPasado('hoja_pdf', fila.status);
    case 'formulario':
      return Boolean(fila.serviceSheetCompletedAt) && pasoYaPasado('formulario', fila.status);
    default:
      return false;
  }
}

/**
 * ¿El envío nuevo es lo mismo que ya está guardado en ese paso? Verdadero solo si la persona ya pasó de ese paso,
 * tiene algo guardado en él y el contenido nuevo es idéntico (misma huella de los bytes; mismos datos en el formulario).
 *
 * - fotos: cada foto nueva coincide con alguna guardada. Puede traer solo una parte de ellas (pantalla atrasada), igual
 *   que lo trata `fotosAlCerrarPaso`; una sola foto distinta lo vuelve un envío nuevo.
 * - borrador: la foto coincide con alguna de las guardadas (evita el duplicado por doble toque en el paso actual).
 */
export async function esRepeticion(
  paso: PasoRepetido,
  fila: FilaDeEvidencia,
  nuevo: EnvioNuevo,
  lector: LectorDeArchivos = LECTOR_DE_DISCO,
): Promise<boolean> {
  if (!candidataARepeticion(paso, fila)) return false;
  const comparador = crearComparador(lector);
  switch (paso) {
    case 'entrada':
      return comparador.mismo(fila.entryPhotoUrl, nuevo.photoUrl);
    case 'salida':
      return comparador.mismo(fila.exitPhotoUrl, nuevo.photoUrl);
    case 'hoja_pdf':
      return comparador.mismo(fila.serviceSheetPdfUrl, nuevo.pdfUrl);
    case 'formulario':
      return mismosDatos(fila.serviceSheetData, nuevo.data);
    case 'fotos': {
      if (!Array.isArray(nuevo.photoUrls)) return false;
      const guardadas = fotosGuardadas(fila);
      for (const url of nuevo.photoUrls) {
        if (!(await coincideConAlguna(comparador, url, guardadas))) return false;
      }
      return true;
    }
    case 'borrador':
      return coincideConAlguna(comparador, nuevo.photoUrl, fotosGuardadas(fila));
    default:
      return false;
  }
}

async function coincideConAlguna(
  comparador: ReturnType<typeof crearComparador>,
  url: unknown,
  guardadas: readonly string[],
): Promise<boolean> {
  for (const guardada of guardadas) {
    if (await comparador.mismo(guardada, url)) return true;
  }
  return false;
}

/** ¿La fila guardada usa ese archivo (foto de entrada o salida, PDF o alguna foto de evidencia)? */
export function archivoEnFila(fila: FilaDeEvidencia | null | undefined, url: string): boolean {
  if (!fila || !url) return false;
  return (
    fila.entryPhotoUrl === url ||
    fila.exitPhotoUrl === url ||
    fila.serviceSheetPdfUrl === url ||
    fotosGuardadas(fila).includes(url)
  );
}
