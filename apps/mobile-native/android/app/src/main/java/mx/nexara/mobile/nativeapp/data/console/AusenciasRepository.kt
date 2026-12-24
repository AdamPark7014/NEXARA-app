package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AsignarAusenciasRequest
import mx.nexara.mobile.nativeapp.data.api.AusenciasApi
import mx.nexara.mobile.nativeapp.data.api.DecidirAusenciaRequest
import mx.nexara.mobile.nativeapp.data.api.DiasDePersonaRequest
import mx.nexara.mobile.nativeapp.data.api.SolicitarAusenciaRequest

/**
 * Vacaciones y permisos. Leer usa la caché sin señal; pedir, dar o decidir **no se encola**: una solicitud que sale horas
 * después, o dos veces, es peor que saber en el momento que no se pudo.
 */
class AusenciasRepository(context: Context) {
    private val authRepo = AuthRepository(context)

    private fun api(sinSenal: Boolean): AusenciasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = sinSenal,
    ).create(AusenciasApi::class.java)

    private val lectura = api(sinSenal = true)
    private val escritura = api(sinSenal = false)

    suspend fun mias() = withContext(Dispatchers.IO) { lectura.mias() }

    suspend fun calendario(desde: String, hasta: String) = withContext(Dispatchers.IO) { lectura.calendario(desde, hasta) }

    suspend fun solicitar(body: SolicitarAusenciaRequest) = withContext(Dispatchers.IO) { escritura.solicitar(body) }

    suspend fun asignar(body: AsignarAusenciasRequest) = withContext(Dispatchers.IO) { escritura.asignar(body) }

    suspend fun quitar(userId: Long, fechas: List<String>) =
        withContext(Dispatchers.IO) { escritura.quitar(DiasDePersonaRequest(userId, fechas)) }

    suspend fun decidir(id: Long, aprobar: Boolean, motivo: String?) =
        withContext(Dispatchers.IO) { escritura.decidir(id, DecidirAusenciaRequest(aprobar, motivo)) }

    suspend fun cancelar(id: Long) = withContext(Dispatchers.IO) { escritura.cancelar(id) }
}
