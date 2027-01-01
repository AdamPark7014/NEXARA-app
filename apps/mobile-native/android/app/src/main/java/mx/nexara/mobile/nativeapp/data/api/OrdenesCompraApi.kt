package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** Órdenes de compra y proveedores (`apps/api/src/procurement/purchase-orders.controller.ts`): solo `procurement.manage`. */
interface OrdenesCompraApi {
    @GET("procurement/purchase-orders")
    suspend fun ordenes(@Query("page") page: Int = 1, @Query("limit") limit: Int = 100): OrdenesCompraDto

    @POST("procurement/purchase-orders")
    suspend fun crear(@Body body: CrearOrdenCompraRequest): OrdenCompraDto

    @GET("procurement/purchase-orders/suppliers")
    suspend fun proveedores(): List<ProveedorDto>

    /** Con un nombre que ya existe corrige ese proveedor; no lo duplica. */
    @POST("procurement/purchase-orders/suppliers")
    suspend fun guardarProveedor(@Body body: ProveedorRequest): ProveedorDto

    /** Lo pedido que se puede cotizar (`requisitions.controller.ts`). */
    @GET("procurement/requisitions")
    suspend fun requisiciones(@Query("page") page: Int = 1, @Query("limit") limit: Int = 100): RequisicionesDto

    // Comparar precios entre proveedores (`rfq.controller.ts`).
    @GET("procurement/rfq")
    suspend fun comparaciones(): List<ComparacionPreciosDto>

    @POST("procurement/rfq")
    suspend fun crearComparacion(@Body body: CrearComparacionRequest): ComparacionPreciosDto

    @GET("procurement/rfq/{id}/compare")
    suspend fun comparar(@Path("id") id: Long): ComparacionDetalleDto

    @POST("procurement/rfq/{id}/lines/{linea}/quote")
    suspend fun ponerPrecio(@Path("id") id: Long, @Path("linea") linea: Long, @Body body: PrecioRequest): okhttp3.ResponseBody

    /** Crea la orden de compra con los precios de ese proveedor. Pide `procurement.approve`. */
    @POST("procurement/rfq/{id}/award")
    suspend fun adjudicar(@Path("id") id: Long, @Body body: AdjudicarRequest): OrdenCompraDto

    @PATCH("procurement/rfq/{id}/cancel")
    suspend fun cancelarComparacion(@Path("id") id: Long): okhttp3.ResponseBody
}

data class RequisicionesDto(val data: List<RequisicionDto>? = null)

data class RequisicionDto(
    val id: Long? = null,
    val reqNumber: String? = null,
    val title: String? = null,
    val status: String? = null,
    val items: List<PartidaOrdenDto>? = null,
)

data class ComparacionPreciosDto(
    val id: Long? = null,
    val rfqNumber: String? = null,
    /** `DRAFT` · `SENT` · `QUOTED` · `AWARDED` · `CANCELLED`. */
    val status: String? = null,
    val dueDate: String? = null,
    val notes: String? = null,
    val requisition: RequisicionDto? = null,
    val awardedPurchaseOrder: OrdenCompraDto? = null,
)

data class ComparacionDetalleDto(
    val rfq: ComparacionPreciosDto? = null,
    val suppliers: List<PreciosDeProveedorDto>? = null,
    val bestPriceSupplierId: Long? = null,
    val bestLeadTimeSupplierId: Long? = null,
)

data class PreciosDeProveedorDto(
    val supplierId: Long? = null,
    val supplierName: String? = null,
    val lines: List<RenglonDePrecioDto>? = null,
    val totalPrice: Double? = null,
    val quotedLines: Int? = null,
    val totalLines: Int? = null,
)

data class RenglonDePrecioDto(
    val id: Long? = null,
    val description: String? = null,
    val quantity: String? = null,
    val unitPrice: String? = null,
    val leadTimeDays: Int? = null,
    val notes: String? = null,
)

data class CrearComparacionRequest(
    val requisitionId: Long,
    val supplierIds: List<Long>,
    val dueDate: String? = null,
    val notes: String? = null,
)

/** [notes] va siempre con la que ya tenía: sin ella, el servidor la borra. */
data class PrecioRequest(val unitPrice: Double, val leadTimeDays: Int? = null, val notes: String? = null)

data class AdjudicarRequest(val supplierId: Long)

data class OrdenesCompraDto(val data: List<OrdenCompraDto>? = null)

data class OrdenCompraDto(
    val id: Long? = null,
    val poNumber: String? = null,
    /** `DRAFT` (por aprobar) · `CONFIRMED` · `PARTIALLY_RECEIVED` · `RECEIVED` · `CANCELLED`. */
    val status: String? = null,
    val orderDate: String? = null,
    val expectedDate: String? = null,
    /** Los decimales viajan como texto. */
    val totalAmount: String? = null,
    val currency: String? = null,
    val supplier: ProveedorDto? = null,
    val items: List<PartidaOrdenDto>? = null,
)

data class PartidaOrdenDto(
    val description: String? = null,
    val quantity: String? = null,
    val unitPrice: String? = null,
)

data class ProveedorDto(
    val id: Long? = null,
    val name: String? = null,
    val rfc: String? = null,
    val description: String? = null,
)

data class CrearOrdenCompraRequest(
    val supplierName: String,
    val orderDate: String,
    val expectedDate: String? = null,
    /** Para qué se compra: sale en el PDF de la orden. */
    val notes: String? = null,
    val items: List<PartidaOrdenRequest>,
)

/** [unitPrice] va sin IVA; [taxRate] es el porcentaje (16 o 0). */
data class PartidaOrdenRequest(val description: String, val quantity: Double, val unitPrice: Double, val taxRate: Double)

data class ProveedorRequest(val name: String, val rfc: String? = null, val description: String? = null)
