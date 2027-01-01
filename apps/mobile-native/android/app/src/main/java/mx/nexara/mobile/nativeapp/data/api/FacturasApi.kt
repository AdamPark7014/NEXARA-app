package mx.nexara.mobile.nativeapp.data.api

import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.Streaming

/**
 * Facturación en el teléfono: el mismo `accounting/invoices` de la web. La API decide todo (saldos, si está vencida, si se puede
 * timbrar); aquí solo se enseña. Los importes son `String?` porque un `Decimal` llega como número o como texto.
 */
interface FacturasApi {

    @GET("accounting/invoices")
    suspend fun lista(@Query("page") pagina: Int, @Query("limit") limite: Int = 100): FacturasPaginaDto

    @GET("accounting/invoices/resumen")
    suspend fun resumen(): FacturasResumenDto

    @GET("accounting/invoices/{id}")
    suspend fun detalle(@Path("id") id: Long): FacturaDto

    @POST("accounting/invoices")
    suspend fun crear(@Body body: FacturaBody): FacturaCreadaDto

    @PATCH("accounting/invoices/{id}")
    suspend fun editar(@Path("id") id: Long, @Body body: FacturaBody): FacturaCreadaDto

    @DELETE("accounting/invoices/{id}")
    suspend fun eliminar(@Path("id") id: Long): ResponseBody

    @POST("accounting/invoices/{id}/stamp")
    suspend fun timbrar(@Path("id") id: Long): ResponseBody

    @POST("accounting/invoices/{id}/payments")
    suspend fun pagar(@Path("id") id: Long, @Body body: FacturaPagoBody): FacturaPagoRespuestaDto

    @POST("accounting/invoices/payments/{id}/stamp-complement")
    suspend fun timbrarComplemento(@Path("id") pagoId: Long): ResponseBody

    @PATCH("accounting/invoices/{id}/cancel")
    suspend fun cancelar(@Path("id") id: Long, @Body body: FacturaCancelarBody): FacturaCancelacionDto

    @PATCH("accounting/invoices/payments/{id}/cancel-complement")
    suspend fun cancelarComplemento(@Path("id") pagoId: Long, @Body body: FacturaCancelarBody): ResponseBody

    @POST("accounting/invoices/{id}/cancel/refresh")
    suspend fun revisarCancelacion(@Path("id") id: Long): FacturaCancelacionDto

    @POST("accounting/invoices/{id}/credit-note")
    suspend fun notaDeCredito(@Path("id") id: Long, @Body body: FacturaNotaBody): FacturaCreadaDto

    @POST("accounting/invoices/{id}/send")
    suspend fun enviar(@Path("id") id: Long, @Body body: FacturaEnviarBody): FacturaEnviadaDto

    @POST("accounting/invoices/payments/{id}/send")
    suspend fun enviarComplemento(@Path("id") pagoId: Long, @Body body: FacturaEnviarBody): FacturaEnviadaDto

    @GET("accounting/invoices/{id}/sat-status")
    suspend fun estatusSat(@Path("id") id: Long): FacturaSatDto

    @POST("accounting/invoices/{id}/match/evaluate")
    suspend fun cotejar(@Path("id") id: Long): ResponseBody

    @POST("accounting/invoices/{id}/match/waive")
    suspend fun eximirCotejo(@Path("id") id: Long, @Body body: FacturaEximirBody): ResponseBody

    /** [tipo] es `pdf` o `xml`. */
    @Streaming
    @GET("accounting/invoices/{id}/{tipo}")
    suspend fun documento(@Path("id") id: Long, @Path("tipo") tipo: String): ResponseBody

    @Streaming
    @GET("accounting/invoices/payments/{id}/{tipo}")
    suspend fun documentoDeComplemento(@Path("id") pagoId: Long, @Path("tipo") tipo: String): ResponseBody

    /** ¿Contesta el servicio de timbrado? `forzar=1` no usa lo que el servidor tenía guardado. */
    @GET("accounting/invoices/pac-conexion")
    suspend fun conexion(@Query("forzar") forzar: Int? = null): FacturasConexionDto

    @POST("accounting/invoices/pac-series")
    suspend fun crearSeries(): FacturasConexionDto

    @GET("accounting/invoices/issuer-profile")
    suspend fun emisor(): FacturaEmisorDto

    @GET("accounting/invoices/sat/validate-rfc/{rfc}")
    suspend fun validarRfc(@Path("rfc") rfc: String): FacturaRfcDto

    @GET("ventas/clientes")
    suspend fun clientes(@Query("page") pagina: Int, @Query("limit") limite: Int = 100): FacturaClientesPaginaDto

    @GET("procurement/purchase-orders/suppliers")
    suspend fun proveedores(): List<FacturaProveedorDto>

    @GET("accounting/banking/accounts")
    suspend fun cuentas(): List<FacturaCuentaDto>
}

data class FacturasMetaDto(val total: Int? = null, val page: Int? = null)

data class FacturasPaginaDto(val data: List<FacturaDto>? = null, val meta: FacturasMetaDto? = null)

/** Las cifras de arriba, sumadas por el servidor sobre todas las facturas. */
data class FacturasResumenDto(
    val facturas: Int? = null,
    val facturado: String? = null,
    val cobrado: String? = null,
    val porCobrar: String? = null,
    val porTimbrar: Int? = null,
    val canceladas: Int? = null,
    val vencidas: Int? = null,
    /** De lo que falta cobrar en pesos, lo que ya pasó su fecha. */
    val vencido: String? = null,
    /** Lo que falta cobrar en otra moneda: no se suma a los pesos. */
    val otrasMonedas: List<PorCobrarEnMonedaDto>? = null,
)

data class PorCobrarEnMonedaDto(val moneda: String? = null, val porCobrar: String? = null)

/** Una factura: la misma forma en la lista y en la ficha (la ficha trae además lo que se puede hacer con ella). */
data class FacturaDto(
    val id: Long? = null,
    val invoiceNumber: String? = null,
    /** `ACCOUNTS_RECEIVABLE` (ingreso) o `ACCOUNTS_PAYABLE` (egreso). */
    val type: String? = null,
    val status: String? = null,
    val issueDate: String? = null,
    val dueDate: String? = null,
    val totalAmount: String? = null,
    val paidAmount: String? = null,
    val currency: String? = null,
    /** Pesos por unidad de la moneda; vacío si va en pesos o falta capturarlo. */
    val exchangeRate: String? = null,
    val cfdiUuid: String? = null,
    val cfdiUsage: String? = null,
    val satPaymentMethod: String? = null,
    val satPaymentForm: String? = null,
    val isCancelled: Boolean? = null,
    val cancelRequestedAt: String? = null,
    val esNotaCredito: Boolean? = null,
    val vencida: Boolean? = null,
    val receptorName: String? = null,
    val receptorRfc: String? = null,
    val receptorZipCode: String? = null,
    val receptorRegime: String? = null,
    val emisorName: String? = null,
    val description: String? = null,
    val matchStatus: String? = null,
    val matchNotes: String? = null,
    val purchaseOrderId: Long? = null,
    val goodsReceiptId: Long? = null,
    val items: List<FacturaConceptoDto>? = null,
    val payments: List<FacturaPagoDto>? = null,
    // Solo en la ficha
    val tieneXml: Boolean? = null,
    val tienePdf: Boolean? = null,
    val correoSugerido: String? = null,
    val timbradoAtorado: Boolean? = null,
    /** Lo que el SAT pide y le falta; vacío o sin venir, se puede timbrar. */
    val faltaParaTimbrar: List<String>? = null,
    val emailSentAt: String? = null,
    val emailSentTo: String? = null,
)

data class FacturaConceptoDto(
    val id: Long? = null,
    val description: String? = null,
    val quantity: String? = null,
    val unitPrice: String? = null,
    val subtotal: String? = null,
    val taxRate: String? = null,
    val discount: String? = null,
    val isrRetRate: String? = null,
    val ivaRetRate: String? = null,
    val satProductKey: String? = null,
    val satUnitKey: String? = null,
    val unitName: String? = null,
)

data class FacturaPagoDto(
    val id: Long? = null,
    val amount: String? = null,
    val paymentDate: String? = null,
    val method: String? = null,
    val reference: String? = null,
    val notes: String? = null,
    val cfdiPaymentUuid: String? = null,
)

data class FacturaCreadaDto(val id: Long? = null, val invoiceNumber: String? = null)

data class FacturaComplementoDto(val cfdiPaymentUuid: String? = null)

/** El pago siempre queda; si el complemento no se pudo timbrar, [complementStampWarning] dice por qué. */
data class FacturaPagoRespuestaDto(val complement: FacturaComplementoDto? = null, val complementStampWarning: String? = null)

/** De `cancel` llega [cancelacionPendiente]; de `cancel/refresh`, [resultado]: `cancelada`, `rechazada` o `en_espera`. */
data class FacturaCancelacionDto(val cancelacionPendiente: Boolean? = null, val resultado: String? = null)

data class FacturaEnviadaDto(val enviadaA: String? = null)

data class FacturaSatDto(val estado: String? = null, val esCancelable: String? = null)

data class FacturasConexionDto(
    /** `conectado`, `credenciales`, `sin_respuesta`, `sin_configurar`, `falta_sucursal` o `faltan_series`. */
    val estado: String? = null,
    val mensaje: String? = null,
    val ambiente: String? = null,
    val proveedor: String? = null,
    val seriesFaltantes: List<String>? = null,
    val puedeCrearSeries: Boolean? = null,
)

data class FacturaEmisorDto(val emisorRfc: String? = null, val emisorName: String? = null, val emisorZipCode: String? = null)

data class FacturaRfcDto(val valid: Boolean? = null, val reason: String? = null)

data class FacturaClientesPaginaDto(val data: List<FacturaClienteDto>? = null, val meta: FacturasMetaDto? = null)

/** Cliente con los datos de su constancia, que rellenan el receptor. */
data class FacturaClienteDto(
    val id: Long? = null,
    val name: String? = null,
    val legalName: String? = null,
    val taxId: String? = null,
    val fiscalZipCode: String? = null,
    val fiscalRegime: String? = null,
)

data class FacturaProveedorDto(val id: Long? = null, val name: String? = null, val rfc: String? = null)

data class FacturaCuentaDto(val id: Long? = null, val name: String? = null, val bankName: String? = null, val currency: String? = null)

data class FacturaConceptoBody(
    val description: String,
    val quantity: Double,
    val unitPrice: Double,
    val taxRate: Double,
    val satProductKey: String,
    val satUnitKey: String,
    val unitName: String,
    val discount: Double? = null,
    val isrRetRate: Double? = null,
    val ivaRetRate: Double? = null,
)

data class FacturaBody(
    /** Solo al crear. */
    val type: String? = null,
    val clientId: Long? = null,
    val supplierId: Long? = null,
    val issueDate: String,
    val dueDate: String,
    val receptorName: String,
    val receptorRfc: String? = null,
    val receptorZipCode: String? = null,
    val receptorRegime: String? = null,
    val cfdiUsage: String,
    val satPaymentMethod: String,
    val satPaymentForm: String,
    /** Solo al corregir una que no va en pesos. */
    val exchangeRate: Double? = null,
    /** null = los conceptos no se tocaron. */
    val items: List<FacturaConceptoBody>?,
)

data class FacturaPagoBody(
    val amount: Double,
    val paymentDate: String,
    val method: String,
    val reference: String? = null,
    val notes: String? = null,
    val bankAccountId: Long? = null,
    val stampComplement: Boolean? = null,
)

data class FacturaCancelarBody(val cancelReason: String, val substitutionUuid: String? = null)

data class FacturaNotaBody(val amount: Double? = null, val reason: String? = null)

data class FacturaEnviarBody(val email: String, val cc: List<String> = emptyList(), val mensaje: String? = null)

data class FacturaEximirBody(val notes: String)
