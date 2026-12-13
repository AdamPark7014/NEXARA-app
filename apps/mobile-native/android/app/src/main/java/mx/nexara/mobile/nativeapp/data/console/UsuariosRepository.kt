package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.UsuarioCuentaDto
import mx.nexara.mobile.nativeapp.data.api.UsuariosApi

/** Cuentas de la empresa, solo lectura. Quién las ve lo decide la API (su 403 se enseña tal cual). */
class UsuariosRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: UsuariosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(UsuariosApi::class.java)

    suspend fun usuarios(): List<UsuarioCuentaDto> = withContext(Dispatchers.IO) { api.usuarios() }
}
