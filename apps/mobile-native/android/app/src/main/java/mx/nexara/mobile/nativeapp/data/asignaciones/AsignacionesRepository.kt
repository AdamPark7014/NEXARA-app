package mx.nexara.mobile.nativeapp.data.asignaciones

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AsignacionesApi
import mx.nexara.mobile.nativeapp.data.api.OpcionesAsignarDto

/** A quién y a qué actividad se asigna un vehículo, un viático, una herramienta o material. */
class AsignacionesRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: AsignacionesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(AsignacionesApi::class.java)

    suspend fun opciones(): OpcionesAsignarDto = withContext(Dispatchers.IO) { api.opciones() }

    suspend fun actividadesDe(usuarioId: Long): List<ActividadAsignableDto> = withContext(Dispatchers.IO) { api.actividadesDe(usuarioId) }
}
