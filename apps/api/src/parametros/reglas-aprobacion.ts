/**
 * Quién firma cada flujo (PAR-02, ola 2 de parámetros). Reglas puras, sin base de datos.
 *
 * Principio: sin filas vigentes rige la cadena de fábrica (`buildApprovalChain`), así que la
 * migración no cambia ningún resultado hasta que dirección guarde una regla.
 *
 * Cada documento se evalúa con las reglas vigentes EN SU FECHA DE SOLICITUD. Guardar una regla
 * cierra las anteriores (`vigenteHasta`) y abre otras nuevas, así que un viático, una multa o un
 * préstamo de vehículo que ya iba a medio camino conserva su cadena: el número de paso guardado en
 * el documento sigue apuntando al mismo rol.
 */
import { APPROVAL_CHAINS, type ApprovalStep } from '../common/rbac/approval-policy.js';
import { buildApprovalChain } from '../common/rbac/hierarchical-approval.js';
import { ALL_ROLES, ROLES, type RoleKey } from '../common/rbac/roles.v2.js';

/** Flujos que ya leen la tabla. Los demás (compras, cotizaciones, RH…) siguen con su regla fija. */
export const FLUJOS_CON_REGLA = ['viaticos', 'vehicles', 'multas'] as const;
export type FlujoConRegla = (typeof FLUJOS_CON_REGLA)[number];

export const ETIQUETA_FLUJO: Record<FlujoConRegla, string> = {
  viaticos: 'Viáticos',
  vehicles: 'Vehículos',
  multas: 'Multas',
};

export const MAX_PASOS = 6;

/** Roles que pueden firmar un paso (cliente y super admin no son aprobadores de una cadena). */
export const ROLES_APROBADORES: RoleKey[] = ALL_ROLES.filter((r) => r !== ROLES.CLIENTE && r !== ROLES.SUPER_ADMIN);

export function esFlujoConRegla(v: unknown): v is FlujoConRegla {
  return typeof v === 'string' && (FLUJOS_CON_REGLA as readonly string[]).includes(v);
}

export type FilaRegla = {
  id: number;
  flujo: string;
  paso: number;
  etiqueta: string;
  tipoAprobador: string;
  rolKey: string | null;
  montoDesde: number | string | { toString(): string } | null;
  vigenteDesde: Date;
  vigenteHasta: Date | null;
};

export type CadenaResuelta = {
  chain: ApprovalStep[];
  origen: 'reglas' | 'fabrica';
  /** Ids de las filas que formaron la cadena (vacío con la de fábrica). */
  reglaIds: number[];
};

function aNumero(v: FilaRegla['montoDesde']): number | null {
  if (v == null) return null;
  const n = Number(String(v));
  return Number.isFinite(n) ? n : null;
}

function vigenteEn(f: FilaRegla, fecha: Date): boolean {
  const t = fecha.getTime();
  return f.vigenteDesde.getTime() <= t && (f.vigenteHasta == null || t < f.vigenteHasta.getTime());
}

/**
 * Las reglas de viáticos guardadas antes del 21-12-2026 (se reconocen porque traen a administración, que ya no se puede
 * guardar) mandaban con dirección solo desde cierto monto. Desde esa fecha la orden es project manager y luego
 * dirección, sea del monto que sea. Se conservan los pasos y solo se ignora el monto, porque el número de paso de los
 * viáticos que van a medio camino apunta a la cadena completa.
 */
export function sinMontosAnteriores<T extends Pick<FilaRegla, 'rolKey' | 'montoDesde'>>(filas: readonly T[], flujo: FlujoConRegla): T[] {
  const anterior = flujo === 'viaticos' && filas.some((f) => f.rolKey === ROLES.COORD_ADMIN);
  return anterior ? filas.map((f) => ({ ...f, montoDesde: null })) : [...filas];
}

/**
 * La cadena de un documento: las filas del flujo vigentes en `fecha`, ordenadas por paso, con los
 * pasos cuyo `montoDesde` cumple el monto. Solo entiende aprobadores por ROL (el motor de hoy
 * compara roles); una fila de otro tipo o con un rol que ya no existe se ignora. Si no queda ningún
 * paso, rige la de fábrica.
 */
export function cadenaDesdeReglas(
  filas: readonly FilaRegla[],
  flujo: FlujoConRegla,
  montoMxn: number,
  fecha: Date,
): CadenaResuelta {
  const vigentes = sinMontosAnteriores(filas.filter((f) => f.flujo === flujo && vigenteEn(f, fecha)), flujo)
    .filter((f) => f.tipoAprobador === 'ROL' && f.rolKey && (ROLES_APROBADORES as string[]).includes(f.rolKey))
    .sort((a, b) => a.paso - b.paso || a.id - b.id);
  const monto = Number.isFinite(montoMxn) ? montoMxn : 0;
  const aplican = vigentes.filter((f) => {
    const desde = aNumero(f.montoDesde);
    return desde == null || monto >= desde;
  });
  if (!aplican.length) return { chain: buildApprovalChain(flujo, monto), origen: 'fabrica', reglaIds: [] };
  const chain: ApprovalStep[] = aplican.map((f, i) => ({
    role: f.rolKey as RoleKey,
    label: f.etiqueta,
    ...(aNumero(f.montoDesde) != null ? { thresholdMxn: aNumero(f.montoDesde) as number } : {}),
    ...(i === aplican.length - 1 ? { isFinal: true } : {}),
  }));
  return { chain, origen: 'reglas', reglaIds: aplican.map((f) => f.id) };
}

/** La cadena de fábrica completa (todos los pasos, con sus montos), para enseñarla en pantalla. */
export function cadenaDeFabrica(flujo: FlujoConRegla): ApprovalStep[] {
  const base = APPROVAL_CHAINS[flujo].filter((s) => s.role !== ROLES.CEO);
  const ceo = APPROVAL_CHAINS[flujo].find((s) => s.role === ROLES.CEO) ?? { role: ROLES.CEO, label: 'CEO — Autorización final' };
  return [...base, { ...ceo, isFinal: true }];
}

export type PasoEntrada = { rolKey?: unknown; etiqueta?: unknown; montoDesde?: unknown };
export type PasoValido = { paso: number; rolKey: RoleKey; etiqueta: string; montoDesde: number | null };

/**
 * Valida lo que manda la pantalla. Un error por llamada, en palabras de quien lo escribe.
 * Exige al menos un paso sin monto mínimo: si todos dependieran del monto, un documento chico
 * quedaría sin nadie que lo firme.
 */
export function validarPasos(pasos: unknown, flujo?: FlujoConRegla): { ok: true; pasos: PasoValido[] } | { ok: false; error: string } {
  if (!Array.isArray(pasos) || pasos.length === 0) return { ok: false, error: 'La cadena necesita al menos un paso.' };
  if (pasos.length > MAX_PASOS) return { ok: false, error: `Una cadena tiene como máximo ${MAX_PASOS} pasos.` };
  const out: PasoValido[] = [];
  for (let i = 0; i < pasos.length; i++) {
    const p = (pasos[i] ?? {}) as PasoEntrada;
    const n = i + 1;
    const rol = typeof p.rolKey === 'string' ? p.rolKey.trim() : '';
    if (!(ROLES_APROBADORES as string[]).includes(rol)) return { ok: false, error: `El paso ${n} necesita un rol que firme.` };
    if (flujo === 'viaticos' && rol === ROLES.COORD_ADMIN) {
      return { ok: false, error: 'Administración asigna y paga los viáticos, pero no los aprueba: elige otro rol en ese paso.' };
    }
    const etiqueta = typeof p.etiqueta === 'string' ? p.etiqueta.trim().replace(/\s+/g, ' ') : '';
    if (!etiqueta) return { ok: false, error: `El paso ${n} necesita un nombre.` };
    if (etiqueta.length > 120) return { ok: false, error: `El nombre del paso ${n} es muy largo (máximo 120 letras).` };
    let montoDesde: number | null = null;
    if (p.montoDesde != null && String(p.montoDesde).trim() !== '') {
      const m = Number(String(p.montoDesde).replace(/[$,\s]/g, ''));
      if (!Number.isFinite(m) || m < 0) return { ok: false, error: `El monto mínimo del paso ${n} tiene que ser un número de 0 en adelante.` };
      if (m > 999_999_999_999) return { ok: false, error: `El monto mínimo del paso ${n} es demasiado grande.` };
      montoDesde = Math.round(m * 100) / 100;
    }
    out.push({ paso: n, rolKey: rol as RoleKey, etiqueta, montoDesde });
  }
  if (!out.some((p) => p.montoDesde == null)) {
    return { ok: false, error: 'Al menos un paso tiene que aplicar siempre (sin monto mínimo).' };
  }
  return { ok: true, pasos: out };
}
