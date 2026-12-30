/**
 * Desempeño (Adam, prompts del 12 y 13-12-2026). Cálculo puro: no lee la base.
 *
 * - Se mide contra lo planeado: terminar antes del plan es alto rendimiento y después, bajo.
 *   Holgura de ±10 %: dentro es «en tiempo».
 * - Ranking por rango: instaladores y soporte se ven entre ellos; administrativos y mandos entre ellos;
 *   dirección (Christian) ve a todos.
 * - Quien no se mide (dirección, RH, la gestora de viáticos) no entra al ranking.
 * - Las reglas (holgura, mínimo para tener lugar, castigo de la «No cumplida», tope por actividad y qué
 *   roles son de campo) se ajustan en Parámetros › Desempeño. Sin ajuste rigen las de fábrica (`REGLAS_FABRICA`).
 */
import { HOLGURA } from '../projects/proyecto-planeacion.js';
import { isCeoEquivalentEmail, noSeMide } from '../common/platform-accounts.js';
import { LEGACY_TO_V2 } from '../common/rbac/roles.v2.js';

export type Grupo = 'campo' | 'mandos';

export const GRUPOS: Record<Grupo, { titulo: string; quienes: string }> = {
  campo: { titulo: 'Campo y soporte', quienes: 'Instaladores, técnicos y soporte' },
  mandos: { titulo: 'Administración y mandos', quienes: 'Administrativos, arquitectos, encargados y supervisión' },
};

export const ROLES_CAMPO_FABRICA: readonly string[] = ['ing_campo', 'ing_soporte'];

/** Claves viejas que todavía traen algunas cuentas: cuentan como su puesto de hoy. */
const ALIAS_ROL: Record<string, string> = { ...LEGACY_TO_V2, tecnico: 'ing_campo', instalador: 'ing_campo' };

/** La clave de rol como la entiende hoy el sistema (`field_engineer` → `ing_campo`). */
export function rolDeHoy(roleKey?: string | null): string {
  const rol = String(roleKey ?? '').trim().toLowerCase();
  return ALIAS_ROL[rol] ?? rol;
}

/** Lo que se ajusta en Parámetros › Desempeño. */
export type ReglasDesempeno = {
  /** Fracción arriba o abajo del plan que todavía es «en tiempo» (0.1 = ±10 %). */
  holgura: number;
  /** Mínimo de actividades medidas para tener lugar en el ranking; con menos sale abajo, sin lugar. */
  minimoMedidas: number;
  /** Una actividad aporta como máximo `tope` veces su plan y como mínimo 1/`tope`: un dato raro no manda. */
  tope: number;
  /** Una «No cumplida» cuenta como si hubiera tardado estas veces lo planeado (o lo real, si fue más). */
  castigoNoCumplida: number;
  /** Roles que compiten en «Campo y soporte»; los demás van en «Administración y mandos». */
  rolesCampo: readonly string[];
};

/** Las reglas aprobadas por Adam (12 y 13-12-2026). Rigen mientras nadie las ajuste. */
export const REGLAS_FABRICA: ReglasDesempeno = {
  holgura: HOLGURA,
  minimoMedidas: 3,
  tope: 3,
  castigoNoCumplida: 2,
  rolesCampo: ROLES_CAMPO_FABRICA,
};

/** Compatibilidad: el mínimo de fábrica. */
export const MINIMO_MEDIDAS = REGLAS_FABRICA.minimoMedidas;

const limitar = (n: number, min: number, max: number, porOmision: number) =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : porOmision;

/**
 * Arma las reglas con lo guardado en Parámetros. Lo que falte o venga fuera de rango cae al valor de fábrica:
 * un parámetro mal capturado no puede dejar el ranking sin sentido (holgura negativa, tope menor a 1…).
 */
export function reglasDesde(p: {
  holguraPct?: number | null;
  minimoMedidas?: number | null;
  tope?: number | null;
  castigoNoCumplida?: number | null;
  rolesCampo?: readonly string[] | null;
} | null | undefined): ReglasDesempeno {
  const f = REGLAS_FABRICA;
  if (!p) return f;
  const tope = limitar(Number(p.tope ?? f.tope), 1.5, 10, f.tope);
  const roles = (p.rolesCampo ?? []).map((r) => rolDeHoy(r)).filter(Boolean);
  return {
    holgura: limitar(Number(p.holguraPct ?? f.holgura * 100), 0, 50, f.holgura * 100) / 100,
    minimoMedidas: Math.round(limitar(Number(p.minimoMedidas ?? f.minimoMedidas), 1, 50, f.minimoMedidas)),
    tope,
    // El castigo nunca pasa del tope: una «No cumplida» no puede pesar más que el peor dato permitido.
    castigoNoCumplida: Math.min(tope, limitar(Number(p.castigoNoCumplida ?? f.castigoNoCumplida), 1, 10, f.castigoNoCumplida)),
    rolesCampo: roles.length ? [...new Set(roles)] : f.rolesCampo,
  };
}

export type Viewer = { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean };

export function grupoDeRol(roleKey?: string | null, reglas: ReglasDesempeno = REGLAS_FABRICA): Grupo {
  return reglas.rolesCampo.includes(rolDeHoy(roleKey)) ? 'campo' : 'mandos';
}

/** ¿Esta persona entra al ranking? */
export function seMide(u: { email?: string | null; roleKey?: string | null }): boolean {
  const rol = String(u.roleKey ?? '').trim().toLowerCase();
  if (rol === 'ceo' || rol === 'superadmin') return false;
  return !noSeMide(u);
}

export function veTodo(v: Viewer): boolean {
  const rol = String(v.roleKey ?? '').trim().toLowerCase();
  // RH (Tere) supervisa el cumplimiento de todos, un nivel abajo de Christian (Adam, 17-12-2026).
  return Boolean(v.isSuperAdmin) || rol === 'ceo' || rol === 'rh' || isCeoEquivalentEmail(v.email);
}

/** Los rankings que puede ver: dirección los dos; los demás, el de su rango. */
export function gruposVisibles(v: Viewer, reglas: ReglasDesempeno = REGLAS_FABRICA): Grupo[] {
  if (veTodo(v)) return ['campo', 'mandos'];
  return [grupoDeRol(v.roleKey, reglas)];
}

export type Resultado = 'ALTO' | 'EN_TIEMPO' | 'BAJO' | 'NO_CUMPLIDA' | 'SIN_PLAN' | 'SIN_TIEMPO';

export type ActividadMedible = {
  id: number;
  folio: string;
  titulo: string;
  dia: string;
  estatus: string;
  noCumplida: boolean;
  planMin: number | null;
  realMin: number | null;
};

export type ActividadMedida = ActividadMedible & {
  resultado: Resultado;
  /** (real − plan) / plan en %, redondeado. null si no se pudo medir. */
  desviacionPct: number | null;
  /** Lo que cuenta en el índice (con topes). */
  planCuenta: number;
  realCuenta: number;
};

export function medirActividad(a: ActividadMedible, reglas: ReglasDesempeno = REGLAS_FABRICA): ActividadMedida {
  const { holgura, tope, castigoNoCumplida } = reglas;
  const plan = a.planMin != null && a.planMin > 0 ? a.planMin : null;
  const real = a.realMin != null && a.realMin > 0 ? a.realMin : null;
  if (!plan) return { ...a, resultado: 'SIN_PLAN', desviacionPct: null, planCuenta: 0, realCuenta: 0 };
  if (a.noCumplida) {
    const r = Math.min(plan * tope, Math.max(real ?? 0, plan * castigoNoCumplida));
    return { ...a, resultado: 'NO_CUMPLIDA', desviacionPct: real ? Math.round(((real - plan) / plan) * 100) : null, planCuenta: plan, realCuenta: r };
  }
  if (!real) return { ...a, resultado: 'SIN_TIEMPO', desviacionPct: null, planCuenta: 0, realCuenta: 0 };
  const desviacion = (real - plan) / plan;
  const resultado: Resultado = desviacion < -holgura ? 'ALTO' : desviacion > holgura ? 'BAJO' : 'EN_TIEMPO';
  const realCuenta = Math.min(plan * tope, Math.max(plan / tope, real));
  return { ...a, resultado, desviacionPct: Math.round(desviacion * 100), planCuenta: plan, realCuenta };
}

export type Nivel = 'ALTO' | 'EN_TIEMPO' | 'BAJO';

/** Índice 100 = justo en el plan; 120 = hizo en 100 lo que se planeó para 120. */
export function nivelDeIndice(indice: number, reglas: ReglasDesempeno = REGLAS_FABRICA): Nivel {
  if (indice > 100 * (1 + reglas.holgura)) return 'ALTO';
  if (indice < 100 * (1 - reglas.holgura)) return 'BAJO';
  return 'EN_TIEMPO';
}

export type ResumenPersona = {
  indice: number | null;
  nivel: Nivel | null;
  medidas: number;
  alto: number;
  enTiempo: number;
  bajo: number;
  noCumplidas: number;
  sinMedir: number;
  /** De `sinMedir`, las que no tienen horas planeadas; al resto le falta tiempo registrado. */
  sinPlan: number;
  horasPlan: number;
  horasReales: number;
};

const h1 = (min: number) => Math.round((min / 60) * 10) / 10;

export function resumir(acts: ActividadMedida[], reglas: ReglasDesempeno = REGLAS_FABRICA): ResumenPersona {
  let plan = 0;
  let real = 0;
  const r: ResumenPersona = {
    indice: null, nivel: null, medidas: 0, alto: 0, enTiempo: 0, bajo: 0, noCumplidas: 0, sinMedir: 0, sinPlan: 0, horasPlan: 0, horasReales: 0,
  };
  for (const a of acts) {
    if (a.resultado === 'SIN_PLAN' || a.resultado === 'SIN_TIEMPO') {
      r.sinMedir++;
      if (a.resultado === 'SIN_PLAN') r.sinPlan++;
      continue;
    }
    r.medidas++;
    plan += a.planCuenta;
    real += a.realCuenta;
    if (a.resultado === 'ALTO') r.alto++;
    else if (a.resultado === 'EN_TIEMPO') r.enTiempo++;
    else if (a.resultado === 'BAJO') r.bajo++;
    else r.noCumplidas++;
  }
  r.horasPlan = h1(plan);
  r.horasReales = h1(real);
  if (real > 0) {
    r.indice = Math.round((plan / real) * 100);
    r.nivel = nivelDeIndice(r.indice, reglas);
  }
  return r;
}

export type FilaRanking<P> = { persona: P; resumen: ResumenPersona; lugar: number | null };

/**
 * Orden: primero quien tiene suficientes medidas, por índice; a empate, menos «No cumplida» y más medidas.
 * Lugar compartido en empate exacto. Sin medidas suficientes: abajo y sin lugar.
 */
export function ordenarRanking<P extends { nombre: string }>(
  filas: Array<{ persona: P; resumen: ResumenPersona }>,
  reglas: ReglasDesempeno = REGLAS_FABRICA,
): FilaRanking<P>[] {
  const tieneLugar = (f: { resumen: ResumenPersona }) => f.resumen.indice != null && f.resumen.medidas >= reglas.minimoMedidas;
  const conLugar = filas.filter(tieneLugar);
  const sinLugar = filas.filter((f) => !tieneLugar(f));
  conLugar.sort(
    (a, b) =>
      (b.resumen.indice ?? 0) - (a.resumen.indice ?? 0) ||
      a.resumen.noCumplidas - b.resumen.noCumplidas ||
      b.resumen.medidas - a.resumen.medidas ||
      a.persona.nombre.localeCompare(b.persona.nombre, 'es'),
  );
  sinLugar.sort((a, b) => b.resumen.medidas - a.resumen.medidas || a.persona.nombre.localeCompare(b.persona.nombre, 'es'));
  const out: FilaRanking<P>[] = [];
  conLugar.forEach((f, i) => {
    const prev = out[i - 1];
    const empate = prev && prev.resumen.indice === f.resumen.indice && prev.resumen.noCumplidas === f.resumen.noCumplidas;
    out.push({ ...f, lugar: empate ? prev.lugar : i + 1 });
  });
  for (const f of sinLugar) out.push({ ...f, lugar: null });
  return out;
}

/** Lunes (AAAA-MM-DD) de la semana de un día. */
export function lunesDe(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* ───────────────────────── «Tu lugar» en el Inicio (Adam, 20-12-2026) ─────────────────────────
 * Cada quien ve en qué posición está de cuántos en su rango, su índice, el promedio y cómo va contra el periodo
 * anterior. Nunca viaja el nombre ni el dato de otra persona: solo posición, total, promedio y el mejor índice. */

export type PeriodoLugar = 'semana' | 'mes';

/** Último día del mes de un día `AAAA-MM-DD`. */
function finDeMes(dia: string): string {
  const [a, m] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0, 12)).toISOString().slice(0, 10);
}

/** La semana (lunes a domingo) o el mes calendario de un día. */
export function periodoDeLugar(periodo: PeriodoLugar, hoy: string): { desde: string; hasta: string } {
  if (periodo === 'mes') return { desde: `${hoy.slice(0, 8)}01`, hasta: finDeMes(hoy) };
  const lunes = lunesDe(hoy);
  return { desde: lunes, hasta: sumarDias(lunes, 6) };
}

/** El periodo inmediato anterior del mismo tipo. */
export function periodoAnteriorDeLugar(periodo: PeriodoLugar, actual: { desde: string; hasta: string }): { desde: string; hasta: string } {
  if (periodo === 'mes') return periodoDeLugar('mes', sumarDias(actual.desde, -1));
  return { desde: sumarDias(actual.desde, -7), hasta: sumarDias(actual.desde, -1) };
}

export type SinLugarCodigo = 'no_se_mide' | 'pocas_actividades';

export type MiLugar = {
  periodo: PeriodoLugar;
  desde: string;
  hasta: string;
  grupo: Grupo | null;
  tituloGrupo: string | null;
  /** Lugar entre quienes tienen lugar en su rango (1 = el mejor; un empate comparte lugar). null si no lo tiene. */
  posicion: number | null;
  /** Cuántas personas de su rango tienen lugar en el periodo. */
  total: number;
  indice: number | null;
  nivel: Nivel | null;
  /** Promedio del índice de quienes tienen lugar en su rango (incluida la persona). */
  promedioGrupo: number | null;
  /** El índice más alto de su rango, sin decir de quién. */
  mejorIndice: number | null;
  medidas: number;
  minimoMedidas: number;
  /** Contra el periodo anterior (mismo tipo): solo si en los dos tiene lugar. */
  tendencia: { indiceAnterior: number; delta: number; sentido: 'sube' | 'baja' | 'igual' } | null;
  /** Por qué no tiene lugar (y la tarjeta explica en vez de esconderse), o null si lo tiene. */
  sinLugar: { codigo: SinLugarCodigo; motivo: string } | null;
};

const PERIODO_TEXTO: Record<PeriodoLugar, string> = { semana: 'esta semana', mes: 'este mes' };

/** Quien no se mide (dirección, RH, la gestora de viáticos): sin lugar y sin grupo. */
export function miLugarNoSeMide(periodo: PeriodoLugar, r: { desde: string; hasta: string }, reglas: ReglasDesempeno): MiLugar {
  return {
    periodo, ...r, grupo: null, tituloGrupo: null, posicion: null, total: 0, indice: null, nivel: null,
    promedioGrupo: null, mejorIndice: null, medidas: 0, minimoMedidas: reglas.minimoMedidas, tendencia: null,
    sinLugar: { codigo: 'no_se_mide', motivo: 'Tu puesto no entra a la comparación entre compañeros.' },
  };
}

/**
 * Arma «tu lugar» con el ranking ya ordenado de su rango (`ordenarRanking`) y, si hay, su resumen del periodo anterior.
 * Pura: no lee la base ni guarda nada.
 */
export function miLugarDe(a: {
  periodo: PeriodoLugar;
  rango: { desde: string; hasta: string };
  grupo: Grupo;
  filas: Array<FilaRanking<{ id: number }>>;
  yoId: number;
  anterior: ResumenPersona | null;
  reglas: ReglasDesempeno;
}): MiLugar {
  const { periodo, grupo, reglas } = a;
  const conLugar = a.filas.filter((f) => f.lugar != null);
  const indices = conLugar.map((f) => f.resumen.indice ?? 0);
  const yo = a.filas.find((f) => f.persona.id === a.yoId);
  if (!yo) return miLugarNoSeMide(periodo, a.rango, reglas);

  const tieneLugar = yo.lugar != null && yo.resumen.indice != null;
  const previo = a.anterior;
  const previoValido = previo != null && previo.indice != null && previo.medidas >= reglas.minimoMedidas;
  const tendencia =
    tieneLugar && previoValido
      ? (() => {
          const delta = (yo.resumen.indice as number) - (previo!.indice as number);
          return { indiceAnterior: previo!.indice as number, delta, sentido: (delta > 0 ? 'sube' : delta < 0 ? 'baja' : 'igual') as 'sube' | 'baja' | 'igual' };
        })()
      : null;

  return {
    periodo,
    ...a.rango,
    grupo,
    tituloGrupo: GRUPOS[grupo].titulo,
    posicion: tieneLugar ? yo.lugar : null,
    total: conLugar.length,
    indice: yo.resumen.indice,
    nivel: yo.resumen.nivel,
    promedioGrupo: indices.length ? Math.round(indices.reduce((s, n) => s + n, 0) / indices.length) : null,
    mejorIndice: indices.length ? Math.max(...indices) : null,
    medidas: yo.resumen.medidas,
    minimoMedidas: reglas.minimoMedidas,
    tendencia,
    sinLugar: tieneLugar
      ? null
      : {
          codigo: 'pocas_actividades',
          motivo: `Llevas ${yo.resumen.medidas} de ${reglas.minimoMedidas} actividades medidas ${PERIODO_TEXTO[periodo]}; con ${reglas.minimoMedidas} entras al ranking.`,
        },
  };
}

const veces = (n: number) => (n === 2 ? 'el doble' : n === 3 ? 'el triple' : `${String(Math.round(n * 10) / 10)} veces`);

/** La explicación que ve la gente, con los números que rigen hoy (no los de fábrica). */
export function comoSeCalcula(reglas: ReglasDesempeno = REGLAS_FABRICA): string[] {
  const pct = Math.round(reglas.holgura * 100);
  const n = reglas.minimoMedidas;
  return [
    'Cada actividad terminada se compara contra sus horas planeadas.',
    pct > 0
      ? `Hasta ${pct} % arriba o abajo del plan es «en tiempo»; terminar antes es alto rendimiento y después, bajo.`
      : 'Terminar antes del plan es alto rendimiento y después, bajo.',
    'El índice es horas planeadas entre horas reales: 100 es justo el plan, 120 es 20 % más rápido.',
    reglas.castigoNoCumplida > 1
      ? `Una actividad «No cumplida» cuenta como si hubiera tardado ${veces(reglas.castigoNoCumplida)} de lo planeado.`
      : 'Una actividad «No cumplida» cuenta con el tiempo que llevaba.',
    `Para tener lugar en el ranking ${n === 1 ? 'hace falta al menos 1 actividad medida' : `hacen falta al menos ${n} actividades medidas`} en el periodo.`,
    'Cada quien se compara con su rango: campo y soporte entre sí; administración y mandos entre sí.',
  ];
}

/** Compatibilidad: la explicación con las reglas de fábrica. */
export const COMO_SE_CALCULA = comoSeCalcula();
