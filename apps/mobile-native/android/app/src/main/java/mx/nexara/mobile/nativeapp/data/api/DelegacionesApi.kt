package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * «Cuando no esté» en el teléfono — espejo de `apps/api/src/workflow/delegacion-aprobaciones.controller.ts` (API v2, 04-12-2026,
 * `C:\dev\datos\capataz\nexara-apps\direccion-v2\API-v2.md` §1):
 *
 * | Pantalla                    | Endpoint                                   |
 * |-----------------------------|--------------------------------------------|
 * | Crear                       | `POST workflow/delegaciones`               |
 * | A quién puedo delegar       | `GET workflow/delegaciones/candidatos`     |
 * | Mis delegaciones            | `GET workflow/delegaciones/mias`           |
 * | Cancelar (o devolver)       | `POST workflow/delegaciones/{id}/cancelar` |
 *
 * Quien delega es siempre la persona de la sesión. Las reglas (sin traslapes, de 1 a 90 días, nadie se delega a sí mismo, quien recibe
 * debe poder aprobar) las hace cumplir el servidor y **la app enseña su mensaje tal cual** (400, 403, 409 y 422 en español). Las fechas son
 * días de México `AAAA-MM-DD`, los dos inclusive. Todo anulable con valor por omisión, como el resto de los DTO.
 */
interface DelegacionesApi {

    /** `201` con la [DelegacionDto]. Repetir exactamente la misma delegación devuelve la que ya existe (el doble toque no duplica). */
    @POST("workflow/delegaciones")
    suspend fun crear(@Body body: CrearDelegacionBody): DelegacionDto

    /**
     * `[{ id, nombre }]`: las personas activas de la empresa que el servidor dejaría decidir aprobaciones (la misma prueba que `crear`), sin la persona
     * de la sesión y por nombre. Con esta lista nadie elegido da 422. Mismo permiso que crear.
     */
    @GET("workflow/delegaciones/candidatos")
    suspend fun candidatos(): List<CandidatoDelegacionDto>

    /** Por omisión solo lo `programada` o `vigente`; con `historial=1`, también lo vencido o cancelado de los últimos 90 días. */
    @GET("workflow/delegaciones/mias")
    suspend fun mias(@Query("historial") historial: Int? = null): MisDelegacionesDto

    /** Sin cuerpo. Pueden cancelar quien delegó, quien recibió (la «devuelve») y la dirección. Cancelar dos veces devuelve la misma. */
    @POST("workflow/delegaciones/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long): DelegacionDto
}

/** Cuerpo de `POST workflow/delegaciones`. `motivo`: de 3 a 300 caracteres. */
data class CrearDelegacionBody(
    val delegadoId: Long,
    val desde: String,
    val hasta: String,
    val motivo: String,
)

/** Una persona a quien se le puede delegar (`GET workflow/delegaciones/candidatos`). El nombre puede venir vacío en el servidor. */
data class CandidatoDelegacionDto(
    val id: Long = 0L,
    val nombre: String? = null,
)

data class DelegacionPersonaDto(
    val id: Long? = null,
    val nombre: String? = null,
)

/** `estado`: `programada` · `vigente` · `vencida` · `cancelada`. */
data class DelegacionDto(
    val id: Long = 0L,
    val delegador: DelegacionPersonaDto? = null,
    val delegado: DelegacionPersonaDto? = null,
    val desde: String? = null,
    val hasta: String? = null,
    val motivo: String? = null,
    val estado: String? = null,
    val canceladaAt: String? = null,
    val canceladaPorId: Long? = null,
    val creadaAt: String? = null,
)

/** `GET workflow/delegaciones/mias`: `hoy` es el día de México del servidor; `dadas` las que yo delegué y `recibidas` las que me delegaron. */
data class MisDelegacionesDto(
    val hoy: String? = null,
    val dadas: List<DelegacionDto>? = null,
    val recibidas: List<DelegacionDto>? = null,
)
