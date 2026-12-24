package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

/** La lista de herramientas de una actividad vista por quien la gestiona, no por quien la lleva (`me/activities/…`). */
interface HerramientasDeActividadApi {
    @GET("activities/{id}/herramientas")
    suspend fun lista(@Path("id") activityId: Long): HerramientasChecklistDto

    /** Reemplaza la lista completa: lo que no se manda se borra, y lo que conserva su `id` conserva lo palomeado. */
    @PUT("activities/{id}/herramientas")
    suspend fun definir(@Path("id") activityId: Long, @Body body: DefinirHerramientasRequest): HerramientasChecklistDto

    @POST("activities/{id}/herramientas/{requirementId}/check")
    suspend fun palomear(
        @Path("id") activityId: Long,
        @Path("requirementId") requirementId: Long,
        @Body body: PalomearHerramientaRequest,
    ): HerramientasChecklistDto
}

data class DefinirHerramientasRequest(val requisitos: List<HerramientaPedidaDto>, val usePersonalKit: Boolean)

/** [toolSource]: `INVENTORY` (tiene que estar libre) | `KIT` (del responsable). Lo nulo no viaja y el servidor lo borra. */
data class HerramientaPedidaDto(
    val id: Long? = null,
    val descripcion: String,
    val cantidad: Double,
    val productId: Long? = null,
    val toolId: Long? = null,
    val toolSource: String? = null,
)
