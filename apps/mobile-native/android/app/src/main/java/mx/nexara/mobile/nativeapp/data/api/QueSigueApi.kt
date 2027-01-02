package mx.nexara.mobile.nativeapp.data.api

import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/**
 * «¿Qué sigue?» y Mis pendientes (Velocidad Core, Ola 6). Espejo de `me/que-sigue.controller.ts`: las
 * sugerencias las arma la API, y «Empezar» manda solo la clave.
 */
data class SugerenciaDto(
    val clave: String = "",
    /** abierta | viatico | vehiculo | pendiente | cotizacion | contacto | revisar | obra | banco | seguir | fija */
    val tipo: String? = null,
    val titulo: String = "",
    val detalle: String? = null,
    /** abrir | empezar */
    val accion: String? = null,
    val href: String? = null,
)

data class QueSigueDto(
    val aplica: Boolean = false,
    val area: String? = null,
    val sugerencias: List<SugerenciaDto> = emptyList(),
    val resumen: String? = null,
    /** Lo que pidió y nadie ha decidido; `null` si no espera nada o si la API todavía no lo manda. */
    val enEspera: EnEsperaDto? = null,
)

/** Una cosa que pidió y sigue sin autorizar. Los textos los arma la API (`me/en-espera.ts`). */
data class FilaEnEsperaDto(
    val clave: String = "",
    /** vehiculo | herramienta | material | viatico */
    val tipo: String? = null,
    val titulo: String = "",
    val detalle: String? = null,
    val href: String? = null,
)

/** [resumen] cabe en una línea del Inicio; [filas], una por cosa (o por grupo de lo mismo), para la lista. */
data class EnEsperaDto(val resumen: String = "", val filas: List<FilaEnEsperaDto> = emptyList())

data class ArrancadaDto(val activityId: Long = 0, val iniciada: Boolean = false)

data class PendienteDto(val id: Long = 0, val texto: String = "")

data class PendientesDto(val pendientes: List<PendienteDto> = emptyList())

data class EmpezarSugerenciaRequest(val clave: String)

data class NuevoPendienteRequest(val texto: String)

interface QueSigueApi {
    @GET("me/que-sigue")
    suspend fun queSigue(): QueSigueDto

    @POST("me/que-sigue/empezar")
    suspend fun empezar(@Body body: EmpezarSugerenciaRequest): ArrancadaDto

    @GET("me/pendientes")
    suspend fun pendientes(): PendientesDto

    @POST("me/pendientes")
    suspend fun agregar(@Body body: NuevoPendienteRequest): PendienteDto

    @POST("me/pendientes/{id}/hecho")
    suspend fun palomear(@Path("id") id: Long): ResponseBody

    @POST("me/pendientes/{id}/empezar")
    suspend fun empezarPendiente(@Path("id") id: Long): ArrancadaDto

    @DELETE("me/pendientes/{id}")
    suspend fun borrar(@Path("id") id: Long): ResponseBody
}
