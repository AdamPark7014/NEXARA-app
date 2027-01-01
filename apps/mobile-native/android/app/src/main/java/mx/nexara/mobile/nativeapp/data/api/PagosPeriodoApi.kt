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
 * Pagar la nómina de cuándo a cuándo (`employee-payments/periodos`, `docs/RECIBOS-NOMINA.md`). Solo dirección. El importe lo
 * calcula el servidor; la app manda el total que la persona vio y él contesta 409 si ya no cuadra o esos días ya se pagaron.
 */
interface PagosPeriodoApi {
    @GET("employee-payments/periodos")
    suspend fun equipo(@Query("desde") desde: String, @Query("hasta") hasta: String): EquipoPeriodoDto

    @GET("employee-payments/periodos/persona")
    suspend fun persona(
        @Query("userId") userId: Long,
        @Query("desde") desde: String,
        @Query("hasta") hasta: String,
    ): PersonaPeriodoDto

    /** `descontar`: fechas separadas por comas. Transferencia y depósito piden comprobante; efectivo no. */
    @Multipart
    @POST("employee-payments/periodos")
    suspend fun pagar(
        @Part("userId") userId: RequestBody,
        @Part("desde") desde: RequestBody,
        @Part("hasta") hasta: RequestBody,
        @Part("forma") forma: RequestBody,
        @Part("fecha") fecha: RequestBody,
        @Part("total") total: RequestBody,
        @Part("descontar") descontar: RequestBody,
        @Part("ajusteMonto") ajusteMonto: RequestBody?,
        @Part("ajusteMotivo") ajusteMotivo: RequestBody?,
        @Part comprobante: MultipartBody.Part?,
    ): PeriodoPagadoDto

    @POST("employee-payments/periodos/{id}/recibo")
    suspend fun emitirRecibo(@Path("id") id: Long): ReciboNominaDto

    @POST("employee-payments/periodos/{id}/anular")
    suspend fun anular(@Path("id") id: Long, @Body body: AnularReciboBody): PeriodoAnuladoDto
}

/** Lo que pasó en el periodo; el recibo lleva los mismos datos. */
data class AsistenciaNominaDto(
    val diasEsperados: Int? = null,
    val diasTrabajados: Int? = null,
    val faltasInjustificadas: Int? = null,
    val faltasJustificadas: Int? = null,
    val vacaciones: Int? = null,
    val permisos: Int? = null,
    val retardos: Int? = null,
    val minutosTarde: Int? = null,
    val salidasAntes: Int? = null,
    val minutosAntes: Int? = null,
    val minutosEsperados: Int? = null,
    val minutosTrabajados: Int? = null,
    val minutosExtraAprobados: Int? = null,
    /** Festivos que trabajó y se pagan aparte; el servidor viejo no lo manda. */
    val festivosTrabajados: Int? = null,
)

data class ReciboDePeriodoDto(val id: Long? = null, val folio: String? = null, val estado: String? = null)

data class PagoDePeriodoDto(
    val id: Long? = null,
    val titulo: String? = null,
    val total: Double? = null,
    val forma: String? = null,
    val fecha: String? = null,
    val pagadoPor: String? = null,
    val recibo: ReciboDePeriodoDto? = null,
)

/** Algún día del rango ya está pagado, por semana, por la lista o por otro periodo. */
data class YaPagadoDto(
    /** `periodo` · `semana` · `lista`. */
    val tipo: String? = null,
    val id: Long? = null,
    val desde: String? = null,
    val hasta: String? = null,
    val texto: String? = null,
)

data class FilaPeriodoDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
    val total: Double? = null,
    val sinSueldo: Boolean? = null,
    val asistencia: AsistenciaNominaDto? = null,
    val sugeridos: Int? = null,
    val pagado: YaPagadoDto? = null,
    val pago: PagoDePeriodoDto? = null,
)

data class TotalesPeriodoDto(
    val porPagar: Double? = null,
    val personas: Int? = null,
    val pagado: Double? = null,
    val pagadas: Int? = null,
)

data class EquipoPeriodoDto(
    val hoy: String? = null,
    val filas: List<FilaPeriodoDto>? = null,
    val totales: TotalesPeriodoDto? = null,
)

data class DescuentoSugeridoDto(val fecha: String? = null, val concepto: String? = null, val monto: Double? = null)

/** Un día del periodo: `lugar` dice qué pasó («Falta», «Falta justificada», «Descanso»…). */
data class DiaDeNominaDto(val fecha: String? = null, val lugar: String? = null)

data class PersonaPeriodoDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val renglones: List<ReciboRenglonDto>? = null,
    val total: Double? = null,
    val asistencia: AsistenciaNominaDto? = null,
    val sugeridos: List<DescuentoSugeridoDto>? = null,
    val dias: List<DiaDeNominaDto>? = null,
    val avisos: List<String>? = null,
    val pagado: YaPagadoDto? = null,
    val historial: List<PagoDePeriodoDto>? = null,
)

data class PeriodoPagadoDto(
    val ok: Boolean? = null,
    val id: Long? = null,
    val reciboId: Long? = null,
    val aviso: String? = null,
)

data class PeriodoAnuladoDto(val ok: Boolean? = null)
