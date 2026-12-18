/**
 * Lo que cada quien hace en la plataforma, para que el asistente conteste según su puesto (Adam, 18-12-2026: al CEO
 * que pregunta «¿cómo subo evidencias?» no le explica cómo subirlas, porque no las sube: le explica cómo revisarlas).
 *
 * Sale de las mismas reglas que deciden las pantallas, no de una lista nueva:
 *   - quién lleva actividades y quién checa: `sinActividades` y `sinChecador` (dirección, plataforma y RH no);
 *   - quién tiene gente a cargo: el alcance del chat (`resolveChatScope`), igual que «¿quién está en jornada?»;
 *   - quién asigna a otros: `puedeAsignarConIa` (todo mando con gente, el arquitecto y dirección);
 *   - quién asigna desde este chat: solo el CEO (`asignar` del servicio);
 *   - quién cotiza: `puedeCotizar`.
 * Todo es puro: el servicio consulta la base y pasa aquí lo que encontró. Si no pudo leerla, el perfil es `null` y
 * el asistente contesta lo general, como antes.
 */
import {
  isCeoEquivalentEmail,
  isDeveloperSuperAdminEmail,
  sinActividades,
  sinChecador,
} from '../../common/platform-accounts.js';
import { puedeCotizar, ROLES } from '../../common/rbac/roles.v2.js';
import { TEMAS_AYUDA, type TemaAyuda } from './ayuda-core.js';

export type PerfilDeUso = {
  /** CEO, su equivalente o la cuenta de desarrollo: alcanzan a toda la empresa. */
  direccion: boolean;
  /** No lleva actividades propias: no sube evidencias, no inicia ni se auto-asigna actividades. */
  sinActividades: boolean;
  /** No registra entrada, salida ni comida. */
  sinChecador: boolean;
  /** Tiene gente a su cargo: revisa sus evidencias y ve quién está en jornada. */
  conEquipo: boolean;
  /** Asigna trabajo a otros en Actividades. */
  asignaAOtros: boolean;
  /** Asigna desde este chat («asígnale a…»). */
  asignaDesdeChat: boolean;
  /** Cotiza. */
  cotiza: boolean;
};

export type QuienPregunta = { email?: string | null; roleKey?: string | null };
export type DatosDePerfil = {
  alcance: { isOmniscient: boolean; reportIds: number[] };
  /** `puedeAsignarConIa`. */
  asignaAOtros: boolean;
};

export function perfilDeUso(user: QuienPregunta, datos: DatosDePerfil): PerfilDeUso {
  const direccion = isCeoEquivalentEmail(user.email) || isDeveloperSuperAdminEmail(user.email);
  return {
    direccion,
    sinActividades: sinActividades(user),
    sinChecador: sinChecador(user),
    conEquipo: direccion || datos.alcance.isOmniscient || datos.alcance.reportIds.length > 0,
    asignaAOtros: direccion || datos.asignaAOtros,
    asignaDesdeChat: direccion,
    cotiza: direccion || puedeCotizar(user.roleKey) || user.roleKey === ROLES.SUPER_ADMIN,
  };
}

export type EnlaceAyuda = { titulo: string; ruta: string };
export type RespuestaAyuda = { texto: string; enlaces: EnlaceAyuda[] };

const MIAS: EnlaceAyuda = { titulo: 'Mías', ruta: '/erp/pizarra?vista=mias' };
const HOY: EnlaceAyuda = { titulo: 'Hoy del equipo', ruta: '/erp/pizarra?vista=equipo' };
const POR_REVISAR: EnlaceAyuda = { titulo: 'Por revisar', ruta: '/erp/pizarra?vista=revision' };
const ASISTENCIAS: EnlaceAyuda = { titulo: 'Asistencias', ruta: '/erp/asistencias' };
const DESEMPENO: EnlaceAyuda = { titulo: 'Desempeño', ruta: '/erp/asistencias/indicadores' };
const ORGANIGRAMA: EnlaceAyuda = { titulo: 'Organigrama', ruta: '/erp/organigrama' };

const NO_LLEVAS = 'no llevas actividades propias';
const COMO_SE_REVISA =
  'en Actividades › «Por revisar» toca «Revisar», apruébala con calificación de 1 a 5 y observaciones, o devuelve el paso que falte.';

/**
 * Lo que cambia según el perfil. `null` = la respuesta general del tema. Solo están los temas donde el puesto cambia
 * la respuesta; los demás (clientes, proyectos, reuniones…) se contestan igual para todos.
 */
const VARIANTES: Record<string, (p: PerfilDeUso, base: RespuestaAyuda) => RespuestaAyuda | null> = {
  evidencias: (p, base) => {
    if (p.sinActividades && p.conEquipo) {
      return {
        texto: `Tú no subes evidencias: ${NO_LLEVAS}. Las sube quien ejecuta cada actividad y a ti te toca revisarlas: ${COMO_SE_REVISA}`,
        enlaces: [POR_REVISAR],
      };
    }
    if (p.sinActividades) {
      return { texto: `Tú no subes evidencias: ${NO_LLEVAS}. Las sube quien ejecuta cada actividad y las revisa su jefe.`, enlaces: [] };
    }
    if (p.conEquipo) {
      return {
        texto: `${base.texto} Las de tu equipo las revisas en Actividades › «Por revisar».`,
        enlaces: [...base.enlaces, POR_REVISAR],
      };
    }
    return null;
  },
  revisar: (p) => {
    if (p.conEquipo) return null;
    if (p.sinActividades) {
      return { texto: 'Revisar evidencias le toca al jefe de quien hizo la actividad; tu puesto no lleva actividades ni tiene gente a cargo.', enlaces: [] };
    }
    return {
      texto:
        'Revisar evidencias le toca al jefe de quien hizo la actividad (o a quien responde por ese trabajo). Si te toca revisar alguna, en Actividades te aparece la pestaña «Por revisar». Cuando revisan las tuyas, te llega su decisión.',
      enlaces: [MIAS],
    };
  },
  'mis-actividades': (p) => {
    if (!p.sinActividades) return null;
    if (p.conEquipo) {
      return {
        texto:
          'No llevas actividades propias, así que no tienes cola personal. Lo del equipo está en Actividades › «Hoy» (cada persona con su actividad abierta y su semáforo) y lo que espera tu visto bueno, en «Por revisar».',
        enlaces: [HOY, POR_REVISAR],
      };
    }
    return { texto: 'No llevas actividades propias, así que no tienes cola en Actividades.', enlaces: [] };
  },
  'iniciar-actividad': (p) => {
    if (!p.sinActividades) return null;
    return {
      texto: `Tú no inicias actividades: ${NO_LLEVAS}. Las inicia y las termina quien las ejecuta, y al terminar quedan en revisión${
        p.conEquipo ? '; las de tu equipo te llegan a Actividades › «Por revisar».' : '.'
      }`,
      enlaces: p.conEquipo ? [POR_REVISAR] : [],
    };
  },
  'auto-asignar': (p) => {
    if (!p.sinActividades) return null;
    return {
      texto: `No llevas actividades propias, así que no te auto-asignas.${
        p.asignaAOtros ? ' Para darle trabajo a alguien usa «Asignar con IA» arriba de Actividades o «＋ Asignar» en su tarjeta de «Hoy».' : ''
      }`,
      enlaces: p.asignaAOtros ? [HOY] : [],
    };
  },
  'no-cumplida': (p) => {
    if (!p.sinActividades) return null;
    if (!p.conEquipo) return { texto: `A ti no se te vence nada: ${NO_LLEVAS}.`, enlaces: [] };
    return {
      texto: `A ti no se te vence nada: ${NO_LLEVAS}. En las de tu equipo, pasarse de la hora no la cierra: el semáforo la marca atrasada, y al checar su salida lo que vencía y no entregaron pasa a «No cumplida». Como superior puedes reprogramarla o marcarla con causa; el incumplimiento cuenta en sus indicadores.`,
      enlaces: [HOY],
    };
  },
  asignar: (p) => {
    if (p.asignaDesdeChat) {
      return {
        texto:
          'En Actividades usa «Asignar con IA» (arriba; lo dictas o lo escribes) o «＋ Asignar» en la tarjeta de cada persona en «Hoy». Desde aquí también: «asígnale a Raúl revisar las cámaras mañana a las 10», y te pido confirmación antes de crear nada.',
        enlaces: [HOY],
      };
    }
    if (p.asignaAOtros) {
      return {
        texto: `En Actividades usa «Asignar con IA» (arriba) o «＋ Asignar» en la tarjeta de cada persona de tu equipo en «Hoy».${
          p.sinActividades ? '' : ' Para ti mismo es «Auto-asignarme» en «Mías».'
        }`,
        enlaces: [HOY],
      };
    }
    if (p.sinActividades) {
      return { texto: 'Asignar actividades le toca a los jefes de cada área; tu puesto no lleva actividades propias.', enlaces: [] };
    }
    return {
      texto: 'Asignarle trabajo a otros le toca a sus jefes. Tú puedes darte trabajo con «Auto-asignarme» en Actividades › «Mías».',
      enlaces: [MIAS],
    };
  },
  equipo: (p) =>
    p.conEquipo
      ? null
      : {
          texto: '«Hoy» del equipo y «Equipo del día» son para quien tiene gente a su cargo. Tu jefe directo y tu área están en el Organigrama.',
          enlaces: [ORGANIGRAMA],
        },
  checar: (p) =>
    p.sinChecador
      ? {
          texto: `Tú no checas: tu puesto no registra entrada ni salida.${
            p.conEquipo ? ' Para ver a tu equipo abre Asistencias › «Equipo del día» o pregúntame «¿quién está en jornada?».' : ''
          }`,
          enlaces: p.conEquipo ? [ASISTENCIAS] : [],
        }
      : null,
  comida: (p) =>
    p.sinChecador
      ? {
          texto: `Tu puesto no registra la comida.${
            p.conEquipo
              ? ' Quien de tu equipo sale a comer fuera del horario (3:00 a 4:00 p.m.) escribe el motivo, y su jefe directo lo aprueba o lo rechaza.'
              : ''
          }`,
          enlaces: [],
        }
      : null,
  retardos: (p) =>
    p.sinChecador
      ? {
          texto: `A ti no se te cuentan retardos: tu puesto no checa.${
            p.conEquipo ? ' Los del equipo (entregas en tiempo y forma, retardos, uniforme y horas) están en «Desempeño».' : ''
          }`,
          enlaces: p.conEquipo ? [DESEMPENO] : [],
        }
      : null,
  horario: (p) =>
    p.sinChecador
      ? {
          texto:
            'Tu puesto no checa. El horario del equipo es de 10:00 a 18:00 con 15 minutos de tolerancia (o el horario propio de cada quien) y la comida de 3:00 a 4:00 p.m., con regreso a más tardar 4:05.',
          enlaces: p.conEquipo ? [ASISTENCIAS] : [],
        }
      : null,
  cotizaciones: (p) =>
    p.cotiza
      ? null
      : {
          texto:
            'Tu puesto no cotiza: cotizan dirección, ventas, coordinadores, administración, arquitecto y encargado de soporte. Si un cliente te pide un precio, pásale sus datos a tu jefe.',
          enlaces: [],
        },
};

/** La respuesta de un tema de la guía para quien pregunta. Sin perfil, la general de siempre. */
export function ayudaSegunPerfil(temaId: string, perfil: PerfilDeUso | null): RespuestaAyuda {
  const tema: TemaAyuda | undefined = TEMAS_AYUDA.find((t) => t.id === temaId);
  if (!tema) return { texto: '', enlaces: [] };
  const base: RespuestaAyuda = { texto: tema.respuesta, enlaces: [{ titulo: tema.titulo, ruta: tema.ruta }] };
  if (!perfil) return base;
  return VARIANTES[temaId]?.(perfil, base) ?? base;
}

/** Como lo pinta el chat: el texto y una liga «Abrir …» por renglón (la web y las apps las vuelven tarjetas). */
export function textoDeAyuda(r: RespuestaAyuda): string {
  return [r.texto, ...r.enlaces.map((e) => `[Abrir ${e.titulo}](${e.ruta})`)].join('\n');
}

/** Las de antes de este cambio: las ve quien usa una app anterior o si no se pudo leer el perfil. */
export const PARA_EMPEZAR_GENERAL = ['¿Qué tengo pendiente hoy?', '¿Quién está en jornada?', '¿Cómo subo evidencias?', '¿Cómo pido viáticos?'];
const SUGERENCIAS_GENERALES = ['Mis pendientes de hoy', '¿Quién está en jornada?', '¿Cómo subo evidencias?'];

/**
 * Las preguntas de un toque al abrir el asistente. Todas las contestan las reglas (no gastan IA) y ninguna le pregunta
 * a alguien por algo que su puesto no hace.
 */
export function paraEmpezar(perfil: PerfilDeUso | null): string[] {
  if (!perfil) return [...PARA_EMPEZAR_GENERAL];
  if (perfil.sinActividades) {
    if (perfil.conEquipo) {
      return [
        '¿Quién está en jornada?',
        '¿Quién no ha checado?',
        '¿Cómo reviso evidencias?',
        perfil.asignaAOtros ? '¿Cómo asigno una actividad?' : '¿Qué puedes hacer?',
      ];
    }
    return ['¿Qué puedes hacer?', '¿Dónde veo el organigrama?', '¿Cómo cambio mi contraseña?'];
  }
  if (perfil.conEquipo) return ['¿Qué tengo pendiente hoy?', '¿Quién está en jornada?', '¿Cómo reviso evidencias?', '¿Cómo subo evidencias?'];
  return ['¿Qué tengo pendiente hoy?', 'Mi asistencia de hoy', '¿Cómo subo evidencias?', '¿Cómo pido viáticos?'];
}

/** La de antes de este cambio, para una app anterior o si no se pudo leer el perfil. */
export const BIENVENIDA_GENERAL =
  'Pregúntame cómo se hace algo en la plataforma, qué tienes pendiente o pídeme que asigne una actividad. Si algo te falló, cuéntamelo: lo reviso contra los registros.';

/** Lo que el asistente dice al abrirlo: solo ofrece lo que esa persona sí hace. */
export function bienvenidaDe(perfil: PerfilDeUso | null): string {
  if (!perfil) return BIENVENIDA_GENERAL;
  const que = [
    'cómo se hace algo en la plataforma',
    ...(perfil.sinActividades ? [] : ['qué tienes pendiente']),
    ...(perfil.conEquipo ? ['quién está en jornada'] : []),
  ];
  const pregunta = perfil.asignaDesdeChat
    ? `${que.join(', ')}, o pídeme que asigne una actividad`
    : que.length > 1
      ? `${que.slice(0, -1).join(', ')} o ${que[que.length - 1]}`
      : que[0];
  return `Pregúntame ${pregunta}. Si algo te falló, cuéntamelo: lo reviso contra los registros.`;
}

/** Las que acompañan una respuesta (tres). */
export function sugerenciasDe(perfil: PerfilDeUso | null): string[] {
  return perfil ? paraEmpezar(perfil).slice(0, 3) : [...SUGERENCIAS_GENERALES];
}

/**
 * Un renglón para la IA con lo que quien pregunta hace y no hace. Va en el mensaje de la persona (no en el bloque con
 * caché) y no lleva nombres ni datos: solo su papel en la plataforma.
 */
export function perfilParaIA(perfil: PerfilDeUso | null): string | null {
  if (!perfil) return null;
  const partes = [
    ...(perfil.direccion ? ['es de dirección y alcanza a toda la empresa'] : []),
    perfil.sinActividades
      ? 'no lleva actividades propias (no sube evidencias, no inicia ni se auto-asigna actividades)'
      : 'lleva actividades propias y sube sus evidencias',
    perfil.sinChecador ? 'no checa entrada, salida ni comida' : 'checa entrada, salida y comida',
    perfil.conEquipo
      ? 'tiene gente a cargo: revisa y califica sus evidencias y ve quién está en jornada'
      : 'no tiene gente a cargo (no revisa evidencias de otros ni ve quién está en jornada)',
    perfil.asignaAOtros ? 'asigna actividades a otros' : 'no asigna actividades a otros',
    perfil.cotiza ? 'cotiza' : 'no cotiza',
  ];
  return `Qué hace en la plataforma: ${partes.join('; ')}.`;
}
