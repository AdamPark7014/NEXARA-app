package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DefinirHerramientasRequest
import mx.nexara.mobile.nativeapp.data.api.HerramientasChecklistDto
import mx.nexara.mobile.nativeapp.data.api.HerramientasDeActividadApi
import mx.nexara.mobile.nativeapp.data.api.PalomearHerramientaRequest
import mx.nexara.mobile.nativeapp.ui.console.activities.HerramientasEditorRules
import retrofit2.HttpException

/** Sin la capa offline: guardar reemplaza la lista entera y, encolado, borraría lo que otro agregó mientras tanto. */
class HerramientasDeActividadRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: HerramientasDeActividadApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(HerramientasDeActividadApi::class.java)

    suspend fun lista(activityId: Long): HerramientasChecklistDto = withContext(Dispatchers.IO) { api.lista(activityId) }

    suspend fun palomear(activityId: Long, requirementId: Long, ok: Boolean): HerramientasChecklistDto =
        withContext(Dispatchers.IO) { api.palomear(activityId, requirementId, PalomearHerramientaRequest(ok = ok)) }

    /** Devuelve la lista guardada y si alguna pieza quedó anotada solo por su nombre (ver [HerramientasEditorRules.intentos]). */
    suspend fun definir(
        activityId: Long,
        renglones: List<HerramientasEditorRules.Renglon>,
        kitPersonal: Boolean,
    ): Pair<HerramientasChecklistDto, Boolean> = withContext(Dispatchers.IO) {
        val intentos = HerramientasEditorRules.intentos(renglones)
        intentos.dropLast(1).forEach { intento ->
            try {
                return@withContext api.definir(activityId, DefinirHerramientasRequest(intento, kitPersonal)) to false
            } catch (e: HttpException) {
                if (e.code() != 400) throw e
            }
        }
        api.definir(activityId, DefinirHerramientasRequest(intentos.last(), kitPersonal)) to (intentos.size > 1)
    }
}
