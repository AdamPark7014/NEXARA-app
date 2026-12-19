/**
 * El cuerpo del informe que arma Nexi con las actividades de un tema (cliente, proyecto o sitio). Se lee como lo
 * contaría una persona del equipo («En los últimos 30 días en IPADE instalamos 17 cámaras y tendimos 300 metros de
 * tubería…»), no como una lista de folios. Todo sale de los datos con reglas; la IA, si está, solo reescribe el párrafo
 * de arriba. Escribe en el formato de Documentos (`## ` apartado, `- ` viñeta), así el PDF sale con la misma portada y
 * hoja que una cotización. Puro.
 */
import { createHash } from 'node:crypto';

export type ActividadResumen = {
  anNumber: string;
  titulo: string;
  estatus: string;
  responsable: string | null;
  fechaAsignacion: Date;
  fechaFinalizacion: Date | null;
  limite: Date | null;
  proyecto: string | null;
  sitio: string | null;
  /** Nombre del tipo del catálogo («Instalación», «Preventivo»); null en las viejas sin tipo. */
  tipo?: string | null;
};

/** Lo que quedó hecho en sitio: equipos de las actividades y material que salió del almacén para ellas. */
export type Logros = {
  /** Por familia del catálogo de equipos (`camaras`, `red`, `cableado`…). `metros` solo en cableado. */
  equipos: Array<{ familia: string; nombre: string; cantidad: number; metros: number }>;
  /** Material despachado a las actividades, ya sumado por producto. */
  materiales: Array<{ nombre: string; cantidad: number; unidad: string | null }>;
  /** Fotos de evidencia subidas en esas actividades. */
  fotos?: number;
};

export const SIN_LOGROS: Logros = { equipos: [], materiales: [], fotos: 0 };

const conFotos = (logros: Logros, n: number) => (logros.fotos ? `, ${n === 1 ? 'documentado' : 'documentados'} con ${NUM.format(logros.fotos)} ${logros.fotos === 1 ? 'foto' : 'fotos'} de evidencia` : '');

export type GrupoEstatus = 'terminadas' | 'revision' | 'curso' | 'canceladas';

/** Estatus de Core → grupo del informe. Lo que no se reconoce cuenta como «en curso». */
export function grupoDe(estatus: string): GrupoEstatus {
  const e = estatus.toUpperCase();
  if (/CANCEL/.test(e)) return 'canceladas';
  if (/FINALIZ|COMPLET|CERRAD|TERMINAD|APROBAD/.test(e)) return 'terminadas';
  if (/VALID|REVIS/.test(e)) return 'revision';
  return 'curso';
}

/** Hecho = terminado o esperando que revisen las evidencias: el trabajo en sitio ya se hizo. */
export const esHecha = (a: { estatus: string }) => {
  const g = grupoDe(a.estatus);
  return g === 'terminadas' || g === 'revision';
};

const FECHA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'America/Mexico_City' });
const FECHA_LARGA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });
const NUM = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });

export type Cifras = { total: number; terminadas: number; revision: number; curso: number; canceladas: number; vencidas: number; personas: string[] };

export function cifrasDe(filas: ActividadResumen[], ahora: Date = new Date()): Cifras {
  const c: Cifras = { total: filas.length, terminadas: 0, revision: 0, curso: 0, canceladas: 0, vencidas: 0, personas: [] };
  const personas = new Map<string, number>();
  for (const a of filas) {
    const g = grupoDe(a.estatus);
    c[g] += 1;
    if (g === 'curso' && a.limite && a.limite < ahora) c.vencidas += 1;
    if (a.responsable) personas.set(a.responsable, (personas.get(a.responsable) ?? 0) + 1);
  }
  c.personas = [...personas.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p);
  return c;
}

// ───────────────────────── palabras ─────────────────────────

/** «Hoy», «Este mes», «En los últimos 30 días», «En 2026», «Desde que hay registro». */
export function arranqueDe(periodo: string): string {
  const p = periodo.trim();
  if (/^últimos /.test(p)) return `En los ${p}`;
  if (/^\d{4}$/.test(p)) return `En ${p}`;
  if (p === 'todo el historial') return 'Desde que hay registro';
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/** Minúscula inicial salvo siglas: «Cámara» → «cámara», «NVR» y «UTP» se quedan. */
export function minusculaInicial(x: string): string {
  return /^\p{Lu}{2}/u.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1);
}

/** Plural de un nombre en español, sobre su primera palabra («Cámara domo» → «cámaras domo»). Las siglas no cambian. */
export function plural(nombre: string, n: number): string {
  const bajo = minusculaInicial(nombre);
  if (n === 1) return bajo;
  const [primera, ...resto] = bajo.split(' ');
  let p = primera;
  if (/s$/.test(primera) || /^\p{Lu}{2,}$/u.test(primera)) p = primera;
  else if (/ón$/.test(primera)) p = `${primera.slice(0, -2)}ones`;
  else if (/[aeiouáéó]$/.test(primera)) p = `${primera}s`;
  else if (/z$/.test(primera)) p = `${primera.slice(0, -1)}ces`;
  else p = `${primera}es`;
  return [p, ...resto].join(' ');
}

const cuenta = (n: number, nombre: string) => `${NUM.format(n)} ${plural(nombre, n)}`;

/** Para tipos cuyo nombre ya va en plural («Pruebas y puesta en marcha»): «1 trabajo de pruebas y puesta en marcha». */
const cuentaTipo = (n: number, tipo: string) =>
  /s$/.test(tipo.split(' ')[0])
    ? `${NUM.format(n)} ${n === 1 ? 'trabajo' : 'trabajos'} de ${minusculaInicial(tipo)}`
    : cuenta(n, tipo);

/** Cómo se dice cada familia de equipo en una frase. */
const FAMILIA_EN_PALABRAS: Record<string, string> = {
  camaras: 'cámara',
  grabacion: 'equipo de grabación',
  acceso: 'equipo de control de acceso',
  alarmas: 'dispositivo de alarma',
  red: 'equipo de red',
  computo: 'equipo de cómputo',
  energia: 'equipo de respaldo de energía',
  otros: 'equipo adicional',
};

/**
 * «instalamos 17 cámaras, 2 equipos de grabación y 4 equipos de red, y tendimos 300 metros de tubería».
 * Vacío si no hay equipos registrados.
 */
export function fraseDeEquipos(logros: Logros): string {
  const porFamilia = new Map<string, number>();
  const tendidos = new Map<string, number>();
  const piezasCableado = new Map<string, number>();
  for (const e of logros.equipos) {
    if (e.familia === 'cableado') {
      if (e.metros > 0) tendidos.set(e.nombre, (tendidos.get(e.nombre) ?? 0) + e.metros);
      else piezasCableado.set(e.nombre, (piezasCableado.get(e.nombre) ?? 0) + e.cantidad);
      continue;
    }
    porFamilia.set(e.familia, (porFamilia.get(e.familia) ?? 0) + e.cantidad);
  }
  const orden = Object.keys(FAMILIA_EN_PALABRAS);
  const instalados = [...porFamilia.entries()]
    .sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0]))
    .map(([f, n]) => cuenta(n, FAMILIA_EN_PALABRAS[f] ?? 'equipo adicional'));
  for (const [nombre, n] of piezasCableado) instalados.push(cuenta(n, nombre));
  const metros = [...tendidos.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([nombre, m]) => `${NUM.format(m)} ${m === 1 ? 'metro' : 'metros'} de ${minusculaInicial(nombre)}`);
  const partes: string[] = [];
  if (instalados.length) partes.push(`instalamos ${listaHumana(instalados)}`);
  if (metros.length) partes.push(`tendimos ${listaHumana(metros)}`);
  return partes.length === 2 ? `${partes[0]}, y ${partes[1]}` : partes.join('');
}

/**
 * El detalle por modelo para «Lo que hicimos»: «quedaron 11 cámaras domo, 6 cámaras bala, 1 NVR y 2 switches PoE, con
 * 640 metros de cable UTP y 300 metros de tubería». Vacío si no hay equipos.
 */
export function fraseDeEquiposDetalle(logros: Logros): string {
  const piezas = new Map<string, number>();
  const metros = new Map<string, number>();
  for (const e of logros.equipos) {
    if (e.familia === 'cableado' && e.metros > 0) metros.set(e.nombre, (metros.get(e.nombre) ?? 0) + e.metros);
    else piezas.set(e.nombre, (piezas.get(e.nombre) ?? 0) + e.cantidad);
  }
  const dichos = [...piezas.entries()].slice(0, 8).map(([nombre, n]) => cuenta(n, nombre));
  if (piezas.size > 8) dichos.push('otros equipos');
  const tendidos = [...metros.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([nombre, m]) => `${NUM.format(m)} ${m === 1 ? 'metro' : 'metros'} de ${minusculaInicial(nombre)}`);
  if (!dichos.length && !tendidos.length) return '';
  if (!dichos.length) return `tendimos ${listaHumana(tendidos)}`;
  return `quedaron ${listaHumana(dichos)}${tendidos.length ? `, con ${listaHumana(tendidos)}` : ''}`;
}

const ES_PIEZA = /^(pza|pzas|pieza|piezas|unidad|unidades|und|u|pz|servicio)\.?$/i;

/** «Del almacén salieron 12 cajas de conectores RJ45 y 3 bobinas de cable UTP». Vacío si no hubo salidas. */
export function fraseDeMateriales(logros: Logros, tope = 4): string {
  const m = [...logros.materiales].filter((x) => x.cantidad > 0).sort((a, b) => b.cantidad - a.cantidad);
  if (!m.length) return '';
  const dichos = m.slice(0, tope).map((x) => {
    const unidad = x.unidad?.trim();
    const que = minusculaInicial(x.nombre);
    if (!unidad || ES_PIEZA.test(unidad)) return `${NUM.format(x.cantidad)} ${x.cantidad === 1 ? 'pieza' : 'piezas'} de ${que}`;
    return `${NUM.format(x.cantidad)} ${plural(unidad, x.cantidad)} de ${que}`;
  });
  const mas = m.length > tope ? `, entre otros ${m.length - tope} materiales` : '';
  return `Del almacén salieron ${listaHumana(dichos)}${mas}.`;
}

/** «5 instalaciones, 4 preventivos y 3 levantamientos»: los tipos de lo hecho, del más común al menos. */
export function fraseDeTipos(filas: ActividadResumen[]): string {
  const n = new Map<string, number>();
  for (const a of filas) {
    const t = a.tipo?.trim() || 'otro trabajo';
    n.set(t, (n.get(t) ?? 0) + 1);
  }
  const lista = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // Con un solo tipo «otro trabajo» la frase no dice nada.
  if (lista.length === 1 && lista[0][0] === 'otro trabajo') return '';
  const dichos = lista.slice(0, 5).map(([t, k]) => cuentaTipo(k, t));
  if (lista.length > 5) dichos.push(`${lista.slice(5).reduce((s, [, k]) => s + k, 0)} más de otros tipos`);
  return listaHumana(dichos);
}

const PALABRAS_COMUNES = new Set(['DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'EN', 'Y', 'O', 'A', 'AL', 'PARA', 'CON', 'POR', 'UN', 'UNA', 'SU', 'SUS', 'QUE', 'SIN', 'SOLO', 'HOY', 'MAS', 'ENTRE']);

/** Un título escrito todo en mayúsculas se pasa a oración; las siglas cortas (CCTV, IPADE) se quedan. */
export function sinGritos(t: string): string {
  const letras = t.replace(/[^\p{L}]/gu, '');
  const mayus = t.replace(/[^\p{Lu}]/gu, '');
  if (letras.length < 12 || mayus.length / letras.length < 0.8) return t;
  const bajo = t
    .split(' ')
    .map((w) => (w.length > 1 && w.length <= 5 && /^\p{Lu}+$/u.test(w) && !PALABRAS_COMUNES.has(w) ? w : w.toLowerCase()))
    .join(' ');
  return bajo.charAt(0).toUpperCase() + bajo.slice(1);
}

/** Títulos en prosa, entre comillas: «Instalación caseta norte», «Cableado piso 3» y… */
function titulosEnProsa(filas: ActividadResumen[], tope: number): string {
  const limpios = filas.slice(0, tope).map((a) => {
    const t = sinGritos(a.titulo.replace(/\s+/g, ' ').trim());
    return `«${t.length > 70 ? `${t.slice(0, 67).trimEnd()}…` : t}»`;
  });
  return listaHumana(limpios);
}

const trabajos = (n: number) => `${NUM.format(n)} ${n === 1 ? 'trabajo' : 'trabajos'}`;

/** El párrafo de arriba sin IA: lo mismo que contaría alguien del equipo leyendo los datos. */
export function parrafoPorReglas(tema: string, periodo: string, c: Cifras, logros: Logros = SIN_LOGROS): string {
  const arranque = `${arranqueDe(periodo)} en ${tema}`;
  const equipos = fraseDeEquipos(logros);
  const hechas = c.terminadas + c.revision;
  const frases: string[] = [];
  const enRevision = (pre: string) =>
    c.revision ? `${pre}${c.revision === 1 ? 'uno espera' : `${c.revision} esperan`} la revisión de evidencias` : '';
  if (equipos) {
    frases.push(`${arranque} ${equipos}.`);
    if (hechas) frases.push(`En total cerramos ${trabajos(hechas)}${conFotos(logros, hechas)}${enRevision('; ')}.`);
  } else if (hechas) {
    frases.push(`${arranque} sacamos adelante ${trabajos(hechas)}${conFotos(logros, hechas)}${enRevision('; ')}.`);
  } else {
    frases.push(`${arranque} todavía no hay trabajos cerrados.`);
  }
  if (c.curso) {
    const tarde = !c.vencidas
      ? ''
      : c.vencidas === c.curso && c.curso > 1
        ? ' y todos ya pasaron su fecha límite'
        : `, ${c.vencidas === 1 ? 'uno ya pasó' : `${c.vencidas} ya pasaron`} su fecha límite`;
    frases.push(`${c.curso === 1 ? 'Queda 1 en marcha' : `Quedan ${c.curso} en marcha`}${tarde}.`);
  }
  return frases.join(' ');
}

const TOPE_ANEXO = 25;

/** El cuerpo completo del informe. `parrafo`: el de la IA o el de reglas. */
export function cuerpoDeResumen(p: {
  tema: string;
  periodo: string;
  filas: ActividadResumen[];
  parrafo: string;
  pedidoPor: string;
  logros?: Logros;
  ahora?: Date;
}): string {
  const ahora = p.ahora ?? new Date();
  const logros = p.logros ?? SIN_LOGROS;
  const c = cifrasDe(p.filas, ahora);
  const hechas = p.filas.filter(esHecha);
  const enCurso = p.filas.filter((a) => grupoDe(a.estatus) === 'curso');
  const vencidas = enCurso.filter((a) => a.limite && a.limite < ahora).sort((a, b) => a.limite!.getTime() - b.limite!.getTime());
  const canceladas = p.filas.filter((a) => grupoDe(a.estatus) === 'canceladas');

  // Lo que hicimos: tipos, equipos, material y lo más reciente, en prosa.
  const hicimos: string[] = [];
  if (hechas.length) {
    const tipos = fraseDeTipos(hechas);
    hicimos.push(`Cerramos ${trabajos(hechas.length)}${tipos ? `: ${tipos}` : ''}.`);
    const equipos = fraseDeEquiposDetalle(logros);
    if (equipos) hicimos.push(`En sitio ${equipos}.`);
    const material = fraseDeMateriales(logros);
    if (material) hicimos.push(material);
    if (logros.fotos) hicimos.push(`Todo quedó documentado con ${NUM.format(logros.fotos)} ${logros.fotos === 1 ? 'foto' : 'fotos'} de evidencia.`);
    const recientes = [...hechas].sort((a, b) => (b.fechaFinalizacion?.getTime() ?? 0) - (a.fechaFinalizacion?.getTime() ?? 0));
    // Segundo párrafo: lo reciente y lo que espera revisión.
    hicimos.push('\n\n');
    hicimos.push(`Lo más reciente: ${titulosEnProsa(recientes, 4)}.`);
    if (c.revision) {
      hicimos.push(
        c.revision === 1
          ? 'Uno de estos trabajos ya se hizo y espera que su jefe apruebe las evidencias para darlo por terminado.'
          : `${c.revision} de estos trabajos ya se hicieron y esperan que su jefe apruebe las evidencias para darlos por terminados.`,
      );
    }
  } else {
    hicimos.push('En este periodo todavía no se cerró ningún trabajo.');
  }

  // Lo que sigue.
  const sigue: string[] = [];
  if (enCurso.length) {
    const proximas = [...enCurso].sort((a, b) => (a.limite?.getTime() ?? Infinity) - (b.limite?.getTime() ?? Infinity));
    sigue.push(
      `${enCurso.length === 1 ? 'Sigue en marcha' : `Siguen en marcha ${enCurso.length} trabajos`}: ${titulosEnProsa(proximas, 4)}${enCurso.length > 4 ? ', entre otros' : ''}.`,
    );
    if (vencidas.length === 1) {
      sigue.push(`Ojo: ${titulosEnProsa(vencidas, 1)} tenía como límite el ${FECHA.format(vencidas[0].limite!)} y sigue abierto.`);
    } else if (vencidas.length > 1) {
      sigue.push(`Ojo: ${vencidas.length} ya pasaron su fecha límite; el más atrasado es ${titulosEnProsa(vencidas, 1)}.`);
    }
  } else {
    sigue.push('No quedan trabajos abiertos: todo lo de este periodo está cerrado o en revisión.');
  }
  if (canceladas.length) sigue.push(`${canceladas.length === 1 ? 'Se canceló 1 trabajo' : `Se cancelaron ${canceladas.length} trabajos`}.`);

  // Quién.
  const conteo = new Map<string, number>();
  for (const a of p.filas) if (a.responsable) conteo.set(a.responsable, (conteo.get(a.responsable) ?? 0) + 1);
  const gente = c.personas.slice(0, 8).map((x) => `${x} (${conteo.get(x)})`);
  const quien = gente.length
    ? `Participaron ${listaHumana(gente)}${c.personas.length > 8 ? ` y ${c.personas.length - 8} personas más` : ''}. Entre paréntesis, los trabajos a cargo de cada quien.`
    : '';

  // Anexo corto, al final, para quien quiera buscar un folio.
  const anexo = [...hechas, ...enCurso, ...canceladas].slice(0, TOPE_ANEXO).map((a) => {
    const g = grupoDe(a.estatus);
    const estado = g === 'terminadas' ? 'terminada' : g === 'revision' ? 'en revisión' : g === 'canceladas' ? 'cancelada' : 'en marcha';
    return `- ${a.anNumber} · ${a.titulo} — ${estado}${a.responsable ? `, ${a.responsable}` : ''}`;
  });
  if (p.filas.length > TOPE_ANEXO) anexo.push(`- …y ${p.filas.length - TOPE_ANEXO} más en Actividades.`);

  return [
    '## En pocas palabras',
    p.parrafo,
    '',
    '## Lo que hicimos',
    hicimos.join(' ').replace(/ ?\n\n ?/g, '\n\n'),
    '',
    '## Lo que sigue',
    sigue.join(' '),
    '',
    ...(quien ? ['## Quién lo hizo', quien, ''] : []),
    '## Folios para consulta',
    ...anexo,
    '',
    '## Nota',
    `Informe preparado por Nexi el ${FECHA_LARGA.format(ahora)} a pedido de ${p.pedidoPor}, con lo que su perfil permite ver en NEXARA Core (${p.periodo}). Los equipos y metros salen de lo que el equipo capturó en cada actividad.`,
  ].join('\n');
}

/** Lo que ve la IA: cifras, equipos y hasta 20 títulos cortos. Sin montos, teléfonos, correos ni nombres. ~300 tokens. */
export function entradaParaIA(tema: string, periodo: string, filas: ActividadResumen[], ahora: Date = new Date(), logros: Logros = SIN_LOGROS): string {
  const c = cifrasDe(filas, ahora);
  const hechas = filas.filter(esHecha);
  const titulos = filas.slice(0, 20).map((a) => `${grupoDe(a.estatus)}: ${a.titulo.slice(0, 70)}`);
  return [
    `Tema: ${tema}. Arranque: «${arranqueDe(periodo)}».`,
    `Cerrados ${c.terminadas + c.revision} (de ellos ${c.revision} esperan revisión de evidencias); en marcha ${c.curso}; vencidos ${c.vencidas}; cancelados ${c.canceladas}.`,
    `Tipos de lo cerrado: ${fraseDeTipos(hechas) || 'sin tipo'}.`,
    `En sitio: ${fraseDeEquipos(logros) || 'sin equipos capturados'}. Fotos de evidencia: ${logros.fotos ?? 0}.`,
    'Trabajos:',
    ...titulos,
  ].join('\n');
}

/** Llave de la memoria del párrafo: el mismo informe pedido dos veces no vuelve a la IA. */
export function huellaDe(tema: string, periodo: string, filas: ActividadResumen[], logros: Logros = SIN_LOGROS): string {
  const base = `${tema}|${periodo}|${filas.map((a) => `${a.anNumber}:${a.estatus}`).join(',')}|${fraseDeEquipos(logros)}`;
  return createHash('sha1').update(base).digest('hex');
}

export function listaHumana(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
}

/** Nombre de archivo sin acentos ni signos: `Informe-IPADE-2026-12-19.pdf`. */
export function nombreArchivo(tema: string, ahora: Date = new Date()): string {
  const limpio = tema
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(ahora);
  return `Informe-${limpio || 'Nexi'}-${dia}.pdf`;
}
