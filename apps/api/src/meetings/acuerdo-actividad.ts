import { workDateKey } from '../common/time/workday.js';

/**
 * Un acuerdo de reunión convertido en actividad del responsable (Adam, 12-10): «Tarea · Junta» interna, de UN día:
 * el de su fecha compromiso. Antes iba de la reunión a la fecha compromiso y, desde que las actividades son de un
 * solo día (20-11-2026), el servidor la rechazaba: el acuerdo se guardaba sin actividad.
 */

/** `AAAA-MM-DD` de una columna `@db.Date` (llega como medianoche UTC). */
const dia = (d: Date | null | undefined): string | null =>
  d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null;

/** Prioridad de la actividad: Alta, Media o Baja (Media si no se dijo). */
export function prioridadActividad(valor?: string | null): 'Alta' | 'Media' | 'Baja' {
  const v = String(valor ?? '').trim().toLowerCase();
  return v === 'alta' ? 'Alta' : v === 'baja' ? 'Baja' : 'Media';
}

const recortar = (texto: string, max: number) => (texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto);

export function actividadDeAcuerdo(
  acuerdo: { descripcion: string; responsableId: number | null; fechaCompromiso: Date | null },
  reunion: {
    titulo: string;
    fecha: Date;
    /** De qué fue la junta: su trabajo queda en ese proyecto o en ese cliente de servicio. */
    proyecto?: { id: number; clientId: number | null } | null;
    clientId?: number | null;
    /** Un cliente final solo lleva suministro: la tarea queda interna y se dice de quién es. */
    clienteFinal?: { nombre: string } | null;
  },
  creadoPorId: number,
  /** «alta» | «media» | «baja» (minuta con IA) o ya en forma de actividad («Alta»…). */
  prioridad?: string | null,
  /** Hoy en México (`AAAA-MM-DD`): un compromiso que ya pasó cae hoy, no en un día vencido. */
  hoy: string = workDateKey(new Date()),
): Record<string, unknown> {
  const descripcion = acuerdo.descripcion.trim();
  const diaReunion = dia(reunion.fecha);
  const compromiso = dia(acuerdo.fechaCompromiso);
  const elDia = compromiso && compromiso < hoy ? hoy : compromiso;

  const dto: Record<string, unknown> = {
    titulo: recortar(descripcion, 200),
    indicaciones: recortar(
      `Acuerdo de la reunión «${reunion.titulo}»${diaReunion ? ` del ${diaReunion}` : ''}.` +
        (reunion.clienteFinal ? ` Cliente: ${reunion.clienteFinal.nombre}.` : '') +
        (compromiso && elDia !== compromiso ? ` Se había quedado para el ${compromiso}.` : '') +
        (descripcion.length > 200 ? `\n\n${descripcion}` : ''),
      4000,
    ),
    responsableId: acuerdo.responsableId,
    creadoPorId,
    estatus: 'Pendiente',
    prioridad: prioridadActividad(prioridad),
    coreKind: 'tarea',
    activityType: 'INTERNAL',
    ticketType: 'OTRO',
    ticketTypeCustom: 'Junta',
    workType: 'ISSUE',
    evidencePhotoRequired: 2,
  };
  if (reunion.proyecto) {
    dto.projectId = reunion.proyecto.id;
    if (reunion.proyecto.clientId) dto.clientId = reunion.proyecto.clientId;
  } else if (reunion.clientId) {
    dto.clientId = reunion.clientId;
  }
  if (elDia) {
    dto.periodoInicio = elDia;
    dto.periodoFin = elDia;
  }
  return dto;
}
