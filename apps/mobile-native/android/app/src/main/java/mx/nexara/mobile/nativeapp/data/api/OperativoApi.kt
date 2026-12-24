package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** Operativo (`apps/api/src/operativo`, reestructura 14-12): clientes finales, actividades comerciales y tareas. */
data class OperativoResumenDto(
    val comercialAbiertas: Int? = null,
    val tareasAbiertas: Int? = null,
    val clientesFinales: Int? = null,
    val clientesArchivados: Int? = null,
    /** Prospectos abiertos (5.4). */
    val prospectos: Int? = null,
)

data class OperativoPersonaDto(val id: Long? = null, val nombre: String? = null)

data class OperativoRefDto(val id: Long? = null, val nombre: String? = null)

data class OperativoCotizacionDto(val id: Long? = null, val folio: String? = null, val total: Double? = null, val estado: String? = null)

data class OperativoActividadDto(
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val abierta: Boolean? = null,
    /** comercial · tarea */
    val tipo: String? = null,
    val entrega: String? = null,
    val responsable: OperativoPersonaDto? = null,
    val clienteFinal: OperativoRefDto? = null,
    /** Solo si quien mira puede verla en Cotizaciones. */
    val cotizacion: OperativoCotizacionDto? = null,
)

/** Lo más reciente con un cliente: `que` = venta · cotizacion. */
data class UltimoMovimientoDto(val que: String? = null, val fecha: String? = null, val estado: String? = null)

data class ClienteFinalFilaDto(
    val id: Long,
    val nombre: String? = null,
    val contacto: String? = null,
    val telefono: String? = null,
    val correo: String? = null,
    val rfc: String? = null,
    val ventas: Int? = null,
    val cotizaciones: Int? = null,
    val ultimo: UltimoMovimientoDto? = null,
)

data class ClienteFinalActividadDto(
    val id: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val abierta: Boolean? = null,
    /** false = cancelada: se ve, pero no cuenta como venta. */
    val cuenta: Boolean? = null,
    val fechaEntregaEsperada: String? = null,
    val fechaFinalizacion: String? = null,
    val responsable: OperativoPersonaDto? = null,
)

data class ClienteFinalCotizacionDto(
    val id: Long,
    val quoteNumber: String? = null,
    val projectName: String? = null,
    val status: String? = null,
    val total: Double? = null,
    val issueDate: String? = null,
    val sentAt: String? = null,
)

data class ClienteFinalDocumentoDto(
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val tipo: String? = null,
    val estado: String? = null,
    val createdAt: String? = null,
    val emitidoAt: String? = null,
)

data class ClienteFinalDto(
    val id: Long,
    val nombre: String? = null,
    val contacto: String? = null,
    val telefono: String? = null,
    val correo: String? = null,
    val rfc: String? = null,
    val notas: String? = null,
    val archivadoAt: String? = null,
    val createdAt: String? = null,
    val actividades: List<ClienteFinalActividadDto>? = null,
    val cotizaciones: List<ClienteFinalCotizacionDto>? = null,
    val documentos: List<ClienteFinalDocumentoDto>? = null,
)

/** Alta y edición. Un campo borrado viaja vacío: la API lo deja sin dato. */
data class ClienteFinalBody(
    val nombre: String = "",
    val contacto: String = "",
    val telefono: String = "",
    val correo: String = "",
    val rfc: String = "",
    val notas: String = "",
)

/** Uno que ya existe y se parece al que se quiere dar de alta. */
data class ClienteFinalParecidoDto(
    val id: Long,
    val nombre: String? = null,
    val contacto: String? = null,
    val archivado: Boolean? = null,
    val porque: String? = null,
)

/** `POST operativo/actividades`: una venta suelta (`comercial`) o una tarea. */
data class NuevaOperativaBody(
    val tipo: String,
    val titulo: String,
    val descripcion: String? = null,
    val responsableId: Long? = null,
    val fecha: String? = null,
    val clienteFinalId: Long? = null,
)

data class AltaOperativaDto(val id: Long? = null, val folio: String? = null)

interface OperativoApi {
    @GET("operativo/resumen")
    suspend fun resumen(): OperativoResumenDto

    @GET("operativo/actividades")
    suspend fun actividades(@Query("tipo") tipo: String, @Query("estado") estado: String): List<OperativoActividadDto>

    @GET("operativo/clientes")
    suspend fun clientes(@Query("archivados") archivados: String?): List<ClienteFinalFilaDto>

    /** ¿Ya existe? También busca entre los archivados. */
    @GET("operativo/clientes/parecidos")
    suspend fun parecidos(@Query("nombre") nombre: String, @Query("rfc") rfc: String?): List<ClienteFinalParecidoDto>

    @POST("operativo/clientes")
    suspend fun crearCliente(@Body body: ClienteFinalBody): OperativoRefDto

    @PATCH("operativo/clientes/{id}")
    suspend fun editarCliente(@Path("id") id: Long, @Body body: ClienteFinalBody): OperativoRefDto

    /** `accion` = archivar · reactivar. */
    @POST("operativo/clientes/{id}/{accion}")
    suspend fun archivarCliente(@Path("id") id: Long, @Path("accion") accion: String): OperativoRefDto

    @GET("operativo/clientes/{id}")
    suspend fun cliente(@Path("id") id: Long): ClienteFinalDto

    @POST("operativo/actividades")
    suspend fun crearActividad(@Body body: NuevaOperativaBody): AltaOperativaDto

    /** A quién se le puede dar la venta o la tarea; vacía si solo puede llevarla uno mismo. */
    @GET("users/assignable")
    suspend fun asignables(): List<OperativoPersonaDto>

    /** Prospectos que siguen esperando, con el cliente que ya existe si la API lo reconoce (5.4). */
    @GET("operativo/prospectos")
    suspend fun prospectos(): ProspectosDto

    @POST("operativo/prospectos/{id}/mandar")
    suspend fun mandarProspecto(@Path("id") id: Long, @Body body: MandarProspectoBody): ProspectoMandadoDto
}
