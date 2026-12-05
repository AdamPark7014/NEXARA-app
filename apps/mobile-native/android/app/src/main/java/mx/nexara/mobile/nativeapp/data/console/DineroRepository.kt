package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DineroApi
import mx.nexara.mobile.nativeapp.data.api.DineroDto

/**
 * «Dinero» (FIN-11): caja, por cobrar y por pagar para el Inicio de quien tiene permiso de contabilidad.
 *
 * Solo lectura y **sin cola sin conexión**: una cifra de dinero de hace tres horas, presentada como la de ahora,
 * es peor que no tener cifra. Sin red o sin permiso, falla y el Inicio no pinta la fila (el resto sigue).
 */
class DineroRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: DineroApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(DineroApi::class.java)

    /** ¿Esta sesión puede pedirlo? Es una pista para no llamar en vano; quien manda es el 403 del servidor. */
    fun puedeVer(): Boolean = DineroInicioRules.puedeVer(authRepo.loadSession())

    suspend fun resumen(): DineroDto = withContext(Dispatchers.IO) { api.resumen() }
}
