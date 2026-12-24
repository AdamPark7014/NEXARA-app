package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path

/** Pedirle una actividad a un compañero (`apps/api/src/me/peer-requests.service.ts`): si acepta, queda a su nombre. */
interface SolicitudesCompanerosApi {
    @GET("me/activity-requests")
    suspend fun mias(): SolicitudesCompanerosDto

    /** Todo el personal activo menos uno mismo, sin recorte por organigrama. */
    @GET("me/activity-requests/candidates")
    suspend fun companeros(): List<CompaneroDto>

    @POST("me/activity-requests")
    suspend fun pedir(@Body body: PedirActividadRequest): SolicitudCompaneroDto

    @POST("me/activity-requests/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long): okhttp3.ResponseBody

    @PATCH("me/activity-requests/{id}/accept")
    suspend fun aceptar(@Path("id") id: Long): SolicitudCompaneroDto

    @PATCH("me/activity-requests/{id}/reject")
    suspend fun rechazar(@Path("id") id: Long, @Body body: RechazarSolicitudRequest): SolicitudCompaneroDto
}

data class SolicitudesCompanerosDto(
    val sent: List<SolicitudCompaneroDto>? = null,
    val received: List<SolicitudCompaneroDto>? = null,
)

data class CompaneroDto(val id: Long, val nombre: String? = null, val puesto: String? = null)

data class ActividadDeSolicitudDto(val id: Long, val anNumber: String? = null)

data class SolicitudCompaneroDto(
    val id: Long,
    val title: String? = null,
    val description: String? = null,
    /** `PENDING` · `ACCEPTED` · `REJECTED`. */
    val status: String? = null,
    val rejectReason: String? = null,
    val createdAt: String? = null,
    val fromUser: CompaneroDto? = null,
    val toUser: CompaneroDto? = null,
    val activity: ActividadDeSolicitudDto? = null,
)

data class PedirActividadRequest(val toUserId: Long, val title: String, val description: String? = null)

data class RechazarSolicitudRequest(val reason: String)
