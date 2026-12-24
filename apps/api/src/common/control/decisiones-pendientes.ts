/**
 * «Pide tu sí»: lo que Nexara NO hace sola y espera la decisión de dirección.
 *
 * Son decisiones de negocio (crear tablas, prender algo que cambia lo que ve la gente, mover equipos): los textos se
 * escriben a mano. Pero una lista escrita a mano envejece, así que lo que se puede comprobar se comprueba: `sigue` mira
 * el estado de hoy y el renglón deja de salir cuando ya se hizo. Lo que no se puede comprobar se quita a mano, aquí y en
 * `docs/PILOTO.md` (10.1), en el mismo commit.
 *
 * `desde` es el día en que se pidió (AAAA-MM-DD). `detalle` dice qué es y por qué pide un sí, en palabras de negocio.
 */
export type DecisionPendiente = {
  clave: string;
  titulo: string;
  detalle: string;
  /** Una línea corta de contexto (qué lo frena, cuánto lleva). */
  nota: string;
  desde: string;
  /** Dónde leer la propuesta completa, si existe dentro del sistema o del repo. */
  referencia: string | null;
  /** La regla de «Cuánto hace Nexara sola» que se prende con este sí, si basta con eso. */
  ajuste?: string;
};

/** Lo que se mira para saber si una decisión sigue esperando. `null` = no se pudo leer (la decisión se queda). */
export type EstadoDeHoy = {
  /** La posición de cada regla de «Cuánto hace Nexara sola». */
  posicion: (clave: string) => string | null;
  /** «ok», «aviso», «rojo» o null si no se leyó. */
  salud: (id: string) => string | null;
  pasosSinAprobador: number | null;
  llaveDeSalud: boolean;
};

type DecisionEscrita = DecisionPendiente & { sigue?: (hoy: EstadoDeHoy) => boolean; tituloHoy?: (hoy: EstadoDeHoy) => string };

const DECISIONES: readonly DecisionEscrita[] = [
  {
    clave: 'visibilidad',
    titulo: 'Que cada quien vea solo lo suyo',
    detalle: 'Cotizaciones, precios y evidencias se ven solo por su autor, sus jefes y con quien se comparten. Está listo y apagado.',
    nota: 'Cambia lo que ve casi todo el equipo',
    desde: '2026-11-20',
    referencia: null,
    ajuste: 'visibilidad.compartimentada',
    sigue: (hoy) => hoy.posicion('visibilidad.compartimentada') !== 'activo',
  },
  {
    clave: 'boton-deshacer',
    titulo: 'Prender «Deshacer» en el Historial',
    detalle: 'El botón ya está en la web y en las apps. Al prenderlo, quien puede editar una actividad, un proyecto o un vehículo podrá regresar un cambio.',
    nota: 'Nunca toca dinero, nómina ni minutos',
    desde: '2026-11-29',
    referencia: 'docs/PILOTO.md',
    ajuste: 'piloto.historial_deshacer',
    sigue: (hoy) => hoy.posicion('piloto.historial_deshacer') !== 'activo',
  },
  {
    clave: 'integra-sin-eventos',
    titulo: 'Integra no recibe eventos de los equipos',
    detalle: 'Los equipos de acceso dejaron de reportar porque su dirección dejó de resolver. Apuntarlos de nuevo escribe en los equipos físicos y pide a alguien presente.',
    nota: 'Hay dos caminos: recrear la dirección o reapuntar los equipos',
    desde: '2026-11-15',
    referencia: 'docs/INTEGRA-OPS.md',
    sigue: (hoy) => hoy.salud('integra-push') !== 'ok',
  },
  {
    clave: 'flujos-sin-aprobador',
    titulo: 'Pasos de aprobación sin quién los apruebe',
    detalle: 'Son pasos de órdenes de compra y de cotizaciones por monto que no tienen aprobador por persona ni por puesto: nadie podría decidirlos.',
    nota: 'Falta decir quién aprueba cada uno',
    desde: '2026-11-29',
    referencia: null,
    sigue: (hoy) => hoy.pasosSinAprobador !== 0,
    tituloHoy: (hoy) =>
      hoy.pasosSinAprobador == null
        ? 'Pasos de aprobación sin quién los apruebe'
        : hoy.pasosSinAprobador === 1
          ? '1 paso de aprobación sin quién lo apruebe'
          : `${hoy.pasosSinAprobador} pasos de aprobación sin quién los apruebe`,
  },
  {
    clave: 'historial-a-su-tabla',
    titulo: 'Guardar el Historial sin fecha de borrado',
    detalle: 'Hoy se borra a los 90 días. Pasarlo a su lugar definitivo copia lo ya guardado y desde entonces no se pierde.',
    nota: 'La copia escribe en la base: la hace desarrollo con tu sí',
    desde: '2026-11-29',
    referencia: 'docs/PILOTO.md',
    sigue: (hoy) => hoy.posicion('piloto.historial_tabla') !== 'activo',
  },
  {
    clave: 'actividad-ultima-edicion',
    titulo: 'Avisar cuando dos personas editan la misma actividad',
    detalle: 'Falta guardar cuándo se editó cada actividad por última vez. Sin ese dato, gana quien guarda al final.',
    nota: 'Cambia la base de datos: pide tu sí',
    desde: '2026-11-29',
    referencia: 'docs/PILOTO.md',
  },
  {
    clave: 'tablas-bloque-b',
    titulo: 'Dos listas nuevas, vacías',
    detalle: 'Una guarda pendientes con responsable y fecha límite; la otra evita que se pierdan eventos si el servidor falla a la mitad.',
    nota: 'Cambia la base de datos: pide tu sí',
    desde: '2026-11-29',
    referencia: 'docs/PILOTO.md',
  },
  {
    clave: 'llave-de-salud',
    titulo: 'Llave para que el monitor lea la salud',
    detalle: 'El monitor de fuera no puede leer cómo están las integraciones hasta que se ponga su llave en el servidor.',
    nota: 'La pone quien despliega',
    desde: '2026-11-28',
    referencia: 'docs/PILOTO.md',
    sigue: (hoy) => !hoy.llaveDeSalud,
  },
];

/** Las que siguen esperando hoy, sin las funciones de comprobación. */
export function decisionesDeHoy(hoy: EstadoDeHoy): DecisionPendiente[] {
  return DECISIONES.filter((d) => !d.sigue || d.sigue(hoy)).map(({ sigue: _sigue, tituloHoy, ...d }) => (tituloHoy ? { ...d, titulo: tituloHoy(hoy) } : d));
}

export const CLAVES_DE_DECISION: readonly string[] = DECISIONES.map((d) => d.clave);
/** Para las pruebas de textos: todas, sin mirar su estado. */
export const TODAS_LAS_DECISIONES: readonly DecisionPendiente[] = DECISIONES;
