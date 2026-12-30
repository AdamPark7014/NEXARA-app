import { withTenantBypassAsync } from '../../common/tenant/tenant-context.js';

/**
 * «Lo que dijo y lo que interpretó» (Adam, 29-12-2026): cada vez que la IA lee algo de una persona queda un renglón en
 * `ia_interpretaciones` con las dos cosas juntas y, cuando la persona termina, con lo que de verdad dejó. De ahí se saca
 * en qué falla cada función y con qué casos reales mejorarla.
 *
 * - `ClaudeService.json` escribe el renglón solo: una función nueva de IA queda registrada sin hacer nada. Lo que cada
 *   función agrega en `registro` es qué parte del mensaje es lo dicho (sin catálogos ni instrucciones nuestras).
 * - Lo que ya vive en otra tabla no se copia: se apunta (`dichoEn`, `entidad`, `entidadId`). Una junta de una hora ya
 *   está en `meeting_recording_parts`.
 * - Registrar nunca estorba: no se espera, no lanza y si la base falla la respuesta sale igual.
 *
 * Puro salvo `guardarRegistro` y `completarRegistro`.
 */

export const CLAVE_REGISTRO_IA = 'ia.registro.modo';

/** Días que se conserva el texto; después queda el renglón sin contenido (la cuenta de aciertos y fallas). */
export const DIAS_CONTENIDO = 365;
/** Lo que dijo un cliente se conserva menos. */
export const DIAS_CONTENIDO_CLIENTE = 180;

export const VEREDICTOS = ['SIN_REVISAR', 'ACEPTADA', 'CORREGIDA', 'DESCARTADA', 'CONTINUADA', 'FALLO', 'BIEN', 'MAL'] as const;
/**
 * ACEPTADA: se usó sin cambios (no prueba que esté bien: pudo no leerse). CORREGIDA: la persona cambió algo. DESCARTADA:
 * no se usó. CONTINUADA: la persona siguió contestando y el renglón que vale es el siguiente. FALLO: la IA no dio
 * respuesta útil. BIEN y MAL: se calificó a mano al analizar, y manda sobre lo demás.
 */
export type Veredicto = (typeof VEREDICTOS)[number];

export type OrigenDicho = 'voz' | 'texto' | 'archivo' | 'sistema';

/** Lo que una función de IA dice de su propia llamada. Todo es opcional. */
export type DatosRegistro = {
  /** Lo que la persona dijo o escribió, tal cual. Sin esto se guarda el mensaje completo que recibió la IA. */
  dicho?: string | null;
  origen?: OrigenDicho;
  /** La tabla donde lo dicho ya vive completo: entonces no se copia. */
  dichoEn?: string;
  entidad?: string;
  entidadId?: number | null;
  /** Quién lo dijo. Sin esto, quien hizo la petición. */
  userId?: number | null;
  /** Viene de una conversación privada: queda el renglón para contar, sin contenido. */
  privado?: boolean;
  /** Datos sueltos que ayudan a entender el caso (de dónde salió el texto, cuántas palabras…). */
  entrada?: Record<string, unknown>;
};

type Politica = {
  /** Por qué no se guarda el contenido. El renglón queda (para contar), sin lo dicho ni lo interpretado. */
  reservado?: string;
  dichoEn?: string;
  /** Lo dijo un cliente o un visitante: se conserva menos tiempo. */
  cliente?: boolean;
};

/** Las funciones con trato especial; las demás guardan todo por `DIAS_CONTENIDO`. */
export const POLITICAS: Readonly<Record<string, Politica>> = {
  // La lista que pega la persona trae correos y contraseñas de equipos.
  'servicio-boveda-alta': { reservado: 'trae contraseñas' },
  // «Esto solo lo ve quien pregunta» (modelo AsistenteMensaje): copiarlo lo sacaría de ahí.
  'chat-asistente': { reservado: 'conversación privada', dichoEn: 'asistente_mensajes' },
  'chat-asistente-privado': { reservado: 'conversación privada', dichoEn: 'asistente_mensajes' },
  // Un motivo de falta puede ser de salud, propia o de la familia.
  'justificacion-aviso': { reservado: 'puede traer datos de salud', dichoEn: 'motivos_aviso' },
  // Se dicta en cualquier pantalla: la versión de una falta, una reunión, un chat. Lo que sí se le manda a la IA queda
  // en el renglón de esa función (asignar, cotizar…).
  dictado: { reservado: 'puede ser de cualquier pantalla' },
  'nexi-informe': { reservado: 'conversación privada' },
  'chat-pasar-carril': { reservado: 'mensaje del chat', dichoEn: 'chat_messages' },
  'asistente-publico': { cliente: true },
  'llamadas-recepcion': { cliente: true },
  'servicio-ticket': { cliente: true },
};

export const politicaDe = (proceso: string): Politica => POLITICAS[proceso] ?? {};
export const PROCESOS_DE_CLIENTE = Object.keys(POLITICAS).filter((p) => POLITICAS[p]!.cliente);

/** Lo dicho cabe entero (una junta pegada va por referencia); el tope solo frena un archivo gigante. */
const MAX_DICHO = 200_000;
/** El mensaje completo, cuando la función no dijo qué parte es lo dicho. */
const MAX_MENSAJE = 20_000;

/** Postgres no acepta el carácter nulo en texto ni en JSON. */
const sinNulos = (s: string) => s.replace(/\u0000/g, '');

const PALABRA_SECRETA = 'contrase[ñn]as?|password|passwd|pass|pwd|nip|pin|clave';
/** «…es admin 1 2 3 4 5»: el valor y los números sueltos que le siguen. */
const VALOR = String.raw`\S+(?:\s+\d+\b)*`;
const CON_VERBO = new RegExp(String.raw`\b(${PALABRA_SECRETA})\b([^.\n:=]{0,40}?)(\s+es\s+|\s*[:=]\s*)${VALOR}`, 'giu');
/** «la contraseña del NVR Nx2026», «usuario admin clave 12345»: sin verbo, pero con números. */
const CON_NUMEROS = new RegExp(String.raw`\b(${PALABRA_SECRETA})\b([\s,]+(?:[^\s\d.]+\s+){0,3}?)(?=\S*\d)${VALOR}`, 'giu');
/** «contraseña Hikvision»: una palabra con mayúscula pegada. */
const CON_NOMBRE = /\b([Cc]ontrase[ñn]a|[Pp]assword)(\s+)\p{Lu}\S*/gu;
const LLAVE_SECRETA = /contrase[ñn]a|password|passwd|^(pass|pwd|nip|pin)$/iu;

/** Una contraseña dictada no se guarda aunque lo demás vaya tal cual. Ante la duda se tapa de más. */
export function ocultarSecretos(texto: string): string {
  return texto.replace(CON_VERBO, '$1$2$3[oculto]').replace(CON_NUMEROS, '$1$2[oculto]').replace(CON_NOMBRE, '$1$2[oculto]');
}

/** Copia lista para una columna Json: sin nulos, sin `undefined` y sin contraseñas. `undefined` si no hay nada. */
export function paraJson(valor: unknown): unknown {
  if (valor === undefined || valor === null) return undefined;
  try {
    return JSON.parse(
      JSON.stringify(valor, (llave, v) => {
        if ((typeof v === 'string' || typeof v === 'number') && v !== '' && LLAVE_SECRETA.test(llave)) return '[oculto]';
        return typeof v === 'string' ? ocultarSecretos(sinNulos(v)) : v;
      }),
    );
  } catch {
    return undefined;
  }
}

export type FilaRegistro = {
  companyId: number;
  userId: number | null;
  proceso: string;
  origen: OrigenDicho;
  dicho: string | null;
  dichoEn: string | null;
  entidad: string | null;
  entidadId: number | null;
  entrada?: unknown;
  interpretado?: unknown;
  veredicto: Veredicto;
  modelo: string | null;
  usd: number;
  ms: number | null;
  error: string | null;
  deCliente: boolean;
};

export type Suceso = {
  proceso: string;
  companyId: number;
  usuario: string;
  imagenes?: ReadonlyArray<unknown>;
  pdfs?: ReadonlyArray<unknown>;
  registro?: DatosRegistro;
  interpretado?: unknown;
  modelo?: string | null;
  usd?: number | null;
  ms?: number | null;
  error?: unknown;
  userId?: number | null;
};

const idValido = (v: unknown): number | null => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** El renglón que se va a guardar. `null` si no se sabe de qué empresa es. */
export function filaDeRegistro(s: Suceso): FilaRegistro | null {
  const companyId = idValido(s.companyId);
  if (!companyId) return null;
  const r = s.registro ?? {};
  const politica: Politica = r.privado ? { ...politicaDe(s.proceso), reservado: 'conversación privada' } : politicaDe(s.proceso);
  const fotos = s.imagenes?.length ?? 0;
  const pdfs = s.pdfs?.length ?? 0;
  const dichoEn = politica.dichoEn ?? r.dichoEn ?? null;
  const propio = typeof r.dicho === 'string' ? r.dicho.slice(0, MAX_DICHO) : null;
  // Con `dichoEn` lo dicho ya vive completo en su tabla: no se duplica.
  const dicho = politica.reservado || dichoEn ? null : (propio ?? String(s.usuario ?? '').slice(0, MAX_MENSAJE));
  const entrada = {
    ...(politica.reservado ? {} : (r.entrada ?? {})),
    ...(fotos ? { fotos } : {}),
    ...(pdfs ? { pdfs } : {}),
    ...(politica.reservado ? { reservado: politica.reservado } : {}),
    // Para no confundir «esto dijo la persona» con «este fue el mensaje armado por el sistema».
    ...(dicho !== null && propio === null ? { mensajeCompleto: true } : {}),
  };
  return {
    companyId,
    userId: idValido(r.userId ?? s.userId),
    proceso: String(s.proceso || 'sin-proceso').slice(0, 60),
    origen: r.origen ?? (fotos || pdfs ? 'archivo' : propio !== null ? 'texto' : 'sistema'),
    dicho: dicho === null ? null : ocultarSecretos(sinNulos(dicho)),
    dichoEn,
    entidad: r.entidad?.slice(0, 40) ?? null,
    entidadId: idValido(r.entidadId),
    entrada: Object.keys(entrada).length ? paraJson(entrada) : undefined,
    interpretado: politica.reservado ? undefined : paraJson(s.interpretado),
    veredicto: s.error ? 'FALLO' : 'SIN_REVISAR',
    modelo: s.modelo?.slice(0, 60) ?? null,
    usd: s.usd ?? 0,
    ms: s.ms ?? null,
    error: s.error ? sinNulos(s.error instanceof Error ? s.error.message : String(s.error)).slice(0, 300) : null,
    deCliente: Boolean(politica.cliente),
  };
}

/** Lo mínimo de Prisma que se usa aquí: las pruebas y los evals pueden no traer la tabla. */
export type BaseRegistro = { iaInterpretacion?: { create(a: any): Promise<{ id: number }>; updateMany(a: any): Promise<unknown> } };

/** Guarda el renglón y devuelve su id; `null` si no se pudo. Nunca lanza. */
export async function guardarRegistro(prisma: unknown, fila: FilaRegistro | null): Promise<number | null> {
  const tabla = (prisma as BaseRegistro | undefined)?.iaInterpretacion;
  if (!tabla || !fila) return null;
  try {
    // La empresa va escrita en la fila. Sin el filtro de la petición: el sitio público y la cola no traen empresa.
    const { id } = await withTenantBypassAsync(async () => await tabla.create({ data: fila, select: { id: true } }));
    return id;
  } catch {
    return null;
  }
}

/**
 * Agrega lo que se supo después de la llamada: lo que se le enseñó a la persona (`resultado`), a qué registro
 * corresponde. Nunca lanza; no hace falta esperarla.
 */
export async function completarRegistro(
  prisma: unknown,
  registro: Promise<number | null> | number | null | undefined,
  datos: { resultado?: unknown; entidad?: string; entidadId?: number | null },
): Promise<void> {
  // La copia se toma ya: quien llama puede seguir cambiando el objeto mientras se guarda el renglón.
  const resultado = paraJson(datos.resultado);
  try {
    const id = await registro;
    const tabla = (prisma as BaseRegistro | undefined)?.iaInterpretacion;
    if (!id || !tabla) return;
    await withTenantBypassAsync(
      async () =>
        await tabla.updateMany({
          where: { id },
          data: {
            ...(resultado === undefined ? {} : { resultado }),
            ...(datos.entidad ? { entidad: datos.entidad, entidadId: idValido(datos.entidadId) } : {}),
          },
        }),
    );
  } catch {
    /* registrar nunca estorba */
  }
}

const MAX_CAMBIOS = 60;

/** Qué campos cambiaron de lo propuesto a lo final (`temas[2].resumen`). Solo nombres de campo, nunca su contenido. */
export function cambiosEntre(antes: unknown, despues: unknown, ignorar: readonly string[] = []): string[] {
  const salida: string[] = [];
  const vacio = (v: unknown) => v === undefined || v === null || v === '';
  const comparar = (a: unknown, b: unknown, ruta: string) => {
    if (salida.length >= MAX_CAMBIOS || ignorar.includes(ruta)) return;
    if (vacio(a) && vacio(b)) return;
    const objetoA = typeof a === 'object' && a !== null;
    const objetoB = typeof b === 'object' && b !== null;
    if (objetoA && objetoB && Array.isArray(a) === Array.isArray(b)) {
      if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) {
        salida.push(ruta || 'lista');
        return;
      }
      const claves = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
      for (const k of claves) comparar((a as any)[k], (b as any)[k], Array.isArray(a) ? `${ruta}[${k}]` : ruta ? `${ruta}.${k}` : k);
      return;
    }
    const plano = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
    if (plano(a) !== plano(b)) salida.push(ruta || 'valor');
  };
  comparar(antes, despues, '');
  return salida;
}
