package mx.nexara.mobile.nativeapp.data.asignaciones

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AsignacionesApi
import mx.nexara.mobile.nativeapp.data.api.OpcionesAsignarDto
import mx.nexara.mobile.nativeapp.data.api.RecursoAsignadoDto
import mx.nexara.mobile.nativeapp.data.api.PedirActividadRequest
import mx.nexara.mobile.nativeapp.data.api.SolicitudesCompanerosApi

/** A quién y a qué actividad se asigna un vehículo, un viático, una herramienta o material. */
class AsignacionesRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: AsignacionesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(AsignacionesApi::class.java)
    private val solicitudes: SolicitudesCompanerosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(SolicitudesCompanerosApi::class.java)

    /** Para ligar un viático o un vehículo; [terminadas] suma lo que se cerró hace poco. */
    suspend fun buscarActividades(texto: String, terminadas: Boolean): List<ActividadAsignableDto> =
        withContext(Dispatchers.IO) { api.buscar(texto.trim().ifEmpty { null }, "1".takeIf { terminadas }) }

    /** La actividad que falta se le pide a quien la crea; llega como cualquier solicitud del equipo. */
    suspend fun solicitarActividad(aQuien: Long, trabajo: String, nota: String) {
        withContext(Dispatchers.IO) {
            solicitudes.pedir(
                PedirActividadRequest(
                    toUserId = aQuien,
                    title = "Crear actividad: ${trabajo.trim()}".take(200),
                    description = nota.trim().ifEmpty { "La necesito para ligar un viático o un vehículo." },
                ),
            )
        }
    }

    suspend fun opciones(): OpcionesAsignarDto = withContext(Dispatchers.IO) { api.opciones() }

    suspend fun recursosDe(actividadId: Long): List<RecursoAsignadoDto> = withContext(Dispatchers.IO) { api.recursosDe(actividadId) }

    suspend fun actividadesDe(usuarioId: Long): List<ActividadAsignableDto> = withContext(Dispatchers.IO) { api.actividadesDe(usuarioId) }
}
