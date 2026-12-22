package mx.nexara.mobile.nativeapp.data.viaticos

import android.content.Context
import android.util.Base64
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.RevisarTicketBody
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import retrofit2.http.Body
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
    /** Cuánto va aprobado, en revisión y cuánto falta, ya escrito por la API. */
    val desglose: String? = null,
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
    /** Este papel es respaldo de ese ticket (voucher y nota del mismo gasto): se guarda y no suma. */
    val respaldoDeId: Long? = null,
    /** El ticket con el que podría ser el mismo gasto (mismo importe); nulo si no hay duda. */
    val mismoGastoQue: Long? = null,
    /** El número impreso en el ticket (folio, comprobante, operación), si se leyó. */
    val folioTicket: String? = null,
    /** Ya está en otro viático, y con cuál se repite: no suma hasta que administración diga que es otro gasto. */
    val yaEstaEn: String? = null,
    /** Lo que quien mira puede hacer con él: lo decide la API. */
    val puedeAprobar: Boolean? = null,
    val puedeCorregir: Boolean? = null,
    val puedeQuitar: Boolean? = null,
    val puedeJuntar: Boolean? = null,
    val puedeSeparar: Boolean? = null,
)

/** `POST gestion-viaticos/tickets/:id/corregir`. */
data class CorregirTicketBody(val monto: Double)

/** `POST gestion-viaticos/viaticos/:id/registrar-foto`: la foto suelta de un viático de antes, aprobada con su total o rechazada con motivo. */
data class RegistrarFotoBody(val accion: String, val monto: Double? = null, val motivo: String? = null, val distinto: Boolean? = null)

/** `POST gestion-viaticos/viaticos/:id/leer-foto`: el total que leyó la IA (nulo si no pudo) y qué hacer con él. Solo lo propone. */
data class LecturaDeFotoDto(val importe: Double? = null, val mensaje: String? = null)

/** `POST gestion-viaticos/tickets/:id/mismo-gasto`. Sin `otroId`, la API busca la pareja por importe. */
data class MismoGastoBody(val otroId: Long? = null)

data class ComprobacionViaticoDto(
    val viaticoId: Long? = null,
    val puedeSubir: Boolean? = null,
    val iaDisponible: Boolean? = null,
    /** Quien mira revisa los tickets de este viático (no es quien gastó). */
    val puedeRevisar: Boolean? = null,
    /** La foto suelta de un viático de antes, que nadie ha registrado con su importe. */
    val fotoDeAntes: String? = null,
    val puedeRegistrarFoto: Boolean? = null,
    val avance: AvanceComprobacionDto? = null,
    val tickets: List<TicketComprobacionDto>? = null,
)

/** `POST gestion-viaticos/tickets`: el ticket guardado con lo que la IA leyó, sus dudas y el avance nuevo. */
data class TicketSubidoDto(
    val id: Long? = null,
    val monto: Double? = null,
    val dudas: List<String>? = null,
    val avance: AvanceComprobacionDto? = null,
    /** Quedó como respaldo de otro ticket: es el mismo gasto y no se sumó. */
    val respaldoDeId: Long? = null,
    /** La misma foto ya estaba subida (un reenvío): no se guardó otra vez. */
    val yaEstaba: Boolean? = null,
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

    // Corregir, quitar, juntar y separar contestan la comprobación al día. Solo con señal: la API puede negarlo
    // (alguien ya lo revisó), así que no se encolan (`OfflineHttpInterceptor.CAMBIO_DE_TICKET`).
    @POST("gestion-viaticos/tickets/{id}/corregir")
    suspend fun corregir(@Path("id") id: Long, @Body body: CorregirTicketBody): ComprobacionViaticoDto

    @POST("gestion-viaticos/tickets/{id}/quitar")
    suspend fun quitar(@Path("id") id: Long): ComprobacionViaticoDto

    @POST("gestion-viaticos/tickets/{id}/mismo-gasto")
    suspend fun mismoGasto(@Path("id") id: Long, @Body body: MismoGastoBody): ComprobacionViaticoDto

    @POST("gestion-viaticos/tickets/{id}/otro-gasto")
    suspend fun otroGasto(@Path("id") id: Long): ComprobacionViaticoDto

    /** Contesta el ticket, no la comprobación: después se vuelve a leer. */
    @POST("gestion-viaticos/tickets/{id}/revisar")
    suspend fun revisar(@Path("id") id: Long, @Body body: RevisarTicketBody): ResponseBody

    @POST("gestion-viaticos/viaticos/{id}/leer-foto")
    suspend fun leerFoto(@Path("id") id: Long): LecturaDeFotoDto

    @POST("gestion-viaticos/viaticos/{id}/registrar-foto")
    suspend fun registrarFoto(@Path("id") id: Long, @Body body: RegistrarFotoBody): ComprobacionViaticoDto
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

    suspend fun corregir(ticketId: Long, centavos: Long): ComprobacionViaticoDto =
        api.corregir(ticketId, CorregirTicketBody(centavos / 100.0))

    suspend fun quitar(ticketId: Long): ComprobacionViaticoDto = api.quitar(ticketId)

    /** «Es el mismo gasto»: cuenta uno y se guardan los dos papeles. */
    suspend fun mismoGasto(ticketId: Long, otroId: Long? = null): ComprobacionViaticoDto =
        api.mismoGasto(ticketId, MismoGastoBody(otroId))

    suspend fun otroGasto(ticketId: Long): ComprobacionViaticoDto = api.otroGasto(ticketId)

    /** Quien revisa aprueba el ticket, o lo rechaza si va con motivo, y se vuelve a leer cómo quedó el viático. */
    suspend fun revisar(viaticoId: Long, ticketId: Long, motivoRechazo: String?): ComprobacionViaticoDto {
        api.revisar(ticketId, RevisarTicketBody(accion = if (motivoRechazo == null) "aprobar" else "rechazar", motivo = motivoRechazo)).close()
        return api.comprobacion(viaticoId)
    }

    suspend fun leerFoto(viaticoId: Long): LecturaDeFotoDto = api.leerFoto(viaticoId)

    /** `distinto`: quien revisa ya vio con cuál se repite y dice que es otro gasto. */
    suspend fun aprobarFoto(viaticoId: Long, centavos: Long, distinto: Boolean = false): ComprobacionViaticoDto =
        api.registrarFoto(viaticoId, RegistrarFotoBody("aprobar", monto = centavos / 100.0, distinto = distinto.takeIf { it }))

    suspend fun rechazarFoto(viaticoId: Long, motivo: String): ComprobacionViaticoDto =
        api.registrarFoto(viaticoId, RegistrarFotoBody("rechazar", motivo = motivo))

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
