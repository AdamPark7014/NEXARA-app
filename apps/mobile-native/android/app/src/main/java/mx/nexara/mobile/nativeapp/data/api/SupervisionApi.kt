package mx.nexara.mobile.nativeapp.data.api

import com.squareup.moshi.Json
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Supervisión (`apps/api/src/supervision`): el plan de mañana que manda cada encargado, lo que el supervisor programa
 * con él y el cierre del día que recibe dirección. Quién manda, programa o cierra lo decide el servidor.
 */
interface SupervisionApi {
    @GET("supervision/planes")
    suspend fun planes(@Query("fecha") fecha: String): PlanesSupervisionDto

    @GET("supervision/equipo")
    suspend fun equipo(): EquipoSupervisionDto

    @POST("supervision/plan")
    suspend fun enviarPlan(@Body body: EnviarPlanRequest): PlanDiarioDto

    @POST("supervision/plan/{id}/programar-renglon")
    suspend fun programarRenglon(@Path("id") id: Long, @Body body: ProgramarRenglonRequest): RenglonProgramadoDto

    @POST("supervision/plan/{id}/programar-todo")
    suspend fun programarTodo(@Path("id") id: Long): ProgramarTodoDto

    @POST("supervision/plan/{id}/devolver")
    suspend fun devolver(@Path("id") id: Long, @Body body: DevolverPlanRequest): PlanDiarioDto

    /** 403 para quien no entrega ni recibe cierres. */
    @GET("supervision/cierre")
    suspend fun cierre(@Query("fecha") fecha: String): CierreSupervisionDto

    @POST("supervision/cierre")
    suspend fun entregarCierre(@Body body: EntregarCierreRequest): CierreEntregadoDto

    /** Lo que se puede ligar a un renglón: los proyectos y los clientes de Servicios (su `serviceClientId`). */
    @GET("operational-projects")
    suspend fun proyectos(): List<OperationalProjectDto>

    @GET("activities/clientes-de-servicio")
    suspend fun clientesDeServicio(): List<SalesClientDto>
}

data class PlanRenglonDto(
    val id: String? = null,
    val personaId: Long? = null,
    val personaNombre: String? = null,
    val actividad: String? = null,
    val como: String? = null,
    val porque: String? = null,
    val clienteId: Long? = null,
    val clienteNombre: String? = null,
    val proyectoId: Long? = null,
    val proyectoNombre: String? = null,
    /** `HH:MM`, o vacío. */
    val horarioEstimado: String? = null,
    /** `alta` · `media` · `baja`. */
    val prioridad: String? = null,
    /** La actividad que salió de este renglón; null = falta programarlo. */
    val actividadCreadaId: Long? = null,
)

data class PersonaSupervisionDto(
    val id: Long? = null,
    val nombre: String? = null,
    val email: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
)

data class PlanDiarioDto(
    val id: Long? = null,
    val texto: String? = null,
    /** `ENVIADO` · `PROGRAMADO` · `DEVUELTO`. */
    val estado: String? = null,
    val notaSupervisor: String? = null,
    val renglones: List<PlanRenglonDto>? = null,
    /** Los planes propios de un supervisor llegan con sus renglones aquí. */
    val renglonesJson: List<PlanRenglonDto>? = null,
    val autor: PersonaSupervisionDto? = null,
)

data class ChoqueDeHorarioDto(val personaNombre: String? = null, val horario: String? = null, val count: Int? = null)

data class IndicadoresPlanDto(
    val planesRecibidos: Int? = null,
    val personasSinAsignacion: Int? = null,
    val actividadesProgramadas: Int? = null,
    val conflictosHorario: List<ChoqueDeHorarioDto>? = null,
)

data class PlanesSupervisionDto(
    /** `supervisor` recibe planes; `autor` solo ve los suyos. */
    val rol: String? = null,
    val puedeEnviar: Boolean? = null,
    val puedeCerrar: Boolean? = null,
    val fecha: String? = null,
    val planes: List<PlanDiarioDto>? = null,
    val faltantes: List<PersonaSupervisionDto>? = null,
    val indicadores: IndicadoresPlanDto? = null,
    val propios: List<PlanDiarioDto>? = null,
)

data class EquipoSupervisionDto(val equipo: List<PersonaSupervisionDto>? = null)

data class ActividadDelCierreDto(val id: Long? = null, val titulo: String? = null, val estatus: String? = null, val bucket: String? = null)

data class PersonaCierreDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val programadas: Int? = null,
    val terminadas: Int? = null,
    @Json(name = "en_revision") val enRevision: Int? = null,
    @Json(name = "no_cumplidas") val noCumplidas: Int? = null,
    @Json(name = "sin_empezar") val sinEmpezar: Int? = null,
    @Json(name = "en_curso") val enCurso: Int? = null,
    val checo: Boolean? = null,
    val retardo: Boolean? = null,
    val minutosTarde: Int? = null,
    val falta: Boolean? = null,
    val actividades: List<ActividadDelCierreDto>? = null,
)

data class PlanVsRealDto(val planificados: Int? = null, val cumplidos: Int? = null, val sinProgramar: Int? = null)

data class ResumenCierreDto(val personas: List<PersonaCierreDto>? = null, val totales: Map<String, Int>? = null)

data class CierreEntregadoDto(
    val id: Long? = null,
    val comentario: String? = null,
    val supervisor: PersonaSupervisionDto? = null,
    val resumenJson: ResumenCierreDto? = null,
)

data class CierreSupervisionDto(
    /** `supervisor` entrega el suyo; `direccion` ve los recibidos. */
    val rol: String? = null,
    val fecha: String? = null,
    val personas: List<PersonaCierreDto>? = null,
    val totales: Map<String, Int>? = null,
    val planVsReal: PlanVsRealDto? = null,
    val cierre: CierreEntregadoDto? = null,
    val puedeEntregar: Boolean? = null,
    val cierres: List<CierreEntregadoDto>? = null,
)

data class EnviarPlanRequest(val fecha: String, val renglones: List<PlanRenglonDto>)

data class ProgramarRenglonRequest(val renglonId: String)

data class RenglonProgramadoDto(val actividadId: Long? = null)

data class ResultadoProgramarDto(val renglonId: String? = null, val actividadId: Long? = null, val error: String? = null)

data class ProgramarTodoDto(val resultados: List<ResultadoProgramarDto>? = null)

data class DevolverPlanRequest(val nota: String?)

data class EntregarCierreRequest(val fecha: String, val comentario: String?)
