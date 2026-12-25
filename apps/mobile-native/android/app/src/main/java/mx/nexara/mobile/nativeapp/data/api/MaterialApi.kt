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
 * Material del almacén para una persona (`apps/api/src/warehouse/material`): se pide y se aprueba, o se asigna ya apartado; se entrega,
 * se comprueba en qué se usó y lo que sobra regresa.
 */
data class MaterialPersonaDto(val id: Long? = null, val nombre: String? = null, val avatarUrl: String? = null)

data class MaterialActividadDto(val id: Long? = null, val folio: String? = null, val titulo: String? = null)

data class RenglonMaterialDto(
    val id: Long = 0L,
    val productId: Long = 0L,
    val nombre: String? = null,
    val sku: String? = null,
    /** «m», «pz» o la del catálogo. */
    val unidad: String? = null,
    val imagenUrl: String? = null,
    val pedida: Double? = null,
    val apartada: Double? = null,
    val usada: Double? = null,
    val devuelta: Double? = null,
)

data class SolicitudMaterialDto(
    val id: Long = 0L,
    /** PENDIENTE | APARTADO | ENTREGADO | POR_DEVOLVER | CERRADO | RECHAZADO | CANCELADO. */
    val estatus: String? = null,
    val usuario: MaterialPersonaDto? = null,
    val asignadoPor: MaterialPersonaDto? = null,
    val motivoRechazo: String? = null,
    val creadoAt: String? = null,
    val paraCuando: String? = null,
    val nota: String? = null,
    val actividad: MaterialActividadDto? = null,
    /** «Proyecto · Cámaras Plantel Norte», «Operativo»… */
    val para: String? = null,
    val entregaFotos: List<String>? = null,
    val comprobacionFotos: List<String>? = null,
    val comprobacionNota: String? = null,
    val items: List<RenglonMaterialDto>? = null,
    /** Cuánto hay libre de cada artículo, por `productId`; solo viene en lo que está por aprobar. */
    val disponibles: Map<String, Double>? = null,
)

data class ArticuloMaterialDto(
    val productId: Long = 0L,
    val nombre: String? = null,
    val sku: String? = null,
    val unidad: String? = null,
    val imagenUrl: String? = null,
    val disponible: Double? = null,
)

data class RenglonPedidoBody(val productId: Long, val cantidad: Double)

/** Pedir, y asignar con [usuarioId]. */
data class PedidoMaterialBody(
    val items: List<RenglonPedidoBody>,
    val usuarioId: Long? = null,
    val actividadId: Long? = null,
    val destino: String? = null,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val paraCuando: String? = null,
    val nota: String? = null,
)

data class CantidadRenglonBody(val id: Long, val cantidad: Double)

data class CantidadesMaterialBody(val items: List<CantidadRenglonBody>? = null)

data class RechazarMaterialBody(val motivo: String)

interface MaterialApi {
    @GET("stock/material/catalogo")
    suspend fun catalogo(@Query("q") q: String): List<ArticuloMaterialDto>

    @GET("stock/material/mio")
    suspend fun mio(): List<SolicitudMaterialDto>

    /** Quien opera el almacén. [ver]: `abiertas` | `todas`. */
    @GET("stock/material")
    suspend fun deTodos(@Query("ver") ver: String): List<SolicitudMaterialDto>

    @POST("stock/material")
    suspend fun pedir(@Body body: PedidoMaterialBody): SolicitudMaterialDto

    @POST("stock/material/asignar")
    suspend fun asignar(@Body body: PedidoMaterialBody): SolicitudMaterialDto

    @POST("stock/material/{id}/aprobar")
    suspend fun aprobar(@Path("id") id: Long, @Body body: CantidadesMaterialBody): SolicitudMaterialDto

    @POST("stock/material/{id}/rechazar")
    suspend fun rechazar(@Path("id") id: Long, @Body body: RechazarMaterialBody): SolicitudMaterialDto

    @POST("stock/material/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long): SolicitudMaterialDto

    @POST("stock/material/{id}/recibir")
    suspend fun recibir(@Path("id") id: Long, @Body body: CantidadesMaterialBody): SolicitudMaterialDto

    @Multipart
    @POST("stock/material/{id}/entregar")
    suspend fun entregar(@Path("id") id: Long, @Part fotos: List<MultipartBody.Part>): SolicitudMaterialDto

    /** [items]: JSON con lo que se usó de cada renglón. */
    @Multipart
    @POST("stock/material/{id}/comprobar")
    suspend fun comprobar(
        @Path("id") id: Long,
        @Part("items") items: RequestBody,
        @Part("nota") nota: RequestBody?,
        @Part fotos: List<MultipartBody.Part>,
    ): SolicitudMaterialDto
}
