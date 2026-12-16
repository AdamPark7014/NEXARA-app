/**
 * Soporte del Asistente NEXARA, parte 1: qué le están contando, sin IA.
 *
 * Adam (16-12-2026): «luego me escriben: oye, Adam, registré mi entrada, pero no se vio en la plataforma. Oye, Adam,
 * mi app se trabó y mi evidencia no sé qué… que les responda… que detecte cuando sí sea algún tema real de la
 * plataforma» y «que puedan vaciar todas sus recomendaciones».
 *
 * Aquí solo se reconoce el mensaje: un reporte de falla (de qué parte, de qué día, a qué hora dice), una sugerencia
 * (y si quiere quitar un control) o el seguimiento de un reporte («sí la registré, a las 8:50»). Comprobarlo contra
 * los registros es de `soporte.service.ts`. Puro: sin Nest ni Prisma.
 */
import { normalizarTexto } from '../texto.js';
import { controlQueQuita, type ControlProtegido } from './controles-protegidos.js';

export type TemaSoporte = 'asistencia' | 'evidencia' | 'actividad' | 'viaticos' | 'cotizacion' | 'app' | 'otro';

export type ReporteDetectado = {
  tema: TemaSoporte;
  /** En asistencia: qué dice que registró. */
  marca: 'entrada' | 'salida' | null;
  /** De qué día habla: 0 hoy, 1 ayer, 2 antier. */
  diasAtras: 0 | 1 | 2;
  /** La hora que dijo («a las 8:50»), en minutos del día. */
  minutoDicho: number | null;
};

/** Algo no quedó, no se ve o no deja: verbos que solo se usan cuando algo salió mal. */
const NO_QUEDO =
  /\bno (?:se |me |nos |les? )?(?:vio|ve|ven|aparece|aparecen|aparecio|aparecieron|guardo|guarda|guardan|guardaron|subio|sube|suben|subieron|envio|envia|cargo|carga|cargan|cargaron|sincronizo|sincroniza|reflejo|refleja|actualizo|actualiza|abre|abrio|funciona|funciono|sirve|sirvio|jala|jalo|responde|respondio)\b/;
const NO_SE_REGISTRO = /\bno se (?:registro|registra|registraron|mando|manda|mandaron|marco|marca)\b/;
const NO_ME_DEJA = /\bno (?:me|nos|le) (?:deja|dejo|dejan|permite|permitio|sale|salio|llega|llego)\b/;
const SE_TRABO =
  /\bse (?:me |nos |le )?(?:trabo|traba|cerro|cierra|congelo|congela|cayo|cae|borro|borra|borraron|perdio|pierde|perdieron|pasmo|colgo|cuelga|quedo (?:cargando|pasmad[oa]|trabad[oa]|colgad[oa]|pegad[oa]|en blanco)|queda (?:cargando|pasmad[oa]|trabad[oa]|colgad[oa]|pegad[oa]|en blanco))\b/;
const DA_ERROR = /\b(?:marca|marco|sale|salio|da|dio|manda|mando|aparece|aparecio|tira|tiro|arroja|arrojo)(?: un| el)? (?:error|fallo|falla)\b/;
const SISTEMA = '(?:app|aplicacion|plataforma|sistema|pagina|modulo|nexara)';
const SISTEMA_FALLA = new RegExp(
  `\\b${SISTEMA}\\b.*\\b(?:error|bug|falla|fallo|fallando|trabad[oa]|caid[oa])\\b|\\b(?:error|bug|falla|fallo|fallando)\\b.*\\b${SISTEMA}\\b`,
);
const HICE_PERO_NO =
  /\b(?:registre|cheque|subi|mande|envie|capture|guarde|marque|hice|termine|finalice|cerre|inicie|llene|solicite|pedi)\b.*\b(?:pero|y) no\b/;
const FALLAS = [NO_QUEDO, NO_SE_REGISTRO, NO_ME_DEJA, SE_TRABO, DA_ERROR, SISTEMA_FALLA, HICE_PERO_NO];

/** Preguntas de «¿y si…?»: piden la regla, no reportan nada. */
const HIPOTETICA = /^(?:y )?(?:que pasa si|que pasaria si|que hago si|como se si|como saber si|si no )\b/;

const EVIDENCIA = /\b(?:evidencia|evidencias|foto|fotos|hoja de servicio|hojas de servicio)\b/;
const ASISTENCIA = /\b(?:entrada|salida|checar|checada|checadas|cheque|chece|asistencia|jornada|retardo|falta)\b/;
const VIATICOS = /\b(?:viatico|viaticos|gasto|gastos|comprobante|comprobantes|caja chica)\b/;
const COTIZACION = /\b(?:cotizacion|cotizaciones|cotizar)\b/;
const ACTIVIDAD = /\b(?:actividad|actividades|tarea|tareas|orden de trabajo|iniciar|finalizar|pausar|reanudar)\b/;

function temaDe(n: string): TemaSoporte {
  if (EVIDENCIA.test(n)) return 'evidencia';
  if (ASISTENCIA.test(n)) return 'asistencia';
  if (VIATICOS.test(n)) return 'viaticos';
  if (COTIZACION.test(n)) return 'cotizacion';
  if (ACTIVIDAD.test(n)) return 'actividad';
  return new RegExp(`\\b${SISTEMA}\\b`).test(n) || SE_TRABO.test(n) ? 'app' : 'otro';
}

/** La hora que escribió la persona, en minutos del día («a las 8:50», «9 de la mañana», «7 pm», «08:05»). */
export function minutoDicho(texto: string): number | null {
  const t = String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  const m =
    /\b(?:a|como a|tipo|eran|fue a|desde) las? (\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.? ?m\.?|p\.? ?m\.?|de la manana|de la tarde|de la noche)?/.exec(t) ??
    /\b(\d{1,2})[:.](\d{2})\s*(am|pm|a\.? ?m\.?|p\.? ?m\.?|de la manana|de la tarde|de la noche)?/.exec(t) ??
    /\b(\d{1,2})()\s*(am|pm|a\.? ?m\.?|p\.? ?m\.?|de la manana|de la tarde|de la noche)\b/.exec(t);
  if (!m) return null;
  let hora = Number(m[1]);
  const minuto = m[2] ? Number(m[2]) : 0;
  if (hora > 23 || minuto > 59) return null;
  const sufijo = (m[3] ?? '').replace(/[ .]/g, '');
  const tarde = sufijo === 'pm' || sufijo === 'delatarde' || sufijo === 'delanoche';
  if (tarde && hora < 12) hora += 12;
  if ((sufijo === 'am' || sufijo === 'delamanana') && hora === 12) hora = 0;
  return hora * 60 + minuto;
}

/** Un reporte de que algo falló, o `null`. `pregunta` ya viene sin la mención al asistente. */
export function detectarReporte(pregunta: string): ReporteDetectado | null {
  const n = normalizarTexto(pregunta);
  if (!n || HIPOTETICA.test(n)) return null;
  if (!FALLAS.some((f) => f.test(n))) return null;
  const tema = temaDe(n);
  return {
    tema,
    marca: tema !== 'asistencia' ? null : /\bsalida\b/.test(n) ? 'salida' : /\b(?:entrada|llegada|llegue|entre)\b/.test(n) ? 'entrada' : null,
    diasAtras: /\b(?:antier|anteayer|antes de ayer)\b/.test(n) ? 2 : /\bayer\b/.test(n) ? 1 : 0,
    minutoDicho: minutoDicho(pregunta),
  };
}

/** Así empieza quien propone algo. Sobre el texto normalizado. */
const PROPONE =
  /\b(?:sugiero|sugerimos|sugerencia|sugerencias|propongo|proponemos|recomiendo que|les recomiendo|(?:tengo|traigo|va|ahi va|aqui va) una (?:idea|propuesta|recomendacion)|mi (?:idea|propuesta|recomendacion) es|seria (?:bueno|mejor|util|genial|padre|ideal)|estaria (?:bien|bueno|padre|mejor|genial|chido)|deberian|deberia (?:tener|poder|haber|permitir|dejar|avisar|mostrar|ser)|podrian|pueden (?:agregar|poner|quitar|hacer)|quiten|quitenle|quitale|(?<!se )quita (?:la|el|lo|los|las|eso)|eliminen|que ya no (?:pida|pidan|sea|sean|tengamos|nos pida|se pida)|me gustaria que|nos gustaria que|ojala|hace falta que|falta que|agreguen|pongan|hagan que|mejoren)\b/;
/** Quien propone sin rodeos: gana aunque la frase empiece como pregunta. */
const PROPONE_CLARO = /\b(?:sugiero|sugerimos|propongo|proponemos)\b/;
/** Una duda («¿dónde veo…?», «¿cuándo…?») no es una sugerencia aunque nombre una. */
const DUDA = /^(?:y )?(?:como|donde|en donde|cuando|cuanto|cuantos|cual|cuales|quien|quienes|que es|para que|por que)\b/;

/** Una sugerencia para la plataforma y, si quiere quitar un control, cuál. `null` si no es sugerencia. */
export function detectarSugerencia(pregunta: string): { control: ControlProtegido | null } | null {
  const n = normalizarTexto(pregunta);
  if (!n || !PROPONE.test(n)) return null;
  if (DUDA.test(n) && !PROPONE_CLARO.test(n)) return null;
  return { control: controlQueQuita(n) };
}

const INSISTE =
  /\b(?:insisto|te lo juro|lo juro|de verdad|en serio|claro que si|si lo hice|si la hice|si lo registre|si la registre|si cheque|si chece|si lo subi|si las subi|si lo mande|si la mande|tengo captura|tengo foto|tengo prueba|tengo evidencia|tengo testigos?)\b/;
const TELEFONO = /\b(?:samsung|motorola|moto|iphone|xiaomi|redmi|huawei|oppo|honor|android|celular|telefono|tablet|computadora|laptop|navegador|chrome)\b/;

/**
 * ¿Parece la respuesta a «dime a qué hora y desde qué teléfono»? Solo se usa cuando la persona tiene un reporte
 * abierto de hace unos minutos; por sí sola no dice nada.
 */
export function esSeguimiento(pregunta: string): boolean {
  const n = normalizarTexto(pregunta);
  if (!n || n.split(' ').length > 40) return false;
  return INSISTE.test(n) || minutoDicho(pregunta) != null || (TELEFONO.test(n) && /\b(?:desde|con|en|mi|fue)\b/.test(n));
}
