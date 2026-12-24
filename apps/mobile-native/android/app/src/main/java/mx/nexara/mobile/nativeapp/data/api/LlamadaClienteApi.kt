package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Llamadas desde el portal del cliente (`apps/web/components/llamadas/LlamadaCliente.tsx` e `InvitacionesPortal.tsx`):
 * «Llamar a NEXARA» (contesta el asistente y lo pasa al área) y las videollamadas a las que invitaron a su cuenta.
 * Va con la sesión del portal de servicio, no con la del personal.
 */
interface LlamadaClienteApi {
    @GET("servicios/portal/llamadas/estado")
    suspend fun estadoPortal(): EstadoLlamadasPortalDto

    @POST("servicios/portal/llamadas")
    suspend fun iniciar(): LlamadaClienteDto

    @GET("servicios/portal/llamadas/{id}")
    suspend fun estado(@Path("id") id: Long): LlamadaClienteDto

    @POST("servicios/portal/llamadas/{id}/turno")
    suspend fun turnoTexto(@Path("id") id: Long, @Body cuerpo: TurnoTextoRequest): LlamadaClienteDto

    /** Lo que dijo, en audio: se pasa a texto en nuestro servidor. Hasta 4 MB. */
    @Multipart
    @POST("servicios/portal/llamadas/{id}/turno")
    suspend fun turnoAudio(@Path("id") id: Long, @Part audio: MultipartBody.Part): LlamadaClienteDto

    @POST("servicios/portal/llamadas/{id}/carril")
    suspend fun carril(@Path("id") id: Long, @Body cuerpo: CarrilRequest): LlamadaClienteDto

    @POST("servicios/portal/llamadas/{id}/colgar")
    suspend fun colgar(@Path("id") id: Long)

    /** «Entrar a la videollamada»: pasa directo, sin sala de espera. Con lo que contesta se pide el pase de la sala. */
    @POST("servicios/portal/llamadas/invitaciones/{codigo}/entrar")
    suspend fun entrarInvitacion(@Path("codigo") codigo: String): EntradaPortalDto

    @GET("sala/{codigo}/estado")
    suspend fun estadoSala(@Path("codigo") codigo: String, @Query("p") participanteId: Long, @Query("k") clave: String): EstadoInvitadoDto

    @POST("sala/{codigo}/salir")
    suspend fun salirDeSala(@Path("codigo") codigo: String, @Body cuerpo: SalirDeSalaRequest)
}

data class EstadoLlamadasPortalDto(val activas: Boolean? = null, val invitaciones: List<InvitacionPortalDto>? = null)

data class InvitacionPortalDto(
    val codigo: String? = null,
    val titulo: String? = null,
    /** «09:30» */
    val hora: String? = null,
    val empezo: Boolean? = null,
    val termino: Boolean? = null,
)

data class LlamadaClienteDto(
    val id: Long? = null,
    /** RECEPCION · SONANDO · EN_CURSO · TERMINADA · PERDIDA */
    val estado: String? = null,
    val carril: String? = null,
    val area: String? = null,
    val video: Boolean? = null,
    val atiende: List<AtiendeDto>? = null,
    val pase: PaseDto? = null,
    /** Lo que dice el asistente (solo al contestar un turno). */
    val respuesta: String? = null,
    /** Ofrecer los botones de área. */
    val botones: Boolean? = null,
)

data class AtiendeDto(val nombre: String? = null, val puesto: String? = null, val foto: String? = null)

data class TurnoTextoRequest(val texto: String)

data class CarrilRequest(val carril: String)

data class EntradaPortalDto(val participanteId: Long? = null, val clave: String? = null, val codigo: String? = null)

data class EstadoInvitadoDto(val estado: String? = null, val terminada: Boolean? = null, val url: String? = null, val token: String? = null)

data class SalirDeSalaRequest(val p: Long, val k: String)
