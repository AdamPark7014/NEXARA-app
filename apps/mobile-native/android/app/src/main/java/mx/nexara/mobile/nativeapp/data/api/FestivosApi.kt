package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PUT
import retrofit2.http.Path

/**
 * Calendario de días festivos (`apps/api/src/festivos`). Los de ley vienen solos como «no se labora»; dirección los
 * cambia y agrega los que da la empresa. Quién edita lo decide el servidor (`puedeEditar`).
 */
interface FestivosApi {
    /** Sin rango: de hoy a doce meses. */
    @GET("festivos")
    suspend fun listar(): FestivosRangoDto

    @PUT("festivos/{fecha}")
    suspend fun guardar(@Path("fecha") fecha: String, @Body body: GuardarFestivoRequest): DiaFestivoDto

    /** Un día de la empresa desaparece; uno de ley vuelve a «no se labora». */
    @DELETE("festivos/{fecha}")
    suspend fun quitar(@Path("fecha") fecha: String): QuitarFestivoRespuesta
}

data class PersonaFestivoDto(
    val id: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
)

data class DiaFestivoDto(
    /** `AAAA-MM-DD`. */
    val fecha: String? = null,
    val nombre: String? = null,
    /** LEY | EMPRESA */
    val origen: String? = null,
    /** NO_SE_LABORA | HORARIO | COMPLETA */
    val modo: String? = null,
    val horaEntrada: String? = null,
    val horaSalida: String? = null,
    /** Si se labora: vacío = todo el equipo. */
    val personas: List<Long>? = null,
    val pagoDoble: Boolean? = null,
    val avisar: Boolean? = null,
    val nota: String? = null,
    /** Dirección lo marcó o lo cambió. */
    val guardado: Boolean? = null,
    val finDeSemana: Boolean? = null,
)

data class FestivosRangoDto(
    val hoy: String? = null,
    val puedeEditar: Boolean? = null,
    val personas: List<PersonaFestivoDto>? = null,
    val items: List<DiaFestivoDto>? = null,
)

/** Reemplaza el día completo: lo que no va (nulo) queda vacío en el servidor. */
data class GuardarFestivoRequest(
    val nombre: String?,
    val modo: String,
    val horaEntrada: String?,
    val horaSalida: String?,
    val personas: List<Long>,
    val pagoDoble: Boolean,
    val avisar: Boolean,
    val nota: String?,
)

data class QuitarFestivoRespuesta(val quitado: Boolean? = null, val deLey: Boolean? = null)
