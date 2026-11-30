package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ControlApi
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto

/**
 * Centro de control (solo lectura en el teléfono).
 *
 * Mover una función de Piloto, activar una regla o el botón rojo se hace en la web, a propósito: son cambios que
 * rigen para todas las empresas y llevan un aviso largo de qué cambia; en la calle basta con ver el estado y entrar
 * al registro roto. No hay cola sin conexión: no hay nada que escribir.
 */
class ControlRepository(context: Context) {

    private val authRepo = AuthRepository(context)
    private val api: ControlApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ControlApi::class.java)

    suspend fun resumen(): ResumenControlDto = withContext(Dispatchers.IO) { api.resumen() }
}
