package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Query

/** Órdenes de compra y proveedores (`apps/api/src/procurement/purchase-orders.controller.ts`): solo `procurement.manage`. */
interface OrdenesCompraApi {
    @GET("procurement/purchase-orders")
    suspend fun ordenes(@Query("page") page: Int = 1, @Query("limit") limit: Int = 50): OrdenesCompraDto

    @POST("procurement/purchase-orders")
    suspend fun crear(@Body body: CrearOrdenCompraRequest): OrdenCompraDto

    @GET("procurement/purchase-orders/suppliers")
    suspend fun proveedores(): List<ProveedorDto>

    /** Con un nombre que ya existe corrige ese proveedor; no lo duplica. */
    @POST("procurement/purchase-orders/suppliers")
    suspend fun guardarProveedor(@Body body: ProveedorRequest): ProveedorDto
}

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
    val items: List<PartidaOrdenRequest>,
)

data class PartidaOrdenRequest(val description: String, val quantity: Double, val unitPrice: Double)

data class ProveedorRequest(val name: String, val rfc: String? = null, val description: String? = null)
