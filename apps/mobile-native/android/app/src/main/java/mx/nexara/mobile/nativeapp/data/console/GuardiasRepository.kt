package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.GuardiaDto
import mx.nexara.mobile.nativeapp.data.api.GuardiasApi
import mx.nexara.mobile.nativeapp.data.api.GuardiasRangoDto
import mx.nexara.mobile.nativeapp.data.api.ProgramarGuardiaRequest

/**
 * Guardias: leer va con la caché sin señal (se ve lo último guardado); programar y quitar **no se encolan**:
 * una guardia que llega tarde ya no avisa a tiempo, mejor que el jefe vea el error y lo vuelva a intentar.
 */
class GuardiasRepository(context: Context) {
    private val authRepo = AuthRepository(context)

    private fun api(sinSenal: Boolean): GuardiasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = sinSenal,
    ).create(GuardiasApi::class.java)

    private val lectura = api(sinSenal = true)
    private val escritura = api(sinSenal = false)

    suspend fun listar(desde: String, hasta: String): GuardiasRangoDto =
        withContext(Dispatchers.IO) { lectura.listar(desde, hasta) }

    suspend fun programar(userId: Long, fecha: String, nota: String): GuardiaDto = withContext(Dispatchers.IO) {
        escritura.programar(ProgramarGuardiaRequest(userId, fecha, nota.trim().ifEmpty { null }))
    }

    suspend fun quitar(id: Long) = withContext(Dispatchers.IO) {
        escritura.quitar(id)
        Unit
    }
}
