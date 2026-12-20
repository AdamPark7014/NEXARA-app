package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Guardias de fin de semana (`apps/api/src/guardias`). Sábado y domingo checa cualquiera; la guardia solo dice
 * a quién le toca trabajar, le manda el aviso y marca si no llegó (Adam, 19-12-2026). Quién puede programar a
 * quién lo decide el servidor (`puedeProgramar`, `personas`, `puedeQuitar`).
 *
 * Todo anulable con valor por omisión: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface GuardiasApi {
    /** `desde`/`hasta` en `AAAA-MM-DD`; máximo 92 días. */
    @GET("guardias")
    suspend fun listar(@Query("desde") desde: String, @Query("hasta") hasta: String): GuardiasRangoDto

    @POST("guardias")
    suspend fun programar(@Body body: ProgramarGuardiaRequest): GuardiaDto

    @DELETE("guardias/{id}")
    suspend fun quitar(@Path("id") id: Long): QuitarGuardiaRespuesta
}

data class PersonaGuardiaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
)

data class GuardiaDto(
    val id: Long? = null,
    val userId: Long? = null,
    /** `AAAA-MM-DD`. */
    val fecha: String? = null,
    val nota: String? = null,
    val persona: PersonaGuardiaDto? = null,
    val puedeQuitar: Boolean? = null,
    /** `PROXIMA` · `ESPERANDO` · `LLEGO` · `NO_LLEGO` · `SIN_DATO`. Un API viejo no lo manda. */
    val estado: String? = null,
    /** Hora de su entrada de ese día (ISO), si checó. */
    val entradaAt: String? = null,
)

data class GuardiasRangoDto(
    val desde: String? = null,
    val hasta: String? = null,
    val hoy: String? = null,
    val puedeProgramar: Boolean? = null,
    val personas: List<PersonaGuardiaDto>? = null,
    val items: List<GuardiaDto>? = null,
)

data class ProgramarGuardiaRequest(val userId: Long, val fecha: String, val nota: String? = null)

data class QuitarGuardiaRespuesta(val removed: Boolean? = null, val id: Long? = null)
