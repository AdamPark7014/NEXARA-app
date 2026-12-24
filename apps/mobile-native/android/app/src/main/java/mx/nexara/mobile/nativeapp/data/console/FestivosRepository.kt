package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.FestivosApi
import mx.nexara.mobile.nativeapp.data.api.FestivosRangoDto
import mx.nexara.mobile.nativeapp.data.api.GuardarFestivoRequest

/**
 * Calendario de festivos: leer va con lo último guardado sin señal; guardar y quitar **no se encolan**: cambian la
 * nómina y los avisos de todo el equipo, mejor que dirección vea el error y lo repita.
 */
class FestivosRepository(context: Context) {
    private val authRepo = AuthRepository(context)

    private fun api(sinSenal: Boolean): FestivosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = sinSenal,
    ).create(FestivosApi::class.java)

    private val lectura = api(sinSenal = true)
    private val escritura = api(sinSenal = false)

    suspend fun listar(): FestivosRangoDto = withContext(Dispatchers.IO) { lectura.listar() }

    suspend fun guardar(fecha: String, body: GuardarFestivoRequest) = withContext(Dispatchers.IO) {
        escritura.guardar(fecha, body)
        Unit
    }

    suspend fun quitar(fecha: String) = withContext(Dispatchers.IO) {
        escritura.quitar(fecha)
        Unit
    }
}
