package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.Streaming

/**
 * Recibos de nómina firmados (`docs/RECIBOS-NOMINA.md`).
 *
 * Empleado (`me/recibos-nomina`): todo el personal, solo lo suyo. Dirección (`employee-payments/control-semanal/recibos`):
 * emitir, reenviar y anular son solo del CEO; contabilidad con montos nada más ve. Todo es de dinero y firma: nunca
 * pasa por la cola sin conexión.
 */
interface RecibosNominaApi {
    @GET("me/recibos-nomina")
    suspend fun mios(): MisRecibosDto

    /** Refresca con Brevo el estado de los correos que aún no se sabe si llegaron. */
    @GET("me/recibos-nomina/{id}")
    suspend fun ver(@Path("id") id: Long): ReciboNominaDto

    @Streaming
    @GET("me/recibos-nomina/{id}/pdf")
    suspend fun pdf(@Path("id") id: Long): Response<ResponseBody>

    /** El correo tal como salió: HTML que la app enseña en un WebView sin JavaScript. */
    @GET("me/recibos-nomina/{id}/correos/{correoId}/html")
    suspend fun correoHtml(@Path("id") id: Long, @Path("correoId") correoId: Long): ResponseBody

    /** `firma` (PNG del trazo, ≤ 1 MB) y `acepto=true`. 409 si ya está firmado o anulado. */
    @Multipart
    @POST("me/recibos-nomina/{id}/firmar")
    suspend fun firmar(
        @Path("id") id: Long,
        @Part firma: MultipartBody.Part,
        @Part("acepto") acepto: RequestBody,
    ): ReciboNominaDto

    // ── Dirección ──

    @GET("employee-payments/control-semanal/recibos")
    suspend fun deLaSemana(@Query("semana") semana: String): RecibosSemanaDto

    @POST("employee-payments/control-semanal/recibos/emitir")
    suspend fun emitir(@Body body: EmitirReciboBody): ReciboNominaDto

    @POST("employee-payments/control-semanal/recibos/{id}/reenviar")
    suspend fun reenviar(@Path("id") id: Long): ReciboNominaDto

    @POST("employee-payments/control-semanal/recibos/{id}/anular")
    suspend fun anular(@Path("id") id: Long, @Body body: AnularReciboBody): ReciboNominaDto
}

data class EmitirReciboBody(val semana: String, val userId: Long)

data class AnularReciboBody(val motivo: String)

/** Un pago que entra al recibo (`pagos[]` de `ReciboNominaDto`). */
data class ReciboPagoDto(
    val fecha: String? = null,
    val monto: Double? = null,
    /** `transferencia` · `deposito` · `efectivo` · `otro` · `lista`. */
    val forma: String? = null,
    val conComprobante: Boolean? = null,
    val registroId: Long? = null,
)

/** Un renglón del desglose (sueldo, extras, ajustes…). */
data class ReciboRenglonDto(
    val concepto: String? = null,
    val detalle: String? = null,
    val importe: Double? = null,
)

/** Un correo del recibo: cuándo salió, a quién y cómo va (Brevo). */
data class ReciboCorreoDto(
    val id: Long? = null,
    /** `EMITIDO` · `FIRMADO`. */
    val tipo: String? = null,
    val para: String? = null,
    val asunto: String? = null,
    /** `real` · `prueba` · `apagado`. */
    val modo: String? = null,
    /** `ENVIADO` · `ENTREGADO` · `ABIERTO` · `REBOTADO` · `ERROR` · `NO_ENVIADO`. */
    val estado: String? = null,
    val enviadoAt: String? = null,
    val entregadoAt: String? = null,
    val abiertoAt: String? = null,
    val error: String? = null,
)

/** `ReciboNominaDto` del API (`dto()` de `recibos-nomina.service.ts`). La lista no trae `correos`. */
data class ReciboNominaDto(
    val id: Long? = null,
    val folio: String? = null,
    /** `PENDIENTE_FIRMA` · `FIRMADO` · `ANULADO`. */
    val estado: String? = null,
    val userId: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    /** Primer día del periodo, `AAAA-MM-DD`; en un pago semanal, el lunes. [fin] es el último. */
    val semana: String? = null,
    val fin: String? = null,
    /** «Semana del 14 al 20 de…» o «Del 1 al 15 de…», ya redactado. Un servidor anterior no lo manda. */
    val periodo: String? = null,
    val asistencia: AsistenciaNominaDto? = null,
    val total: Double? = null,
    val totalLetra: String? = null,
    val moneda: String? = null,
    val renglones: List<ReciboRenglonDto>? = null,
    val pagos: List<ReciboPagoDto>? = null,
    val emitidoAt: String? = null,
    val emitidoPor: String? = null,
    val firmadoAt: String? = null,
    val firmaEmpleadoUrl: String? = null,
    val anuladoAt: String? = null,
    val motivoAnulacion: String? = null,
    val huella: String? = null,
    val correos: List<ReciboCorreoDto>? = null,
    val puedeFirmar: Boolean? = null,
    val puedeAnular: Boolean? = null,
    val puedeReenviar: Boolean? = null,
)

data class MisRecibosDto(
    val items: List<ReciboNominaDto>? = null,
    val pendientes: Int? = null,
)

data class RecibosSemanaDto(
    val items: List<ReciboNominaDto>? = null,
    val puedeEmitir: Boolean? = null,
)
