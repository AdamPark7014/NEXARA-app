package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Portal de servicio (18-12-2026, paridad con la web `/servicio`): el cliente de servicio o su sucursal entra con su
 * correo y ve Tickets, Mensajes (la sala del cliente) y Caja fuerte. Token propio con audiencia
 * `nexara-servicio-portal` (12 h, sin renovación): no sirve en el resto de la API ni al revés.
 */
interface ServicioPortalAuthApi {
    @POST("servicios/portal/entrar")
    suspend fun entrar(@Body body: ServicioPortalEntrarBody): ServicioPortalYoDto
}

interface ServicioPortalApi {
    @GET("servicios/portal/yo")
    suspend fun yo(): ServicioPortalYoDto

    @GET("servicios/portal/tickets")
    suspend fun tickets(@Query("vista") vista: String): List<ServicioPortalTicketDto>

    @POST("servicios/portal/tickets")
    suspend fun levantar(@Body body: ServicioPortalNuevoBody): ServicioPortalCreadoDto

    @GET("servicios/portal/tickets/{id}")
    suspend fun ticket(@Path("id") id: Long): ServicioPortalTicketDto

    @POST("servicios/portal/tickets/{id}/conformidad")
    suspend fun conformidad(@Path("id") id: Long, @Body body: ServicioPortalConformidadBody): ServicioPortalOkDto

    @GET("servicios/portal/sala")
    suspend fun sala(@Query("desde") desde: Long? = null): ServicioPortalSalaDto

    @POST("servicios/portal/sala")
    suspend fun escribir(@Body body: ServicioPortalEscribirBody): ServicioPortalMensajeDto

    /** Sala de un proyecto del cliente (portal de proyectos, 24-12-2026): misma forma, con un solo carril. */
    @GET("client-portal/projects/{id}/sala")
    suspend fun salaProyecto(@Path("id") proyectoId: Long, @Query("desde") desde: Long? = null): ServicioPortalSalaDto

    @POST("client-portal/projects/{id}/sala")
    suspend fun escribirProyecto(@Path("id") proyectoId: Long, @Body body: ProyectoEscribirBody): ServicioPortalMensajeDto

    /** Sin contraseñas: etiquetas y usuarios. No se guarda en el teléfono (ver `OfflineHttpInterceptor`). */
    @GET("servicios/portal/caja")
    suspend fun caja(): CajaPortalVistaDto

    /** Un solo paso: la cuenta del cliente con la contraseña de su caja; la sucursal, con la de su entrada. */
    @POST("servicios/portal/caja/abrir")
    suspend fun abrirCaja(@Body body: CajaContrasenaBody): CajaFichaDto

    @POST("servicios/portal/caja/secretos/{id}/ver")
    suspend fun verSecreto(@Path("id") id: Long, @Body body: CajaFichaBody): CajaSecretoVistoDto

    /** La primera contraseña de la caja: la pone la cuenta del cliente, con la de su entrada como prueba. */
    @POST("servicios/portal/caja/configurar")
    suspend fun configurarCaja(@Body body: CajaConfigurarBody)

    /** Guarda la contraseña de un equipo. Con `generar`, la crea el servidor. Pide la caja abierta. */
    @POST("servicios/portal/caja/equipos")
    suspend fun guardarEquipo(@Body body: CajaEquipoBody)
}

data class CajaConfigurarBody(val contrasenaPortal: String, val nueva: String, val correo: String)

data class CajaEquipoBody(
    val sucursalId: Long?,
    val etiqueta: String,
    val usuario: String?,
    val contrasena: String?,
    val generar: Boolean,
    val ficha: String,
)

data class ServicioPortalEntrarBody(val correo: String, val contrasena: String)

data class ServicioPortalSucursalDto(
    val id: Long? = null,
    val nombre: String? = null,
    val clave: String? = null,
    val ciudad: String? = null,
)

data class ServicioPortalYoDto(
    val token: String? = null,
    val tipo: String? = null,
    val cliente: ServicioRefDto? = null,
    val sucursal: ServicioPortalSucursalDto? = null,
    val sucursales: List<ServicioPortalSucursalDto>? = null,
    val abiertos: Int? = null,
    val proveedor: String? = null,
)

data class ServicioPortalEvidenciaDto(val id: Long? = null, val momento: String? = null, val url: String? = null)

data class ServicioPortalEventoDto(val tipo: String? = null, val detalle: String? = null, val fecha: String? = null)

/** Fila de la lista y, con los campos de detalle, la ficha del ticket. */
data class ServicioPortalTicketDto(
    val id: Long = 0,
    val folio: String? = null,
    val titulo: String? = null,
    val categoria: String? = null,
    val prioridad: String? = null,
    val estado: String? = null,
    val sucursal: ServicioPortalSucursalDto? = null,
    val atiende: ServicioRefDto? = null,
    val creado: String? = null,
    val descripcion: String? = null,
    val resolucion: String? = null,
    val resueltoEn: String? = null,
    val calificacion: Int? = null,
    val comentarioCliente: String? = null,
    val evidencias: List<ServicioPortalEvidenciaDto>? = null,
    val eventos: List<ServicioPortalEventoDto>? = null,
)

data class ServicioPortalNuevoBody(
    val titulo: String,
    val descripcion: String? = null,
    val quien: String? = null,
    val sucursalId: Long? = null,
)

data class ServicioPortalCreadoDto(val id: Long = 0, val folio: String? = null)

data class ServicioPortalConformidadBody(
    val conforme: Boolean,
    val calificacion: Int? = null,
    val comentario: String? = null,
)

data class ServicioPortalOkDto(val ok: Boolean? = null, val estado: String? = null)

data class ServicioPortalCarrilDto(val id: Long = 0, val clave: String = "", val nombre: String? = null)

data class ServicioPortalAdjuntoDto(val url: String? = null, val nombre: String? = null)

data class ServicioPortalMensajeDto(
    val id: Long = 0,
    val carrilId: Long? = null,
    val deNexara: Boolean? = null,
    val autor: String? = null,
    val cuerpo: String? = null,
    val adjunto: ServicioPortalAdjuntoDto? = null,
    val at: String? = null,
)

data class ServicioPortalSalaDto(
    val carriles: List<ServicioPortalCarrilDto>? = null,
    val mensajes: List<ServicioPortalMensajeDto>? = null,
)

data class ServicioPortalEscribirBody(val carrilId: Long, val texto: String)

data class ProyectoEscribirBody(val texto: String)

/** La caja vista desde el portal: lo de `CajaVistaDto` más si la cuenta ya puso la contraseña de su caja. */
data class CajaPortalVistaDto(
    val tipo: String? = null,
    val configurada: Boolean? = null,
    val cliente: CajaClienteDto? = null,
    val sucursales: List<CajaSucursalDto>? = null,
)
