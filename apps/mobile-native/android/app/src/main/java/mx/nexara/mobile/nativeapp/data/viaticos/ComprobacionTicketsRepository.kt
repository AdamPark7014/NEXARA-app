package mx.nexara.mobile.nativeapp.data.viaticos

import android.content.Context
import android.util.Base64
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path

/** `GET gestion-viaticos/viaticos/:id/comprobacion`: cuánto lleva comprobado y cuánto falta (lo calcula la API). */
data class AvanceComprobacionDto(
    val entregado: Double? = null,
    val comprobado: Double? = null,
    val aprobado: Double? = null,
    val enRevision: Int? = null,
    val falta: Double? = null,
    val excedente: Double? = null,
    val tickets: Int? = null,
    val completo: Boolean? = null,
    val porcentaje: Int? = null,
    val mensaje: String? = null,
)

data class TicketComprobacionDto(
    val id: Long,
    val tipo: String? = null,
    val monto: Double? = null,
    val fechaHora: String? = null,
    val estacionComercio: String? = null,
    val fotoUrl: String? = null,
    val estado: String? = null,
    val motivoRechazo: String? = null,
    val dudas: List<String>? = null,
)

data class ComprobacionViaticoDto(
    val viaticoId: Long? = null,
    val puedeSubir: Boolean? = null,
    val iaDisponible: Boolean? = null,
    val avance: AvanceComprobacionDto? = null,
    val tickets: List<TicketComprobacionDto>? = null,
)

/** `POST gestion-viaticos/tickets`: el ticket guardado con lo que la IA leyó, sus dudas y el avance nuevo. */
data class TicketSubidoDto(
    val id: Long? = null,
    val monto: Double? = null,
    val dudas: List<String>? = null,
    val avance: AvanceComprobacionDto? = null,
    val queued: Boolean? = null,
)

interface ComprobacionTicketsApi {
    @GET("gestion-viaticos/viaticos/{id}/comprobacion")
    suspend fun comprobacion(@Path("id") id: Long): ComprobacionViaticoDto

    /** Sin `monto`, la API usa el total que leyó la IA; si no lo leyó contesta 400 `TICKET_SIN_TOTAL`. */
    @Multipart
    @POST("gestion-viaticos/tickets")
    suspend fun subir(
        @Part("viaticoId") viaticoId: RequestBody,
        @Part("monto") monto: RequestBody?,
        @Part foto: MultipartBody.Part,
    ): TicketSubidoDto

}

/**
 * Comprobar un viático ticket por ticket (Adam, 18-12-2026): quien gastó sube la foto de cada ticket, la IA de la API
 * lee el total y la API dice cuánto falta. La app no lee ni calcula nada: pinta lo que contesta la API.
 */
class ComprobacionTicketsRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ComprobacionTicketsApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ComprobacionTicketsApi::class.java)

    private val texto = "text/plain".toMediaType()

    suspend fun comprobacion(viaticoId: Long): ComprobacionViaticoDto = api.comprobacion(viaticoId)

    /**
     * Sube el ticket. `centavos` nulo: que la IA lea el total. Sin red, el interceptor lo encola y contesta
     * `{"queued":true}`: entonces no hay avance nuevo que enseñar.
     */
    suspend fun subir(viaticoId: Long, foto: GeoPhoto, centavos: Long?): TicketSubidoDto {
        val bytes = jpegBytes(foto.dataUrl) ?: ByteArray(0)
        return subir(viaticoId, bytes, "image/jpeg", "ticket.jpg", centavos)
    }

    /** Imagen escaneada o PDF (factura, comprobante del banco): el mismo campo `foto`, con su tipo. */
    suspend fun subir(viaticoId: Long, bytes: ByteArray, mime: String, nombre: String, centavos: Long?): TicketSubidoDto {
        val parte = MultipartBody.Part.createFormData("foto", nombre, bytes.toRequestBody(mime.toMediaType()))
        val monto = centavos?.let { ComprobacionTicketsRules.importe(it).toRequestBody(texto) }
        return api.subir(viaticoId.toString().toRequestBody(texto), monto, parte)
    }

    private fun jpegBytes(dataUrl: String): ByteArray? {
        val coma = dataUrl.indexOf(',')
        if (coma < 0) return null
        return runCatching { Base64.decode(dataUrl.substring(coma + 1), Base64.NO_WRAP) }.getOrNull()
    }
}
