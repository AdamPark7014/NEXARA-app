package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.PartMap
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Lo que Recursos Humanos y dirección hacen con el personal (24-12-2026): lo mismo que `/erp/perfiles`, `/erp/users` y
 * `/erp/hr/{incidencias,medidas,cargos-perdida}`. Quién puede cada cosa lo decide la API.
 */
interface PersonalApi {
    @GET("users/delegated/contexto")
    suspend fun contexto(): ContextoPersonalDto

    @Multipart
    @POST("users/delegated")
    suspend fun alta(@PartMap campos: Map<String, @JvmSuppressWildcards RequestBody>, @Part foto: MultipartBody.Part?): PersonaCreadaDto

    @Multipart
    @PATCH("users/delegated/{id}")
    suspend fun editar(@Path("id") id: Long, @PartMap campos: Map<String, @JvmSuppressWildcards RequestBody>, @Part foto: MultipartBody.Part?): ResponseBody

    @PATCH("users/delegated/{id}/activo")
    suspend fun activo(@Path("id") id: Long, @Body cuerpo: PersonaActivaBody): ResponseBody

    @GET("users/{id}/cotizaciones-abiertas")
    suspend fun cotizacionesAbiertas(@Path("id") id: Long): CotizacionesAbiertasDto

    @POST("users/{id}/cotizaciones-abiertas/pasar")
    suspend fun pasarCotizaciones(@Path("id") id: Long, @Body cuerpo: PasarCotizacionesBody): ResponseBody

    @POST("users/{id}/unlock")
    suspend fun desbloquear(@Path("id") id: Long): ResponseBody

    @POST("users/{id}/sessions/revoke-all")
    suspend fun cerrarSesiones(@Path("id") id: Long): ResponseBody

    @POST("users/{id}/mfa/quitar")
    suspend fun quitarDosPasos(@Path("id") id: Long): ResponseBody

    @GET("users/bajas")
    suspend fun bajas(@Query("estado") estado: String): List<BajaPersonalDto>

    @POST("users/bajas")
    suspend fun solicitarBaja(@Body cuerpo: SolicitarBajaBody): ResponseBody

    /** El organigrama: quien no tiene jefe (o lo tiene fuera del mapa) arriba, y su gente dentro. Lo lee todo el personal. */
    @GET("users/orgchart")
    suspend fun organigrama(): List<PersonaOrgDto>

    @PATCH("users/{id}/manager")
    suspend fun cambiarJefe(@Path("id") id: Long, @Body cuerpo: CambiarJefeBody): ResponseBody

    @PATCH("users/{id}/lateral")
    suspend fun colocarAlLado(@Path("id") id: Long, @Body cuerpo: ColocarAlLadoBody): ResponseBody

    @GET("users/hr-staff")
    suspend fun personal(): List<EmpleadoRefDto>

    @GET("activities")
    suspend fun actividades(): List<ViaticoActividadRefDto>

    /** La foto o el PDF; con `firmado=1` queda en PDF aunque sea foto. */
    @Multipart
    @POST("hr/archivos")
    suspend fun subirArchivo(@Part archivo: MultipartBody.Part, @Part("firmado") firmado: RequestBody): ArchivoRhDto

    @GET("hr/incidencias")
    suspend fun incidencias(@Query("semana") semana: String): List<IncidenciaPersonalDto>

    @POST("hr/incidencias")
    suspend fun crearIncidencia(@Body cuerpo: IncidenciaPersonalBody): ResponseBody

    @PATCH("hr/incidencias/{id}")
    suspend fun cambiarIncidencia(@Path("id") id: Long, @Body cuerpo: IncidenciaCambioBody): ResponseBody

    @POST("hr/incidencias/aplicar-semana")
    suspend fun aplicarSemana(@Body cuerpo: SemanaBody): SemanaAplicadaDto

    @GET("hr/medidas-disciplinarias")
    suspend fun medidas(): List<MedidaPersonalDto>

    @POST("hr/medidas-disciplinarias")
    suspend fun crearMedida(@Body cuerpo: MedidaPersonalBody): MedidaPersonalDto

    @PATCH("hr/medidas-disciplinarias/{id}/estado")
    suspend fun moverMedida(@Path("id") id: Long, @Body cuerpo: MedidaEstadoBody): ResponseBody

    @GET("hr/reviews")
    suspend fun evaluaciones(): List<EvaluacionDto>

    @POST("hr/reviews")
    suspend fun crearEvaluacion(@Body cuerpo: EvaluacionBody): ResponseBody

    @PATCH("hr/reviews/{id}")
    suspend fun corregirEvaluacion(@Path("id") id: Long, @Body cuerpo: EvaluacionBody): ResponseBody

    /** [paso]: `submit` (enviar) | `acknowledge` (confirmar que se recibió). */
    @PATCH("hr/reviews/{id}/{paso}")
    suspend fun avanzarEvaluacion(@Path("id") id: Long, @Path("paso") paso: String): ResponseBody

    @GET("hr/cargos-perdida")
    suspend fun cargos(): List<CargoPerdidaDto>

    @POST("hr/cargos-perdida")
    suspend fun crearCargo(@Body cuerpo: CargoPerdidaBody): ResponseBody

    @PATCH("hr/cargos-perdida/{id}/conformidad")
    suspend fun conformidad(@Path("id") id: Long, @Body cuerpo: ConformidadBody): ResponseBody

    @POST("hr/cargos-perdida/{id}/enviar")
    suspend fun enviarCargo(@Path("id") id: Long): ResponseBody

    @POST("hr/cargos-perdida/{id}/decidir")
    suspend fun decidirCargo(@Path("id") id: Long, @Body cuerpo: DecidirCargoBody): ResponseBody

    // Expediente laboral (`/erp/hr/:id`)
    @GET("hr/expediente/{userId}")
    suspend fun ficha(@Path("userId") userId: Long): FichaLaboralDto

    /** Solo lo que cambió; vacío borra el dato. */
    @PATCH("hr/expediente/{userId}/sensibles")
    suspend fun guardarDatos(@Path("userId") userId: Long, @Body datos: Map<String, String>): ResponseBody

    @PATCH("hr/expediente/{userId}/perfil")
    suspend fun guardarFinDeContrato(@Path("userId") userId: Long, @Body cuerpo: FinDeContratoBody): ResponseBody

    @PATCH("users/{id}/hr")
    suspend fun guardarContrato(@Path("id") id: Long, @Body cuerpo: ContratoBody): ResponseBody

    @POST("hr/expediente/cambios")
    suspend fun pedirCambio(@Body cuerpo: CambioLaboralBody): CambioLaboralDto

    @POST("hr/expediente/solicitudes/{id}/cancelar")
    suspend fun cancelarCambio(@Path("id") id: Long): ResponseBody

    @POST("hr/expediente/documentos")
    suspend fun agregarDocumento(@Body cuerpo: DocumentoLaboralBody): ResponseBody

    @DELETE("hr/expediente/documentos/{id}")
    suspend fun quitarDocumento(@Path("id") id: Long): ResponseBody
}

/** [partes]: lo que ese puesto trae y se le puede quitar a una persona (solo en el formulario completo). */
data class TipoPersonaDto(val roleKey: String = "", val etiqueta: String = "", val partes: List<String>? = null)

/** Una parte del menú que se le puede quitar a una persona sin cambiarle el puesto. */
data class ParteDelPerfilDto(val id: String = "", val etiqueta: String = "", val ayuda: String? = null)

/** El formulario como está, para corregirlo con otra frase. */
data class PerfilActualBody(
    val roleKey: String,
    val puesto: String?,
    val departmentId: Long?,
    val managerId: Long?,
    val ocultas: List<String>,
)

data class ProponerPerfilBody(val texto: String, val actual: PerfilActualBody?)

/** El formulario de alta que salió de una frase. `roleKey` nulo: no se entendió qué perfil se necesita. */
data class PerfilPropuestoDto(
    val origen: String? = null,
    val roleKey: String? = null,
    val puesto: String? = null,
    val departmentId: Long? = null,
    val managerId: Long? = null,
    val nombre: String? = null,
    val email: String? = null,
    val telefono: String? = null,
    val ocultas: List<String>? = null,
    val resumen: String? = null,
    val avisos: List<String>? = null,
)

data class EmpleadoRefDto(val id: Long = 0, val nombre: String? = null, val avatarUrl: String? = null, val isActive: Boolean? = null)

data class PersonaDeEquipoDto(
    val id: Long = 0,
    val nombre: String? = null,
    val avatarUrl: String? = null,
    val telefono: String? = null,
    val roleKey: String? = null,
    val departmentId: Long? = null,
    val managerId: Long? = null,
    val employeeNumber: String? = null,
    val activo: Boolean? = null,
    /** Partes de su perfil que no ve. */
    val ocultas: List<String>? = null,
)

/** `formulario` completo = dirección y RH; básico = quien solo da de alta a su gente. */
data class ContextoPersonalDto(
    val formulario: String? = null,
    val tipos: List<TipoPersonaDto>? = null,
    val telefonoObligatorio: Boolean? = null,
    val puede: Boolean? = null,
    val departamentos: List<EmpleadoRefDto>? = null,
    val jefes: List<EmpleadoRefDto>? = null,
    val equipo: List<PersonaDeEquipoDto>? = null,
    /** Nombre de cada parte. Una API vieja no las manda: la sección no aparece. */
    val partes: List<ParteDelPerfilDto>? = null,
)

data class PersonaCreadaDto(val id: Long = 0, val nombre: String? = null, val email: String? = null, val roleKey: String? = null)

data class PersonaActivaBody(val activo: Boolean)

data class PersonaOrgDto(
    val id: Long = 0,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
    val managerId: Long? = null,
    /** Se dibuja al lado de esa persona. No es mando: su jefe sigue siendo `managerId`. */
    val lateralDeId: Long? = null,
    val department: UsuarioRefDto? = null,
    val children: List<PersonaOrgDto>? = null,
)

/** Sin `managerId` la API lo deja sin jefe. */
data class CambiarJefeBody(val managerId: Long?)

/** Sin `lateralDeId` la API lo regresa a su lugar. */
data class ColocarAlLadoBody(val lateralDeId: Long?)

data class CotizacionAbiertaDto(val id: Long? = null)

data class CotizacionesAbiertasDto(val cotizaciones: List<CotizacionAbiertaDto>? = null)

data class PasarCotizacionesBody(val aUserId: Long)

data class BajaPersonalDto(val id: Long = 0, val userId: Long = 0, val estado: String? = null)

data class SolicitarBajaBody(
    val userId: Long,
    val motivo: String,
    val fechaBaja: String,
    val comentario: String? = null,
    val yaAutorizadoPorDireccion: Boolean? = null,
    val justificacion: String? = null,
)

data class ArchivoRhDto(val url: String = "")

data class SemanaBody(val semana: String)

data class SemanaAplicadaDto(val aplicadas: Int? = null, val revisadas: Int? = null)

/** `cantidad` y `monto` son `Decimal` en la API: llegan como texto. */
data class IncidenciaPersonalDto(
    val id: Long = 0,
    val userId: Long = 0,
    val fecha: String? = null,
    val tipo: String? = null,
    val concepto: String? = null,
    val cantidad: String? = null,
    val monto: String? = null,
    val estado: String? = null,
    val user: EmpleadoRefDto? = null,
)

data class IncidenciaPersonalBody(
    val userId: Long,
    val fecha: String,
    val tipo: String,
    val concepto: String,
    val cantidad: String? = null,
    val monto: String? = null,
    val semanaNomina: String,
    /** Espera a que alguien la decida antes de contar. Solo lo conoce el servidor con el tablero de incidencias. */
    val porDecidir: Boolean? = null,
)

/** Vacío (`""`) borra la cantidad o el monto. */
data class IncidenciaCambioBody(val concepto: String? = null, val cantidad: String? = null, val monto: String? = null, val estado: String? = null)

data class MedidaPersonalDto(
    val id: Long = 0,
    val tipo: String? = null,
    val estado: String? = null,
    val hechos: String? = null,
    val testigos: String? = null,
    val descargo: String? = null,
    val diasSuspension: Int? = null,
    val avisoReglamento: String? = null,
    val pdfUrl: String? = null,
    val createdAt: String? = null,
    val user: EmpleadoRefDto? = null,
)

data class MedidaPersonalBody(
    val userId: Long,
    val tipo: String,
    val hechos: String,
    val testigos: String? = null,
    val descargo: String? = null,
    val diasSuspension: Int? = null,
)

data class MedidaEstadoBody(val estado: String, val pdfUrl: String? = null)

data class EvaluacionDto(
    val id: Long = 0,
    /** `MONTHLY` | `QUARTERLY` | `SEMI_ANNUAL` | `ANNUAL`. */
    val period: String? = null,
    val reviewDate: String? = null,
    val overallRating: Double? = null,
    val strengths: String? = null,
    val areasOfImprovement: String? = null,
    val goals: String? = null,
    val comments: String? = null,
    /** `DRAFT` | `SUBMITTED` | `ACKNOWLEDGED`. */
    val status: String? = null,
    val user: EmpleadoRefDto? = null,
    val reviewer: EmpleadoRefDto? = null,
)

/** Lo nulo no viaja: al corregir, la API deja como estaba lo que no se manda. */
data class EvaluacionBody(
    val userId: Long? = null,
    val period: String? = null,
    val reviewDate: String? = null,
    val overallRating: Double? = null,
    val strengths: String? = null,
    val areasOfImprovement: String? = null,
    val goals: String? = null,
    val comments: String? = null,
    val status: String? = null,
)

data class CuotaCargoDto(val semanaIso: String? = null, val monto: Double? = null)

data class PlanCargoDto(val cuotas: List<CuotaCargoDto>? = null, val topeSemanal: Double? = null, val topeMensual: Double? = null)

data class CargoPerdidaDto(
    val id: Long = 0,
    val montoTotal: String? = null,
    val hechos: String? = null,
    val descargo: String? = null,
    val estado: String? = null,
    val evidenciaUrl: String? = null,
    val conformidadPdfUrl: String? = null,
    val motivoRechazo: String? = null,
    val planCuotasJson: PlanCargoDto? = null,
    val createdAt: String? = null,
    val user: EmpleadoRefDto? = null,
)

data class CargoPerdidaBody(
    val userId: Long,
    val montoTotal: Double,
    val hechos: String,
    val actividadId: Long,
    val descargo: String,
    val evidenciaUrl: String,
)

data class ConformidadBody(val pdfUrl: String)

data class DecidirCargoBody(val accion: String, val motivo: String? = null)

data class DatosLaboralesDto(
    val puesto: String? = null,
    val area: String? = null,
    val tipoContrato: String? = null,
    val estadoRRHH: String? = null,
    val employeeNumber: String? = null,
    val fechaIngreso: String? = null,
    val contratoVenceAt: String? = null,
    val manager: EmpleadoRefDto? = null,
)

data class DocumentoLaboralDto(val id: Long = 0, val tipo: String? = null, val archivoUrl: String? = null, val expiresAt: String? = null)

/** Un cambio de sueldo, puesto o jefe que espera a dirección. */
data class CambioLaboralDto(val id: Long = 0, val tipo: String? = null, val estado: String? = null, val payload: Map<String, Any?>? = null)

data class EventoLaboralDto(
    val id: Long = 0,
    val tipo: String? = null,
    val detalle: Map<String, Any?>? = null,
    val createdAt: String? = null,
    val actor: EmpleadoRefDto? = null,
)

data class PermisosDeFichaDto(val sensibles: Boolean? = null, val puedeEditar: Boolean? = null)

/** `sensibles` llega vacío a quien no es de RH ni de dirección. */
data class FichaLaboralDto(
    val laborales: DatosLaboralesDto? = null,
    val sensibles: Map<String, String?>? = null,
    val documentos: List<DocumentoLaboralDto>? = null,
    val timeline: List<EventoLaboralDto>? = null,
    val solicitudesPendientes: List<CambioLaboralDto>? = null,
    val permisosVista: PermisosDeFichaDto? = null,
)

data class FinDeContratoBody(val contratoVenceAt: String)

data class ContratoBody(val tipoContrato: String, val estadoRRHH: String, val fechaIngreso: String? = null)

data class CambioLaboralBody(val userId: Long, val tipo: String, val valor: String, val comentario: String? = null)

data class DocumentoLaboralBody(val userId: Long, val tipo: String, val archivoUrl: String, val expiresAt: String? = null)
