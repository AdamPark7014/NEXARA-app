package mx.nexara.mobile.nativeapp.data.profile

import android.content.Context
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.SessionStore
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AvisosParcheBody
import mx.nexara.mobile.nativeapp.data.api.AvisosPerfilDto
import mx.nexara.mobile.nativeapp.data.api.CambiarContrasenaBody
import mx.nexara.mobile.nativeapp.data.api.CambioContrasenaDto
import mx.nexara.mobile.nativeapp.data.api.CierreDispositivoDto
import mx.nexara.mobile.nativeapp.data.api.DispositivoDto
import mx.nexara.mobile.nativeapp.data.api.MiPerfilApi
import mx.nexara.mobile.nativeapp.data.api.MiResumenMesDto
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Los endpoints de «me» del Perfil premium: números del mes, avisos, dispositivos, foto y contraseña.
 *
 * Va con `withOffline = false` a propósito: una contraseña, una foto o el cierre de una sesión ajena NUNCA se encolan
 * (ni se contestan con un 202 de mentira), y las lecturas no se guardan en el caché sin conexión. Sin señal, la
 * pantalla lo dice y deja reintentar; lo escrito no se pierde porque queda en la pantalla.
 */
class MiPerfilRepository(private val context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: MiPerfilApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(MiPerfilApi::class.java)

    suspend fun resumenMes(mes: String?): MiResumenMesDto = api.resumenMes(mes)

    suspend fun avisos(): AvisosPerfilDto = api.avisos()

    /** PATCH parcial e idempotente: el API devuelve el estado completo ya guardado. */
    suspend fun cambiarAvisos(parche: AvisosParcheBody): AvisosPerfilDto = api.cambiarAvisos(parche)

    suspend fun dispositivos(): List<DispositivoDto> = api.dispositivos().dispositivos.orEmpty()

    suspend fun cerrarDispositivo(id: Long): CierreDispositivoDto = api.cerrarDispositivo(id)

    /**
     * Sube la foto (JPEG ya preparado por `PerfilFoto`) y deja la nueva URL en la sesión: el encabezado y el chat la
     * recogen solos porque guardar la sesión sube `SessionRevision`.
     */
    suspend fun cambiarFoto(jpeg: ByteArray): String? {
        val parte = MultipartBody.Part.createFormData("foto", "perfil.jpg", jpeg.toRequestBody("image/jpeg".toMediaType()))
        val url = api.cambiarFoto(parte).avatarUrl
        if (!url.isNullOrBlank()) {
            val store = SessionStore(context)
            store.load()?.let { store.save(it.copy(avatarUrl = url)) }
        }
        return url
    }

    /** Un 400 (contraseña actual mal escrita) NO vence la sesión: solo un 401 lo hace, y este endpoint no lo manda por eso. */
    suspend fun cambiarContrasena(actual: String, nueva: String): CambioContrasenaDto =
        api.cambiarContrasena(CambiarContrasenaBody(actual, nueva))
}
