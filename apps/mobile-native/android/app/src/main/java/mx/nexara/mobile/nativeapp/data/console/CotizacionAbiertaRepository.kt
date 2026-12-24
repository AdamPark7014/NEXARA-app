package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CotizacionAbiertaApi
import mx.nexara.mobile.nativeapp.data.api.CotizacionDeActividadDto
import mx.nexara.mobile.nativeapp.data.api.GuardarPartidasRequest

/** Va **sin** la capa offline: guardar reemplaza todas las partidas, y encolado pisaría lo que otro ya guardó. */
class CotizacionAbiertaRepository(context: Context) {
    private val authRepo = AuthRepository(context.applicationContext)
    private val api: CotizacionAbiertaApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(CotizacionAbiertaApi::class.java)
    private val lector = Moshi.Builder().addLast(KotlinJsonAdapterFactory()).build().adapter(CotizacionDeActividadDto::class.java)

    /** `null` si la actividad no tiene cotización abierta o a quien pregunta no le toca saberlo. */
    suspend fun leer(activityId: Long): CotizacionDeActividadDto? = withContext(Dispatchers.IO) {
        val texto = api.leer(activityId).use { it.string() }.trim()
        if (texto.isEmpty() || texto == "null") null else lector.fromJson(texto)
    }

    suspend fun guardar(activityId: Long, cuerpo: GuardarPartidasRequest) = withContext(Dispatchers.IO) { api.guardar(activityId, cuerpo) }

    suspend fun cerrar(activityId: Long) = withContext(Dispatchers.IO) { api.cerrar(activityId) }
}
