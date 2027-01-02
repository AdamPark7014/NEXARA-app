import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { ClaudeService } from '../claude/claude.service.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import { limpiarComplejidad, peticionComplejidad, type SugerenciaComplejidad } from './complejidad-ia.js';
import { reglaDe } from '../estandar/tabla-estandar.js';
import { estandarPorPartidas, usarPartidas } from '../estandar/partidas-trabajo.js';
import { complejidadPorRegla, pisoPorSitios } from './regla-complejidad.js';
import { firmaDeTexto } from '../firma-texto.js';
import {
  SIN_TIEMPOS,
  agruparTiempos,
  claveDeTipo,
  claveDeTipoNuevo,
  subtipoDeTarea,
  type FilaTiempo,
  type TiemposTipicos,
} from './tiempos-tipicos.js';

/**
 * La semana del 14-09 es la demo sembrada (lote `semana-2026-09-14`): sus tiempos no son reales.
 * Los tiempos típicos se miden desde la semana siguiente.
 */
const DESDE_OPERACION_REAL = new Date('2026-09-21T06:00:00Z');
/** Ventana de lo «típico»: los últimos 120 días. */
const VENTANA_DIAS = 120;
/** Las medianas cambian despacio: una consulta por empresa cada 10 minutos basta. */
const CACHE_MS = 10 * 60_000;

export type ConsultaTipo = { coreKind?: string | null; tipo?: string | null; tipoClave?: string | null };
export type RespuestaTiempos = TiemposTipicos & { clave: string | null };

/** Por qué no hay sugerencia: título corto (no es fallo), la IA no está o no dio un nivel válido. */
export type MotivoSinSugerencia = 'titulo_corto' | 'ia_no_disponible' | 'sin_respuesta';

/**
 * Lo que responde `sugerir`. `sugerencia` es lo de siempre; los otros tres campos son nuevos y opcionales para que
 * una web o una app vieja, que solo lee `sugerencia`, se vea igual que hoy.
 */
export type RespuestaSugerencia = {
  sugerencia: SugerenciaComplejidad | null;
  /** `false` solo cuando la IA no está (llave caída, corte, presupuesto): ahí el nivel se elige a mano. */
  disponible: boolean;
  motivo?: MotivoSinSugerencia;
  /** Una frase en español para mostrar tal cual. Falta cuando no hay nada que decir (título corto) o hubo sugerencia. */
  mensaje?: string;
};

const MEMORIA_MS = 12 * 60 * 60 * 1000;
const MEMORIA_MAX = 2000;

/**
 * Mismo texto = misma pregunta: sin mayúsculas, acentos ni espacios de más. De las indicaciones solo cuenta su firma
 * (`firmaDeTexto`): corregir una letra de una palabra corta o agregar un espacio ya no cambia el nivel sugerido.
 */
export function claveDeMemoria(companyId: number, coreKind?: string | null, tipo?: string | null, titulo?: string | null, indicaciones?: string | null): string {
  const n = (s?: string | null) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  return [companyId, n(coreKind), n(tipo), n(titulo), firmaDeTexto(indicaciones)].join('|');
}

export const MENSAJE_SIN_IA = 'Sugerencia no disponible por ahora: elige tú el nivel.';
export const MENSAJE_SIN_RESPUESTA = 'No pude sugerir esta vez: elige tú el nivel.';

@Injectable()
export class ComplejidadService {
  private readonly logger = new Logger('Complejidad');
  private readonly cache = new Map<number, { hasta: number; datos: Map<string, TiemposTipicos> }>();
  /** Ya se avisó en el log que la IA no está; se vuelve a avisar solo después de que responda otra vez. */
  private iaCaidaAvisada = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeService,
  ) {}

  /** Tiempo típico del tipo de trabajo: en total y por complejidad. */
  async tiempos(companyId: number | null, consulta: ConsultaTipo): Promise<RespuestaTiempos> {
    const tenantId = requireCompanyId(companyId);
    const porTipo = await this.porTipo(tenantId);
    // El tipo de los 28 manda si ya tiene suficientes anteriores (una cotización no tarda lo que una visita, aunque
    // las dos sean «comercial»); si no, la clase de antes.
    const nueva = claveDeTipoNuevo(consulta.tipoClave);
    const delTipo = nueva ? porTipo.get(nueva) : undefined;
    if (nueva && delTipo?.total.medianaMin != null) return { clave: nueva, ...delTipo };
    const clave = claveDeTipo({ coreKind: consulta.coreKind, ticketType: consulta.tipo, ticketTypeCustom: consulta.tipo });
    if (!clave) return { clave: null, ...SIN_TIEMPOS };
    return { clave, ...(porTipo.get(clave) ?? SIN_TIEMPOS) };
  }

  /** La mediana real de cada tipo («tarea:Instalación» → minutos), con la misma caché. */
  async medianas(companyId: number | null): Promise<Map<string, number>> {
    const porTipo = await this.porTipo(requireCompanyId(companyId));
    const salida = new Map<string, number>();
    for (const [clave, t] of porTipo) if (t.total.medianaMin) salida.set(clave, t.total.medianaMin);
    return salida;
  }

  /**
   * Sugerencia de la IA. Elegir la complejidad nunca depende de que responda, pero tampoco se calla: cuando no hay
   * sugerencia, la respuesta dice por qué y trae una frase para mostrarla (`disponible`, `motivo`, `mensaje`). Los
   * campos nuevos son opcionales para quien ya lee solo `sugerencia`. `opciones.proceso` cambia el `x-proceso` que ve
   * la puerta (el relleno de actividades viejas usa `complejidad-relleno`).
   */
  async sugerir(
    companyId: number | null,
    body: { coreKind?: string | null; tipo?: string | null; titulo?: string | null; indicaciones?: string | null },
    opciones: { proceso?: string } = {},
  ): Promise<RespuestaSugerencia> {
    const tenantId = requireCompanyId(companyId);
    const titulo = String(body.titulo ?? '').trim();
    // Un título corto no es un fallo de la IA: ni se le pregunta ni se avisa de nada.
    if (titulo.length < 6) return { sugerencia: null, disponible: true, motivo: 'titulo_corto' };
    // Lo que es rutina sin duda lo decide el código (sin costo y sin esperar a la IA).
    const porRegla = complejidadPorRegla({ coreKind: body.coreKind, tipo: body.tipo, titulo, indicaciones: body.indicaciones });
    if (porRegla) return { sugerencia: porRegla, disponible: true };
    // El mismo texto ya se preguntó (reabrir el formulario, otra persona, el relleno): misma respuesta, sin pagarla otra vez.
    const clave = claveDeMemoria(tenantId, body.coreKind, body.tipo, titulo, body.indicaciones);
    const recordada = this.memoria.get(clave);
    if (recordada && recordada.hasta > Date.now()) return { sugerencia: recordada.sugerencia, disponible: true };
    if (!this.claude.disponible()) return this.sinIa();
    try {
      const regla = reglaDe({ coreKind: body.coreKind, ticketType: body.tipo, ticketTypeCustom: body.tipo });
      // La jornada en sitio no se lee del título: es lo que se supone cuando no dice cuántas piezas.
      const seCuenta = regla?.unidades.filter((x) => !x.sinBase).map((x) => x.plural).join(' o ') || null;
      const { datos } = await this.claude.json<SugerenciaComplejidad>({
        ...peticionComplejidad({ tipo: tipoLegible(body.coreKind, body.tipo), seCuenta, titulo, indicaciones: body.indicaciones }),
        proceso: opciones.proceso || 'complejidad',
        companyId: tenantId,
        registro: {
          dicho: [titulo, body.indicaciones].filter(Boolean).join('\n'),
          entrada: { coreKind: body.coreKind ?? null, tipo: body.tipo ?? null },
          // El relleno no lo pidió una persona: relee actividades viejas.
          ...(opciones.proceso ? { origen: 'sistema' as const } : {}),
        },
      });
      this.avisarVuelta();
      // Varios sitios es COMPLEJA siempre: lo cuenta el código, no depende de cómo lo lea la IA cada vez.
      const sugerencia = pisoPorSitios(limpiarComplejidad(datos), `${titulo}\n${body.indicaciones ?? ''}`);
      // Varios trabajos en el texto: la suma con la tabla va lista para el formulario (Adam, 18-12-2026).
      if (sugerencia?.partidas && usarPartidas(sugerencia.partidas, regla?.unidades.map((x) => x.clave) ?? []) && !regla?.agenda) {
        sugerencia.porTrabajos = estandarPorPartidas(sugerencia.partidas);
      }
      if (sugerencia) this.recordar(clave, sugerencia);
      // La IA respondió pero sin un nivel válido: tampoco es un hueco, se dice.
      return sugerencia
        ? { sugerencia, disponible: true }
        : { sugerencia: null, disponible: true, motivo: 'sin_respuesta', mensaje: MENSAJE_SIN_RESPUESTA };
    } catch (error) {
      if (error instanceof IaNoDisponibleException) return this.sinIa();
      this.avisarVuelta();
      this.logger.warn(`sin sugerencia: ${(error as Error).message}`);
      return { sugerencia: null, disponible: true, motivo: 'sin_respuesta', mensaje: MENSAJE_SIN_RESPUESTA };
    }
  }

  /** Respuestas de la IA por texto, 12 h, hasta 2,000 (la más vieja sale primero). */
  private readonly memoria = new Map<string, { hasta: number; sugerencia: SugerenciaComplejidad }>();

  private recordar(clave: string, sugerencia: SugerenciaComplejidad): void {
    if (this.memoria.size >= MEMORIA_MAX) {
      const primera = this.memoria.keys().next().value;
      if (primera !== undefined) this.memoria.delete(primera);
    }
    this.memoria.set(clave, { hasta: Date.now() + MEMORIA_MS, sugerencia });
  }

  /** La IA no está: se avisa en el log al caerse y al volver, no una vez por llamada (en 32 h fueron 97 avisos iguales). */
  private sinIa(): RespuestaSugerencia {
    if (!this.iaCaidaAvisada) {
      this.iaCaidaAvisada = true;
      this.logger.warn('sin sugerencia de complejidad: la IA no está disponible (se avisa una vez hasta que vuelva)');
    }
    return { sugerencia: null, disponible: false, motivo: 'ia_no_disponible', mensaje: MENSAJE_SIN_IA };
  }

  private avisarVuelta(): void {
    if (!this.iaCaidaAvisada) return;
    this.iaCaidaAvisada = false;
    this.logger.log('la sugerencia de complejidad volvió a responder');
  }

  private async porTipo(companyId: number): Promise<Map<string, TiemposTipicos>> {
    const enCache = this.cache.get(companyId);
    if (enCache && enCache.hasta > Date.now()) return enCache.datos;
    const desde = new Date(Math.max(DESDE_OPERACION_REAL.getTime(), Date.now() - VENTANA_DIAS * 86_400_000));
    // Reloj de cada persona en cada actividad terminada (o por validar). Se descartan las que el
    // sistema cortó solo (tope de 12 h o cierre del día): ahí el reloj siguió sin trabajo. Lo que
    // dijo quien la ejecutó manda sobre su reloj, y lo de varios días no enseña cuánto toma una vez.
    const filas = await this.prisma.$queryRaw<FilaTiempo[]>(Prisma.sql`
      WITH ses AS (
        SELECT s."activityId", s."userId",
               SUM(EXTRACT(EPOCH FROM (s."endedAt" - s."startedAt")) / 60.0)::float8 AS minutos,
               BOOL_OR(s."endReason" IN ('TOPE_12H', 'CORTE_DIA')) AS cortada
        FROM activity_work_sessions s
        WHERE s."companyId" = ${companyId} AND s."endedAt" IS NOT NULL AND s."startedAt" >= ${desde}
        GROUP BY 1, 2
      )
      SELECT a."coreKind", a."ticketType"::text AS "ticketType", a."ticketTypeCustom", a."complejidad", a."tipoClave",
             COALESCE(CASE WHEN ses."userId" = a."responsableId" THEN d.minutos::float8 END, ses.minutos) AS minutos
      FROM ses
      JOIN "Activity" a ON a.id = ses."activityId"
      LEFT JOIN actividad_tiempo_dicho d ON d."activityId" = a.id AND d."companyId" = a."companyId"
      WHERE a."companyId" = ${companyId}
        AND a."deletedAt" IS NULL
        AND a.estatus IN ('Finalizada', 'Por Validar')
        AND NOT (a."periodoInicio" IS NOT NULL AND a."periodoFin" IS NOT NULL)
        AND ((d.minutos IS NOT NULL AND ses."userId" = a."responsableId") OR (NOT ses.cortada AND ses.minutos >= 5))
    `);
    const datos = agruparTiempos(filas.map((f) => ({ ...f, minutos: Number(f.minutos) })));
    this.cache.set(companyId, { hasta: Date.now() + CACHE_MS, datos });
    return datos;
  }
}

/** «Tarea · Instalación», «Servicio · CORRECTIVO», «Obra» (lo que lee la IA). */
export function tipoLegible(coreKind?: string | null, tipo?: string | null): string {
  const kind = (coreKind ?? '').trim().toLowerCase();
  const nombre = kind ? kind[0].toUpperCase() + kind.slice(1) : 'Actividad';
  const sub = kind === 'tarea' ? (subtipoDeTarea(tipo) ?? tipo?.trim()) : kind === 'servicio' ? tipo?.trim() : null;
  return sub ? `${nombre} · ${sub}` : nombre;
}
