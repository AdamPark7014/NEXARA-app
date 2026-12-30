package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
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

/** Escribe en la semana. Ninguna respuesta se usa: la pantalla vuelve a leer, porque la lectura sí esconde montos según el rol. */
interface ControlSemanalApi {
    @GET("employee-payments/control-semanal")
    suspend fun semana(@Query("semana") semana: String): ControlSemanaDto

    /** `lugar` nulo = volver a lo que calcula el sistema; por eso el cuerpo es un mapa que sí manda el nulo. */
    @PATCH("employee-payments/control-semanal/dia")
    suspend fun dia(@Body cuerpo: RequestBody): ResponseBody

    @PATCH("employee-payments/control-semanal/fila")
    suspend fun nota(@Body cuerpo: NotaSemanaRequest): ResponseBody

    @POST("employee-payments/control-semanal/descuentos")
    suspend fun descuento(@Body cuerpo: DescuentoSemanaRequest): ResponseBody

    @DELETE("employee-payments/control-semanal/descuentos/{id}")
    suspend fun quitarDescuento(@Path("id") id: String): ResponseBody

    @POST("employee-payments/control-semanal/descuentos/sugeridos/aceptar")
    suspend fun aceptarSugeridos(@Body cuerpo: PersonaSemanaRequest): ResponseBody

    @PATCH("employee-payments/control-semanal/pago")
    suspend fun ajustar(@Body cuerpo: AjusteSemanaRequest): ResponseBody

    @POST("employee-payments/control-semanal/cerrar")
    suspend fun cerrar(@Body cuerpo: SemanaRequest): CierreSemanaDto

    @POST("employee-payments/control-semanal/reabrir")
    suspend fun reabrir(@Body cuerpo: ReabrirSemanaRequest): ReaperturaSemanaDto
}

data class SemanaRequest(val semana: String)

data class PersonaSemanaRequest(val semana: String, val userId: Long)

data class NotaSemanaRequest(val semana: String, val userId: Long, val notaFila: String)

data class DescuentoSemanaRequest(val semana: String, val userId: Long, val concepto: String, val monto: Double)

data class AjusteSemanaRequest(val semana: String, val userId: Long, val monto: Double, val motivo: String)

data class ReabrirSemanaRequest(val semana: String, val motivo: String)

data class CierreSemanaDto(val creados: Int? = null, val actualizados: Int? = null, val omitidos: Int? = null, val errores: Int? = null)

data class ReaperturaSemanaDto(val avisos: List<String>? = null)

data class PersonaControlDto(val nombre: String? = null)

data class SemanaControlDto(
    val inicio: String? = null,
    /** `BORRADOR` · `REVISADO` · `CERRADA`. */
    val estado: String? = null,
    val cerradaPor: PersonaControlDto? = null,
    val reabiertaPor: PersonaControlDto? = null,
    val reabiertaMotivo: String? = null,
)

data class PermisosControlDto(
    val verMontos: Boolean? = null,
    val editar: Boolean? = null,
    val cerrar: Boolean? = null,
    val reabrir: Boolean? = null,
)

data class AjusteDiaDto(val por: String? = null)

data class DiaControlDto(
    val fecha: String? = null,
    val entrada: String? = null,
    val salida: String? = null,
    val horas: Double? = null,
    val lugar: String? = null,
    /** `auto` · `manual`. */
    val lugarOrigen: String? = null,
    val falta: Boolean? = null,
    val ajuste: AjusteDiaDto? = null,
    val festivo: FestivoDelDiaDto? = null,
    /** La falta está en Incidencias y RH todavía no dice qué procede. */
    val porDecidir: Boolean? = null,
)

data class FestivoDelDiaDto(val nombre: String? = null)

/** Una sugerencia sin aceptar trae id de texto (`sugerido-AAAA-MM-DD`): no resta ni existe todavía en el servidor. */
data class DescuentoControlDto(
    val id: String? = null,
    val concepto: String? = null,
    val monto: Double? = null,
    val sugerido: Boolean? = null,
    val aceptado: Boolean? = null,
)

data class PagoDeFilaDto(val id: Long? = null)

data class FilaControlDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val dias: List<DiaControlDto>? = null,
    val horasTotales: Double? = null,
    val faltas: Int? = null,
    val extrasMinutosPendientes: Int? = null,
    val descuentos: List<DescuentoControlDto>? = null,
    val total: Double? = null,
    val notaFila: String? = null,
    val avisos: List<String>? = null,
    val pago: PagoDeFilaDto? = null,
    /** No checa entrada: su semana se da por trabajada y «Sin faltas» diría algo que nadie midió. */
    val noRegistraEntrada: Boolean? = null,
)

data class ControlSemanaDto(
    val semana: SemanaControlDto? = null,
    val filas: List<FilaControlDto>? = null,
    val permisos: PermisosControlDto? = null,
)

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
