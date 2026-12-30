/**
 * Minuta automática de una junta grabada (Adam, 22-10-2026): «le pulsas comenzar a grabar
 * reunión… y en cuanto le das que concluyó, genera un PDF que desglose por apartados lo más
 * importante y detalle todo lo que se tocó».
 *
 * Dos llamadas a Claude, las dos con salida JSON por esquema y el prompt fijo en caché:
 *  1. Notas por tramo, en vivo: cada ~4 minutos de junta, solo el tramo nuevo (Haiku, centavos
 *     de centavo): lo que se ve en pantalla mientras sigue la junta.
 *  2. Minuta, al concluir: una sola llamada (Sonnet) sobre la transcripción completa (ver
 *     `UMBRAL_TRANSCRIPCION_COMPLETA`); solo un texto de más de ~3.5 h se resume por notas.
 *
 * Aquí va solo lógica pura (prompts, esquemas, tramos, armado de la minuta). El servicio
 * (`grabacion.service.ts`) y el eval (`apps/api/scripts/eval-minutas`) mandan exactamente lo mismo.
 */
import { aFechaISO, buscar, type Referencia } from '../ai/asistente/asistente-actividades.js';
import { sonido } from '../ai/asistente/nombres.js';
import { palabrasDeReunion } from '../ai/voz/transcriptor.js';
import { MEETING_TYPES, type MeetingType } from './meeting-rhythm.js';
import { mismaPersona, nombresSinSustento, quitarNombres, seDijo } from './nombres-minuta.js';

// ── Tramos ──────────────────────────────────────────────────────────────

/** Una junta de más de 3 horas se corta sola: la web avisa a las 2 h 50 min. */
export const MAX_DURACION_MS = 3 * 60 * 60_000;
/** Notas cuando hay al menos 4 minutos y 250 palabras nuevas… */
export const TRAMO_MIN_MS = 4 * 60_000;
export const TRAMO_MIN_PALABRAS = 250;
/** …o de inmediato al juntar 1,500 (y nunca más de eso en un tramo). */
export const TRAMO_MAX_PALABRAS = 1_500;
/**
 * Hasta aquí la minuta lee la transcripción completa en vez de las notas: ~3.5 horas de junta,
 * o sea, cualquier grabación (el tope es de 3 h). El eval (23-10-2026, 8 juntas de 11 a 56 min)
 * midió que la minuta sobre la transcripción completa sale mejor (juez 4.27 contra 3.93, la
 * mitad de inventos) y hasta más barata (US$0.073 contra 0.094 por junta) que la escrita sobre
 * las notas: las notas pesan casi lo mismo que el texto y hacen que el modelo escriba de más.
 * Las notas por tramo quedan para verlas en vivo, y para textos pegados enormes.
 */
export const UMBRAL_TRANSCRIPCION_COMPLETA = 30_000;

export type EstadoParte = 'PENDIENTE' | 'LISTA' | 'ERROR';

export type ParteTexto = {
  parte: number;
  estado: EstadoParte;
  texto: string | null;
  /** Desde el inicio de la grabación (sin pausas). null en texto pegado. */
  inicioMs: number | null;
  duracionMs: number | null;
};

export const contarPalabras = (texto: string | null | undefined): number =>
  (texto ?? '').split(/\s+/).filter(Boolean).length;

/**
 * Partes ya procesadas después de `hasta`, en orden y sin huecos: la primera que siga
 * pendiente detiene la cuenta (las notas no se saltan un pedazo de la junta).
 */
export function partesNuevas(partes: ParteTexto[], hasta: number): ParteTexto[] {
  const salida: ParteTexto[] = [];
  let esperada = hasta + 1;
  for (const p of [...partes].sort((a, b) => a.parte - b.parte)) {
    if (p.parte < esperada) continue;
    if (p.parte !== esperada || p.estado === 'PENDIENTE') break;
    salida.push(p);
    esperada++;
  }
  return salida;
}

/** Lo que cubre el siguiente tramo de notas, o null si todavía no toca. */
export function siguienteTramo(nuevas: ParteTexto[], opciones: { final?: boolean } = {}): ParteTexto[] | null {
  const tramo: ParteTexto[] = [];
  let palabras = 0;
  for (const p of nuevas) {
    const n = contarPalabras(p.texto);
    if (tramo.length && palabras + n > TRAMO_MAX_PALABRAS) break;
    tramo.push(p);
    palabras += n;
  }
  if (!tramo.length) return null;
  const lleno = tramo.length < nuevas.length || palabras >= TRAMO_MAX_PALABRAS;
  const ms = tramo.reduce((s, p) => s + (p.duracionMs ?? 0), 0);
  // Texto pegado (sin tiempos): solo por palabras.
  const tiempoCumplido = tramo.every((p) => p.duracionMs == null) || ms >= TRAMO_MIN_MS;
  if (!palabras) return null; // silencio o partes con error: nada que anotar
  return lleno || opciones.final || (tiempoCumplido && palabras >= TRAMO_MIN_PALABRAS) ? tramo : null;
}

const palabrasDe = (partes: ParteTexto[]) =>
  partes.filter((p) => p.estado === 'LISTA').reduce((s, p) => s + contarPalabras(p.texto), 0);

/**
 * Al concluir, antes de la minuta: el tramo que todavía conviene anotar. Si la junta fue corta
 * no hace falta (la minuta lee todo); si quedó una cola larga sin notas (o el texto se pegó),
 * se anota por tramos hasta que lo que queda quepa crudo en la minuta.
 */
export function tramoAlConcluir(partes: ParteTexto[], hasta: number, umbral = UMBRAL_TRANSCRIPCION_COMPLETA): ParteTexto[] | null {
  if (palabrasDe(partes) <= umbral) return null;
  const nuevas = partesNuevas(partes, hasta);
  return palabrasDe(nuevas) > TRAMO_MAX_PALABRAS ? siguienteTramo(nuevas) : null;
}

/** 754_000 → «12:34»; con horas, «1:02:03». */
export function marcaTiempo(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const dos = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(s)}` : `${dos(m)}:${dos(s)}`;
}

/** Transcripción con la marca de tiempo de cada parte, para leer o para el anexo del PDF. */
export function transcripcionConMarcas(partes: ParteTexto[]): string {
  return [...partes]
    .sort((a, b) => a.parte - b.parte)
    .filter((p) => p.estado === 'LISTA' && p.texto?.trim())
    .map((p) => (p.inicioMs != null ? `[${marcaTiempo(p.inicioMs)}] ${p.texto!.trim()}` : p.texto!.trim()))
    .join('\n');
}

function rangoDe(partes: ParteTexto[]): string | null {
  const ini = partes[0]?.inicioMs;
  const ult = partes[partes.length - 1];
  if (ini == null || ult?.inicioMs == null) return null;
  return `${marcaTiempo(ini)}–${marcaTiempo(ult.inicioMs + (ult.duracionMs ?? 0))}`;
}

// ── Lo que devuelve la IA ───────────────────────────────────────────────

export const PRIORIDADES = ['alta', 'media', 'baja'] as const;
export type Prioridad = (typeof PRIORIDADES)[number];

export const ESTADOS_PREVIO = ['cumplido', 'en_proceso', 'sin_avance', 'bloqueado', 'cancelado'] as const;
export type EstadoPrevio = (typeof ESTADOS_PREVIO)[number];

/** Cómo quedó cada tema (Adam, 23-10-2026: «concluye cada uno de los parámetros de la reunión»). */
export const ESTADOS_TEMA = ['decidido', 'en_seguimiento', 'abierto', 'informativo'] as const;
export type EstadoTema = (typeof ESTADOS_TEMA)[number];
export const ESTADO_TEMA_LABEL: Record<EstadoTema, string> = {
  decidido: 'Decidido',
  en_seguimiento: 'En seguimiento',
  abierto: 'Abierto',
  informativo: 'Informativo',
};


export type NotasTramo = {
  temas: Array<{ titulo: string; puntos: string[] }>;
  decisiones: string[];
  acuerdos: Array<{ que: string; responsable: string | null; fecha: string | null; prioridad: Prioridad }>;
  pendientes: string[];
  preguntas: string[];
  riesgos: string[];
  cifras: string[];
  lecciones: string[];
  avancesPrevios: Array<{ ref: string; estado: EstadoPrevio; detalle: string }>;
};

/** Notas de un tramo tal como se guardan: qué partes cubren y cuándo pasó. */
export type NotasGuardadas = {
  desde: number;
  hasta: number;
  inicioMs: number | null;
  finMs: number | null;
  palabras: number;
  notas: NotasTramo;
};

export type ParticipantePlan = { nombre: string; organizacion: string | null; rol: string | null };

export type MinutaPlan = {
  /**
   * Va primero para que la IA decida quién habla antes de redactar: «quién | organización | palabras de la transcripción
   * que lo prueban», un renglón por lado o persona. El código comprueba que esas palabras existan; no se guarda.
   */
  quienes?: string[];
  tituloSugerido: string | null;
  /** Quiénes se reunieron, para qué y el alcance (1–2 frases): va a la descripción de la reunión. */
  descripcion: string;
  tipoSugerido: MeetingType;
  /** Organizaciones externas con las que fue la junta (clientes, proveedores); vacío si fue interna. */
  organizaciones: string[];
  participantes: ParticipantePlan[];
  resumenEjecutivo: string;
  loMasImportante: string[];
  /** resumen = planteamiento (qué se planteó y por qué); detalle = cómo pidieron que quede algo; puntos = desarrollo; conclusion = cómo quedó. */
  temas: Array<{ titulo: string; resumen: string; detalle?: string[]; puntos: string[]; conclusion: string | null; estado: EstadoTema; asunto: string }>;
  decisiones: string[];
  acuerdos: Array<{ descripcion: string; responsable: string | null; fechaCompromiso: string | null; prioridad: Prioridad; asunto: string }>;
  /**
   * Cada empresa o proyecto distinto que se trató (Adam, 16-12-2026: una junta con ARTA que pasó a ACROBAT), con su
   * resumen. Con dos o más, la minuta se puede bajar en un PDF por asunto. `minutos`: cuánto se habló de él.
   */
  asuntos: Array<{ nombre: string; resumen: string; minutos?: number | null }>;
  pendientes: string[];
  preguntasAbiertas: string[];
  riesgos: Array<{ riesgo: string; mitigacion: string | null }>;
  cifras: Array<{ dato: string; contexto: string }>;
  proximosPasos: string[];
  lecciones: string[];
  seguimiento: Array<{ ref: string; estado: EstadoPrevio; detalle: string }>;
};

const texto = { type: 'string' };
const textoONulo = { type: ['string', 'null'] };
const lista = (items: Record<string, unknown>) => ({ type: 'array', items });
const objeto = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const prioridad = { type: 'string', enum: [...PRIORIDADES] };
const avance = objeto({ ref: texto, estado: { type: 'string', enum: [...ESTADOS_PREVIO] }, detalle: texto });

export const ESQUEMA_NOTAS: Record<string, unknown> = objeto({
  temas: lista(objeto({ titulo: texto, puntos: lista(texto) })),
  decisiones: lista(texto),
  acuerdos: lista(objeto({ que: texto, responsable: textoONulo, fecha: textoONulo, prioridad })),
  pendientes: lista(texto),
  preguntas: lista(texto),
  riesgos: lista(texto),
  cifras: lista(texto),
  lecciones: lista(texto),
  avancesPrevios: lista(avance),
});

/**
 * Sin campos que admitan null: lo que no se sabe viene vacío (o 0 en minutos) y `construirMinuta` lo vuelve null. Cada
 * null agranda la gramática y este esquema está en el límite que acepta la API («compiled grammar is too large»): antes
 * de agregar un campo, probarlo contra la API.
 */
export const ESQUEMA_MINUTA: Record<string, unknown> = objeto({
  quienes: lista(texto),
  organizaciones: lista(texto),
  tituloSugerido: texto,
  descripcion: texto,
  tipoSugerido: { type: 'string', enum: [...MEETING_TYPES] },
  // Los temas van antes que lo demás y nunca vacíos: con la lista de participantes por delante, una vez la dejó vacía y
  // siguió con todo en blanco (29-12-2026). Además el resumen sale mejor cuando ya se escribió el detalle.
  temas: {
    ...lista(objeto({
      titulo: texto,
      resumen: texto,
      detalle: lista(texto),
      puntos: lista(texto),
      conclusion: texto,
      estado: { type: 'string', enum: [...ESTADOS_TEMA] },
      asunto: texto,
    })),
    minItems: 1,
  },
  participantes: lista(objeto({ nombre: texto, organizacion: texto, rol: texto })),
  resumenEjecutivo: texto,
  loMasImportante: lista(texto),
  decisiones: lista(texto),
  acuerdos: lista(objeto({ descripcion: texto, responsable: texto, fechaCompromiso: texto, prioridad, asunto: texto })),
  asuntos: lista(objeto({ nombre: texto, resumen: texto, minutos: { type: 'integer' } })),
  pendientes: lista(texto),
  preguntasAbiertas: lista(texto),
  riesgos: lista(objeto({ riesgo: texto, mitigacion: texto })),
  cifras: lista(objeto({ dato: texto, contexto: texto })),
  proximosPasos: lista(texto),
  lecciones: lista(texto),
  seguimiento: lista(avance),
});

// ── Prompts (fijos: van en caché) ───────────────────────────────────────

const EMPRESA =
  'NEXARA es una empresa mexicana de seguridad electrónica e integración (CCTV, control de acceso, redes, alarmas, servicio de campo) con sede en Puebla; también desarrolla plataformas de software a la medida para clientes (por ejemplo, la plataforma ARTA de ARTA Producciones para eventos y su auditorio).';

const REGLAS_FIDELIDAD = `Fidelidad (lo más importante):
- Solo lo que se dijo. No supongas responsables, fechas, cifras, causas ni conclusiones. Si no se sabe a quién le toca, el responsable es null.
- La transcripción es automática y casi siempre sale de un micrófono en la sala: no dice quién habla, la puntuación falla, hay palabras mal oídas, frases que se repiten en bucle, frases que el reconocedor inventa en los silencios («gracias», «nos vemos en el próximo video», «[Música]», «suscríbete») y pedazos sin sentido o en otro idioma. Ignora todo eso. Reconstruye lo que se quiso decir solo cuando el contexto lo deja claro (marcas, clientes, sistemas, nombres de la lista de personas); lo que no se entiende se omite sin mencionarlo. Nunca armes horas, fechas, cifras o nombres juntando pedazos sueltos («el viernes a las 10… 30» es el viernes 30 a las 10, no las 10:30). Una persona que habla en primera persona («yo lo mando») solo tiene nombre si alguien la nombró.
- Una propuesta rechazada, descartada o que quedó en el aire no es decisión. Un comentario o una queja no es acuerdo. Lo que alguien dijo que NO hará no es compromiso.
- Las contraseñas, NIP y códigos de acceso que se dicten no van en ningún campo.
- Plática social, bromas y asuntos personales (fiestas, comida, ofrendas, futbol, tráfico, cumpleaños) no van en ninguna parte, tampoco como pendiente.
- Un riesgo es un problema que alguien planteó como tal; si se dijo que algo está bien, alcanza o ya se resolvió, no es riesgo. No lleva responsable salvo que alguien lo haya tomado como tarea (entonces también es acuerdo).
- Un pendiente es trabajo que alguien dijo que hay que hacer y nadie tomó; un tema que se dejó «para otro día» sin tarea concreta va como pregunta abierta, no como pendiente.`;

const REGLAS_PERSONAS = `Quién habla (los errores aquí son los más graves):
- «Cuenta que grabó» es el usuario con el que se abrió la grabación, a veces prestado: no prueba que esa persona estuviera ni que hablara. «Marcados como presentes» son los que alguien eligió en la app.
- Antes de escribir, distingue los lados de la conversación por lo que dicen. Quien habla de «mis tiendas», «mi gente», «yo soy quien aprueba», o dice cómo quiere su plataforma o su servicio, es el cliente; quien explica cómo funciona, qué se puede hacer o qué va a corregir es NEXARA.
- En una junta con una organización externa, lo que pide, decide u ofrece el cliente se atribuye a esa organización («Grupo Tox pidió…», «la dirección de Grupo Tox…»), o a la persona si en la plática se dice su nombre. Nunca a alguien de la lista de personas de la empresa, aunque su puesto se parezca (el director que autoriza en la plataforma del cliente es el director del cliente, no el de NEXARA) y aunque sea la cuenta que grabó.
- Los nombres de pila y apodos que diga el cliente al hablar de su gente son de su organización: escríbelos como se dijeron («Beto», «el inge Ramos»), sin completarlos con apellidos ni puestos de la lista de personas.
- Si no se sabe quién dijo algo, escribe qué se dijo sin ponerle nombre. Es mejor sin nombre que con el equivocado.`;

const REGLAS_REDACCION = `Redacción:
- Escribe con tus palabras, en tercera persona y en tono de acta formal. Nunca copies frases de la transcripción ni pongas citas textuales, muletillas o preguntas tal como se dijeron: cuenta qué se trató y cómo quedó.
- No hables de la grabación, del audio, del micrófono ni de la calidad de la transcripción en ningún campo: el documento trata de la junta.`;

const REGLAS_ACUERDOS = `Acuerdos: compromisos concretos de hacer algo.
- Descripción en infinitivo y específica («Enviar a Grupo Tox la cotización de 12 cámaras»).
- Responsable: el nombre tal como aparece en la lista de personas si es claramente la misma persona (mismo nombre de pila o un apodo conocido: Beto = Roberto, Toño = Antonio, Mafer = María Fernanda). Un nombre solo parecido no es la misma persona (Diana no es Daniela, Mario no es Marco): si en la lista no hay nadie con ese nombre, escríbelo como se dijo. null si nadie lo tomó.
- Fecha en AAAA-MM-DD si se dijo un día o un plazo («el viernes», «en dos semanas», «mañana»), calculada desde la fecha de la reunión; si no, null.
- Prioridad: alta si se dijo urgente, para hoy o crítico; baja si se dijo que puede esperar; si no, media.
- Lo que quedó por hacer sin que nadie lo tomara va en pendientes, no en acuerdos (y nunca en los dos).`;

export const PROMPT_NOTAS = `Tomas las notas de una junta de trabajo mientras ocurre. ${EMPRESA}

Recibes un tramo de la transcripción automática (unos minutos de junta). Las notas de todos los tramos se juntan al terminar en la minuta oficial, así que anota todo lo de ESTE tramo con detalle concreto (quién, qué, cuánto, cuándo, clientes, equipos, cantidades) y nada de tramos anteriores.

${REGLAS_FIDELIDAD}

${REGLAS_PERSONAS}

${REGLAS_REDACCION}

${REGLAS_ACUERDOS}

Campos:
- temas: los asuntos del tramo en orden. Título corto; si el asunto continúa uno de «Temas anteriores», usa exactamente ese título. Puntos: lo que se dijo, una frase completa por punto.
- decisiones: lo que el grupo decidió de forma explícita.
- acuerdos (que, responsable, fecha, prioridad), pendientes (sin responsable), preguntas (dudas que quedaron abiertas), riesgos (problemas o bloqueos que pueden afectar el trabajo).
- cifras: montos, cantidades, porcentajes y fechas clave, cada una con su contexto en la misma frase.
- lecciones: aprendizajes que el grupo dijo que hay que recordar.
- avancesPrevios: solo si en el tramo se habla de un acuerdo de la reunión anterior (A1, A2…): ref, estado y detalle de lo que se dijo.
- Listas vacías cuando no haya nada. Si el tramo es silencio o ruido, todo vacío.`;

export const PROMPT_MINUTA = `Redactas la minuta oficial de una junta de trabajo. ${EMPRESA}

Recibes los datos de la reunión y su contenido: las notas que se tomaron por tramos durante la junta más la transcripción del último tramo, o la transcripción completa si la junta fue corta. Es el registro oficial de la junta: quien no estuvo debe entender con ella, a detalle, qué se trató, qué se dijo de cada asunto, cómo quedó cada uno, qué sigue y quién lo hace. Profesional y completa, pero sin relleno.

${REGLAS_FIDELIDAD}

${REGLAS_PERSONAS}

${REGLAS_REDACCION}

${REGLAS_ACUERDOS}

En la minuta, «null» se escribe como texto vacío.

Campos:
- quienes: lo primero que decides, antes de redactar. Un renglón por cada lado de la conversación y por cada persona a quien le vas a poner nombre en la minuta: quién es | su organización | de 3 a 10 palabras seguidas copiadas tal cual de la transcripción que lo prueban. Es el único campo con palabras textuales.
  · Primero los lados: quién pide y da su negocio por hecho, y quién le desarrolla o le da el servicio («Dirección del cliente | Grupo Tox | yo soy el que aprueba los pagos»). Si alguien revisa con NEXARA una plataforma, sistema o instalación hecha para él, es junta con cliente aunque nadie diga el nombre de la empresa.
  · Luego las personas: las palabras donde se dice su nombre o apodo («Rodrigo | Grupo Tox | gracias Rodrigo ahorita»). Busca los nombres en toda la transcripción: saludos, cuentas de usuario, «dile a…».
  · Con estos renglones se escribe lo demás: un nombre que no puedas probar aquí no se usa en la minuta. Para quien está marcado como presente y nadie nombró, la prueba son palabras que solo diría por su puesto; si no las hay, no estuvo.
- organizaciones: las organizaciones externas que salieron en quienes (cliente, proveedor), como se llaman. Vacío solo si todos eran de NEXARA.
- tituloSugerido: título profesional y específico. Si la junta fue con una organización externa, nómbrala y di de qué fue («ARTA Producciones: avance de la plataforma de eventos y permisos por área»); si fue interna, el asunto principal («Junta comercial: cierre de Grupo Tox y metas de noviembre»).
- descripcion: 1 o 2 frases: quiénes se reunieron (NEXARA y, si aplica, la organización externa), con qué propósito y qué alcance tuvo. Sin fecha ni duración.
- tipoSugerido: EXTRAORDINARIA si fue con un cliente, proveedor u otras personas de fuera, o sobre un asunto puntual; DIARIA, PLANEACION_SEMANAL, REVISION_AVANCES o CIERRE_SEMANAL solo si fue esa junta interna del equipo de NEXARA. Si no hay forma de saberlo, el tipo actual de la reunión.
- participantes: las personas que tomaron parte (hablaron, se les habló directamente o se presentaron), no las que solo se mencionaron. nombre: como aparece en la lista de personas si es de la empresa; si es de fuera, como lo dijeron. organizacion: «NEXARA» o la organización externa, o vacío si no se sabe. rol: su función si se dijo o es evidente (dirección, producción, sistemas…), si no vacío. No inventes nombres: quien no se identifica no va.
- resumenEjecutivo: un párrafo de 6 a 10 líneas: con quién y para qué fue la junta, lo esencial de cada tema y cómo quedó cada uno.
- loMasImportante: hasta 5 puntos, lo que un director debe saber, de lo más a lo menos importante.
- temas: TODOS los asuntos con contenido, en el orden en que se trataron, sin juntar asuntos distintos en uno ni dejar fuera ninguno. Un asunto que aparece en varios tramos va una sola vez con todo lo que se dijo.
  · titulo: el asunto, específico («Firma de documentos en la plataforma», no «Varios»).
  · resumen: el planteamiento, en 1 a 3 frases: qué se planteó, por qué y quién lo planteó si se sabe.
  · detalle: cuando se dice cómo debe quedar algo (una pantalla, un formato, un documento, un reporte, un proceso, una instalación), va aquí TODO lo que se indicó, un renglón por indicación, sin resumir ni juntar: quien lo va a construir solo tiene esto. Vacío si el tema no es de eso.
    Cada renglón: el elemento, « — » y la indicación. El elemento es la ruta de lo general a lo particular con « › » («Reporte de visita › Fotos › Después del trabajo — Solo si se cambió una pieza: mínimo dos fotos»); los del mismo elemento van seguidos y en orden jerárquico. La indicación: qué se pidió, concreto y completo, con el ejemplo y la razón si se dieron. Empieza con «No lleva:» si es algo que se quita o no debe aparecer; «Solo si…:» si aparece o se pide en cierto caso; «Apariencia:» si es cómo se ve (íconos, colores, logotipos, imágenes, tamaños, separación, acomodo, orden, a qué se debe parecer); «Acceso:» si es quién lo ve, lo llena o lo autoriza. Lo demás (qué campos, secciones o botones lleva, qué pasa al usarlo, de dónde sale el dato, qué se calcula, a quién le llega) va directo. Las indicaciones de apariencia sueltas a media plática («eso más grande», «que combine con el logo») también cuentan.
    Si primero se pidió una cosa y luego se corrigió, va la última versión.
  · puntos: lo demás del desarrollo (lo que ya está en detalle no se repite), una frase completa y concreta por cada idea, requerimiento, dato, propuesta, objeción y respuesta relevante, sin perder nombres, cantidades, fechas, sistemas ni clientes. Las que hagan falta para no perder nada; ninguna de relleno.
  · conclusion: siempre, en 1 o 2 frases: qué se decidió; o qué quedó en proceso, con quién y para cuándo; o qué quedó abierto y qué falta para cerrarlo; o, si solo se informó, qué quedó claro.
  · estado: decidido (se resolvió o acordó), en_seguimiento (quedó en proceso con alguien a cargo), abierto (quedó sin definir), informativo (solo se informó, no requería decisión).
  · asunto: la empresa, cliente o proyecto del que trata el tema, corto y como se llama («ARTA», «ACROBAT», «IPADE · Renovación CCTV»); «NEXARA» si es un tema interno. Mismo texto exacto en todos los temas del mismo asunto. Una junta suele pasar de un asunto a otro sin avisar («ahora vamos con…», otra empresa, otro sistema): cuando el tema ya no tiene que ver con el anterior, es otro asunto; no mezcles en un tema cosas de dos asuntos.
- asuntos: cada asunto distinto de los temas, en el orden en que aparecieron, con un resumen de 2 a 4 frases de lo que se vio y cómo quedó. Si toda la junta fue de un solo asunto, uno solo.
  · minutos: cuántos minutos se le dedicaron, sumando sus tramos según las marcas de tiempo [m:ss]; entre todos no pasan de lo que duró la junta. Si no hay marcas de tiempo, 0.
- Muchas veces se habla viendo una pantalla («aquí», «esto», «esa parte»): averigua por lo que se venía diciendo y lo que sigue de qué módulo o documento se trata y ponlo en ese tema. Si en los antecedentes quedó pendiente diseñar o hacer algo y hoy se definió algo que por su uso puede ser eso, sin que se dijera su nombre, pon en ese tema y en preguntasAbiertas «Confirmar si [lo de hoy] es [lo pendiente], que quedó por hacer en la junta del [fecha]». Si algo importante quedó sin saberse de qué módulo era, quién lo pidió o qué se decidió, va en preguntasAbiertas como «Confirmar si…», sin escoger por tu cuenta.
- Lo mismo con «te mando el formato», «ahorita lo envío»: el acuerdo dice qué documento es solo si se dijo ahí mismo; si no, escribe «un formato» y agrega «Confirmar si…». No le pongas el nombre de otro documento del que se habló después. Si dieron dos cifras distintas para lo mismo, van las dos y se pide confirmar.
- decisiones; acuerdos (descripcion, responsable, fechaCompromiso, prioridad, asunto: el del tema del que salió); pendientes (sin responsable); preguntasAbiertas.
- riesgos: riesgo o bloqueo y su mitigación si se dijo (si no, vacía).
- cifras: montos, cantidades, porcentajes y plazos que aporten, cada uno con su contexto. Las fechas, escritas («viernes 30 de octubre, 10:00»), nunca en AAAA-MM-DD. No repitas aquí lo que ya está en acuerdos o próximos pasos.
- proximosPasos: lo que sigue después de la junta, breve (puede retomar acuerdos y la próxima reunión si se fijó).
- lecciones: aprendizajes que el grupo dijo que hay que recordar.
- seguimiento: por cada acuerdo de la reunión anterior (A1, A2…) del que se habló: ref, estado y detalle. Los que no se mencionaron no van.
- Sin repetir lo mismo en varias listas, salvo que proximosPasos retome acuerdos. Listas vacías cuando no haya nada: nunca pongas algo solo por llenar un campo.`;

export type PersonaMinuta = { id: number; nombre: string; puesto?: string | null };

/** Acuerdo de la reunión anterior de la misma serie, para el seguimiento. */
export type AcuerdoPrevio = {
  ref: string;
  agreementId: number | null;
  descripcion: string;
  responsable: string | null;
  fechaCompromiso: string | null;
  estado: string;
};

export type ReunionAnterior = { id: number; titulo: string; fecha: string };

export type ContextoReunion = {
  titulo: string;
  /** AAAA-MM-DD. */
  fecha: string;
  horaInicio?: string | null;
  duracionMs?: number | null;
  /** Tipo con el que se creó (el botón de grabar usa el del día). */
  tipo?: MeetingType | null;
  /** La cuenta con la que se abrió la grabación. No prueba que esa persona estuviera (Adam, 29-12-2026). */
  conduce?: string | null;
  asistentes: string[];
  /** De qué es la junta: el cliente o proyecto ligado, si se eligió. */
  deQueEs?: string | null;
  agenda?: string | null;
  personas: Array<{ nombre: string; puesto?: string | null }>;
  anterior?: ReunionAnterior | null;
  previos: AcuerdoPrevio[];
  /** Lo que quedó pendiente en juntas recientes de la misma empresa o proyecto. */
  antecedentes?: Antecedente[];
};

/** `sinHacer`: solo lo que quedó por hacer (sin las preguntas ni los acuerdos con responsable, que ya se siguen aparte). */
export type Antecedente = { titulo: string; fecha: string; temas: string[]; pendientes: string[]; sinHacer: string[] };

/**
 * De las minutas recientes, las que tratan de una empresa o proyecto que se nombra en esta transcripción (máx. 2). Sirven
 * para entender a qué se refiere «ese formato» cuando ya se había hablado de él. Se compara como suena: whisper escribe
 * «harta» por ARTA.
 */
export function antecedentesDe(
  recientes: Array<{ titulo: string; fecha: string; minuta: Minuta | null }>,
  transcripcion: string,
): Antecedente[] {
  const dichas = new Set(clave(transcripcion).split(' ').map(sonido));
  const comunes = new Set(['nexara', 'cctv', 'api', 'app', 'nvr', 'dvr', 'web', 'pdf', 'excel']);
  return recientes
    .filter((r) => {
      const m = r.minuta;
      if (!m) return false;
      const nombres = [...(m.organizaciones ?? []), ...asuntosDe(m), ...palabrasDeReunion({ titulo: r.titulo })];
      return nombres.some((n) => {
        const w = clave(n).split(' ').filter((x) => x.length > 2);
        return w.length > 0 && !comunes.has(w[0]) && dichas.has(sonido(w[0]));
      });
    })
    .slice(0, 2)
    .map((r) => ({
      titulo: r.titulo,
      fecha: r.fecha,
      temas: r.minuta!.temas.map((t) => t.titulo).slice(0, 12),
      pendientes: [...r.minuta!.acuerdos.map((a) => a.descripcion), ...r.minuta!.pendientes, ...r.minuta!.preguntasAbiertas].slice(0, 12),
      sinHacer: r.minuta!.pendientes,
    }));
}

/**
 * Lo que quedó por hacer en una junta anterior y hoy se volvió a tocar, como pregunta para quien revisa la minuta (máx. 2).
 * Va en código porque la IA, aun con los antecedentes a la vista, no lo avisaba: el 14-12 se definió «un formato
 * independiente» sin decir de qué, y el 9-12 había quedado pendiente «Diseñar el formato de adendum».
 */
function preguntasDeAntecedentes(lista: Antecedente[] | undefined, dicho: string): string[] {
  const raices = (s: string) => [...new Set(clave(s).split(' ').filter((w) => w.length > 4).map((w) => w.slice(0, 5)))];
  const hoy = new Set(raices(dicho));
  return (lista ?? [])
    .flatMap((a) =>
      a.sinHacer
        .filter((x) => {
          const suyas = raices(x);
          const comunes = suyas.filter((w) => hoy.has(w)).length;
          // Todas menos una: el verbo («Diseñar») casi nunca se repite.
          return comunes >= 2 && comunes >= suyas.length - 1;
        })
        .map((x) => `Confirmar si lo que se definió en esta junta resuelve lo que quedó pendiente el ${fechaLarga(a.fecha).replace(/ \(.*$/, '')}: «${x.replace(/\.$/, '')}».`),
    )
    .slice(0, 2);
}

function bloqueAntecedentes(lista: Antecedente[] | undefined): string[] {
  if (!lista?.length) return [];
  return [
    'Antecedentes (juntas recientes que quizá tratan de lo mismo; solo para entender de qué hablan, nunca para contar como dicho hoy):',
    ...lista.flatMap((a) => [`- ${a.titulo} (${a.fecha}). Temas: ${a.temas.join('; ')}.`, ...(a.pendientes.length ? [`  Quedó pendiente: ${a.pendientes.join('; ')}.`] : [])]),
  ];
}

/**
 * Sin puestos, a propósito (29-12-2026): con ellos la IA tomaba al director y a la contadora de un cliente por los de
 * NEXARA. El rol de quien sí es de la empresa lo pone `construirMinuta`.
 */
export function bloquePersonas(personas: ContextoReunion['personas']): string {
  return `Personas de la empresa:\n${personas.map((p) => `- ${p.nombre}`).join('\n') || '- (ninguna)'}`;
}

export function bloquePrevios(anterior: ReunionAnterior | null | undefined, previos: AcuerdoPrevio[]): string {
  if (!anterior || !previos.length) return '';
  return [
    `Acuerdos de la reunión anterior de esta serie («${anterior.titulo}», ${anterior.fecha}):`,
    ...previos.map(
      (a) =>
        `${a.ref}. ${a.descripcion} — ${a.responsable ?? 'sin responsable'}${a.fechaCompromiso ? ` — para ${a.fechaCompromiso}` : ''} — ${a.estado.toLowerCase()}`,
    ),
  ].join('\n');
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «jueves 22 de octubre de 2026 (2026-10-22)»: el día de la semana evita errores con «el viernes». */
export function fechaLarga(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return fecha;
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()} (${fecha})`;
}

function encabezado(ctx: ContextoReunion): string[] {
  // La app marca sola a la cuenta que graba: repetirla aquí la haría pasar por comprobada.
  const presentes = ctx.asistentes.filter((n) => n !== ctx.conduce);
  return [
    `Reunión: ${ctx.titulo}`,
    `Fecha: ${fechaLarga(ctx.fecha)}${ctx.horaInicio ? ` · inicio ${ctx.horaInicio}` : ''}${
      ctx.duracionMs ? ` · duración ${Math.max(1, Math.round(ctx.duracionMs / 60_000))} min` : ''
    }`,
    ...(ctx.tipo ? [`Tipo actual: ${ctx.tipo}`] : []),
    ...(ctx.deQueEs ? [`De qué es: ${ctx.deQueEs}`] : []),
    ...(ctx.conduce ? [`Cuenta que grabó (puede ser prestada, no prueba quién estuvo): ${ctx.conduce}`] : []),
    ...(presentes.length ? [`Marcados como presentes: ${presentes.join(', ')}`] : []),
    ...(ctx.agenda?.trim() ? [`Agenda:\n${ctx.agenda.trim()}`] : []),
  ];
}

/**
 * Parámetros medidos con el eval (`apps/api/scripts/eval-minutas`). El modelo se cambia sin
 * desplegar con `ANTHROPIC_NOTAS_MODEL` / `ANTHROPIC_MINUTA_MODEL`.
 */
export const CONFIG_NOTAS = {
  modelo: 'claude-haiku-5-5',
  esfuerzo: 'low' as const,
  pensar: false,
  maxTokens: 4_000,
  timeoutMs: 90_000,
};

/** Esfuerzo medio desde el 23-10-2026: con la junta real de ARTA (28 min, audio de sala) entendió mejor quién se reunió
 * y sacó los pendientes que bajo omitía, por el mismo costo (~US$0.055 contra 0.052). */
export const CONFIG_MINUTA = {
  modelo: 'claude-sonnet-5-5',
  esfuerzo: 'medium' as const,
  pensar: true,
  /** 24 mil desde el 29-12-2026: el detalle de lo pedido alarga la minuta; se paga solo lo que se escribe. */
  maxTokens: 24_000,
  timeoutMs: 420_000,
  /**
   * Un reintento del SDK (antes 2, por omisión), solo para cortes de red, 429 y 529: la cola ya vuelve a intentar
   * la minuta. Así una junta larga que falla paga a lo más 4 minutas de Sonnet, no 6 (auditoría IA-05, 13-12-2026).
   */
  reintentos: 1,
};

/** Petición de notas de un tramo. `temasPrevios`: títulos ya usados, para continuar el mismo tema. */
export function peticionNotas(ctx: ContextoReunion, tramo: ParteTexto[], temasPrevios: string[]) {
  const rango = rangoDe(tramo);
  return {
    sistema: [PROMPT_NOTAS, bloquePersonas(ctx.personas), bloquePrevios(ctx.anterior, ctx.previos)],
    usuario: [
      `Reunión: ${ctx.titulo} · ${fechaLarga(ctx.fecha)}`,
      `Temas anteriores: ${temasPrevios.length ? temasPrevios.join(' | ') : '(ninguno)'}`,
      '',
      `Tramo${rango ? ` ${rango}` : ''}:`,
      tramo
        .map((p) => p.texto?.trim())
        .filter(Boolean)
        .join('\n'),
    ].join('\n'),
    esquema: ESQUEMA_NOTAS,
    modelo: CONFIG_NOTAS.modelo,
    esfuerzo: CONFIG_NOTAS.esfuerzo,
    pensar: CONFIG_NOTAS.pensar,
    maxTokens: CONFIG_NOTAS.maxTokens,
    timeoutMs: CONFIG_NOTAS.timeoutMs,
  };
}

const unir = (items: string[], sep = '; ') => items.map((s) => s.trim()).filter(Boolean).join(sep);

/** Las notas en texto compacto (menos tokens que el JSON) para la minuta. */
export function notasEnTexto(guardadas: NotasGuardadas[]): string {
  return guardadas
    .map((g) => {
      const n = g.notas;
      const rango = g.inicioMs != null && g.finMs != null ? `${marcaTiempo(g.inicioMs)}–${marcaTiempo(g.finMs)}` : `partes ${g.desde}-${g.hasta}`;
      const lineas = [`[${rango}]`];
      for (const t of n.temas ?? []) {
        lineas.push(`• ${t.titulo}`);
        for (const p of t.puntos ?? []) lineas.push(`  - ${p}`);
      }
      const seccion = (nombre: string, items: string[] | undefined) => {
        if (items?.length) lineas.push(`${nombre}: ${unir(items)}`);
      };
      seccion('Decisiones', n.decisiones);
      seccion(
        'Acuerdos',
        (n.acuerdos ?? []).map((a) => `${a.que} (${a.responsable ?? 'sin responsable'}; ${a.fecha ?? 'sin fecha'}; ${a.prioridad})`),
      );
      seccion('Pendientes', n.pendientes);
      seccion('Preguntas', n.preguntas);
      seccion('Riesgos', n.riesgos);
      seccion('Cifras', n.cifras);
      seccion('Lecciones', n.lecciones);
      seccion(
        'Avances de acuerdos anteriores',
        (n.avancesPrevios ?? []).map((a) => `${a.ref} ${a.estado}: ${a.detalle}`),
      );
      return lineas.join('\n');
    })
    .join('\n\n');
}

export type EntradaMinuta = { fuente: 'transcripcion' | 'notas'; texto: string; palabras: number };

/**
 * Qué lee la minuta: la transcripción completa si la junta fue corta; si no, las notas y el
 * texto que quedó después de la última nota.
 */
export function entradaMinuta(partes: ParteTexto[], notas: NotasGuardadas[], umbral = UMBRAL_TRANSCRIPCION_COMPLETA): EntradaMinuta {
  const listas = [...partes].sort((a, b) => a.parte - b.parte).filter((p) => p.estado === 'LISTA');
  const palabras = listas.reduce((s, p) => s + contarPalabras(p.texto), 0);
  if (palabras <= umbral || !notas.length) {
    return { fuente: 'transcripcion', texto: transcripcionConMarcas(listas), palabras };
  }
  const hasta = Math.max(...notas.map((n) => n.hasta));
  const cola = listas.filter((p) => p.parte > hasta);
  const partesTexto = [
    'NOTAS POR TRAMO',
    notasEnTexto([...notas].sort((a, b) => a.desde - b.desde)),
  ];
  if (cola.length) {
    const rango = rangoDe(cola);
    partesTexto.push('', `TRANSCRIPCIÓN DEL ÚLTIMO TRAMO${rango ? ` ${rango}` : ''}`, cola.map((p) => p.texto!.trim()).join('\n'));
  }
  return { fuente: 'notas', texto: partesTexto.join('\n'), palabras };
}

export function peticionMinuta(ctx: ContextoReunion, entrada: EntradaMinuta) {
  return {
    sistema: [PROMPT_MINUTA, bloquePersonas(ctx.personas), bloquePrevios(ctx.anterior, ctx.previos)],
    usuario: [
      ...encabezado(ctx),
      ...bloqueAntecedentes(ctx.antecedentes),
      '',
      entrada.fuente === 'transcripcion' ? 'TRANSCRIPCIÓN COMPLETA' : '',
      entrada.texto,
    ]
      .filter((l, i, todas) => l !== '' || todas[i - 1] !== '')
      .join('\n'),
    esquema: ESQUEMA_MINUTA,
    modelo: CONFIG_MINUTA.modelo,
    esfuerzo: CONFIG_MINUTA.esfuerzo,
    pensar: CONFIG_MINUTA.pensar,
    maxTokens: CONFIG_MINUTA.maxTokens,
    timeoutMs: CONFIG_MINUTA.timeoutMs,
    reintentos: CONFIG_MINUTA.reintentos,
  };
}

// ── La minuta que se guarda ─────────────────────────────────────────────

export type AcuerdoMinuta = {
  descripcion: string;
  textoResponsable: string | null;
  responsable: Referencia | null;
  responsableCandidatos: Referencia[];
  /** AAAA-MM-DD o null. */
  fechaCompromiso: string | null;
  prioridad: Prioridad;
  /** Empresa o proyecto del que salió (16-12-2026); ausente en minutas anteriores. */
  asunto?: string | null;
};

export type SeguimientoMinuta = {
  ref: string;
  agreementId: number | null;
  acuerdo: string;
  responsable: string | null;
  estado: EstadoPrevio | 'sin_mencion';
  detalle: string | null;
};

/** Participante con su usuario de NEXARA cuando es claramente alguien de la empresa. */
export type ParticipanteMinuta = ParticipantePlan & { persona: Referencia | null };

export type TemaMinuta = { titulo: string; resumen: string; puntos: string[]; conclusion: string | null; estado?: EstadoTema; asunto?: string | null };

/** Las minutas anteriores al 23-10-2026 no traen descripción, tipo, organizaciones, participantes ni estado por tema. */
export type Minuta = Omit<MinutaPlan, 'acuerdos' | 'seguimiento' | 'descripcion' | 'tipoSugerido' | 'organizaciones' | 'participantes' | 'temas' | 'asuntos'> & {
  /** Las minutas anteriores al 16-12-2026 no traen asuntos. */
  asuntos?: Array<{ nombre: string; resumen: string; minutos?: number | null }>;
  descripcion?: string | null;
  tipoSugerido?: MeetingType | null;
  organizaciones?: string[];
  participantes?: ParticipanteMinuta[];
  temas: TemaMinuta[];
  acuerdos: AcuerdoMinuta[];
  seguimiento: SeguimientoMinuta[];
  reunionAnterior: ReunionAnterior | null;
  fuente: EntradaMinuta['fuente'];
  /** Cuándo alguien corrigió a mano el borrador de la IA (ISO); ausente si nadie lo tocó. */
  editadaAt?: string | null;
};

const textos = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((s) => String(s ?? '').trim()).filter(Boolean) : [];
const fecha = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return aFechaISO(s, null) ? s : null;
};
/** Minutos que la IA le contó a un asunto: enteros de 1 a 180 (lo que dura como máximo una junta); lo demás no se muestra. */
const minutosDe = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 180 ? Math.round(v) : null);
const prioridadDe = (v: unknown): Prioridad => (PRIORIDADES as readonly string[]).includes(String(v)) ? (v as Prioridad) : 'media';

/** Las organizaciones de fuera: las que dijo la IA y las de la segunda columna de `quienes` (a veces solo las pone ahí). */
function organizacionesDe(p: Partial<MinutaPlan>): string[] {
  const deQuienes = textos(p.quienes).map((r) => r.split('|')[1]?.trim() ?? '');
  const vistas = new Map<string, string>();
  for (const o of [...textos(p.organizaciones), ...deQuienes]) {
    if (o && !/nexara|^(null|vac[ií]o|ninguna|no se sabe|-)$/i.test(o) && !vistas.has(clave(o))) vistas.set(clave(o), o.slice(0, 160));
  }
  return [...vistas.values()];
}

/**
 * Quita de todo el texto a las personas de la empresa que no tienen sustento. Lo tiene quien fue marcado como presente o
 * de quien la transcripción sí trae las palabras con que la IA dice que se le nombró. La cuenta que grabó, en una junta
 * con gente de fuera y con alguien más de NEXARA presente, no basta: puede ser una sesión prestada.
 */
function sinNombresInventados(
  p: Partial<MinutaPlan>,
  personas: PersonaMinuta[],
  c: { transcripcion: string; cuenta: string | null; presentes: string[] } | undefined,
): Partial<MinutaPlan> {
  if (!c) return p;
  const organizaciones = organizacionesDe(p);
  const externa = organizaciones.length > 0;
  const otros = c.presentes.filter((n) => n !== c.cuenta && personas.some((x) => x.nombre === n));
  const dichos = textos(p.quienes).flatMap((r) => {
    const [nombre, , dicho] = r.split('|').map((x) => x.trim());
    // Se compara con las personas de la empresa: «Chris | NEXARA | gracias Chris» sustenta a Christian.
    return dicho ? personas.filter((x) => mismaPersona(nombre, x.nombre) && seDijo(x.nombre, dicho, c.transcripcion)).map((x) => x.nombre) : [];
  });
  const cuenta = c.cuenta && !(externa && otros.length) ? [c.cuenta] : [];
  const fuera = nombresSinSustento(JSON.stringify({ ...p, quienes: [] }), personas.map((x) => x.nombre), [...otros, ...cuenta, ...dichos]);
  if (!fuera.length) return p;
  const limpio = (v: unknown): unknown => {
    if (typeof v === 'string') return quitarNombres(v, fuera, organizaciones[0] ?? null);
    if (Array.isArray(v)) return v.map(limpio);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpio(x)]));
    return v;
  };
  const sinSustento = (n: unknown) => typeof n === 'string' && nombresSinSustento(n, fuera, []).length > 0;
  return {
    ...(limpio({ ...p, participantes: [], acuerdos: [] }) as Partial<MinutaPlan>),
    organizaciones: p.organizaciones,
    participantes: (Array.isArray(p.participantes) ? p.participantes : []).filter((x) => !sinSustento(x?.nombre)),
    acuerdos: (Array.isArray(p.acuerdos) ? p.acuerdos : []).map((a) => ({
      ...a,
      descripcion: limpio(a?.descripcion ?? '') as string,
      responsable: sinSustento(a?.responsable) ? null : (a?.responsable ?? null),
    })),
  };
}

/** Una junta con contenido cuya minuta volvió en blanco: no se guarda, se vuelve a pedir. */
export function minutaEnBlanco(m: Minuta, palabras: number): boolean {
  return palabras >= 150 && (!m.temas.length || !m.resumenEjecutivo);
}

/** Respuesta de la IA → minuta lista: responsables buscados en la empresa y seguimiento completo. */
export function construirMinuta(
  plan: MinutaPlan,
  personas: PersonaMinuta[],
  previos: AcuerdoPrevio[],
  extra: {
    anterior: ReunionAnterior | null;
    fuente: EntradaMinuta['fuente'];
    /** Con esto se comprueba que cada persona de la empresa nombrada en la minuta tenga sustento. */
    comprobar?: { transcripcion: string; cuenta: string | null; presentes: string[] };
    antecedentes?: Antecedente[];
  },
): Minuta {
  const p = sinNombresInventados((plan ?? {}) as Partial<MinutaPlan>, personas, extra.comprobar);
  const organizaciones = organizacionesDe(p);
  const externa = organizaciones.length > 0;
  const avances = new Map((Array.isArray(p.seguimiento) ? p.seguimiento : []).map((s) => [String(s?.ref ?? '').trim().toUpperCase(), s]));
  const ajena = externa && !previos.some((a) => avances.has(a.ref.toUpperCase()));
  const limpio = (v: unknown, max = 500): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const vistos = new Set<string>();
  const participantes: ParticipanteMinuta[] = [];
  for (const x of Array.isArray(p.participantes) ? p.participantes : []) {
    const nombre = limpio(x?.nombre, 160);
    if (!nombre) continue;
    const organizacion = limpio(x?.organizacion, 160);
    // Solo alguien de NEXARA (o sin organización) se busca entre las personas de la empresa.
    const interno = !organizacion || /nexara/i.test(organizacion);
    const r = interno ? buscar(nombre, personas, (y) => y.nombre) : { elegido: null };
    const persona = r.elegido ? { id: r.elegido.id, nombre: r.elegido.nombre } : null;
    const clave = persona ? `#${persona.id}` : nombre.toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    participantes.push({ nombre: persona?.nombre ?? nombre, organizacion: persona ? 'NEXARA' : organizacion, rol: limpio(x?.rol, 120) ?? (persona ? (personas.find((y) => y.id === persona.id)?.puesto ?? null) : null), persona });
  }
  // Una junta con cliente sin nadie del cliente se lee como si no hubiera estado: si nadie dijo su nombre, va la organización.
  if (externa && !participantes.some((x) => !x.persona && !/nexara/i.test(x.organizacion ?? ''))) {
    participantes.push({ nombre: `Representante de ${organizaciones[0]}`, organizacion: organizaciones[0], rol: null, persona: null });
  }
  return {
    tituloSugerido: typeof p.tituloSugerido === 'string' && p.tituloSugerido.trim() ? p.tituloSugerido.trim().slice(0, 200) : null,
    descripcion: limpio(p.descripcion, 1_000),
    // Con una organización de fuera nunca es una junta de la serie interna, diga lo que diga el modelo.
    tipoSugerido: externa ? 'EXTRAORDINARIA' : (MEETING_TYPES as readonly string[]).includes(String(p.tipoSugerido)) ? (p.tipoSugerido as MeetingType) : null,
    organizaciones,
    participantes,
    resumenEjecutivo: String(p.resumenEjecutivo ?? '').trim(),
    loMasImportante: textos(p.loMasImportante).slice(0, 5),
    temas: (Array.isArray(p.temas) ? p.temas : [])
      .filter((t) => t?.titulo?.trim())
      .map((t) => ({
        titulo: t.titulo.trim(),
        resumen: String(t.resumen ?? '').trim(),
        // El detalle va primero, como puntos: así lo enseñan, lo editan y lo imprimen la web, las apps y el PDF que ya hay.
        puntos: [...textos(t.detalle), ...textos(t.puntos)],
        conclusion: typeof t.conclusion === 'string' && t.conclusion.trim() ? t.conclusion.trim() : null,
        estado: (ESTADOS_TEMA as readonly string[]).includes(String(t.estado)) ? t.estado : undefined,
        asunto: limpio(t.asunto, 80),
      })),
    decisiones: textos(p.decisiones),
    acuerdos: (Array.isArray(p.acuerdos) ? p.acuerdos : [])
      .filter((a) => a?.descripcion?.trim())
      .map((a) => {
        const r = buscar(a.responsable, personas, (x) => x.nombre);
        return {
          descripcion: a.descripcion.trim(),
          textoResponsable: a.responsable?.trim() || null,
          responsable: r.elegido ? { id: r.elegido.id, nombre: r.elegido.nombre } : null,
          responsableCandidatos: r.elegido ? [] : r.candidatos.map((x) => ({ id: x.id, nombre: x.nombre })),
          fechaCompromiso: fecha(a.fechaCompromiso),
          prioridad: prioridadDe(a.prioridad),
          asunto: limpio(a.asunto, 80),
        };
      }),
    asuntos: (Array.isArray(p.asuntos) ? p.asuntos : [])
      .map((x) => ({ nombre: limpio(x?.nombre, 80) ?? '', resumen: limpio(x?.resumen, 1_200) ?? '', minutos: minutosDe(x?.minutos) }))
      .filter((x, i, todos) => x.nombre && todos.findIndex((y) => clave(y.nombre) === clave(x.nombre)) === i),
    pendientes: textos(p.pendientes),
    preguntasAbiertas: [...textos(p.preguntasAbiertas), ...preguntasDeAntecedentes(extra.antecedentes, JSON.stringify([p.temas, p.decisiones]))],
    riesgos: (Array.isArray(p.riesgos) ? p.riesgos : [])
      .filter((r) => r?.riesgo?.trim())
      .map((r) => ({ riesgo: r.riesgo.trim(), mitigacion: typeof r.mitigacion === 'string' && r.mitigacion.trim() ? r.mitigacion.trim() : null })),
    cifras: (Array.isArray(p.cifras) ? p.cifras : [])
      .filter((c) => c?.dato?.trim())
      .map((c) => ({ dato: c.dato.trim(), contexto: String(c.contexto ?? '').trim() })),
    proximosPasos: textos(p.proximosPasos),
    lecciones: textos(p.lecciones),
    // Todos los acuerdos anteriores; los que no se tocaron quedan «sin mención» sin gastar tokens. Una junta con gente
    // de fuera que no tocó ninguno no es de esa serie: enseñarle al cliente los pendientes internos sobra.
    seguimiento: (ajena ? [] : previos).map((a) => {
      const s = avances.get(a.ref.toUpperCase());
      const estado = s && (ESTADOS_PREVIO as readonly string[]).includes(s.estado) ? s.estado : null;
      return {
        ref: a.ref,
        agreementId: a.agreementId,
        acuerdo: a.descripcion,
        responsable: a.responsable,
        estado: estado ?? 'sin_mencion',
        detalle: estado ? String(s!.detalle ?? '').trim() || null : null,
      };
    }),
    reunionAnterior: ajena ? null : extra.anterior,
    fuente: extra.fuente,
  };
}

export const ESTADO_PREVIO_LABEL: Record<SeguimientoMinuta['estado'], string> = {
  cumplido: 'Cumplido',
  en_proceso: 'En proceso',
  sin_avance: 'Sin avance',
  bloqueado: 'Bloqueado',
  cancelado: 'Cancelado',
  sin_mencion: 'No se mencionó',
};

export const PRIORIDAD_LABEL: Record<Prioridad, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };

/** Minuta en texto plano: lo que queda en `notas` de la reunión (se lee y se busca por fecha). */
export function minutaTexto(m: Minuta): string {
  const bloques: string[] = [];
  if (m.descripcion) bloques.push(m.descripcion);
  const participantes = (m.participantes ?? []).map((p) =>
    [p.nombre, [p.rol, p.organizacion].filter(Boolean).join(', ')].filter(Boolean).join(' — '),
  );
  bloques.push(`RESUMEN EJECUTIVO\n${m.resumenEjecutivo}`);
  const vinetas = (titulo: string, items: string[]) => {
    if (items.length) bloques.push(`${titulo}\n${items.map((i) => `- ${i}`).join('\n')}`);
  };
  vinetas('PARTICIPANTES', participantes);
  vinetas('LO MÁS IMPORTANTE', m.loMasImportante);
  if (m.temas.length) {
    bloques.push(
      `TEMAS\n${m.temas
        .map((t, i) =>
          [
            `${i + 1}. ${t.titulo}${t.estado ? ` [${ESTADO_TEMA_LABEL[t.estado]}]` : ''}`,
            t.resumen ? `   ${t.resumen}` : '',
            ...t.puntos.map((p) => `   - ${p}`),
            t.conclusion ? `   Conclusión: ${t.conclusion}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        )
        .join('\n')}`,
    );
  }
  vinetas('DECISIONES', m.decisiones);
  vinetas(
    'ACUERDOS',
    m.acuerdos.map(
      (a) =>
        `${a.descripcion} · ${a.responsable?.nombre ?? a.textoResponsable ?? 'sin responsable'}${a.fechaCompromiso ? ` · ${a.fechaCompromiso}` : ''} · prioridad ${PRIORIDAD_LABEL[a.prioridad].toLowerCase()}`,
    ),
  );
  vinetas('PENDIENTES SIN RESPONSABLE', m.pendientes);
  vinetas('PREGUNTAS ABIERTAS', m.preguntasAbiertas);
  vinetas('RIESGOS Y BLOQUEOS', m.riesgos.map((r) => (r.mitigacion ? `${r.riesgo} (mitigación: ${r.mitigacion})` : r.riesgo)));
  vinetas('CIFRAS Y DATOS', m.cifras.map((c) => (c.contexto ? `${c.dato}: ${c.contexto}` : c.dato)));
  vinetas('LECCIONES', m.lecciones);
  vinetas('PRÓXIMOS PASOS', m.proximosPasos);
  vinetas(
    'SEGUIMIENTO DE LA REUNIÓN ANTERIOR',
    m.seguimiento.map((s) => `${s.acuerdo}: ${ESTADO_PREVIO_LABEL[s.estado]}${s.detalle ? ` — ${s.detalle}` : ''}`),
  );
  return bloques.join('\n\n');
}

/** Lo que una persona puede corregir del borrador antes de mandarlo. Lo demás (acuerdos, seguimiento) tiene su propio flujo. */
export type EdicionMinuta = {
  resumenEjecutivo?: unknown;
  loMasImportante?: unknown;
  decisiones?: unknown;
  pendientes?: unknown;
  preguntasAbiertas?: unknown;
  proximosPasos?: unknown;
  /** Por posición: se corrigen los temas que ya hay; no se agregan ni se quitan. */
  temas?: unknown;
};

const TOPE_RENGLONES = 40;
const corta = (v: unknown, tope: number): string => String(v ?? '').trim().slice(0, tope);
const renglones = (v: unknown, previo: string[]): string[] =>
  Array.isArray(v) ? textos(v).map((t) => t.slice(0, 800)).slice(0, TOPE_RENGLONES) : previo;

/**
 * Aplica las correcciones hechas a mano sobre el borrador de la IA. No llama a la IA ni cuesta:
 * solo limpia y guarda. Un campo que no viene se queda como estaba; el resumen no puede quedar vacío.
 */
export function aplicarEdicionMinuta(m: Minuta, e: EdicionMinuta, ahora: Date = new Date()): Minuta {
  const resumen = e.resumenEjecutivo === undefined ? m.resumenEjecutivo : corta(e.resumenEjecutivo, 6000);
  if (!resumen) throw new Error('El resumen no puede quedar vacío.');
  const cambiosTemas = Array.isArray(e.temas) ? (e.temas as Array<Record<string, unknown> | null>) : [];
  const temas = m.temas.map((t, i) => {
    const c = cambiosTemas[i];
    if (!c || typeof c !== 'object') return t;
    return {
      ...t,
      titulo: c.titulo === undefined ? t.titulo : corta(c.titulo, 200) || t.titulo,
      resumen: c.resumen === undefined ? t.resumen : corta(c.resumen, 2000),
      puntos: renglones(c.puntos, t.puntos),
      conclusion: c.conclusion === undefined ? t.conclusion : corta(c.conclusion, 1200) || null,
    };
  });
  return {
    ...m,
    resumenEjecutivo: resumen,
    loMasImportante: renglones(e.loMasImportante, m.loMasImportante),
    temas,
    decisiones: renglones(e.decisiones, m.decisiones),
    pendientes: renglones(e.pendientes, m.pendientes),
    preguntasAbiertas: renglones(e.preguntasAbiertas, m.preguntasAbiertas),
    proximosPasos: renglones(e.proximosPasos, m.proximosPasos),
    editadaAt: ahora.toISOString(),
  };
}


// ── Asuntos: una junta que pasa de una empresa a otra (Adam, 16-12-2026) ─────────

function clave(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Los asuntos de la minuta, en orden. Las minutas anteriores sin asuntos dan lista vacía. */
export function asuntosDe(m: Minuta): string[] {
  const vistos = new Map<string, string>();
  for (const a of m.asuntos ?? []) if (a.nombre && !vistos.has(clave(a.nombre))) vistos.set(clave(a.nombre), a.nombre);
  for (const t of m.temas) if (t.asunto && !vistos.has(clave(t.asunto))) vistos.set(clave(t.asunto), t.asunto);
  return [...vistos.values()];
}

/**
 * La parte de la minuta de un solo asunto, para su propio PDF: su resumen, sus temas y sus acuerdos. Lo que no
 * trae asunto (decisiones, cifras, riesgos sueltos) no se copia: podría ser del otro asunto. `null` si no existe.
 */
export function minutaDeAsunto(m: Minuta, asunto: string): Minuta | null {
  const k = clave(asunto);
  const nombre = asuntosDe(m).find((a) => clave(a) === k);
  if (!nombre) return null;
  const resumen = (m.asuntos ?? []).find((a) => clave(a.nombre) === k)?.resumen ?? '';
  const temas = m.temas.filter((t) => clave(t.asunto) === k);
  return {
    ...m,
    tituloSugerido: m.tituloSugerido ? `${m.tituloSugerido} · ${nombre}` : nombre,
    descripcion: resumen || m.descripcion,
    resumenEjecutivo: resumen,
    asuntos: [{ nombre, resumen }],
    loMasImportante: [],
    temas,
    decisiones: [],
    acuerdos: m.acuerdos.filter((a) => clave(a.asunto) === k),
    pendientes: [],
    preguntasAbiertas: [],
    riesgos: [],
    cifras: [],
    proximosPasos: [],
    lecciones: [],
    seguimiento: [],
  };
}
