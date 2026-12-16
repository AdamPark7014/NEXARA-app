package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CajaCodigoBody
import mx.nexara.mobile.nativeapp.data.api.CajaCodigoDto
import mx.nexara.mobile.nativeapp.data.api.CajaContrasenaBody
import mx.nexara.mobile.nativeapp.data.api.CajaFichaBody
import mx.nexara.mobile.nativeapp.data.api.CajaFichaDto
import mx.nexara.mobile.nativeapp.data.api.CajaSecretoVistoDto
import mx.nexara.mobile.nativeapp.data.api.CajaVistaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioNotaBody
import mx.nexara.mobile.nativeapp.data.api.ServicioSalidaBody
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioUbicacionBody
import mx.nexara.mobile.nativeapp.data.api.ServiciosApi
import mx.nexara.mobile.nativeapp.data.api.ServiciosPanelDto
import mx.nexara.mobile.nativeapp.data.api.parteJpeg
import mx.nexara.mobile.nativeapp.data.api.textoMultipart
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.util.DeviceLocation

/** Tickets de servicio del técnico. Las reglas (quién, cuándo, qué falta) las pone la API; aquí solo se llama. */
class ServiciosRepository(private val context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ServiciosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ServiciosApi::class.java)

    fun miId(): Long? = authRepo.loadSession()?.id

    suspend fun panel(): ServiciosPanelDto = withContext(Dispatchers.IO) { api.panel() }

    suspend fun abiertos(): List<ServicioTicketFilaDto> = withContext(Dispatchers.IO) { api.tickets("abiertos") }

    suspend fun ticket(id: Long): ServicioTicketDto = withContext(Dispatchers.IO) { api.ticket(id) }

    /** La ubicación se manda si se tiene; sin GPS la API acepta la entrada igual (la guarda vacía). */
    private suspend fun ubicacion() = runCatching { DeviceLocation.current(context, highAccuracy = true) }.getOrNull()

    suspend fun entrada(id: Long) {
        val u = ubicacion()
        withContext(Dispatchers.IO) { api.entrada(id, ServicioUbicacionBody(u?.lat, u?.lng)) }
    }

    suspend fun salida(id: Long, nota: String?, resuelto: Boolean) {
        val u = ubicacion()
        withContext(Dispatchers.IO) {
            api.salida(id, ServicioSalidaBody(u?.lat, u?.lng, nota?.trim()?.ifEmpty { null }, resuelto))
        }
    }

    suspend fun resolver(id: Long, nota: String) {
        withContext(Dispatchers.IO) { api.resolver(id, ServicioNotaBody(nota.trim())) }
    }

    suspend fun foto(id: Long, momento: String, foto: GeoPhoto) {
        withContext(Dispatchers.IO) {
            api.evidencia(id, textoMultipart(momento), foto.parteJpeg("foto", "servicio-${momento.lowercase()}.jpg"))
        }
    }

    // ── Caja fuerte del cliente ────────────────────────────────────────────────
    suspend fun caja(clienteId: Long): CajaVistaDto = withContext(Dispatchers.IO) { api.caja(clienteId) }

    suspend fun cajaCodigo(contrasena: String): CajaCodigoDto =
        withContext(Dispatchers.IO) { api.cajaCodigo(CajaContrasenaBody(contrasena)) }

    suspend fun cajaAbrir(codigo: String): CajaFichaDto =
        withContext(Dispatchers.IO) { api.cajaAbrir(CajaCodigoBody(codigo.trim())) }

    suspend fun cajaVer(id: Long, ficha: String): CajaSecretoVistoDto =
        withContext(Dispatchers.IO) { api.cajaVer(id, CajaFichaBody(ficha)) }
}
