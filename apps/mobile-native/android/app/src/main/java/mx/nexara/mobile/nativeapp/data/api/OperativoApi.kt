package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** Operativo (`apps/api/src/operativo`, reestructura 14-12): clientes finales, actividades comerciales y tareas. */
data class OperativoResumenDto(
    val comercialAbiertas: Int? = null,
    val tareasAbiertas: Int? = null,
    val clientesFinales: Int? = null,
    /** Prospectos abiertos (5.4). */
    val prospectos: Int? = null,
)

data class OperativoPersonaDto(val id: Long? = null, val nombre: String? = null)

data class OperativoRefDto(val id: Long? = null, val nombre: String? = null)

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
)

data class ClienteFinalFilaDto(
    val id: Long,
    val nombre: String? = null,
    val contacto: String? = null,
    val telefono: String? = null,
    val correo: String? = null,
    val ventas: Int? = null,
    val cotizaciones: Int? = null,
)

data class ClienteFinalActividadDto(
    val id: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val abierta: Boolean? = null,
    val fechaEntregaEsperada: String? = null,
)

data class ClienteFinalCotizacionDto(
    val id: Long,
    val quoteNumber: String? = null,
    val projectName: String? = null,
    val status: String? = null,
    val total: Double? = null,
)

data class ClienteFinalDto(
    val id: Long,
    val nombre: String? = null,
    val contacto: String? = null,
    val telefono: String? = null,
    val correo: String? = null,
    val direccion: String? = null,
    val actividades: List<ClienteFinalActividadDto>? = null,
    val cotizaciones: List<ClienteFinalCotizacionDto>? = null,
)

/** `POST operativo/actividades`: en el teléfono solo tareas para uno mismo (la API pone al responsable). */
data class NuevaTareaOperativaBody(
    val tipo: String = "tarea",
    val titulo: String,
    val fecha: String? = null,
)

data class AltaOperativaDto(val id: Long? = null, val folio: String? = null)

interface OperativoApi {
    @GET("operativo/resumen")
    suspend fun resumen(): OperativoResumenDto

    @GET("operativo/actividades")
    suspend fun actividades(@Query("tipo") tipo: String): List<OperativoActividadDto>

    @GET("operativo/clientes")
    suspend fun clientes(): List<ClienteFinalFilaDto>

    @GET("operativo/clientes/{id}")
    suspend fun cliente(@Path("id") id: Long): ClienteFinalDto

    @POST("operativo/actividades")
    suspend fun nuevaTarea(@Body body: NuevaTareaOperativaBody): AltaOperativaDto

    /** Prospectos que siguen esperando, con el cliente que ya existe si la API lo reconoce (5.4). */
    @GET("operativo/prospectos")
    suspend fun prospectos(): ProspectosDto

    @POST("operativo/prospectos/{id}/mandar")
    suspend fun mandarProspecto(@Path("id") id: Long, @Body body: MandarProspectoBody): ProspectoMandadoDto
}
