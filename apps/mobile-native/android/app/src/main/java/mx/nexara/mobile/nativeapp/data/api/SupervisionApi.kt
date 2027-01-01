package mx.nexara.mobile.nativeapp.data.api

import com.squareup.moshi.Json
import okhttp3.ResponseBody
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
    /** Sin [fecha], el siguiente día de trabajo: el servidor sabe de festivos. */
    @GET("supervision/planes")
    suspend fun planes(@Query("fecha") fecha: String?): PlanesSupervisionDto

    /** La gente, los proyectos y los clientes de Servicios que se pueden poner, y lo que cada quien ya tiene ese día. */
    @GET("supervision/equipo")
    suspend fun equipo(@Query("fecha") fecha: String): EquipoSupervisionDto

    /** Parte un texto pegado o dictado en renglones. Propone; no guarda nada. */
    @POST("supervision/separar")
    suspend fun separar(@Body body: SepararTextoRequest): TextoSeparadoDto

    @POST("supervision/recordar")
    suspend fun recordar(@Body body: RecordarPlanRequest): RecordatorioDto

    @POST("supervision/plan")
    suspend fun enviarPlan(@Body body: EnviarPlanRequest): PlanDiarioDto

    @POST("supervision/plan/{id}/programar-renglon")
    suspend fun programarRenglon(@Path("id") id: Long, @Body body: ProgramarRenglonRequest): RenglonProgramadoDto

    @POST("supervision/plan/{id}/programar-todo")
    suspend fun programarTodo(@Path("id") id: Long): ProgramarTodoDto

    @POST("supervision/plan/{id}/devolver")
    suspend fun devolver(@Path("id") id: Long, @Body body: DevolverPlanRequest): PlanDiarioDto

    /** Un plan devuelto por error vuelve a quedar como llegó. */
    @POST("supervision/plan/{id}/retomar")
    suspend fun retomar(@Path("id") id: Long): ResponseBody

    /** Agrega el renglón al plan ya mandado, o lo corrige si su id ya está. */
    @POST("supervision/plan/{id}/renglon")
    suspend fun guardarRenglon(@Path("id") id: Long, @Body body: GuardarRenglonRequest): ResponseBody

    @POST("supervision/plan/{id}/renglon/{renglon}/quitar")
    suspend fun quitarRenglon(@Path("id") id: Long, @Path("renglon") renglon: String): ResponseBody

    /** Si la persona se mueve de proyecto ese día. Solo lo dicen los responsables de los dos. */
    @POST("supervision/plan/{id}/renglon/{renglon}/mover")
    suspend fun mover(@Path("id") id: Long, @Path("renglon") renglon: String, @Body body: MoverRequest): ResponseBody

    /** 403 para quien no tiene gente a cargo. */
    @GET("supervision/cierre")
    suspend fun cierre(@Query("fecha") fecha: String): CierreSupervisionDto

    @POST("supervision/cierre")
    suspend fun entregarCierre(@Body body: EntregarCierreRequest): CierreEntregadoDto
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
    /** `HH:MM`. Los planes de antes pueden traer texto («en la mañana»). */
    val horarioEstimado: String? = null,
    val horarioFin: String? = null,
    /** `alta` · `media` · `baja`. */
    val prioridad: String? = null,
    /** La actividad que salió de este renglón; null = falta programarlo. */
    val actividadCreadaId: Long? = null,
    /** Solo en el teléfono: ya se dijo que no es de ningún proyecto ni cliente. */
    val interna: Boolean? = null,
    // Lo que agrega el servidor al enseñarlo.
    val personaAvatar: String? = null,
    /** Se programó y luego se canceló su actividad. */
    val seCancelo: Boolean? = null,
    /** Tiene permiso, vacaciones o falta justificada ese día. */
    val ausente: Boolean? = null,
    val choque: ChoqueDePlanDto? = null,
)

/** La persona ya está ese día en otro proyecto: solo la mueven los responsables de los dos. */
data class ChoqueDePlanDto(
    val proyecto: String? = null,
    val titulo: String? = null,
    val deciden: List<PersonaSupervisionDto>? = null,
    val resuelto: Boolean? = null,
    val negado: Boolean? = null,
    val decidio: String? = null,
    val puedoDecidir: Boolean? = null,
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
    val autorId: Long? = null,
    val autor: PersonaSupervisionDto? = null,
    val supervisor: PersonaSupervisionDto? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val acceso: AccesoAlPlanDto? = null,
)

/** Lo que quien mira puede hacer: los botones salen de aquí, nunca del nombre del rol. */
data class AccesoAlPlanDto(
    val programar: Boolean? = null,
    val devolver: Boolean? = null,
    val retomar: Boolean? = null,
    val editar: Boolean? = null,
)

data class CoordinadorDto(
    val id: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
    /** El estado de su plan, o `FALTA`. */
    val estado: String? = null,
    val planId: Long? = null,
    val renglones: Int? = null,
    val programados: Int? = null,
    val llegoAt: String? = null,
    val programadoAt: String? = null,
    val recordadoAt: String? = null,
)

data class PorDecidirDto(val planId: Long? = null, val autor: String? = null, val renglon: PlanRenglonDto? = null)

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
    /** `false`: lo puede mandar, pero nadie se lo espera (reporta a dirección). API vieja = null. */
    val seEspera: Boolean? = null,
    val fecha: String? = null,
    /** «17:00»: cuándo se le avisa a quien no ha mandado su plan. */
    val horaPlan: String? = null,
    val planes: List<PlanDiarioDto>? = null,
    val coordinadores: List<CoordinadorDto>? = null,
    val porDecidir: List<PorDecidirDto>? = null,
    val indicadores: IndicadoresPlanDto? = null,
    val propios: List<PlanDiarioDto>? = null,
)

data class ProyectoDePlanDto(val id: Long? = null, val nombre: String? = null, val cliente: String? = null)

/** Lo que alguien ya tiene programado ese día. */
data class YaTieneDto(val personaId: Long? = null, val id: Long? = null, val titulo: String? = null, val inicio: String? = null)

data class EquipoSupervisionDto(
    val equipo: List<PersonaSupervisionDto>? = null,
    /** De otras áreas, a quienes también se les puede asignar. */
    val otros: List<PersonaSupervisionDto>? = null,
    val proyectos: List<ProyectoDePlanDto>? = null,
    val clientes: List<PersonaSupervisionDto>? = null,
    val yaTienen: List<YaTieneDto>? = null,
)

data class ActividadDelCierreDto(
    val id: Long? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val bucket: String? = null,
    /** Salió ese mismo día, sin venir de un plan. */
    val fuera: Boolean? = null,
)

data class PersonaCierreDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val avatarUrl: String? = null,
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
    val justificado: Boolean? = null,
    val actividades: List<ActividadDelCierreDto>? = null,
)

data class PlanVsRealDto(val planificados: Int? = null, val cumplidos: Int? = null, val sinProgramar: Int? = null)

data class ResumenCierreDto(val personas: List<PersonaCierreDto>? = null, val totales: Map<String, Int>? = null)

data class CierreEntregadoDto(
    val id: Long? = null,
    val comentario: String? = null,
    val createdAt: String? = null,
    val supervisor: PersonaSupervisionDto? = null,
    val resumenJson: ResumenCierreDto? = null,
)

/** Un cierre que no se ha entregado, como va en este momento. */
data class CierrePendienteDto(
    val supervisor: PersonaSupervisionDto? = null,
    val personas: List<PersonaCierreDto>? = null,
    val totales: Map<String, Int>? = null,
)

data class CierreSupervisionDto(
    /** `supervisor` entrega el suyo; `direccion` ve los recibidos. */
    val rol: String? = null,
    val fecha: String? = null,
    val horaCierre: String? = null,
    val personas: List<PersonaCierreDto>? = null,
    val totales: Map<String, Int>? = null,
    val planVsReal: PlanVsRealDto? = null,
    val cierre: CierreEntregadoDto? = null,
    /** Un encargado ve cómo cerró su gente; el cierre lo entrega el supervisor general. */
    val soloLectura: Boolean? = null,
    val puedeEntregar: Boolean? = null,
    val puedeCorregir: Boolean? = null,
    val cierres: List<CierreEntregadoDto>? = null,
    val pendientes: List<CierrePendienteDto>? = null,
)

/** [autorId]: lo anota quien lo recibe, a nombre de su coordinador. */
data class EnviarPlanRequest(val fecha: String, val renglones: List<PlanRenglonDto>, val autorId: Long? = null)

data class SepararTextoRequest(val texto: String, val autorId: Long?)

data class TextoSeparadoDto(val conIa: Boolean? = null, val renglones: List<PlanRenglonDto>? = null)

data class RecordarPlanRequest(val autorId: Long, val fecha: String)

data class RecordatorioDto(val recordadoAt: String? = null, val yaEstaba: Boolean? = null)

data class GuardarRenglonRequest(val renglon: PlanRenglonDto)

data class MoverRequest(val mover: Boolean)

data class ProgramarRenglonRequest(val renglonId: String)

data class RenglonProgramadoDto(val actividadId: Long? = null)

data class ResultadoProgramarDto(val renglonId: String? = null, val actividadId: Long? = null, val error: String? = null)

data class ProgramarTodoDto(val resultados: List<ResultadoProgramarDto>? = null)

data class DevolverPlanRequest(val nota: String?)

data class EntregarCierreRequest(val fecha: String, val comentario: String?)
