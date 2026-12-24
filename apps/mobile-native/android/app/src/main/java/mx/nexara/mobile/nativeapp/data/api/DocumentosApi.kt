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
 * Documentos (`apps/api/src/documentos`, paquete E): cartas, oficios, informes y constancias con la portada de las
 * cotizaciones. Cada uno va ligado a un proyecto, a un cliente de servicio, a un cliente final o queda interno.
 * Espejo web: `apps/web/lib/documentos-api.ts`. La API decide quién edita y lo dice en `acceso`.
 */
interface DocumentosApi {
    @GET("documentos")
    suspend fun listar(
        @Query("destino") destino: String? = null,
        @Query("estado") estado: String? = null,
        @Query("buscar") buscar: String? = null,
        @Query("mios") mios: String? = null,
        @Query("limite") limite: Int? = null,
    ): List<DocumentoFilaDto>

    /** Cuántos hay de cada uno con el mismo estado y la misma búsqueda. */
    @GET("documentos/resumen")
    suspend fun resumen(@Query("estado") estado: String? = null, @Query("buscar") buscar: String? = null): ResumenDocumentosDto

    @GET("documentos/{id}")
    suspend fun uno(@Path("id") id: Long): DocumentoFilaDto

    /** Proyectos y clientes finales a los que se liga (el mismo DTO que «Mandar a…» de Cotizaciones). */
    @GET("documentos/opciones")
    suspend fun opciones(): OpcionesDocumentoDto

    /** Otro módulo: si no contesta, la opción «Servicio» se apaga. */
    @GET("servicios/opciones")
    suspend fun opcionesServicio(): OpcionesServicioCotizacionDto

    @POST("documentos")
    suspend fun crear(@Body datos: DocumentoDatosBody): DocumentoGuardadoDto

    @PATCH("documentos/{id}")
    suspend fun guardar(@Path("id") id: Long, @Body datos: DocumentoDatosBody): DocumentoGuardadoDto

    @POST("documentos/{id}/emitir")
    suspend fun emitir(@Path("id") id: Long): ResponseBody

    @DELETE("documentos/{id}")
    suspend fun eliminar(@Path("id") id: Long): ResponseBody

    @Streaming
    @GET("documentos/{id}/pdf")
    suspend fun pdf(@Path("id") id: Long): ResponseBody

    /** El PDF tal como saldría, sin guardar. */
    @Streaming
    @POST("documentos/vista-previa")
    suspend fun vistaPrevia(@Body datos: DocumentoDatosBody): ResponseBody
}

data class DocumentoAutorDto(val id: Long? = null, val nombre: String? = null, val avatarUrl: String? = null, val puesto: String? = null)

data class DocumentoProyectoDto(val id: Long? = null, val title: String? = null)

/** Fila de la lista; la ficha (`GET documentos/:id`) trae además atención, cuerpo, ticket, autor y servicio. */
data class DocumentoFilaDto(
    val id: Long = 0L,
    val folio: String? = null,
    /** CARTA · OFICIO · INFORME · CONSTANCIA · CONTRATO · OTRO */
    val tipo: String? = null,
    val titulo: String? = null,
    val destinatario: String? = null,
    /** BORRADOR · EMITIDO */
    val estado: String? = null,
    /** PROYECTO · SERVICIO · OPERATIVO · INTERNO */
    val destino: String? = null,
    val updatedAt: String? = null,
    val emitidoAt: String? = null,
    val proyecto: DocumentoProyectoDto? = null,
    val clienteFinal: OpcionNombreDto? = null,
    val servicioClienteId: Long? = null,
    val autor: DocumentoAutorDto? = null,
    // Solo en la ficha:
    val atencion: String? = null,
    val cuerpo: String? = null,
    val servicioTicketId: Long? = null,
    val createdById: Long? = null,
    val servicio: String? = null,
    val acceso: AccesoDocumentoDto? = null,
)

/** Lo que la API le deja hacer con este documento a quien lo abre: de aquí salen los botones. */
data class AccesoDocumentoDto(
    val editar: Boolean? = null,
    val emitir: Boolean? = null,
    val eliminar: Boolean? = null,
    val corregir: Boolean? = null,
)

data class ResumenDocumentosDto(val todos: Int? = null, val mios: Int? = null, val destinos: Map<String, Int>? = null)

data class DocumentoDatosBody(
    val tipo: String,
    val titulo: String,
    val destinatario: String,
    val atencion: String,
    val cuerpo: String,
    val destino: String,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val servicioTicketId: Long? = null,
    val clienteFinalId: Long? = null,
)

data class DocumentoGuardadoDto(val id: Long = 0L, val folio: String? = null)
