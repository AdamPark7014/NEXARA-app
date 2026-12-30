package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Desempeño por rango contra lo planeado (12.3) — espejo de `apps/web/lib/desempeno-ranking.ts` y
 * `apps/web/lib/atencion-solicitudes.ts` contra `apps/api/src/desempeno/desempeno.controller.ts`.
 * La regla (quién ve qué rango, quién se mide, el índice) vive en la API; aquí solo se lee.
 */
interface DesempenoApi {
    @GET("desempeno")
    suspend fun ranking(
        @Query("desde") desde: String,
        @Query("hasta") hasta: String,
        @Query("grupo") grupo: String? = null,
    ): DesempenoRankingDto

    @GET("desempeno/persona/{id}")
    suspend fun detalle(
        @Path("id") id: Long,
        @Query("desde") desde: String,
        @Query("hasta") hasta: String,
    ): DesempenoDetalleDto

    /** Atención a solicitudes de viáticos y vehículos (Liz). Vacía para quien no la ve. */
    @GET("desempeno/atencion")
    suspend fun atencion(@Query("dias") dias: Int = 30): List<AtencionPersonaDto>

    /**
     * «Tu lugar» del Inicio (20-12-2026): la posición de quien consulta entre los de su rango, con su índice, el promedio y la
     * tendencia. `periodo` = `semana` (por omisión) o `mes`. Quien no se mide (dirección, RH) recibe `sinLugar.codigo = no_se_mide`.
     * La regla vive en `apps/api/src/desempeno/desempeno-reglas.ts`; la app solo lo lee.
     */
    @GET("desempeno/mi-lugar")
    suspend fun miLugar(@Query("periodo") periodo: String): MiLugarDto
}

/** `GET desempeno/mi-lugar` (tipo `MiLugar` de la API). Todo opcional: una API vieja o un campo que falte no tumba la pantalla. */
data class MiLugarDto(
    /** semana | mes */
    val periodo: String? = null,
    val desde: String? = null,
    val hasta: String? = null,
    /** campo | mandos; null si no se mide. */
    val grupo: String? = null,
    /** «Campo y soporte». */
    val tituloGrupo: String? = null,
    /** 1 = el mejor; null si todavía no tiene lugar. */
    val posicion: Int? = null,
    val total: Int = 0,
    /** Enteros en la API (se redondean allá); `Double` por si algún día llegan con decimales. */
    val indice: Double? = null,
    /** ALTO | EN_TIEMPO | BAJO */
    val nivel: String? = null,
    val promedioGrupo: Double? = null,
    val mejorIndice: Double? = null,
    val medidas: Int = 0,
    val minimoMedidas: Int = 0,
    val tendencia: MiLugarTendenciaDto? = null,
    val sinLugar: MiLugarSinLugarDto? = null,
)

data class MiLugarTendenciaDto(
    val indiceAnterior: Double? = null,
    val delta: Double = 0.0,
    /** sube | baja | igual */
    val sentido: String? = null,
)

data class MiLugarSinLugarDto(
    /** no_se_mide | pocas_actividades */
    val codigo: String? = null,
    val motivo: String? = null,
)

data class DesempenoResumenDto(
    val indice: Double? = null,
    /** ALTO | EN_TIEMPO | BAJO */
    val nivel: String? = null,
    val medidas: Int = 0,
    val alto: Int = 0,
    val enTiempo: Int = 0,
    val bajo: Int = 0,
    val noCumplidas: Int = 0,
    val sinMedir: Int = 0,
    /** De `sinMedir`, las que no tienen horas planeadas; `null` con un servidor anterior. */
    val sinPlan: Int? = null,
    val horasPlan: Double? = null,
    val horasReales: Double? = null,
)

data class DesempenoPersonaDto(
    val id: Long,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
    /** Para «Llamar»: solo dirección, RH o la propia persona lo reciben; a un par le llega `null`. */
    val telefono: String? = null,
)

data class DesempenoFilaDto(
    val persona: DesempenoPersonaDto,
    val lugar: Int? = null,
    val resumen: DesempenoResumenDto = DesempenoResumenDto(),
    val soyYo: Boolean = false,
    /** `null` con un servidor anterior al 24-12-2026. */
    val forma: ResumenFormaDto? = null,
    /** Puntos del índice contra el periodo anterior; `null` si alguno no tiene suficientes medidas. */
    val cambio: Double? = null,
)

/** «En tiempo y forma» de una persona o del grupo. [estrellas] llega `null` a quien no debe verlas (un compañero). */
data class ResumenFormaDto(
    val total: Int = 0,
    val hechas: Int = 0,
    val enForma: Int = 0,
    val enFormaPct: Int? = null,
    val evidenciaPct: Int? = null,
    val estrellas: Double? = null,
    val calificadas: Int = 0,
    val noCumplidas: Int = 0,
)

/** [forma]: cumplida | observada | no_cumplida. [motivos]: cierre | registrada | tarde | evidencia | devuelta. */
data class FormaActividadDto(
    val forma: String? = null,
    val motivos: List<String>? = null,
    val detalle: String? = null,
)

data class HerramientaTardeDto(val id: Long, val nombre: String? = null, val dias: Int = 0, val devuelta: Boolean? = null)

data class DesempenoGrupoDto(val id: String, val titulo: String? = null, val quienes: String? = null)

data class DesempenoRankingDto(
    val desde: String? = null,
    val hasta: String? = null,
    /** campo | mandos */
    val grupo: String? = null,
    val grupos: List<DesempenoGrupoDto>? = null,
    val minimoMedidas: Int = 3,
    val holguraPct: Int? = null,
    val comoSeCalcula: List<String>? = null,
    val equipo: DesempenoResumenDto? = null,
    val equipoForma: ResumenFormaDto? = null,
    /** Entra a este rango por tener gente ahí: solo salen los suyos. */
    val soloMiGente: Boolean? = null,
    val filas: List<DesempenoFilaDto>? = null,
)

data class DesempenoActividadDto(
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val dia: String? = null,
    val estatus: String? = null,
    /** ALTO | EN_TIEMPO | BAJO | NO_CUMPLIDA | SIN_PLAN | SIN_TIEMPO */
    val resultado: String? = null,
    val desviacionPct: Double? = null,
    val planMin: Double? = null,
    val realMin: Double? = null,
    val forma: FormaActividadDto? = null,
)

data class DesempenoDetalleDto(
    val desde: String? = null,
    val hasta: String? = null,
    val persona: DesempenoPersonaDto? = null,
    val resumen: DesempenoResumenDto = DesempenoResumenDto(),
    val forma: ResumenFormaDto? = null,
    /** Con quién reporta. */
    val jefe: String? = null,
    /** Dirección, RH, sus jefes o la propia persona: ven motivos y pueden abrir la actividad. */
    val veDetalle: Boolean? = null,
    /** Una frase con lo que bajó el periodo. */
    val lectura: String? = null,
    val herramientasTarde: List<HerramientaTardeDto>? = null,
    val actividades: List<DesempenoActividadDto>? = null,
)

data class AtencionPersonaDto(
    val userId: Long,
    val nombre: String? = null,
    val avatarUrl: String? = null,
    val puesto: String? = null,
    val atendidas: Int = 0,
    val aprobadas: Int = 0,
    val rechazadas: Int = 0,
    val medianaHoras: Double? = null,
    val dentroDeMetaPct: Double? = null,
    val pendientes: Int = 0,
    val pendientesFueraDeMeta: Int = 0,
    val masAntiguaHoras: Double? = null,
    val metaHoras: Double? = null,
)
