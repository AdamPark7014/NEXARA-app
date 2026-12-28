package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET
import retrofit2.http.Path

/** Alguien en una fila de la ficha (su jefe, su gente). */
data class PersonaCortaDto(
    val id: Long = 0L,
    val nombre: String = "",
    val avatarUrl: String? = null,
)

/** Qué más puede abrir quien mira. Lo decide la API; la app solo pinta lo que viene en `true`. */
data class PersonaPuedeDto(
    val actividades: Boolean = false,
    val asistencia: Boolean = false,
    val desempeno: Boolean = false,
    val expediente: Boolean = false,
)

/** `GET me/persona/:id`: lo que cualquier compañero puede ver de otro. */
data class FichaPersonaDto(
    val id: Long = 0L,
    val nombre: String = "",
    val email: String = "",
    val puesto: String? = null,
    val area: String? = null,
    val avatarUrl: String? = null,
    val activa: Boolean = true,
    val soyYo: Boolean = false,
    val jefe: PersonaCortaDto? = null,
    val equipo: List<PersonaCortaDto> = emptyList(),
    val puede: PersonaPuedeDto = PersonaPuedeDto(),
)

interface PersonaApi {
    @GET("me/persona/{id}")
    suspend fun ficha(@Path("id") id: Long): FichaPersonaDto
}
