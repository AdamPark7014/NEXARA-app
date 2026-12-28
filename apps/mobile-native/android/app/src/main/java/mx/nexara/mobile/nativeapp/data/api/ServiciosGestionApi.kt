package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Servicios para quien gestiona (24-12-2026): clientes, sucursales, accesos al portal, viáticos, estancias y los pasos del ticket que no
 * son del técnico (levantar, asignar, visto bueno, reabrir, cancelar). Las mismas rutas que la web (`lib/servicios-api.ts`); quién puede
 * lo decide la API. En los formularios lo vacío va como "" y la API lo guarda como «sin dato».
 */
interface ServiciosGestionApi {
    @GET("servicios/tickets/resumen")
    suspend fun resumen(): ServiciosResumenDto

    /** `vista`: abiertos · terminados · todos. */
    @GET("servicios/tickets")
    suspend fun tickets(@Query("vista") vista: String, @Query("clienteId") clienteId: Long? = null): List<ServicioTicketFilaDto>

    @GET("servicios/personas")
    suspend fun personas(): List<ServicioPersonaDto>

    @GET("servicios/archivados")
    suspend fun archivados(): List<ServicioArchivadoDto>

    @POST("servicios/tickets")
    suspend fun crearTicket(@Body body: ServicioTicketNuevoBody): ServicioCreadoDto

    @POST("servicios/tickets/{id}/asignar")
    suspend fun asignar(@Path("id") id: Long, @Body body: ServicioAsignarBody): ServicioOkDto

    /** `accion`: cerrar · reabrir · cancelar. Las dos últimas piden motivo. */
    @POST("servicios/tickets/{id}/{accion}")
    suspend fun accion(@Path("id") id: Long, @Path("accion") accion: String, @Body body: ServicioMotivoBody): ServicioOkDto

    @GET("servicios/clientes/{id}")
    suspend fun cliente(@Path("id") id: Long): ServicioClienteFichaDto

    @POST("servicios/clientes")
    suspend fun crearCliente(@Body body: ServicioClienteBody): ServicioCreadoDto

    @PATCH("servicios/clientes/{id}")
    suspend fun editarCliente(@Path("id") id: Long, @Body body: ServicioClienteBody): ServicioOkDto

    /** Solo un alta equivocada: con tickets o viáticos la API pide archivarlo. */
    @DELETE("servicios/clientes/{id}")
    suspend fun borrarCliente(@Path("id") id: Long): ServicioOkDto

    @POST("servicios/clientes/{id}/archivar")
    suspend fun archivar(@Path("id") id: Long): ServicioOkDto

    @POST("servicios/clientes/{id}/reactivar")
    suspend fun reactivar(@Path("id") id: Long): ServicioOkDto

    @PUT("servicios/clientes/{id}/acceso")
    suspend fun accesoCliente(@Path("id") id: Long, @Body body: ServicioAccesoBody): ServicioOkDto

    @POST("servicios/clientes/{id}/sucursales")
    suspend fun crearSucursal(@Path("id") clienteId: Long, @Body body: ServicioSucursalBody): ServicioCreadoDto

    @PATCH("servicios/sucursales/{id}")
    suspend fun editarSucursal(@Path("id") id: Long, @Body body: ServicioSucursalBody): ServicioOkDto

    @PUT("servicios/sucursales/{id}/acceso")
    suspend fun accesoSucursal(@Path("id") id: Long, @Body body: ServicioAccesoBody): ServicioOkDto

    @GET("servicios/clientes/{id}/viaticos")
    suspend fun viaticos(@Path("id") clienteId: Long): ServicioViaticosDto

    @POST("servicios/viaticos")
    suspend fun crearViatico(@Body body: ServicioViaticoBody): ServicioCreadoDto

    @POST("servicios/clientes/{id}/estancias")
    suspend fun crearEstancia(@Path("id") clienteId: Long, @Body body: ServicioEstanciaBody): ServicioEstanciaCreadaDto

    /** Sala del cliente en el Chat: la crea o la pone al día. */
    @GET("servicios/clientes/{id}/sala")
    suspend fun sala(@Path("id") clienteId: Long): ServicioSalaDto
}

data class ServiciosResumenDto(
    val abiertos: Int = 0,
    val vencenHoy: Int = 0,
    val vencidos: Int = 0,
    val sinAsignar: Int = 0,
    val enSitio: Int = 0,
    /** Resueltos que esperan su visto bueno. */
    val porCerrar: Int = 0,
)

/** [atiende]: su puesto le deja abrir Servicios, así que se le puede asignar un ticket. */
data class ServicioPersonaDto(val id: Long, val nombre: String? = null, val atiende: Boolean? = null)

data class ServicioArchivadoDto(val id: Long, val nombre: String? = null, val prefijo: String? = null, val tickets: Int = 0)

data class ServicioAccesoDto(val correo: String? = null, val activo: Boolean = false, val ultimoAcceso: String? = null)

data class ServicioSucursalFichaDto(
    val id: Long,
    val clave: String? = null,
    val nombre: String? = null,
    val direccion: String? = null,
    val ciudad: String? = null,
    val estado: String? = null,
    val contactoNombre: String? = null,
    val contactoTelefono: String? = null,
    val activa: Boolean = true,
    val acceso: ServicioAccesoDto? = null,
    val abiertos: Int = 0,
    val tickets: Int = 0,
)

data class ServicioClienteFichaDto(
    val id: Long,
    val nombre: String? = null,
    val prefijo: String? = null,
    val razonSocial: String? = null,
    val rfc: String? = null,
    val contactoNombre: String? = null,
    val contactoCorreo: String? = null,
    val contactoTelefono: String? = null,
    val encargado: ServicioRefDto? = null,
    val archivadoEn: String? = null,
    val ultimoFolio: Int = 0,
    val acceso: ServicioAccesoDto? = null,
    val administraAccesos: Boolean = false,
    /** Cuántos tickets hay en cada estado. */
    val tickets: Map<String, Int>? = null,
    val sucursales: List<ServicioSucursalFichaDto>? = null,
)

data class ServicioViaticoDto(
    val id: Long,
    val persona: String? = null,
    val categoria: String? = null,
    val monto: Double = 0.0,
    val aprobado: Double? = null,
    val estatus: String? = null,
    val motivo: String? = null,
    val ticket: ServicioFolioDto? = null,
    val estanciaId: Long? = null,
)

data class ServicioFolioDto(val id: Long? = null, val folio: String? = null)

data class ServicioEstanciaDto(
    val id: Long,
    val nombre: String? = null,
    val ciudad: String? = null,
    val desde: String? = null,
    val hasta: String? = null,
    val personas: List<ServicioRefDto>? = null,
    val porPersona: Double = 0.0,
)

data class ServicioViaticosDto(val viaticos: List<ServicioViaticoDto>? = null, val estancias: List<ServicioEstanciaDto>? = null)

data class ServicioCreadoDto(val id: Long = 0L, val folio: String? = null)

data class ServicioEstanciaCreadaDto(val id: Long = 0L, val porPersona: Double = 0.0, val total: Double = 0.0)

data class ServicioSalaDto(val channelId: Long = 0L)

data class ServicioTicketNuevoBody(
    val clienteId: Long,
    val sucursalId: Long? = null,
    val titulo: String,
    val descripcion: String,
    /** Sin tipo ni prioridad los pone el sistema según lo que se escribió. */
    val categoria: String? = null,
    val prioridad: String? = null,
    val atiendeId: Long? = null,
)

data class ServicioAsignarBody(val atiendeId: Long)

data class ServicioMotivoBody(val motivo: String? = null)

data class ServicioClienteBody(
    val nombre: String,
    val prefijo: String,
    /** "" = sin encargado. */
    val encargadoId: String,
    val razonSocial: String,
    val rfc: String,
    val contactoNombre: String,
    val contactoCorreo: String,
    val contactoTelefono: String,
)

data class ServicioSucursalBody(
    val clave: String,
    val nombre: String,
    val direccion: String,
    val ciudad: String,
    val estado: String,
    val contactoNombre: String,
    val contactoTelefono: String,
    val activa: Boolean? = null,
)

data class ServicioAccesoBody(val correo: String? = null, val contrasena: String? = null, val quitar: Boolean? = null)

data class ServicioViaticoBody(
    val clienteId: Long? = null,
    val ticketId: Long? = null,
    /** Sin persona es para quien lo pide. */
    val usuarioId: Long? = null,
    val categoria: String,
    val monto: Double,
    val motivo: String,
    /** La actividad a la que se carga. */
    val actividadId: Long? = null,
)

data class ServicioEstanciaBody(
    val nombre: String,
    val ciudad: String,
    val desde: String,
    val hasta: String,
    /** DIARIO · SEMANAL */
    val periodicidad: String,
    val montoPorPeriodo: Double,
    val personas: List<Long>,
    val actividadId: Long? = null,
)
