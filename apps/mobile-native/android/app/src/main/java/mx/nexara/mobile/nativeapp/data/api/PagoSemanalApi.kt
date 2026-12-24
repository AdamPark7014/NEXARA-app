package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Query

/**
 * Pago semanal (`employee-payments/control-semanal`). Lo sugerido lo calcula el servidor con el total del
 * Control semanal; registrar es solo de dirección y el servidor no deja pagar más del saldo.
 */
interface PagoSemanalApi {
    @GET("employee-payments/control-semanal/pago")
    suspend fun semana(@Query("semana") semana: String): PagoSemanaDto

    @GET("employee-payments/control-semanal/como-se-calculo")
    suspend fun detalle(@Query("semana") semana: String, @Query("userId") userId: Long): PagoDetalleDto

    @Multipart
    @POST("employee-payments/control-semanal/registrar-pago")
    suspend fun registrar(
        @Part("semana") semana: RequestBody,
        @Part("userId") userId: RequestBody,
        @Part("monto") monto: RequestBody,
        @Part("forma") forma: RequestBody,
        @Part("fecha") fecha: RequestBody,
        @Part comprobante: MultipartBody.Part?,
    ): PagoRegistradoDto

    /** Horas, extras aprobadas y monto sugerido de cada quien. No guarda nada. */
    @GET("employee-payments/preview-period")
    suspend fun prenomina(@Query("from") desde: String, @Query("to") hasta: String): PrenominaDto

    /** Un pago en borrador por persona; a quien ya tiene uno en esas fechas lo salta y dice por qué. */
    @POST("employee-payments/prenomina/batch")
    suspend fun crearBorradores(@Body cuerpo: CrearBorradoresRequest): BorradoresCreadosDto
}

/** [suggestedAmount]: `null` = no tiene sueldo semanal registrado. [openDays]: días con entrada y sin salida. */
data class PrenominaFilaDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val totalMinutes: Int? = null,
    val daysWithAttendance: Int? = null,
    val approvedOvertimeMinutes: Int? = null,
    val openDays: List<String>? = null,
    val sueldoSemanal: Double? = null,
    val suggestedAmount: Double? = null,
)

data class PrenominaDto(val from: String? = null, val to: String? = null, val rows: List<PrenominaFilaDto>? = null)

data class CrearBorradoresRequest(val from: String, val to: String, val userIds: List<Long>)

data class BorradorSaltadoDto(val userId: Long? = null, val reason: String? = null)

data class BorradoresCreadosDto(val created: Int? = null, val skipped: List<BorradorSaltadoDto>? = null)

data class SaldoPagoDto(
    val sugerido: Double? = null,
    val ajustes: Double? = null,
    val final: Double? = null,
    val pagado: Double? = null,
    val saldo: Double? = null,
)

data class PagoFilaDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val area: String? = null,
    val saldo: SaldoPagoDto? = null,
    /** `sin_monto` · `por_pagar` · `parcial` · `pagado`. */
    val estado: String? = null,
)

data class PagoSemanaInfoDto(val inicio: String? = null, val fin: String? = null, val estado: String? = null)

data class PagoSemanaDto(
    val semana: PagoSemanaInfoDto? = null,
    val montosOcultos: Boolean? = null,
    val puedeRegistrar: Boolean? = null,
    val filas: List<PagoFilaDto>? = null,
    val totales: SaldoPagoDto? = null,
)

data class RenglonPagoDto(val titulo: String? = null, val monto: Double? = null, val detalle: String? = null)

data class MovimientoPagoDto(
    val id: String? = null,
    /** `ajuste` · `pago`. */
    val tipo: String? = null,
    val monto: Double? = null,
    val motivo: String? = null,
    val forma: String? = null,
    val fecha: String? = null,
    val autorNombre: String? = null,
)

data class PagoDetalleDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val puedeRegistrar: Boolean? = null,
    val saldo: SaldoPagoDto? = null,
    val extraPendienteMin: Int? = null,
    val comoSeCalculo: List<RenglonPagoDto>? = null,
    val movimientos: List<MovimientoPagoDto>? = null,
)

/**
 * [reciboId]: el pago terminó la semana de la persona y el API emitió su recibo de nómina para firma
 * (`docs/RECIBOS-NOMINA.md`); sin él, el pago fue parcial o el recibo no se pudo emitir.
 */
data class PagoRegistradoDto(
    val ok: Boolean? = null,
    val id: Long? = null,
    val aviso: String? = null,
    val reciboId: Long? = null,
)
