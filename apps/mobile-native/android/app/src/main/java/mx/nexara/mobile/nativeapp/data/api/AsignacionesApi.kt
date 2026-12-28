package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET
import retrofit2.http.Path
import retrofit2.http.Query

/** Qué puede asignar quien mira, sin que se lo pidan: lo decide la API (`apps/api/src/asignaciones`). */
data class PuedeAsignarDto(
    val vehiculo: Boolean? = null,
    val viatico: Boolean? = null,
    val herramienta: Boolean? = null,
    val material: Boolean? = null,
)

data class PersonaParaAsignarDto(
    val id: Long = 0L,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
)

/** Una actividad abierta de la persona. [de] es el proyecto o el cliente. */
data class ActividadAsignableDto(
    val id: Long = 0L,
    val folio: String? = null,
    val titulo: String? = null,
    val fecha: String? = null,
    val de: String? = null,
    val proyectoId: Long? = null,
    /** Quién la hace y si ya terminó: solo al buscar para ligar un gasto. */
    val responsable: String? = null,
    val terminada: Boolean? = null,
)

data class OpcionesAsignarDto(
    val puede: PuedeAsignarDto? = null,
    val personas: List<PersonaParaAsignarDto>? = null,
    /** A quién se le pide la actividad que falta. */
    val solicitarA: PersonaParaAsignarDto? = null,
)

/** Lo que ya tiene asignado una actividad. Los textos llegan listos de la API; [tipo] es `viatico`, `herramienta` o `material`. */
data class RecursoAsignadoDto(
    val tipo: String? = null,
    val id: Long = 0L,
    val titulo: String? = null,
    val detalle: String? = null,
    val estado: String? = null,
    val tono: String? = null,
)

interface AsignacionesApi {
    @GET("asignaciones/opciones")
    suspend fun opciones(): OpcionesAsignarDto

    /** Entre todas o solo entre las mías: lo decide la API según quién pregunta. */
    @GET("asignaciones/actividades")
    suspend fun buscar(@Query("buscar") texto: String?, @Query("terminadas") terminadas: String?): List<ActividadAsignableDto>

    @GET("asignaciones/actividades/{id}/recursos")
    suspend fun recursosDe(@Path("id") actividadId: Long): List<RecursoAsignadoDto>

    @GET("asignaciones/personas/{id}/actividades")
    suspend fun actividadesDe(@Path("id") usuarioId: Long): List<ActividadAsignableDto>
}
