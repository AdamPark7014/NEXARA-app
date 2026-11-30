/**
 * «Pide tu sí»: lo que Nexara Piloto NO hace sola y espera la decisión de dirección.
 *
 * Es una lista escrita a mano, a propósito: son decisiones de negocio (crear tablas, publicar apps, mover equipos), no
 * datos que se puedan calcular. Vive aquí para que el Centro de control la enseñe y deja de salir cuando alguien quita
 * su renglón. Es la misma lista de `docs/PILOTO.md` («Lo que espera decisión de Adam») y de
 * `docs/PILOTO-MANUAL-DE-TRABAJO.md` (sección 8): al resolver una, se quita de los tres lados en el mismo commit.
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
};

export const DECISIONES_PENDIENTES: readonly DecisionPendiente[] = [
  {
    clave: 'integra-sin-eventos',
    titulo: 'Integra no recibe eventos desde el 14 de noviembre',
    detalle: 'Los equipos de acceso dejaron de reportar porque su dirección dejó de resolver. Apuntarlos de nuevo escribe en los equipos físicos y pide a alguien presente.',
    nota: 'Hay dos caminos: recrear la dirección o reapuntar los equipos',
    desde: '2026-11-15',
    referencia: 'docs/INTEGRA-OPS.md',
  },
  {
    clave: 'publicar-apps',
    titulo: 'Publicar las apps con Historial y cola con clave',
    detalle: 'Android e iOS ya lo traen en el código y pasan sus pruebas, pero nadie lo tiene en el teléfono.',
    nota: 'Publicar en las tiendas pide tu sí',
    desde: '2026-11-29',
    referencia: 'docs/PILOTO.md',
  },
  {
    clave: 'boton-deshacer',
    titulo: 'Cómo se ve «Deshacer» en el Historial',
    detalle: 'El servidor ya sabe deshacer un cambio de una actividad, un proyecto o un vehículo. Falta acordar el botón en la web y en las apps, y prenderlo.',
    nota: 'Apagado de fábrica: nadie lo puede usar todavía',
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
    clave: 'actividad-ultima-edicion',
    titulo: 'Un dato nuevo en cada actividad: cuándo se editó por última vez',
    detalle: 'Sin él, el aviso «alguien más cambió esto» no funciona en actividades.',
    nota: 'Cambia la base de datos: pide tu sí',
    desde: '2026-11-29',
    referencia: 'docs/PILOTO.md',
  },
  {
    clave: 'flujos-sin-aprobador',
    titulo: 'Dieciséis pasos de flujos sin quién los apruebe',
    detalle: 'Los pasos sembrados de órdenes de compra y cotizaciones por monto no tienen aprobador por persona ni por rol: nadie podría decidirlos.',
    nota: 'Hoy no hay ninguna firma esperando',
    desde: '2026-11-29',
    referencia: null,
  },
  {
    clave: 'historial-a-su-tabla',
    titulo: 'Pasar el Historial a su tabla definitiva',
    detalle: 'Lleva unos días escribiéndose en los dos lados para comparar. Pasarlo copia lo ya guardado y desde entonces no se borra a los 90 días.',
    nota: 'La copia escribe en la base: pide tu sí',
    desde: '2026-11-29',
    referencia: 'docs/PILOTO.md',
  },
  {
    clave: 'llave-de-salud',
    titulo: 'Llave para que el monitor lea la salud',
    detalle: 'Las rutas de salud de las integraciones están cerradas hasta que se ponga su llave en el servidor.',
    nota: 'Sin ella el monitor de fuera no las puede leer',
    desde: '2026-11-28',
    referencia: 'docs/PILOTO.md',
  },
];
