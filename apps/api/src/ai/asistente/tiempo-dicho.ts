/**
 * El tiempo que pidieron, dicho como sea (Adam, 21-12-2026: «no les está dando el tiempo también solicitado»).
 *
 * Antes solo contaba si el texto decía «horas», «minutos» o «jornada»: «de 8 a 3», «tienen hasta las 2» o «se avientan
 * todo el día» se perdían y quedaba el tiempo de la tabla. Aquí se lee en código; la IA solo confirma. Puro, con pruebas.
 */
import { numerosADigitos } from './cantidades-dichas.js';

export type TiempoDicho =
  /** Minutos dichos («3 horas y media»). */
  | { tipo: 'minutos'; min: number }
  /** De una hora a otra («de 8 a 3»). */
  | { tipo: 'rango'; min: number; inicio: string; fin: string; partido?: boolean }
  /** Hasta una hora, desde la de inicio («tienen hasta las 2»). */
  | { tipo: 'hasta'; fin: string }
  /** La jornada completa de quien lo hace. */
  | { tipo: 'jornada' };

const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

const HORA = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|a\\.m\\.|pm|p\\.m\\.|de la manana|de la tarde|de la noche)?';
/** Después de «de 2 a 4» no puede venir lo que se cuenta («cámaras», «metros»); un verbo, un nombre o un día sí. */
const NO_ES_PLURAL = 'los|las|nos|les|lunes|martes|miercoles|jueves|viernes|hrs|horas|ulises|andres|carlos|luis|jesus|marcos|nicolas|tomas|moises|lucas|matias|elias|isaias|mercedes|lourdes|dolores|ines|iris|doris|gladys';
const NO_SE_CUENTA = `(?!\\s*(?:m|mts?|gb|tb|mp|metro|(?!(?:${NO_ES_PLURAL})\\b)[a-z]+s)\\b)(?!\\d)`;
/** «Ampliar de 8 a 16», «subir de 2 a 4»: son cantidades. */
const CAMBIA_CANTIDAD = /\b(ampli|sub|baj|aument|reduc|crec|migr)\w*\s+(?:\w+\s+){0,3}$/;
const RANGO = new RegExp(`\\b(?:de|desde|entre)\\s+(?:las?\\s+)?${HORA}\\s*(?:a|hasta|y)\\s+(?:las?\\s+)?${HORA}${NO_SE_CUENTA}`, 'g');
const ENTRA_Y_SALE = new RegExp(`\\b(?:entran?|empiezan?|llegan?)\\s+a\\s+las?\\s+${HORA}\\s*,?\\s*(?:y\\s+)?(?:me\\s+|se\\s+)?(?:salen?|terminan?|acaban?)\\s+a\\s+las?\\s+${HORA}`, 'g');
const HASTA = new RegExp(`\\b(?:hasta|terminan?|acaban?)\\s+(?:a\\s+)?las?\\s+${HORA}`, 'g');
/** «A las 8:30… y salen a la 1:15»: es la salida solo si antes dijeron otra hora y no dicen a dónde salen. */
const SALEN = new RegExp(`\\ba\\s+las?\\s+\\d[^]*?(\\bsalen?\\s+a\\s+las?\\s+${HORA})(?!\\s*(?:a|hacia|rumbo|para)\\b)`);
const JORNADA = /\b(todo el dia|todo el santo dia|toda la jornada|(?:la |una )?jornada completa|(?:el |un )?dia completo|el dia entero)\b/;
const MEDIO_DIA = /(?<!\b(?:a|al|para|hasta el|antes del|despues del)\s)\bmedio dia\b/;
const HORAS = /(?<!\b(?:en|cada|dentro de|a las|de las)\s)\b(\d{1,2}(?:[.,]5)?)\s*(?:horas?|hrs?|h)\b(\s+y\s+(?:media|cuarto|(\d{1,2})\s*min(?:utos?)?))?/g;
const HORA_Y_MEDIA = /\b(?:una\s+)?hora\s+y\s+(media|cuarto)\b/;
const UNA_HORA = /(?<!\b(?:en|dentro de|media)\s)\b(?:una|1)\s+hora\b(?!\s+y\s)/;
const MEDIA_HORA = /\bmedia\s+hora\b/;
const MINUTOS = /(?<!\b(?:en|cada|y)\s)\b(\d{1,3})\s*min(?:utos?)?\b/g;

/** Sin am ni pm, en horario de trabajo: de 1 a 6 es la tarde. */
function minutosDe(h: string, m: string | undefined, sufijo: string | undefined): number | null {
  let n = Number(h);
  const min = Number(m ?? 0);
  if (n > 23 || min > 59) return null;
  const tarde = sufijo ? /p|tarde|noche/.test(sufijo) : n >= 1 && n <= 6;
  if (tarde && n < 12) n += 12;
  if (sufijo && /^a|manana/.test(sufijo) && n === 12) n = 0;
  return n * 60 + min;
}

/** «a la una y media» → «a la 1:30», «cuarto para las 4» → «las 3:45», «noventa minutitos» → «90 minutos». */
function conHorasClaras(t: string): string {
  return t
    .replace(/\bla una\b/g, 'la 1')
    .replace(/\b((?:de|desde)\s+(?:las?\s+)?\d{1,2}(?::\d{2})?\s+(?:a|hasta))\s+una\b/g, '$1 1')
    .replace(/\b(5|10|20|25) para las? (\d{1,2})\b/g, (_x, n, h) => `las ${Number(h) === 1 ? 12 : Number(h) - 1}:${60 - Number(n)}`)
    .replace(/\b(?:(una|\d{1,2}) )?hor(?:a|ita)s? (?:con |y )?([1-5][05])(?: min(?:uto)?s?)?(?=\s*(?:$|[,.;)]|no\b|y\b|para\b|en\b))/g, (_x, h, m) => `${(!h || h === 'una' ? 1 : Number(h)) * 60 + Number(m)} minutos`)
    .replace(/\b(\d{1,2}) y (media|cuarto)\b/g, (_x, h, q) => `${h}:${q === 'media' ? '30' : '15'}`)
    .replace(/\b(?:un )?cuarto para las (\d{1,2})\b/g, (_x, h) => `las ${Number(h) === 1 ? 12 : Number(h) - 1}:45`)
    .replace(/\bminutitos?\b/g, 'minutos')
    .replace(/\bhorita\b/g, 'hora')
    .replace(/\bhoritas\b/g, 'horas');
}

/** Todos los tiempos que trae un texto. Con más de uno, quien llama decide de quién es cada cual. */
export function tiemposDichos(texto: string | null | undefined): TiempoDicho[] {
  let t = conHorasClaras(numerosADigitos(texto).replace(/\bmediodia\b/g, 'las 12').replace(/\s+/g, ' '));
  const salida: TiempoDicho[] = [];
  const original = t;
  let finAnterior = -1;
  const rango = (todo: string, ...x: any[]): string => {
    const [h1, m1, s1, h2, m2, s2, donde] = x as [string, string, string, string, string, string, number];
    // «entre 3 y 4» sin «las» no es horario.
    if (/^entre\s+\d/.test(todo) || /^de\s+\d+\s+y\s/.test(todo) || CAMBIA_CANTIDAD.test(original.slice(0, donde))) return todo;
    const a = minutosDe(h1, m1, s1);
    let b = minutosDe(h2, m2, s2);
    if (a == null || b == null) return todo;
    if (b <= a && b + 720 < 1440) b += 720;
    if (b <= a) return todo;
    // «De 9 a 1 y de 3 a 6»: un solo horario con la comida en medio.
    const previo = salida[salida.length - 1];
    if (previo?.tipo === 'rango' && finAnterior >= 0 && /^\s*,?\s*(?:y|luego|y luego|y despues)?\s*$/.test(original.slice(finAnterior, donde)) && aMin(previo.fin) <= a) {
      Object.assign(previo, { min: previo.min + b - a, fin: hm(b), partido: true });
    } else salida.push({ tipo: 'rango', min: b - a, inicio: hm(a), fin: hm(b) });
    finAnterior = donde + todo.length;
    return ' '.repeat(todo.length);
  };
  t = t.replace(RANGO, rango);
  t = t.replace(ENTRA_Y_SALE, rango);
  t = t.replace(HASTA, (todo, h, m, s) => {
    const f = minutosDe(h, m, s);
    if (f == null) return todo;
    salida.push({ tipo: 'hasta', fin: hm(f) });
    return ' ';
  });
  const salen = SALEN.exec(t);
  const fin = salen ? minutosDe(salen[2]!, salen[3], salen[4]) : null;
  if (salen && fin != null && !salida.length) {
    salida.push({ tipo: 'hasta', fin: hm(fin) });
    t = t.replace(salen[1]!, ' ');
  }
  if (JORNADA.test(t)) salida.push({ tipo: 'jornada' });
  if (MEDIO_DIA.test(t)) salida.push({ tipo: 'minutos', min: 240 });
  const yMedia = HORA_Y_MEDIA.exec(t);
  // «3 horas y media» trae número antes; «hora y media» no.
  if (yMedia && !/\d\s*$/.test(t.slice(0, yMedia.index))) salida.push({ tipo: 'minutos', min: yMedia[1] === 'media' ? 90 : 75 });
  t = t.replace(HORAS, (_todo, n, resto, mins) => {
    const extra = !resto ? 0 : /media/.test(resto) ? 30 : /cuarto/.test(resto) ? 15 : Number(mins);
    const min = Math.round(Number(String(n).replace(',', '.')) * 60) + extra;
    if (min >= 5 && min <= 24 * 60) salida.push({ tipo: 'minutos', min });
    return ' ';
  });
  if (MEDIA_HORA.test(t)) salida.push({ tipo: 'minutos', min: 30 });
  else if (!yMedia && UNA_HORA.test(t)) salida.push({ tipo: 'minutos', min: 60 });
  for (const m of t.matchAll(MINUTOS)) if (Number(m[1]) >= 5) salida.push({ tipo: 'minutos', min: Number(m[1]) });
  return salida;
}

/** «2 días», «en tres días», «durante una semana»: cuántos días dura. null si no lo dicen. */
export function diasDichos(texto: string | null | undefined): number | null {
  const t = numerosADigitos(texto);
  // Los días que lleva fallando, los de grabación o los de anticipación no son lo que dura el trabajo.
  const m = /(?<!\b(?:dentro de|hace|cada|ultimos|(?:llev|guard|grab|respald|reten|almacen|conserv|venc|falt)\w*)\s(?:(?:como|unos|mas de|menos de|solo|los|en|ya|hasta|al menos|por lo menos|minimo)\s)*)\b(\d{1,2})\s+dias?\b(?!\s+(?:antes|despues|sin|atras|de (?!trabajo|chamba|instalacion|obra|jornada|mantenimiento)))/.exec(t);
  if (m) return Number(m[1]) >= 1 && Number(m[1]) <= 30 ? Number(m[1]) : null;
  return /\b(?:toda la|durante la|durante una) semana\b/.test(t) ? 5 : null;
}

/** «Solo ese día», «en un solo día»: ya contestaron que no se reparte. */
export function pidenUnSoloDia(texto: string | null | undefined): boolean {
  return /\b(solo (ese|este|un|el|hoy|manana)|un solo dia|el mismo dia|en un dia|nada mas (ese|este|un) dia)\b/.test(numerosADigitos(texto).replace(/\b1 dia\b/g, 'un dia'));
}

/** El tiempo pedido en minutos, ya con la jornada de quien lo hace. null si con esto no alcanza a saberse. */
export function minutosPedidos(t: TiempoDicho, x: { jornadaMin: number; horaInicio: string | null }): number | null {
  if (t.tipo === 'jornada') return x.jornadaMin;
  // Un horario de más de 8 h trae la hora de comida: «de 8 a 5» son 8 h de trabajo.
  if (t.tipo === 'rango') return t.min - (t.min > 480 && !t.partido ? 60 : 0);
  if (t.tipo === 'minutos') return t.min;
  if (!x.horaInicio) return null;
  const a = aMin(x.horaInicio);
  let b = aMin(t.fin);
  if (b <= a) b += 720;
  return b > a && b < 1440 ? b - a - (b - a > 480 ? 60 : 0) : null;
}
