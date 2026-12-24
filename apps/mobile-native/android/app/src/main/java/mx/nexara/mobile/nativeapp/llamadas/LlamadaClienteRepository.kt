package mx.nexara.mobile.nativeapp.llamadas

import android.content.Context
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CarrilRequest
import mx.nexara.mobile.nativeapp.data.api.EntradaPortalDto
import mx.nexara.mobile.nativeapp.data.api.EstadoInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.EstadoLlamadasPortalDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaClienteApi
import mx.nexara.mobile.nativeapp.data.api.LlamadaClienteDto
import mx.nexara.mobile.nativeapp.data.api.SalirDeSalaRequest
import mx.nexara.mobile.nativeapp.data.api.TurnoTextoRequest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody

/** Llamadas del cliente en su portal. Sin cola sin conexión: una llamada no se guarda para después. */
class LlamadaClienteRepository(context: Context) {
    private val auth = AuthRepository(context.applicationContext)
    private val api = ApiClient.authed(tokenProvider = { auth.token() }, withOffline = false).create(LlamadaClienteApi::class.java)

    suspend fun estadoPortal(): EstadoLlamadasPortalDto = io { api.estadoPortal() }
    suspend fun iniciar(): LlamadaClienteDto = io { api.iniciar() }
    suspend fun estado(id: Long): LlamadaClienteDto = io { api.estado(id) }
    suspend fun decir(id: Long, texto: String): LlamadaClienteDto = io { api.turnoTexto(id, TurnoTextoRequest(texto)) }

    /** El audio se borra del teléfono al mandarlo, salga bien o no. */
    suspend fun decir(id: Long, audio: File): LlamadaClienteDto = io {
        try {
            api.turnoAudio(id, MultipartBody.Part.createFormData("audio", "turno.m4a", audio.asRequestBody("audio/mp4".toMediaType())))
        } finally {
            audio.delete()
        }
    }

    suspend fun carril(id: Long, carril: String): LlamadaClienteDto = io { api.carril(id, CarrilRequest(carril)) }
    suspend fun colgar(id: Long) = io { api.colgar(id) }
    suspend fun entrarInvitacion(codigo: String): EntradaPortalDto = io { api.entrarInvitacion(codigo) }
    suspend fun estadoSala(codigo: String, participanteId: Long, clave: String): EstadoInvitadoDto = io { api.estadoSala(codigo, participanteId, clave) }
    suspend fun salirDeSala(codigo: String, participanteId: Long, clave: String) = io { api.salirDeSala(codigo, SalirDeSalaRequest(participanteId, clave)) }

    private suspend fun <T> io(bloque: suspend () -> T): T = withContext(Dispatchers.IO) { bloque() }
}
