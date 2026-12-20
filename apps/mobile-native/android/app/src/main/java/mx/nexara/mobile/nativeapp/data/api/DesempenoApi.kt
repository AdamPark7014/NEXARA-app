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
}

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
)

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
)

data class DesempenoDetalleDto(
    val desde: String? = null,
    val hasta: String? = null,
    val persona: DesempenoPersonaDto? = null,
    val resumen: DesempenoResumenDto = DesempenoResumenDto(),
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
