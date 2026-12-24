/**
 * Incidencias y sanciones (maqueta aprobada el 24-12-2026): qué llega solo desde Asistencia, Almacén y Actividades,
 * cómo se lee cada una y qué se puede decidir. Funciones puras; el servicio lee la base y aplica.
 *
 * Lo que manda la ley (LFT): las multas al trabajador están prohibidas (art. 107), así que un retardo o un uniforme
 * no se descuentan. Un descuento solo procede por un día no trabajado o un adeudo (art. 110) y lo autoriza dirección;
 * una pérdida o un daño van por «Cargos por pérdida», con su conformidad firmada.
 */

import type { TipoIncidenciaPersonal } from '@prisma/client';
import { PLATFORM_OWNER_EMAIL } from '../../common/platform-accounts.js';
import { ROLES } from '../../common/rbac/roles.v2.js';
import { esDireccion } from '../../users/user-creation-policy.js';

export const ORIGENES = ['RH', 'ASISTENCIA', 'ALMACEN', 'ACTIVIDADES'] as const;
export type Origen = (typeof ORIGENES)[number];

export const ASUNTOS = ['RETARDO', 'SIN_CHECADA', 'UNIFORME', 'HERRAMIENTA_TARDE', 'NO_CUMPLIDA'] as const;
export type Asunto = (typeof ASUNTOS)[number];

export const DECISIONES = ['SOLO_REGISTRO', 'LLAMADA_ATENCION', 'DESCUENTO', 'JUSTIFICADA', 'SIN_EFECTO'] as const;
export type Decision = (typeof DECISIONES)[number];

export type CausaDescuento = 'DIA_NO_TRABAJADO' | 'ADEUDO';

/** Dirección decide y autoriza descuentos; RH decide todo lo demás; `null` = solo consulta lo suyo o lo de su gente. */
export type Papel = 'DIRECCION' | 'RH' | null;

export function papelEnIncidencias(u: { email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean }): Papel {
  if (esDireccion(u, PLATFORM_OWNER_EMAIL) || u.roleKey === ROLES.DIR_ADMIN) return 'DIRECCION';
  return u.roleKey === ROLES.RH ? 'RH' : null;
}

/** Entre la persona, RH y dirección: que alguien pidió un préstamo no es asunto de su jefe. */
export const PRIVADAS: ReadonlySet<TipoIncidenciaPersonal> = new Set<TipoIncidenciaPersonal>(['PRESTAMO']);

/** Los tipos que RH captura con monto y dirección pasa a la nómina. */
export const APLICABLES_A_NOMINA: ReadonlySet<string> = new Set(['DESCUENTO', 'FALTA_INJUSTIFICADA', 'PRESTAMO']);

const QUIEN_LEVANTO: Record<string, string> = { ASISTENCIA: 'la levantó Asistencia', ALMACEN: 'la levantó Almacén', ACTIVIDADES: 'la levantó Actividades' };

export const enNombreDe = (origen: string, creador?: string | null) => QUIEN_LEVANTO[origen] ?? (creador ? `la registró ${creador}` : 'la registró Recursos Humanos');

/** Las leves se quedan solo en el expediente; a la tercera del mismo tipo en 30 días alguien decide. */
export const LEVES: ReadonlySet<string> = new Set<Asunto>(['RETARDO', 'UNIFORME', 'NO_CUMPLIDA']);
export const REINCIDENCIA = { veces: 3, dias: 30 };

export function decisionInicial(asunto: Asunto, previasEn30Dias: number): Decision | null {
  return LEVES.has(asunto) && previasEn30Dias + 1 < REINCIDENCIA.veces ? 'SOLO_REGISTRO' : null;
}

export type Hecho = {
  userId: number;
  /** `AAAA-MM-DD` del día en que pasó. */
  fecha: string;
  origen: Origen;
  asunto: Asunto;
  concepto: string;
  tipo: 'RETARDO' | 'OTRO';
  clave: string;
  referenciaId: number | null;
  cantidad: number | null;
};

const minutosEnPalabras = (n: number) => {
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (!h) return n === 1 ? '1 minuto' : `${n} minutos`;
  return m ? `${h} h ${m} min` : h === 1 ? '1 hora' : `${h} horas`;
};

type DiaDeAsistencia = {
  fecha: string;
  sinChecada: boolean;
  faltaJustificada: boolean;
  conJornada: boolean;
  retardo: boolean;
  minutosTarde: number;
  uniformeOk: boolean | null;
};

/** Lo que Asistencia levanta de un día: retardo, día sin checar y uniforme que su encargado marcó incompleto. */
export function hechosDeAsistencia(userId: number, d: DiaDeAsistencia): Hecho[] {
  const base = { userId, fecha: d.fecha, origen: 'ASISTENCIA' as const, referenciaId: null };
  const clave = (a: Asunto) => `${a}:${userId}:${d.fecha}`;
  if (d.sinChecada && !d.faltaJustificada) {
    return [{ ...base, asunto: 'SIN_CHECADA', concepto: 'Sin checada de entrada', tipo: 'OTRO', clave: clave('SIN_CHECADA'), cantidad: 1 }];
  }
  if (!d.conJornada) return [];
  const salida: Hecho[] = [];
  if (d.retardo && d.minutosTarde > 0) {
    salida.push({ ...base, asunto: 'RETARDO', concepto: `Retardo de ${minutosEnPalabras(d.minutosTarde)}`, tipo: 'RETARDO', clave: clave('RETARDO'), cantidad: d.minutosTarde });
  }
  if (d.uniformeOk === false) {
    salida.push({ ...base, asunto: 'UNIFORME', concepto: 'Uniforme incompleto', tipo: 'OTRO', clave: clave('UNIFORME'), cantidad: null });
  }
  return salida;
}

/** Una por préstamo, desde el día siguiente a la fecha en que quedó de regresarla. */
export function hechoDeHerramienta(p: { id: number; usuarioId: number; toolName: string; vencio: string }, hoy: string): Hecho | null {
  if (p.vencio >= hoy) return null;
  return {
    userId: p.usuarioId,
    fecha: hoy,
    origen: 'ALMACEN',
    asunto: 'HERRAMIENTA_TARDE',
    concepto: `Herramienta sin regresar a tiempo: ${p.toolName}`.slice(0, 200),
    tipo: 'OTRO',
    clave: `HERRAMIENTA_TARDE:${p.id}:${p.vencio}`,
    referenciaId: p.id,
    cantidad: null,
  };
}

/** Una por persona y día, aunque hayan sido varias actividades. */
export function hechosDeActividades(filas: Array<{ fecha: string; pendientesIds: number[]; activityId: number }>): Hecho[] {
  const porDia = new Map<string, { userId: number; fecha: string; ids: Set<number> }>();
  for (const f of filas) {
    for (const userId of new Set(f.pendientesIds)) {
      const k = `${userId}:${f.fecha}`;
      const g = porDia.get(k) ?? { userId, fecha: f.fecha, ids: new Set<number>() };
      g.ids.add(f.activityId);
      porDia.set(k, g);
    }
  }
  return [...porDia.values()].map(({ userId, fecha, ids }) => ({
    userId,
    fecha,
    origen: 'ACTIVIDADES',
    asunto: 'NO_CUMPLIDA',
    concepto: ids.size === 1 ? '1 actividad no cumplida' : `${ids.size} actividades no cumplidas`,
    tipo: 'OTRO',
    clave: `NO_CUMPLIDA:${userId}:${fecha}`,
    referenciaId: null,
    cantidad: ids.size,
  }));
}

export type Situacion = {
  clave: 'POR_DECIDIR' | 'CON_DIRECCION' | 'CERRADA';
  texto: string;
  tono: 'warning' | 'info' | 'success' | 'neutral' | 'danger';
};

type Fila = {
  estado: string;
  decision?: string | null;
  direccion?: string | null;
  causaDescuento?: string | null;
  /** Estado del cargo por pérdida ligado, si lo hay. */
  cargo?: string | null;
  tipo?: string | null;
  monto?: number | null;
  /** ¿Su renglón sigue en la nómina? */
  conDescuento?: boolean;
};

export function situacionDe(f: Fila): Situacion {
  if (f.estado === 'APLICADA') {
    return f.conDescuento === false ? { clave: 'CERRADA', texto: 'Quitada de la nómina', tono: 'neutral' } : { clave: 'CERRADA', texto: 'En la nómina', tono: 'success' };
  }
  if (f.estado === 'CANCELADA' || f.decision === 'SIN_EFECTO') return { clave: 'CERRADA', texto: 'Sin efecto', tono: 'neutral' };
  if (f.cargo === 'BORRADOR') return { clave: 'POR_DECIDIR', texto: 'Falta su conformidad', tono: 'warning' };
  if (f.cargo === 'PENDIENTE_DIRECCION') return { clave: 'CON_DIRECCION', texto: 'Con Dirección', tono: 'info' };
  if (f.cargo && f.cargo !== 'RECHAZADO') return { clave: 'CERRADA', texto: 'Cargo por pérdida', tono: 'success' };
  if (f.decision === 'DESCUENTO') {
    return f.direccion === 'AUTORIZADO'
      ? { clave: 'CERRADA', texto: 'Descuento autorizado', tono: 'success' }
      : { clave: 'CON_DIRECCION', texto: 'Con Dirección', tono: 'info' };
  }
  if (f.decision === 'JUSTIFICADA') return { clave: 'CERRADA', texto: 'Justificada', tono: 'success' };
  if (f.decision === 'LLAMADA_ATENCION') return { clave: 'CERRADA', texto: 'Llamada de atención', tono: 'danger' };
  // Lo que RH captura con monto (préstamo, descuento) entra a la nómina hasta que dirección lo pasa.
  if (f.decision === 'SOLO_REGISTRO' && APLICABLES_A_NOMINA.has(String(f.tipo)) && Number(f.monto) > 0) {
    return { clave: 'CON_DIRECCION', texto: 'Por pasar a nómina', tono: 'info' };
  }
  if (f.decision === 'SOLO_REGISTRO') return { clave: 'CERRADA', texto: 'Solo registro', tono: 'neutral' };
  return { clave: 'POR_DECIDIR', texto: 'Por decidir', tono: 'warning' };
}

/** Por qué no se puede descontar aquí, o `null` si sí procede. */
export function porQueNoSeDescuenta(p: { asunto?: string | null; tipo?: string | null; causa?: string | null }): string | null {
  if (p.asunto === 'HERRAMIENTA_TARDE') return 'Una herramienta perdida o dañada va por «Cargos por pérdida», con la conformidad firmada de la persona.';
  if (LEVES.has(String(p.asunto)) || p.tipo === 'RETARDO') return 'Esto no se descuenta: la ley prohíbe multar al trabajador (art. 107 LFT). Puede ser llamada de atención.';
  if (p.causa === 'DIA_NO_TRABAJADO') {
    return p.asunto === 'SIN_CHECADA' || p.tipo === 'FALTA_INJUSTIFICADA' || p.tipo === 'PERMISO_SIN_GOCE' ? null : 'Un día no trabajado solo se descuenta por una falta.';
  }
  return p.causa === 'ADEUDO' ? null : 'Elige por qué procede el descuento: un día no trabajado o un adeudo.';
}

/** Mientras no se cierre con una medida, la persona puede escribir (o corregir) lo que pasó. */
export function sePuedeEscribirVersion(f: { estado: string; decision?: string | null; direccion?: string | null }): boolean {
  if (f.estado !== 'REGISTRADA') return false;
  return f.decision == null || f.decision === 'SOLO_REGISTRO' || (f.decision === 'DESCUENTO' && f.direccion === 'PENDIENTE');
}

export const TOPE_VERSION = 2000;

/** La versión de la persona, limpia, o el porqué no sirve. */
export function limpiarVersion(texto: unknown): { texto: string } | { error: string } {
  const t = typeof texto === 'string' ? texto.trim() : '';
  if (t.length < 5) return { error: 'Cuenta qué pasó (mínimo 5 letras).' };
  if (t.length > TOPE_VERSION) return { error: `Escribe hasta ${TOPE_VERSION} letras.` };
  return { texto: t };
}

/** Lo que le falta a un expediente para estar completo. */
export function faltantesDelExpediente(u: {
  employeeNumber?: string | null;
  managerId?: number | null;
  roleKey?: string | null;
  perfil?: { curp?: string | null; rfc?: string | null; nss?: string | null; contactoEmergenciaTelefono?: string | null } | null;
}): string[] {
  const falta: string[] = [];
  if (!u.employeeNumber) falta.push('número de empleado');
  if (u.managerId == null && u.roleKey !== 'ceo') falta.push('jefe');
  if (!u.perfil?.curp) falta.push('CURP');
  if (!u.perfil?.rfc) falta.push('RFC');
  if (!u.perfil?.nss) falta.push('número de seguro social');
  if (!u.perfil?.contactoEmergenciaTelefono) falta.push('contacto de emergencia');
  return falta;
}
