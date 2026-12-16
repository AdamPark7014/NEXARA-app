/**
 * Controles que una sugerencia NO puede quitar (Adam, 16-12-2026: «si le dice quita la geolocalización… pues no,
 * porque es para que mejoren su trabajo… que se detecte y no lo haga y les responda: esto funciona por esto»).
 *
 * Cada control lleva su porqué en palabras para contestarle a la persona. Pedir que un control funcione mejor
 * (más rápido, con más margen, con mejor aviso) sí es una mejora; pedir quitarlo, apagarlo o volverlo opcional no.
 * Puro: sin Nest ni Prisma.
 */
export type ControlProtegido = {
  id: 'geolocalizacion' | 'foto-asistencia' | 'evidencias' | 'cierre-automatico' | 'un-dia' | 'revision' | 'asistencia';
  /** Como se le nombra a la persona: «la ubicación». */
  nombre: string;
  /** Sobre el texto normalizado (minúsculas, sin acentos ni signos). */
  patron: RegExp;
  porque: string;
};

export const CONTROLES_PROTEGIDOS: readonly ControlProtegido[] = [
  {
    id: 'geolocalizacion',
    nombre: 'la ubicación',
    patron: /\b(?:geolocalizacion|ubicacion|gps|localizacion|geocerca|rastreo)\b/,
    porque:
      'La ubicación confirma que la entrada, las evidencias y los traslados se hicieron en el sitio. También te protege a ti: con ella nadie puede poner en duda que estuviste ahí.',
  },
  {
    id: 'foto-asistencia',
    nombre: 'la foto al registrar asistencia',
    patron: /\b(?:selfie|selfies|foto (?:de|al|para) (?:la |mi )?(?:entrada|salida|checar|checada|asistencia))\b/,
    porque: 'La foto confirma que quien registra es la persona y no alguien más con su teléfono.',
  },
  {
    id: 'cierre-automatico',
    nombre: 'el cierre automático del día',
    patron: /\b(?:cierre automatico|cierr[ae]n? sol[ao]s?|no cumplid[ao]s?)\b/,
    porque:
      'Las actividades son de un solo día: al cierre de la jornada lo que sigue abierto se cierra para que el pendiente no se arrastre sin que nadie lo vea.',
  },
  {
    id: 'un-dia',
    nombre: 'que cada actividad sea de un día',
    patron: /\bactividad(?:es)? de (?:varios|mas|dos|tres|muchos) dias?\b/,
    porque:
      'El trabajo de varios días se reparte en una actividad por día para que cada día tenga su avance, su evidencia y su cierre.',
  },
  {
    id: 'evidencias',
    nombre: 'las evidencias',
    patron: /\b(?:evidencia|evidencias|fotos? de (?:antes|durante|despues)|hoja de servicio|hojas de servicio)\b/,
    porque:
      'Las evidencias son la prueba del trabajo ante el cliente y lo que respalda tu actividad cuando se revisa o se cobra.',
  },
  {
    id: 'revision',
    nombre: 'la revisión y las aprobaciones',
    patron: /\b(?:aprobacion|aprobaciones|autorizacion|autorizaciones|revision|revisiones|visto bueno)\b/,
    porque: 'La revisión de quien responde por el trabajo es el filtro que evita errores con el cliente y respalda lo que se paga.',
  },
  {
    id: 'asistencia',
    nombre: 'el registro de asistencia',
    patron: /\b(?:checar|checada|checadas|registrar (?:la |mi )?(?:entrada|salida)|registro de (?:entrada|salida|asistencia)|asistencia|retardo|retardos|descuento|descuentos)\b/,
    porque:
      'El registro de entrada y salida es la base de la nómina: sin él no hay forma de pagar bien las horas ni de justificar una falta.',
  },
];

/** Pide quitar, apagar o volver opcional (no «que tarde menos» ni «que avise»). Sobre el texto normalizado. */
const QUITAR =
  /\b(?:quit\w*|elimin\w*|ya no|no pid\w*|no exij\w*|desactiv\w*|apag\w*|deshabilit\w*|opcional(?:es)?|no sean? obligatori\w*|dej\w* de|saquen|borr\w*|sin (?:la|el|las|los|tener que|necesidad de))\b/;

/** El control que la sugerencia quiere quitar, o `null` si no quita ninguno. */
export function controlQueQuita(normalizado: string): ControlProtegido | null {
  if (!QUITAR.test(normalizado)) return null;
  return CONTROLES_PROTEGIDOS.find((c) => c.patron.test(normalizado)) ?? null;
}
