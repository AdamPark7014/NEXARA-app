/**
 * El camino completo de un proyecto (punto 3.1): prospecto → levantamiento → cotización → aprobación → planos →
 * cronología → cierre, y de ahí a «proyectos anteriores».
 *
 * No guarda nada: cada paso se deduce de lo que ya existe (el prospecto que lo originó, sus actividades, sus
 * cotizaciones, planos, etapas y actas), para que no pueda mentir por un campo que nadie actualizó. No lleva montos,
 * así que lo puede ver cualquiera que vea el proyecto.
 */
import { isFinishedStatus } from '../activities/activity-status.js';
import { isCancelledStatus } from '../activities/activity-superiors.js';

/** Valor de `OperationalProject.fuente` cuando el proyecto nació de un prospecto; `fuenteRef` lleva su id. */
export const FUENTE_PROSPECTO = 'PROSPECTO';

export type ClavePasoFlujo = 'prospecto' | 'levantamiento' | 'cotizacion' | 'aprobacion' | 'planos' | 'cronologia' | 'cierre';

/**
 * - `hecho`: hay con qué probarlo.
 * - `actual`: es el paso que toca ahora (uno solo).
 * - `pendiente`: viene después.
 * - `saltado`: un paso posterior ya se hizo y de este no quedó registro.
 * - `no_aplica`: el proyecto no pasó por aquí (se abrió sin prospecto).
 */
export type EstadoPasoFlujo = 'hecho' | 'actual' | 'pendiente' | 'saltado' | 'no_aplica';

export type PasoFlujo = {
  clave: ClavePasoFlujo;
  titulo: string;
  estado: EstadoPasoFlujo;
  /** Qué lo prueba o qué falta, en una frase. */
  detalle: string;
  /** La parte del proyecto donde se resuelve (mismas claves que las pestañas de la web). */
  pestana: string;
};

export type EntradaFlujo = {
  status: string;
  /** El prospecto del que nació, si nació de uno. */
  prospecto: { id: number; nombre: string | null } | null;
  actividades: { titulo: string; estatus: string; subtipo?: string | null }[];
  /** Solo las cotizaciones ligadas al proyecto. */
  cotizaciones: { id: number; status: string; folio: string | null }[];
  /** Documentos de tipo plano. */
  planos: number;
  /** Diseños de cámaras ligados. */
  disenos: number;
  etapas: { plannedDate: Date | string | null }[];
  /** Actas de entrega subidas. */
  actas: number;
  /**
   * Ya se trabaja en él: está «En curso» o alguien ya registró trabajo en sus actividades. Entonces levantamiento,
   * cotización, aprobación y planos ya pasaron aunque no haya registro, y lo que toca es la cronología o el cierre
   * (Adam, 18-12-2026: «Renovación de IPADE ya se inició y me aparece en levantamiento»).
   */
  trabajoIniciado?: boolean;
};

export type FlujoProyecto = {
  pasos: PasoFlujo[];
  /** El paso que toca; `null` si ya se cerró, se canceló o solo falta arrancar el trabajo. */
  actual: ClavePasoFlujo | null;
  /** Ya es un proyecto anterior (cerrado o cancelado). */
  anterior: boolean;
  cancelado: boolean;
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const esLevantamiento = (a: { titulo: string; subtipo?: string | null }) =>
  /^levant/i.test(String(a.subtipo ?? '').trim()) || /\blevantamiento\b/i.test(a.titulo ?? '');

type Borrador = Omit<PasoFlujo, 'estado'> & { hecho: boolean; noAplica?: boolean };

export function flujoDelProyecto(e: EntradaFlujo): FlujoProyecto {
  const cerrado = e.status === 'COMPLETED';
  const cancelado = e.status === 'CANCELLED';

  const levantamientos = e.actividades.filter((a) => esLevantamiento(a) && !isCancelledStatus(a.estatus));
  const levantamientoHecho = levantamientos.some((a) => isFinishedStatus(a.estatus));

  const enviadas = e.cotizaciones.filter((c) => c.status !== 'DRAFT');
  const aprobada = e.cotizaciones.find((c) => c.status === 'APPROVED');
  const esperando = e.cotizaciones.some((c) => c.status === 'SENT');
  const folios = enviadas.map((c) => c.folio).filter((f): f is string => Boolean(f));

  const conPlanos = e.planos > 0 || e.disenos > 0;
  const sinFecha = e.etapas.filter((x) => !x.plannedDate).length;
  const cronologiaHecha = e.etapas.length > 0 && sinFecha === 0;

  const borradores: Borrador[] = [
    {
      clave: 'prospecto',
      titulo: 'Prospecto',
      hecho: Boolean(e.prospecto),
      noAplica: !e.prospecto,
      detalle: e.prospecto
        ? `Llegó como prospecto${e.prospecto.nombre ? `: ${e.prospecto.nombre}` : ''}`
        : 'Se abrió directo, sin prospecto',
      pestana: 'resumen',
    },
    {
      clave: 'levantamiento',
      titulo: 'Levantamiento',
      hecho: levantamientoHecho,
      detalle: levantamientoHecho
        ? 'Levantamiento hecho'
        : levantamientos.length
          ? 'Levantamiento programado, falta terminarlo'
          : 'Falta el levantamiento',
      pestana: 'actividades',
    },
    {
      clave: 'cotizacion',
      titulo: 'Cotización',
      hecho: enviadas.length > 0,
      detalle: enviadas.length
        ? `${plural(enviadas.length, 'cotización', 'cotizaciones')}${folios.length ? `: ${folios.slice(0, 3).join(', ')}` : ''}`
        : e.cotizaciones.length
          ? 'Hay un borrador, falta enviarlo'
          : 'Falta la cotización',
      pestana: 'cotizaciones',
    },
    {
      clave: 'aprobacion',
      titulo: 'Aprobación',
      hecho: Boolean(aprobada),
      detalle: aprobada
        ? `Aprobada por el cliente${aprobada.folio ? `: ${aprobada.folio}` : ''}`
        : esperando
          ? 'Enviada, falta la respuesta del cliente'
          : 'Falta que el cliente apruebe',
      pestana: 'cotizaciones',
    },
    {
      clave: 'planos',
      titulo: 'Planos',
      hecho: conPlanos,
      detalle: conPlanos
        ? [
            e.planos ? plural(e.planos, 'plano', 'planos') : '',
            e.disenos ? plural(e.disenos, 'diseño de cámaras', 'diseños de cámaras') : '',
          ]
            .filter(Boolean)
            .join(' y ')
        : 'Faltan los planos',
      pestana: 'planos',
    },
    {
      clave: 'cronologia',
      titulo: 'Cronología',
      hecho: cronologiaHecha,
      detalle: cronologiaHecha
        ? `${plural(e.etapas.length, 'etapa', 'etapas')} con fecha`
        : e.etapas.length
          ? `Faltan fechas en ${sinFecha} de ${plural(e.etapas.length, 'etapa', 'etapas')}`
          : 'Faltan las etapas con sus fechas',
      pestana: 'cronograma',
    },
    {
      clave: 'cierre',
      titulo: 'Cierre',
      hecho: cerrado,
      detalle: cancelado
        ? 'Se canceló'
        : cerrado
          ? `Cerrado, ${e.actas > 0 ? 'con' : 'sin'} acta de entrega`
          : e.trabajoIniciado
            ? 'Falta cerrar el proyecto'
            : 'Falta hacer el trabajo',
      pestana: 'documentos',
    },
  ];

  let ultimoHecho = borradores.reduce((ultimo, b, i) => (b.hecho ? i : ultimo), -1);
  // Con el trabajo ya iniciado, lo previo a la cronología no es lo que toca: sin registro queda como «No quedó registrado».
  if (e.trabajoIniciado && !cerrado && !cancelado) {
    ultimoHecho = Math.max(ultimoHecho, borradores.findIndex((b) => b.clave === 'cronologia'));
  }
  // Todo preparado pero sin arrancar: el cierre no es lo que toca («Planeado» con el último paso activo se contradecía).
  const sinArrancar = !e.trabajoIniciado;
  let actual: ClavePasoFlujo | null = null;
  const pasos = borradores.map(({ hecho, noAplica, ...p }, i): PasoFlujo => {
    if (hecho) return { ...p, estado: 'hecho' };
    if (noAplica) return { ...p, estado: 'no_aplica' };
    if (i < ultimoHecho) return { ...p, estado: 'saltado', detalle: 'No quedó registrado' };
    if (!cancelado && actual === null && !(p.clave === 'cierre' && sinArrancar)) {
      actual = p.clave;
      return { ...p, estado: 'actual' };
    }
    return { ...p, estado: 'pendiente' };
  });

  return { pasos, actual, anterior: cerrado || cancelado, cancelado };
}
