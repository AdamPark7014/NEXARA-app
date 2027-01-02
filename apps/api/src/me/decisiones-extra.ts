/**
 * «Te toca decidir» del Inicio: lo que antes solo se aprobaba dentro de su módulo (21-12-2026: «cada cosa que se
 * tenga que aprobar salga en el inicio… que no te tengas que ir hasta el módulo directo»). Viáticos, multas, firmas de
 * flujo, permisos y cambios de personal, bajas, renovaciones de herramienta, requisiciones, motivos de asistencia y
 * peticiones de compañeros se deciden ahí mismo; evidencias y cargos por pérdida se enseñan pero se abren, porque hay
 * que ver las fotos o el documento antes de decidir.
 *
 * Solo reglas y textos, sin base de datos. Quién puede decidir cada cosa es la misma regla de la ruta que la decide.
 */
import { categoriaDe, type AvisoConMotivo } from '../attendance/motivos-aviso.js';
import { saleEnSuBandeja } from '../correcciones/correcciones-reglas.js';
import { diasEnPalabras } from '../tool-requests/plazo-prestamo.js';
import { RUBROS_GASTO } from '../viaticos/destino-gasto.js';
import { resumenLiquidacion } from '../viaticos/viatico-reparto.js';
import { almacenQueAlcanza, cantidad, disponibleEn, renglonDicho, unidadDe } from '../warehouse/material/material-reglas.js';
import type { ElementoDecision, GrupoDecision } from './decisiones.service.js';

/** Con qué ruta se decide un grupo. `{id}` se cambia por el del elemento; el motivo va en `campoMotivo`. */
export type RutaDecision = {
  metodo: 'PATCH' | 'POST';
  /** Relativa a la API, sin barra al inicio. */
  ruta: string;
  cuerpo: Record<string, unknown>;
  campoMotivo?: string;
};
export type ComoSeDecide = { aprobar: RutaDecision; rechazar: RutaDecision };

const porAccion = (ruta: string): ComoSeDecide => ({
  aprobar: { metodo: 'PATCH', ruta, cuerpo: { action: 'approve' } },
  rechazar: { metodo: 'PATCH', ruta, cuerpo: { action: 'reject' }, campoMotivo: 'note' },
});

/**
 * Cómo se decide cada grupo. Va en la respuesta para que la web y las apps no tengan que conocer cada tipo de
 * aprobación: uno nuevo aquí aparece y se decide en el Inicio sin publicar otra versión en las tiendas.
 */
export const COMO_SE_DECIDE: Partial<Record<GrupoDecision['clave'], { accion: string } & ComoSeDecide>> = {
  gastos: { accion: 'Autorizar', ...porAccion('expenses/{id}/approve') },
  viaticos: { accion: 'Autorizar', ...porAccion('viatics/{id}/approve') },
  vehiculos: { accion: 'Aprobar', ...porAccion('vehicles/{id}/approve') },
  multas: { accion: 'Aprobar', ...porAccion('fines/{id}/approve') },
  herramientas: {
    accion: 'Aprobar',
    aprobar: { metodo: 'POST', ruta: 'tool-requests/{id}/approve', cuerpo: {} },
    rechazar: { metodo: 'POST', ruta: 'tool-requests/{id}/reject', cuerpo: {}, campoMotivo: 'adminNotes' },
  },
  materiales: {
    accion: 'Aprobar',
    aprobar: { metodo: 'POST', ruta: 'stock/material/{id}/aprobar', cuerpo: {} },
    rechazar: { metodo: 'POST', ruta: 'stock/material/{id}/rechazar', cuerpo: {}, campoMotivo: 'motivo' },
  },
  renovaciones: {
    accion: 'Aprobar',
    aprobar: { metodo: 'POST', ruta: 'tool-requests/renewals/{id}/approve', cuerpo: {} },
    rechazar: { metodo: 'POST', ruta: 'tool-requests/renewals/{id}/reject', cuerpo: {}, campoMotivo: 'reason' },
  },
  requisiciones: {
    accion: 'Aprobar',
    aprobar: { metodo: 'PATCH', ruta: 'procurement/requisitions/{id}/approve', cuerpo: {} },
    rechazar: { metodo: 'PATCH', ruta: 'procurement/requisitions/{id}/reject', cuerpo: {}, campoMotivo: 'reason' },
  },
  ordenesCompra: {
    accion: 'Aprobar',
    aprobar: { metodo: 'PATCH', ruta: 'procurement/purchase-orders/{id}/approve', cuerpo: {} },
    rechazar: { metodo: 'PATCH', ruta: 'procurement/purchase-orders/{id}/reject', cuerpo: {}, campoMotivo: 'reason' },
  },
  firmas: {
    accion: 'Aprobar',
    aprobar: { metodo: 'POST', ruta: 'workflow/approvals/{id}/decide', cuerpo: { decision: 'APPROVED' } },
    rechazar: { metodo: 'POST', ruta: 'workflow/approvals/{id}/decide', cuerpo: { decision: 'REJECTED' }, campoMotivo: 'comments' },
  },
  rhSolicitudes: {
    accion: 'Aprobar',
    aprobar: { metodo: 'POST', ruta: 'hr/expediente/solicitudes/{id}/decidir', cuerpo: { aprobar: true } },
    rechazar: { metodo: 'POST', ruta: 'hr/expediente/solicitudes/{id}/decidir', cuerpo: { aprobar: false }, campoMotivo: 'motivo' },
  },
  bajas: {
    accion: 'Aprobar',
    aprobar: { metodo: 'POST', ruta: 'users/bajas/{id}/aprobar', cuerpo: {} },
    rechazar: { metodo: 'POST', ruta: 'users/bajas/{id}/rechazar', cuerpo: {}, campoMotivo: 'motivo' },
  },
  incidencias: {
    accion: 'Autorizar',
    aprobar: { metodo: 'POST', ruta: 'hr/incidencias/{id}/direccion', cuerpo: { accion: 'autorizar' } },
    rechazar: { metodo: 'POST', ruta: 'hr/incidencias/{id}/direccion', cuerpo: { accion: 'rechazar' }, campoMotivo: 'motivo' },
  },
  motivos: {
    accion: 'Aceptar',
    aprobar: { metodo: 'POST', ruta: 'attendance/motivos-aviso/{id}/decidir', cuerpo: { decision: 'aceptar' } },
    rechazar: { metodo: 'POST', ruta: 'attendance/motivos-aviso/{id}/decidir', cuerpo: { decision: 'objetar' }, campoMotivo: 'nota' },
  },
  correcciones: {
    accion: 'Corregir',
    aprobar: { metodo: 'POST', ruta: 'correcciones/solicitudes/{id}/decidir', cuerpo: { aprobar: true } },
    rechazar: { metodo: 'POST', ruta: 'correcciones/solicitudes/{id}/decidir', cuerpo: { aprobar: false }, campoMotivo: 'nota' },
  },
  altas: {
    accion: 'Crear y asignar',
    aprobar: { metodo: 'POST', ruta: 'correcciones/solicitudes/{id}/decidir', cuerpo: { aprobar: true } },
    rechazar: { metodo: 'POST', ruta: 'correcciones/solicitudes/{id}/decidir', cuerpo: { aprobar: false }, campoMotivo: 'nota' },
  },
  solicitudes: {
    accion: 'Aceptar',
    aprobar: { metodo: 'PATCH', ruta: 'me/activity-requests/{id}/accept', cuerpo: {} },
    rechazar: { metodo: 'PATCH', ruta: 'me/activity-requests/{id}/reject', cuerpo: {}, campoMotivo: 'reason' },
  },
};

const nombre = (u?: { nombre?: string | null } | null) => u?.nombre || null;
/** Quién lo pidió, con su foto si tiene. */
export const quien = (u?: { nombre?: string | null; avatarUrl?: string | null } | null) => ({
  persona: nombre(u),
  ...(u?.nombre && u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
});
const num = (v: unknown) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const iso = (v: unknown) => {
  const d = v ? new Date(v as string) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
};
/** Para qué trabajo se pide: la actividad y su proyecto o cliente. Lo que [dicho] ya trae escrito no se repite. */
export function paraQueTrabajo(x: any, dicho?: string | null): string | null {
  const ya = (dicho ?? '').trim().toLowerCase();
  const partes = [x.activity?.titulo ?? x.actividad?.titulo, x.proyecto?.title ?? x.servicioCliente?.nombre]
    .map((p) => String(p ?? '').trim())
    .filter((p, i, todas) => p && p.toLowerCase() !== ya && todas.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  return partes.join(' · ') || null;
}

/** Un dato con su nombre («Cuándo», «Para qué»): el detalle abierto los pinta en renglones, no de corrido. */
export type DatoDecision = { nombre: string; valor: string };
/** Los datos que sí hay, en orden. */
export const datosDe = (...pares: Array<[string, string | null | undefined]>): { datos: DatoDecision[] } => ({
  datos: pares.flatMap(([nombre, valor]) => (valor?.trim() ? [{ nombre, valor: valor.trim() }] : [])),
});

export const juntar = (...partes: Array<string | null | undefined>) => partes.map((p) => (p ?? '').trim()).filter(Boolean).join(' · ');
const pesos = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
/** «21 dic»: las fechas de un permiso son días, no horas, y se leen tal cual se guardaron. */
const dia = (v: unknown) => {
  const t = iso(v);
  return t ? new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(t)) : null;
};
/** «mar 22 dic»: para dar un día libre importa qué día de la semana es. */
const diaDeSemana = (v: unknown) => {
  const t = iso(v);
  return t ? `${new Intl.DateTimeFormat('es-MX', { weekday: 'short', timeZone: 'UTC' }).format(new Date(t)).replace('.', '')} ${dia(t)}` : null;
};
const enMexico = (v: unknown, opciones: Intl.DateTimeFormatOptions) => {
  const t = iso(v);
  return t ? new Intl.DateTimeFormat('es-MX', { ...opciones, timeZone: 'America/Mexico_City' }).format(new Date(t)) : null;
};
const DIA: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
const HORA: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };

/** «27 dic» de un momento con hora (un gasto registrado de noche no salta al día siguiente). */
export const diaEnMexico = (v: unknown) => enMexico(v, DIA);

/** «27 dic al 30 dic»: los días de un préstamo, tal cual se guardaron. */
export const diasDePrestamo = diasEnPalabras;

const DIA_ISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' });
/** «hoy», «mañana», «ayer» o «dom 27 dic», como lo dice Vehículos en las apps y en la web. Sin [ahora], siempre el día. */
const diaCercano = (v: unknown, ahora?: Date | null): string | null => {
  const t = iso(v);
  if (!t) return null;
  if (ahora) {
    const dias = Math.round((Date.parse(DIA_ISO.format(new Date(t))) - Date.parse(DIA_ISO.format(ahora))) / 86_400_000);
    if (dias === 0) return 'hoy';
    if (dias === 1) return 'mañana';
    if (dias === -1) return 'ayer';
  }
  return `${(enMexico(t, { weekday: 'short' }) ?? '').replace('.', '')} ${enMexico(t, DIA)}`.trim();
};

/**
 * «hoy, de 09:00 a 18:00» o «de hoy, 09:00 a mañana, 10:00»: cuándo sale y cuándo regresa la unidad, con las mismas palabras
 * que Vehículos en las apps (`PrestamosRules.periodo`) y en la web (`periodoDe`). Eran tres formatos para lo mismo.
 */
export function horarioDeVehiculo(sale: unknown, regresa: unknown, ahora?: Date | null): string | null {
  const [d1, h1, d2, h2] = [diaCercano(sale, ahora), enMexico(sale, HORA), diaCercano(regresa, ahora), enMexico(regresa, HORA)];
  if (!d1) return null;
  if (!d2) return `desde ${d1}, ${h1}`;
  return d1 === d2 ? `${d1}, de ${h1} a ${h2}` : `de ${d1}, ${h1} a ${d2}, ${h2}`;
}
const enPalabras = (clave: unknown) => {
  const t = String(clave ?? '').replace(/_/g, ' ').trim().toLowerCase();
  return t ? t[0]!.toUpperCase() + t.slice(1) : '';
};

/** El rubro como lo lee quien lo pidió («Comidas», «Gasolina»), no la clave de la base. */
export const rubro = (clave: unknown) => RUBROS_GASTO.find((r) => r.clave === String(clave ?? '').trim().toUpperCase())?.etiqueta ?? enPalabras(clave);

type GrupoSinCuenta = Omit<GrupoDecision, 'cantidad' | 'elementos'>;
/** `gastoId`: la firma es de un gasto que quizá ya salga en «Gastos»; no viaja en la respuesta. */
export type ElementoExtra = ElementoDecision & { gastoId?: number };
export type GrupoExtra = [GrupoSinCuenta, ElementoExtra[]];

/** De qué trabajo es el gasto («Instalar cámaras · Hotel Casa Azul»): sin eso no hay con qué decidir. */
const trabajoDe = (v: any) => {
  const titulo = v.Activity?.titulo?.trim();
  return juntar(titulo && titulo !== v.motivo?.trim() ? titulo : '', v.proyecto?.title ?? v.Activity?.project?.title ?? v.Activity?.client?.name) || (titulo ? '' : 'Sin actividad ligada');
};

/** `v.monto` ya trae lo que va autorizado (`montoQueVa`): si el project manager recortó, dirección ve esa cifra. */
export function deViaticos(filas: any[]): GrupoExtra {
  const elementos = filas.map((v): ElementoDecision => ({
    id: v.id,
    titulo: v.motivo || rubro(v.categoria) || `Viático ${v.id}`,
    detalle: juntar(
      v.motivo ? rubro(v.categoria) : '',
      trabajoDe(v),
      v.monto < Number(v.montoSolicitado) ? `Pidió ${pesos(Number(v.montoSolicitado))}` : '',
    ),
    ...datosDe(
      ['Tipo', v.motivo ? rubro(v.categoria) : null],
      ['Para qué', trabajoDe(v)],
      ['Pidió', v.monto < Number(v.montoSolicitado) ? pesos(Number(v.montoSolicitado)) : null],
    ),
    ...quien(v.User),
    monto: num(v.monto),
    fecha: iso(v.fechaSolicitud),
    href: `/erp/finance/viatics?id=${v.id}`,
    aprobable: true,
  }));
  return [
    { clave: 'viaticos', titulo: 'Viáticos por autorizar', importe: elementos.reduce((s, x) => s + (x.monto ?? 0), 0), href: '/erp/finance/viatics' },
    elementos,
  ];
}

/** Tickets que comprueban un viático: un renglón por viático. Se abre, porque hay que ver las fotos antes de decidir. */
export function deTicketsDeViaticos(filas: any[]): GrupoExtra {
  const elementos = filas.map((v): ElementoDecision => {
    const pendientes = (v.tickets ?? []).filter((t: any) => t.estado === 'PENDIENTE');
    const l = resumenLiquidacion(v);
    return {
      id: v.id,
      titulo: v.motivo || `Viático ${v.id}`,
      detalle: juntar(
        v.Activity || v.proyecto ? trabajoDe(v) : '',
        pendientes.length === 1 ? '1 ticket por revisar' : `${pendientes.length} tickets por revisar`,
        l.ticketsSinConfirmar ? 'hay un importe repetido' : '',
      ),
      ...quien(v.User),
      monto: l.enRevision,
      fecha: iso(pendientes[0]?.createdAt ?? v.fechaSolicitud),
      href: `/erp/finance/viatics?id=${v.id}`,
      aprobable: false,
    };
  });
  return [
    { clave: 'ticketsViaticos', titulo: 'Comprobantes de viáticos por revisar', importe: elementos.reduce((s, x) => s + (x.monto ?? 0), 0), href: '/erp/gestion-viaticos?vista=tickets' },
    elementos,
  ];
}

export function deMultas(filas: any[]): GrupoExtra {
  return [
    { clave: 'multas', titulo: 'Multas por aprobar', importe: filas.reduce((s, x) => s + (num(x.monto) ?? 0), 0), href: '/erp/hr/fines' },
    filas.map((m) => ({
      id: m.id,
      titulo: m.razon || `Multa ${m.id}`,
      detalle: juntar('Multa', m.descripcion),
      ...quien(m.usuario),
      monto: num(m.monto),
      fecha: iso(m.fechaCreacion),
      href: '/erp/hr/fines',
      aprobable: true,
    })),
  ];
}

const NOMBRE_RH: Record<string, string> = {
  VACACIONES: 'Vacaciones',
  PERMISO: 'Permiso',
  CAMBIO_PUESTO: 'Cambio de puesto',
  CAMBIO_JEFE: 'Cambio de jefe',
  AJUSTE_SUELDO: 'Ajuste de sueldo',
};

/** «Del mar 22 dic al jue 24 dic (3 días laborables)» o «mar 22 dic de 16:00 a 18:00». */
function cuandoFalta(p: any): string {
  const del = diaDeSemana(p.startDate);
  const al = diaDeSemana(p.endDate);
  const dias = num(p.days);
  return [del && al && del !== al ? `Del ${del} al ${al}` : del, p.horaDesde ? `de ${p.horaDesde} a ${p.horaHasta}` : null, dias ? `(${dias} ${dias === 1 ? 'día laborable' : 'días laborables'})` : null].filter(Boolean).join(' ');
}

/** Lo que se decide de un cambio de personal, en una línea. El sueldo solo le llega a dirección, que es quien lo decide. */
export function resumenRh(tipo: string, payload: any): string {
  const p = payload ?? {};
  switch (tipo) {
    case 'VACACIONES':
    case 'PERMISO':
      // Cuándo va en un solo dato: el renglón corto de Inicio enseña dos, y el segundo tiene que ser el motivo.
      return juntar(cuandoFalta(p), p.reason || 'Sin motivo escrito');
    case 'CAMBIO_PUESTO':
      return juntar(p.puestoAnterior ? `De «${p.puestoAnterior}» a «${p.puestoNuevo}»` : `A «${p.puestoNuevo ?? ''}»`, p.comentario);
    case 'CAMBIO_JEFE':
      return juntar(p.jefeNombre ? `Reportaría a ${p.jefeNombre}` : null, p.comentario);
    case 'AJUSTE_SUELDO': {
      const antes = num(p.sueldoAnterior);
      const nuevo = num(p.sueldoNuevo);
      return juntar(nuevo == null ? null : antes == null ? `${pesos(nuevo)} a la semana` : `De ${pesos(antes)} a ${pesos(nuevo)} a la semana`, p.comentario);
    }
    default:
      return '';
  }
}

/** Lo que hay que ver antes de decidir unos días: las apps y la web lo pintan aparte, en ámbar. */
export const SIN_TURNO_EN_FIN_DE_SEMANA = 'Cae en fin de semana y no tiene turno puesto';

const SALIDA_YA_PASO = 'La hora de salida que pide ya pasó';

/** La hora de salida que pide ya pasó: aprobarlo así deja un préstamo que nadie puede recoger a tiempo. */
export function salidaVencida(sale: unknown, regresa: unknown, ahora: Date): string | null {
  const ya = (x: unknown) => x != null && new Date(x as string | Date).getTime() < ahora.getTime();
  if (ya(regresa)) return 'Las fechas que pide ya pasaron';
  return ya(sale) ? SALIDA_YA_PASO : null;
}

/** Lo que pasa al aprobar un préstamo con la hora vencida (`inicioAlAprobar`): las apps lo preguntan antes. */
export function alAprobarVencida(regresa: unknown, vencida: string): string {
  if (vencida !== SALIDA_YA_PASO) return 'Las fechas que pide ya pasaron. Si todavía la necesita, recházala y que la pida con fechas nuevas.';
  const hasta = regresa == null ? '' : ` y termina como lo pidió: ${enMexico(regresa, DIA)} ${enMexico(regresa, HORA)}`;
  return `La hora de salida que pide ya pasó. Al aprobar, el préstamo empieza desde ese momento${hasta}.`;
}

/**
 * Lo que falta para decidir unos días: si cae en fin de semana, quién más de su equipo falta y cuántas vacaciones ha tomado en el año.
 * `choques` sin dato (no se pudo leer o no tiene jefe) no se anuncia como «nadie falta».
 */
export function contextoDeAusencia(tipo: string, choques?: string[] | null, tomadas = 0, finDeSemana = false, ley?: VacacionesDeLey | null): string {
  const quienes = !choques ? '' : choques.length > 2 ? `${choques.slice(0, 2).join(', ')} y ${choques.length - 2} más` : choques.join(' y ');
  return juntar(
    finDeSemana ? SIN_TURNO_EN_FIN_DE_SEMANA : null,
    !choques ? null : !quienes ? 'Nadie más de su equipo falta' : `${choques.length === 1 ? 'También falta' : 'También faltan'} ${quienes}`,
    tipo === 'VACACIONES' && ley ? textoDeLey(ley) : tipo === 'VACACIONES' && tomadas > 0 ? `Ha tomado ${tomadas} ${tomadas === 1 ? 'día' : 'días'} de vacaciones este año` : null,
  );
}

export type VacacionesDeLey = { dias: number; tomadas: number };

/** Lo que le toca por ley en su año de trabajo y lo que lleva registrado; no se resta: lo tomado antes del sistema no está aquí. */
function textoDeLey({ dias, tomadas }: VacacionesDeLey): string {
  if (!dias) return 'Aún no cumple un año: por ley todavía no le tocan vacaciones';
  return tomadas ? `Lleva ${tomadas} de los ${dias} días que le tocan por ley` : `No ha tomado ninguno de los ${dias} días que le tocan por ley`;
}

/** Su año de trabajo el día que empieza la ausencia: años cumplidos y el último aniversario (o el ingreso). */
export function anioDeTrabajo(ingreso: Date, dia: Date): { cumplidos: number; desde: Date } | null {
  if (Number.isNaN(ingreso.getTime()) || dia < ingreso) return null;
  const aniversario = (anio: number) => new Date(Date.UTC(anio, ingreso.getUTCMonth(), ingreso.getUTCDate()));
  let anio = dia.getUTCFullYear();
  if (aniversario(anio) > dia) anio -= 1;
  return { cumplidos: anio - ingreso.getUTCFullYear(), desde: aniversario(anio) };
}

/** Lo mismo que el detalle, con nombre. Un cambio de puesto, de jefe o de sueldo ya es un solo dato. */
function datosDeAusencia(s: any): { datos?: DatoDecision[] } {
  if (s.tipo !== 'VACACIONES' && s.tipo !== 'PERMISO') return {};
  const p = s.payload ?? {};
  return datosDe(
    ['Cuándo', cuandoFalta(p)],
    ['Motivo', p.reason || 'Sin motivo escrito'],
    ['Su equipo', contextoDeAusencia('PERMISO', s.choques)],
    ['Vacaciones', contextoDeAusencia(s.tipo, null, s.tomadas, false, s.ley)],
  );
}

export function deRh(filas: any[]): GrupoExtra {
  return [
    { clave: 'rhSolicitudes', titulo: 'Permisos y cambios', importe: null, href: '/erp/approvals#personal' },
    filas.map((s) => ({
      id: s.id,
      titulo: juntar(NOMBRE_RH[s.tipo] ?? enPalabras(s.tipo), nombre(s.user)),
      detalle: juntar(resumenRh(s.tipo, s.payload), contextoDeAusencia(s.tipo, s.choques, s.tomadas, s.finDeSemana, s.ley)),
      ...datosDeAusencia(s),
      ...(s.finDeSemana ? { alerta: SIN_TURNO_EN_FIN_DE_SEMANA } : {}),
      ...quien(s.user),
      monto: null,
      fecha: iso(s.createdAt),
      href: '/erp/approvals#personal',
      aprobable: true,
    })),
  ];
}

/** Lo que su gente pide corregir («Corregir»). Aprobarla la aplica en ese momento. */
export function deCorrecciones(filas: any[]): GrupoExtra {
  return [
    { clave: 'correcciones', titulo: 'Correcciones que te piden', importe: null, href: '/erp/approvals' },
    filas.filter((c) => c.modulo !== 'alta').map((c) => ({
      id: c.id,
      titulo: c.titulo,
      detalle: juntar(c.datos?.hora ? (c.datos.regreso ? `De ${c.datos.hora} a ${c.datos.regreso}` : `A las ${c.datos.hora}`) : null, c.datos?.fecha ? `Para el ${dia(c.datos.fecha)}` : null, c.motivo),
      persona: c.persona ?? null,
      ...(c.avatarUrl ? { avatarUrl: c.avatarUrl } : {}),
      monto: null,
      fecha: iso(c.createdAt),
      href: '/erp/approvals',
      aprobable: true,
    })),
  ];
}

/** Clientes y proyectos que su gente necesita y no puede abrir («Solicitar» de Asignar con IA). */
export function deAltas(filas: any[]): GrupoExtra {
  return [
    { clave: 'altas', titulo: 'Clientes y proyectos por crear', importe: null, href: '/erp/approvals' },
    filas.filter((c) => c.modulo === 'alta').map((c) => {
      const n = c.datos?.actividades?.length ?? 1;
      return {
        id: c.id,
        titulo: c.titulo,
        detalle: juntar(`Para ${c.motivo}`, n > 1 ? `${n} actividades` : null),
        persona: c.persona ?? null,
        ...(c.avatarUrl ? { avatarUrl: c.avatarUrl } : {}),
        monto: null,
        fecha: iso(c.createdAt),
        href: '/erp/approvals',
        aprobable: true,
      };
    }),
  ];
}

/** De todas las pendientes, las que le tocan a esta persona. */
export function correccionesParaDecidir<T extends { personaId: number; decidenIds: number[]; createdAt: Date; venceAt: Date | null }>(
  actor: { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean },
  filas: T[],
  ahora = new Date(),
): T[] {
  return filas.filter((f) => saleEnSuBandeja(actor, f, ahora));
}

export function deBajas(filas: any[]): GrupoExtra {
  return [
    { clave: 'bajas', titulo: 'Bajas por aprobar', importe: null, href: '/erp/approvals' },
    filas.map((b) => ({
      id: b.id,
      titulo: `Baja de ${nombre(b.user) ?? 'una persona'}`,
      detalle: juntar(enPalabras(b.motivo), b.comentario, b.solicitadoPor?.nombre ? `La pidió ${b.solicitadoPor.nombre}` : null),
      ...quien(b.user),
      monto: null,
      fecha: iso(b.createdAt),
      href: '/erp/approvals',
      aprobable: true,
      confirmar: `Al aprobar la baja, ${nombre(b.user) ?? 'la persona'} ya no podrá entrar a la app.`,
    })),
  ];
}

export function deSolicitudes(filas: any[]): GrupoExtra {
  return [
    { clave: 'solicitudes', titulo: 'Peticiones de tus compañeros', importe: null, href: '/erp/pizarra?vista=solicitudes' },
    filas.map((s) => ({
      id: s.id,
      titulo: s.title || `Petición ${s.id}`,
      detalle: juntar('Te pide una actividad', s.description),
      ...quien(s.fromUser),
      monto: null,
      fecha: iso(s.createdAt),
      href: '/erp/pizarra?vista=solicitudes',
      aprobable: true,
    })),
  ];
}

export function deRenovaciones(filas: any[]): GrupoExtra {
  return [
    { clave: 'renovaciones', titulo: 'Renovaciones de herramienta', importe: null, href: '/erp/almacen/herramientas' },
    filas.map((r) => ({
      id: r.id,
      titulo: r.toolRequest?.toolName || `Renovación ${r.id}`,
      detalle: juntar(dia(r.newReturnDate) ? `La devolvería el ${dia(r.newReturnDate)}` : null, r.renewalReason),
      ...quien(r.toolRequest?.usuario),
      monto: null,
      fecha: iso(r.requestDate),
      href: '/erp/almacen/herramientas',
      aprobable: true,
    })),
  ];
}

/**
 * Si el almacén alcanza para lo pedido, para no aprobar a ciegas: «Hay 610 m en almacén», «Hay de todo en almacén» o «Solo hay
 * 10 m de Cable UTP». Cuenta lo libre, sin lo ya apartado. `null` si no se consultó.
 */
export function loQueHay(items: ReadonlyArray<{ pedida: unknown; product?: any }>): string | null {
  const con = items.filter((i) => Array.isArray(i.product?.stockLevels));
  if (!con.length) return null;
  const libre = (i: (typeof con)[number]) => disponibleEn(i.product.stockLevels);
  const corto = con.find((i) => almacenQueAlcanza(i.product.stockLevels, Number(i.pedida)) == null);
  if (corto) {
    const hay = libre(corto);
    if (hay >= Number(corto.pedida)) return `${corto.product.name}: repartido en varios almacenes`;
    return hay > 0 ? `Solo hay ${renglonDicho(hay, corto.product.name, unidadDe(corto.product))}` : `No hay ${corto.product.name}`;
  }
  return con.length === 1 ? `Hay ${renglonDicho(libre(con[0]!), '', unidadDe(con[0]!.product)).replace(/ de $/, '')} en almacén` : 'Hay de todo en almacén';
}

/** Lo que costaría una compra: solo si todos los renglones traen su costo estimado; a medias engaña. */
export function costoEstimado(items: ReadonlyArray<{ quantity: unknown; estimatedCost?: unknown }>): number | null {
  if (!items.length || items.some((i) => !(Number(i.estimatedCost) > 0))) return null;
  return Math.round(items.reduce((t, i) => t + Number(i.quantity) * Number(i.estimatedCost), 0) * 100) / 100;
}

/** Material pedido al almacén: qué y cuánto en el título, para decidir sin abrirlo. */
export function deMateriales(filas: any[]): GrupoExtra {
  const href = '/erp/almacen/herramientas?tab=material';
  return [
    { clave: 'materiales', titulo: 'Material por aprobar', importe: null, href },
    filas.map((m) => {
      const cosas = (m.items ?? []).map((i: any) => i.product ? renglonDicho(i.pedida, i.product.name, unidadDe(i.product)) : cantidad(i.pedida));
      return {
        id: m.id,
        titulo: cosas.length > 2 ? `${cosas.slice(0, 2).join(', ')} y ${cosas.length - 2} más` : cosas.join(' y ') || `Material ${m.id}`,
        detalle: juntar(loQueHay(m.items ?? []), dia(m.paraCuando) ? `Para el ${dia(m.paraCuando)}` : null, paraQueTrabajo(m, m.nota), m.nota),
        ...datosDe(['En almacén', loQueHay(m.items ?? [])], ['Para cuándo', dia(m.paraCuando)], ['Para qué', paraQueTrabajo(m, m.nota)], ['Nota', m.nota]),
        ...quien(m.usuario),
        monto: null,
        fecha: iso(m.createdAt),
        href: `${href}&highlight=${m.id}`,
        aprobable: true,
      };
    }),
  ];
}

/** Lo que costó la última vez que se compró: solo si se sabe de todos los renglones; a medias engaña. */
export function costoDeLaUltimaCompra(items: ReadonlyArray<any>): number | null {
  const precio = (i: any) => Number(i.product?.purchaseOrderItems?.[0]?.unitPrice);
  if (!items.length || items.some((i) => !(precio(i) > 0))) return null;
  return Math.round(items.reduce((t, i) => t + Number(i.quantity) * precio(i), 0) * 100) / 100;
}

/** «2 × Bobina UTP (hay 3)»: el × evita el plural mal puesto, y lo que ya hay dice si de verdad hace falta comprarlo. */
export function articuloPedido(i: any): string {
  const que = `${Number(i.quantity)} × ${i.description ?? ''}`.trim();
  if (!i.product) return que;
  const hay = disponibleEn(i.product.stockLevels ?? []);
  return `${que} (${hay > 0 ? `hay ${Math.round(hay * 100) / 100}` : 'no hay'})`;
}

/** «40 × Bobina UTP, 2 × Rack y 3 más»: qué se compra, para no aprobar a ciegas. */
export function resumenDeArticulos(cosas: string[], total: number): string | null {
  const cuantos = Math.max(total, cosas.length);
  if (!cuantos) return null;
  if (!cosas.length) return `${cuantos} ${cuantos === 1 ? 'artículo' : 'artículos'}`;
  const vistas = cosas.slice(0, 2);
  return cuantos > vistas.length ? `${vistas.join(', ')} y ${cuantos - vistas.length} más` : vistas.join(' y ');
}

export const SIN_COSTO_ESTIMADO = 'Sin costo estimado';
/** Lo que se pregunta antes de aprobar una compra de la que nadie sabe el costo: de un toque se aprobaba a ciegas. */
export const AL_APROBAR_SIN_COSTO = 'No trae costo estimado ni hay una compra anterior de estos artículos para comparar. ¿Aprobarla así?';

function sinCostoEstimado(items: any[]): string | null {
  if (costoEstimado(items) != null) return null;
  const antes = costoDeLaUltimaCompra(items);
  return antes == null ? SIN_COSTO_ESTIMADO : `La última vez costó ${pesos(antes)}`;
}

/** Ni estimado ni compra anterior: es lo único que cambia la decisión, así que va como alerta y se confirma. */
function aCiegas(items: any[]): boolean {
  return sinCostoEstimado(items) === SIN_COSTO_ESTIMADO;
}

export function deRequisiciones(filas: any[]): GrupoExtra {
  return [
    { clave: 'requisiciones', titulo: 'Requisiciones por aprobar', importe: null, href: '/erp/procurement' },
    filas.map((r) => ({
      id: r.id,
      monto: costoEstimado(r.items ?? []),
      titulo: juntar(r.reqNumber, r.title) || `Requisición ${r.id}`,
      detalle: juntar(
        resumenDeArticulos((r.items ?? []).map(articuloPedido), r._count?.items ?? 0),
        sinCostoEstimado(r.items ?? []),
        r.requiredDate ? `Para el ${dia(r.requiredDate)}` : null,
        r.description,
      ),
      ...datosDe(
        ['Qué se compra', resumenDeArticulos((r.items ?? []).map(articuloPedido), r._count?.items ?? 0)],
        ['Costo', aCiegas(r.items ?? []) ? null : sinCostoEstimado(r.items ?? [])],
        ['Para cuándo', dia(r.requiredDate)],
        ['Nota', r.description],
      ),
      ...(aCiegas(r.items ?? []) ? { alerta: SIN_COSTO_ESTIMADO, confirmar: AL_APROBAR_SIN_COSTO } : {}),
      ...quien(r.requestedBy),
      fecha: iso(r.createdAt),
      href: '/erp/procurement',
      aprobable: true,
    })),
  ];
}

export function deOrdenesCompra(filas: any[]): GrupoExtra {
  const total = filas.reduce((suma, o) => suma + (Number(o.totalAmount) || 0), 0);
  return [
    { clave: 'ordenesCompra', titulo: 'Órdenes de compra por aprobar', importe: total || null, href: '/erp/procurement?tab=orders' },
    filas.map((o) => ({
      id: o.id,
      titulo: juntar(o.poNumber, o.supplier?.name) || `Orden ${o.id}`,
      detalle: juntar(o._count?.items ? `${o._count.items} ${o._count.items === 1 ? 'artículo' : 'artículos'}` : null, o.notes),
      ...quien(o.createdBy),
      monto: Number(o.totalAmount) || null,
      fecha: iso(o.createdAt),
      href: `/erp/procurement?tab=orders&id=${o.id}`,
      aprobable: true,
    })),
  ];
}

/**
 * Lo que espera por una incidencia: a RH, las que nadie ha decidido (se abren, porque hay que leer qué pasó); a dirección,
 * los descuentos propuestos. El día no trabajado lo calcula la nómina al autorizar.
 */
export function deIncidencias(filas: any[], papel: 'DIRECCION' | 'RH' | null): GrupoExtra {
  if (papel !== 'DIRECCION') {
    return [
      { clave: 'incidencias', titulo: 'Incidencias por decidir', importe: null, href: '/erp/hr/incidencias?ver=POR_DECIDIR' },
      filas.map((f) => ({
        id: f.id,
        titulo: f.concepto,
        detalle: juntar(dia(f.fecha), f.version ? 'Ya escribió su versión' : f.versionPedidaAt ? 'Se le pidió su versión' : null),
        ...quien(f.user),
        monto: null,
        fecha: iso(f.createdAt),
        href: `/erp/hr/incidencias?id=${f.id}`,
        aprobable: false,
      })),
    ];
  }
  const total = filas.reduce((s, x) => s + (num(x.montoPropuesto) ?? 0), 0);
  return [
    { clave: 'incidencias', titulo: 'Descuentos por autorizar', importe: total || null, href: '/erp/hr/incidencias?ver=CON_DIRECCION' },
    filas.map((f) => ({
      id: f.id,
      titulo: f.concepto,
      detalle: juntar(f.causaDescuento === 'DIA_NO_TRABAJADO' ? `El ${dia(f.fecha)} no trabajó: se descuenta ese día` : 'Adeudo', f.decisionNota),
      ...quien(f.user),
      monto: num(f.montoPropuesto),
      fecha: iso(f.decididaAt),
      href: `/erp/hr/incidencias?id=${f.id}`,
      aprobable: true,
    })),
  ];
}

export function deMotivos(filas: any[]): GrupoExtra {
  return [
    { clave: 'motivos', titulo: 'Motivos de asistencia', importe: null, href: '/erp/approvals' },
    filas.map((m) => ({
      id: m.id,
      titulo: categoriaDe(m.aviso as AvisoConMotivo, m.categoria)?.etiqueta ?? enPalabras(m.categoria),
      detalle: juntar(m.aviso === 'sin_entrada' ? 'No registró su entrada' : 'Sin actividad en curso', m.detalle),
      persona: m.persona ?? null,
      ...(m.avatarUrl ? { avatarUrl: m.avatarUrl } : {}),
      monto: null,
      fecha: iso(m.createdAt),
      href: '/erp/approvals',
      aprobable: true,
    })),
  ];
}

/** El cierre de una actividad se aprueba viendo sus fotos; el resto de las firmas trae qué es y de cuánto. */
export function deFirmas(filas: any[]): GrupoExtra {
  return [
    { clave: 'firmas', titulo: 'Firmas pendientes', importe: null, href: '/erp/approvals' },
    filas.map((p): ElementoExtra => {
      const tipo = String(p.instance?.entityType ?? '').toUpperCase();
      const cierre = tipo === 'ACTIVITY_CLOSURE';
      const conResumen = Boolean(p.resumen);
      const pesosMx = !p.resumen?.moneda || p.resumen.moneda === 'MXN';
      return {
        id: p.id,
        titulo: p.resumen?.titulo || p.instance?.workflow?.name || `Firma ${p.id}`,
        detalle: juntar(
          p.resumen?.detalle,
          p.instance?.workflow?.name && conResumen ? p.instance.workflow.name : null,
          !pesosMx && p.resumen?.monto != null ? `${p.resumen.monto} ${p.resumen.moneda}` : null,
          p.delegadoDe?.nombre ? `En nombre de ${p.delegadoDe.nombre}` : null,
        ),
        ...quien(p.instance?.startedBy),
        monto: pesosMx ? num(p.resumen?.monto) : null,
        fecha: iso(p.createdAt),
        href: `/erp/approvals?highlight=${p.instance?.id ?? p.id}`,
        // Sin resumen no se sabe qué se firma: se abre.
        aprobable: conResumen && !cierre,
        motivoNo: cierre ? 'Se aprueba viendo sus fotos.' : conResumen ? null : 'Ábrela para ver qué estás firmando.',
        ...(tipo === 'EXPENSE' ? { gastoId: Number(p.instance?.entityId) } : {}),
      };
    }),
  ];
}

export function deEvidencias(filas: any[]): GrupoExtra {
  return [
    { clave: 'evidencias', titulo: 'Evidencias por revisar', importe: null, href: '/erp/pizarra?vista=revision' },
    filas.map((e) => ({
      id: e.activityId,
      titulo: e.titulo || e.anNumber || `Actividad ${e.activityId}`,
      detalle: juntar(e.correccion ? 'Corrección' : 'Evidencia', e.escalada ? 'Lleva más de un día esperando' : null),
      ...quien(e.persona),
      monto: null,
      fecha: iso(e.enviadaAt),
      href: '/erp/pizarra?vista=revision',
      aprobable: false,
      motivoNo: 'Se aprueba viendo sus fotos.',
    })),
  ];
}

export function deCargos(filas: any[]): GrupoExtra {
  return [
    { clave: 'cargos', titulo: 'Cargos por pérdida', importe: filas.reduce((s, x) => s + (num(x.montoTotal) ?? 0), 0), href: '/erp/hr/cargos-perdida' },
    filas.map((c) => ({
      id: c.id,
      titulo: c.hechos ? String(c.hechos).slice(0, 80) : `Cargo ${c.id}`,
      detalle: 'Cargo por pérdida',
      ...quien(c.user),
      monto: num(c.montoTotal),
      fecha: iso(c.createdAt),
      href: '/erp/hr/cargos-perdida',
      aprobable: false,
      motivoNo: 'Lee la conformidad firmada antes de decidir.',
    })),
  ];
}
