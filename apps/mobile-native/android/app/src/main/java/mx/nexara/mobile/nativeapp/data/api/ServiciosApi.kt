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
 * Servicios (vertiente 2 de la reestructura, `apps/api/src/servicios`): los tickets de los clientes de servicio.
 * Aquí va lo del técnico en sitio: sus tickets, entrada y salida con ubicación, fotos de antes y después y resolver.
 * Clientes, sucursales, accesos, viáticos y estancias, y los pasos de quien gestiona, en [ServiciosGestionApi].
 *
 * Quién ve qué lo decide la API (`nivelServicio`): el técnico solo recibe los tickets que atiende.
 * Todo anulable: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface ServiciosApi {
    @GET("servicios/panel")
    suspend fun panel(): ServiciosPanelDto

    /** `vista`: abiertos · resueltos · cerrados. */
    @GET("servicios/tickets")
    suspend fun tickets(@Query("vista") vista: String = "abiertos"): List<ServicioTicketFilaDto>

    @GET("servicios/tickets/{id}")
    suspend fun ticket(@Path("id") id: Long): ServicioTicketDto

    @POST("servicios/tickets/{id}/entrada")
    suspend fun entrada(@Path("id") id: Long, @Body body: ServicioUbicacionBody): ServicioOkDto

    @POST("servicios/tickets/{id}/salida")
    suspend fun salida(@Path("id") id: Long, @Body body: ServicioSalidaBody): ServicioOkDto

    @POST("servicios/tickets/{id}/resolver")
    suspend fun resolver(@Path("id") id: Long, @Body body: ServicioNotaBody): ServicioOkDto

    @Multipart
    @POST("servicios/tickets/{id}/evidencias")
    suspend fun evidencia(
        @Path("id") id: Long,
        @Part("momento") momento: RequestBody,
        @Part foto: MultipartBody.Part,
    ): ServicioEvidenciaDto

    // ── Caja fuerte del cliente (16-12-2026). La abren dirección y quien lleva la cuenta; la ficha de 5 minutos
    // viaja en el cuerpo, nunca en la URL, y ver una contraseña es POST para que ningún caché la guarde.

    /** Sin contraseñas: etiquetas y usuarios. 403 a quien no gestiona Servicios ni abre la caja. */
    @GET("servicios/clientes/{id}/caja")
    suspend fun caja(@Path("id") clienteId: Long): CajaVistaDto

    /** Paso 1: su contraseña de entrada; le llega un código al correo. */
    @POST("servicios/caja/codigo")
    suspend fun cajaCodigo(@Body body: CajaContrasenaBody): CajaCodigoDto

    /** Paso 2: el código abre la caja 5 minutos. */
    @POST("servicios/caja/abrir")
    suspend fun cajaAbrir(@Body body: CajaCodigoBody): CajaFichaDto

    @POST("servicios/caja/secretos/{id}/ver")
    suspend fun cajaVer(@Path("id") id: Long, @Body body: CajaFichaBody): CajaSecretoVistoDto
}

data class ServicioRefDto(val id: Long? = null, val nombre: String? = null)

data class ServicioSucursalDto(
    val id: Long? = null,
    val nombre: String? = null,
    val clave: String? = null,
    val direccion: String? = null,
    val ciudad: String? = null,
)

data class ServicioTicketFilaDto(
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val categoria: String? = null,
    /** URGENTE · ALTA · NORMAL · BAJA */
    val prioridad: String? = null,
    /** ABIERTO · ASIGNADO · EN_SITIO · RESUELTO · CERRADO · CANCELADO */
    val estado: String? = null,
    val cliente: ServicioRefDto? = null,
    val sucursal: ServicioSucursalDto? = null,
    val atiende: ServicioRefDto? = null,
    val fotos: Int? = null,
    val creado: String? = null,
    /** Tiempo límite por prioridad (17e2c6337) y si ya pasó sin resolverse: «Va tarde». */
    val limite: String? = null,
    val vencido: Boolean? = null,
)

data class ServiciosPanelDto(
    /** gestion · tecnico */
    val nivel: String? = null,
    val misTickets: List<ServicioTicketFilaDto>? = null,
    /** Clientes de servicio archivados («anteriores»). Solo lo manda a quien gestiona. */
    val archivados: Int? = null,
    /** Clientes activos con sus tickets abiertos. Solo lo manda a quien gestiona. */
    val clientes: List<ServicioClienteDePanelDto>? = null,
)

/** Un cliente de `servicios/panel` con sus cifras. */
data class ServicioClienteDePanelDto(
    val id: Long? = null,
    val nombre: String? = null,
    val abiertos: Int? = null,
    val prefijo: String? = null,
    val encargado: ServicioRefDto? = null,
    val sucursales: Int? = null,
    val urgentes: Int? = null,
    val conAcceso: Boolean? = null,
)

data class ServicioVisitaDto(
    val id: Long? = null,
    val persona: String? = null,
    val entrada: String? = null,
    val salida: String? = null,
    val minutos: Int? = null,
    val nota: String? = null,
)

data class ServicioEvidenciaDto(
    val id: Long? = null,
    /** ANTES · DESPUES */
    val momento: String? = null,
    val url: String? = null,
    val nota: String? = null,
)

data class ServicioTicketDto(
    /** Tiempo límite por prioridad (17e2c6337) y si ya pasó sin resolverse: «Va tarde». */
    val limite: String? = null,
    val vencido: Boolean? = null,
    val id: Long,
    val folio: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val categoria: String? = null,
    val prioridad: String? = null,
    val estado: String? = null,
    val levantadoPor: String? = null,
    val resolucion: String? = null,
    val cliente: ServicioRefDto? = null,
    val sucursal: ServicioSucursalDto? = null,
    val atiende: ServicioRefDto? = null,
    val minutosEnSitio: Int? = null,
    val visitas: List<ServicioVisitaDto>? = null,
    val evidencias: List<ServicioEvidenciaDto>? = null,
    val puedeGestionar: Boolean? = null,
    /** Falso para quien lo atendió: el visto bueno lo da otra persona o el cliente. */
    val puedeCerrar: Boolean? = null,
    val resueltoEn: String? = null,
    val calificacion: Int? = null,
    val comentarioCliente: String? = null,
    val canceladoMotivo: String? = null,
    val eventos: List<ServicioEventoDto>? = null,
    val viaticos: List<ServicioTicketViaticoDto>? = null,
    /** Id de la visita que tú tienes abierta en este ticket (entraste y no has salido). */
    val miVisitaAbierta: Long? = null,
)

data class ServicioEventoDto(val tipo: String? = null, val detalle: String? = null, val autor: String? = null, val fecha: String? = null)

data class ServicioTicketViaticoDto(
    val id: Long? = null,
    val monto: Double? = null,
    val estatus: String? = null,
    val categoria: String? = null,
    val persona: String? = null,
)

data class ServicioUbicacionBody(val lat: Double? = null, val lng: Double? = null)

data class ServicioSalidaBody(
    val lat: Double? = null,
    val lng: Double? = null,
    val nota: String? = null,
    val resuelto: Boolean = false,
)

data class ServicioNotaBody(val nota: String)

data class ServicioOkDto(val ok: Boolean? = null)

data class CajaSecretoDto(
    val id: Long = 0L,
    /** PORTAL · EQUIPO */
    val tipo: String? = null,
    val etiqueta: String? = null,
    val usuario: String? = null,
    val nota: String? = null,
    val cambiadoPorNombre: String? = null,
    val cambiadoEn: String? = null,
)

data class CajaClienteDto(
    val id: Long? = null,
    val nombre: String? = null,
    val secretos: List<CajaSecretoDto>? = null,
)

data class CajaSucursalDto(
    val id: Long? = null,
    val clave: String? = null,
    val nombre: String? = null,
    val ciudad: String? = null,
    val activa: Boolean? = null,
    val secretos: List<CajaSecretoDto>? = null,
)

data class CajaVistaDto(
    val puedeAbrir: Boolean? = null,
    val llaveLista: Boolean? = null,
    val cliente: CajaClienteDto? = null,
    val sucursales: List<CajaSucursalDto>? = null,
)

data class CajaContrasenaBody(val contrasena: String)

data class CajaCodigoDto(val enviadoA: String? = null, val desarrollo: Boolean? = null)

data class CajaCodigoBody(val codigo: String)

data class CajaFichaDto(val ficha: String = "", val venceEn: Long? = null)

data class CajaFichaBody(val ficha: String)

data class CajaSecretoVistoDto(
    val id: Long = 0L,
    val etiqueta: String? = null,
    val usuario: String? = null,
    val contrasena: String = "",
)
