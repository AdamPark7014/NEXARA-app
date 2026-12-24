package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST

/** Tiempos de obra (`me/obra`): lo que de verdad tomó cada trabajo contra lo que se calculó. */
interface ObraApi {
    @GET("me/obra")
    suspend fun obra(): TiemposDeObraDto

    /** Solo liga: no cambia el estatus ni avisa. Salta las que otro ya ligó. */
    @POST("me/obra/ligar")
    suspend fun ligar(@Body body: LigarObraRequest): ObraLigadaDto
}

data class TiemposDeObraDto(
    val actividades: Int? = null,
    val minutos: Int? = null,
    val ligadas: Int? = null,
    val porTipo: List<ObraPorTipoDto>? = null,
    val porSitio: List<ObraPorSitioDto>? = null,
)

/** `calculadoMin` nulo: a ese trabajo nadie le calculó tiempo. */
data class ObraPorTipoDto(
    val tipo: String? = null,
    val veces: Int? = null,
    val realMin: Double? = null,
    val calculadoMin: Double? = null,
)

data class ObraPorSitioDto(
    val sitio: String? = null,
    val actividades: Int? = null,
    val minutos: Double? = null,
    val sinProyecto: List<Long>? = null,
)

data class LigarObraRequest(val actividadIds: List<Long>, val projectId: Long)

data class ObraLigadaDto(val ligadas: Int? = null, val omitidas: Int? = null)
