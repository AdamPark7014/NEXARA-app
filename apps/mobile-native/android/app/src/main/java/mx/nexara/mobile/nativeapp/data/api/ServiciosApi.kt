package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Servicios (vertiente 2 de la reestructura, `apps/api/src/servicios`): los tickets de los clientes de servicio.
 * En el teléfono va lo del técnico en sitio: sus tickets, entrada y salida con ubicación, fotos de antes y después
 * y resolver. Altas de clientes, sucursales, accesos y estancias siguen en la computadora.
 *
 * Quién ve qué lo decide la API (`nivelServicio`): el técnico solo recibe los tickets que atiende.
 * Todo anulable: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface ServiciosApi {
    @GET("servicios/panel")
    suspend fun panel(): ServiciosPanelDto

    /** `vista`: abiertos · resueltos · cerrados. */
    @GET("servicios/tickets")
    suspend fun tickets(@Query("vista") vista: String = "abiertos"): List<ServicioTicketFilaDto>

    @GET("servicios/tickets/{id}")
    suspend fun ticket(@Path("id") id: Long): ServicioTicketDto

    @POST("servicios/tickets/{id}/entrada")
    suspend fun entrada(@Path("id") id: Long, @Body body: ServicioUbicacionBody): ServicioOkDto

    @POST("servicios/tickets/{id}/salida")
    suspend fun salida(@Path("id") id: Long, @Body body: ServicioSalidaBody): ServicioOkDto

    @POST("servicios/tickets/{id}/resolver")
    suspend fun resolver(@Path("id") id: Long, @Body body: ServicioNotaBody): ServicioOkDto

    @Multipart
    @POST("servicios/tickets/{id}/evidencias")
    suspend fun evidencia(
        @Path("id") id: Long,
        @Part("momento") momento: RequestBody,
        @Part foto: MultipartBody.Part,
    ): ServicioEvidenciaDto
}

data class ServicioRefDto(val id: Long? = null, val nombre: String? = null)

data class ServicioSucursalDto(
    val id: Long? = null,
    val nombre: String? = null,
    val clave: String? = null,
    val direccion: String? = null,
    val ciudad: String? = null,
)

data class ServicioTicketFilaDto(
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val categoria: String? = null,
    /** URGENTE · ALTA · NORMAL · BAJA */
    val prioridad: String? = null,
    /** ABIERTO · ASIGNADO · EN_SITIO · RESUELTO · CERRADO · CANCELADO */
    val estado: String? = null,
    val cliente: ServicioRefDto? = null,
    val sucursal: ServicioSucursalDto? = null,
    val atiende: ServicioRefDto? = null,
    val fotos: Int? = null,
    val creado: String? = null,
)

data class ServiciosPanelDto(
    /** gestion · tecnico */
    val nivel: String? = null,
    val misTickets: List<ServicioTicketFilaDto>? = null,
)

data class ServicioVisitaDto(
    val id: Long? = null,
    val persona: String? = null,
    val entrada: String? = null,
    val salida: String? = null,
    val minutos: Int? = null,
    val nota: String? = null,
)

data class ServicioEvidenciaDto(
    val id: Long? = null,
    /** ANTES · DESPUES */
    val momento: String? = null,
    val url: String? = null,
    val nota: String? = null,
)

data class ServicioTicketDto(
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val categoria: String? = null,
    val prioridad: String? = null,
    val estado: String? = null,
    val levantadoPor: String? = null,
    val resolucion: String? = null,
    val cliente: ServicioRefDto? = null,
    val sucursal: ServicioSucursalDto? = null,
    val atiende: ServicioRefDto? = null,
    val minutosEnSitio: Int? = null,
    val visitas: List<ServicioVisitaDto>? = null,
    val evidencias: List<ServicioEvidenciaDto>? = null,
    val puedeGestionar: Boolean? = null,
    /** Id de la visita que tú tienes abierta en este ticket (entraste y no has salido). */
    val miVisitaAbierta: Long? = null,
)

data class ServicioUbicacionBody(val lat: Double? = null, val lng: Double? = null)

data class ServicioSalidaBody(
    val lat: Double? = null,
    val lng: Double? = null,
    val nota: String? = null,
    val resuelto: Boolean = false,
)

data class ServicioNotaBody(val nota: String)

data class ServicioOkDto(val ok: Boolean? = null)
