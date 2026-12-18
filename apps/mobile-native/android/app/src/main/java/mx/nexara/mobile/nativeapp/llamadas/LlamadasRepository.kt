package mx.nexara.mobile.nativeapp.llamadas

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.InvitarClienteRequest
import mx.nexara.mobile.nativeapp.data.api.ColegaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadasApi
import mx.nexara.mobile.nativeapp.data.api.LlamarRequest
import mx.nexara.mobile.nativeapp.data.api.PasarRequest
import mx.nexara.mobile.nativeapp.data.api.PaseDto
import mx.nexara.mobile.nativeapp.data.api.SumarRequest
import retrofit2.HttpException

/**
 * Llamadas sin cola offline: contestar o colgar sin red no se encola (una llamada vieja contestada al volver la
 * señal sería un error). Si falla, la pantalla lo dice.
 */
class LlamadasRepository(context: Context) {
    private val authRepo = AuthRepository(context.applicationContext)
    private val api: LlamadasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(LlamadasApi::class.java)

    fun yoId(): Long = authRepo.loadSession()?.id ?: 0L

    suspend fun activo(): Boolean = withContext(Dispatchers.IO) { runCatching { api.estado().activo == true }.getOrDefault(false) }
    suspend fun activas(): List<LlamadaDto> = withContext(Dispatchers.IO) { api.activas() }
    suspend fun llamar(userIds: List<Long>, video: Boolean): LlamadaDto = withContext(Dispatchers.IO) { api.llamar(LlamarRequest(userIds, video)) }
    suspend fun contestar(id: Long): LlamadaDto = withContext(Dispatchers.IO) { api.contestar(id) }
    suspend fun rechazar(id: Long): LlamadaDto = withContext(Dispatchers.IO) { api.rechazar(id) }
    suspend fun colgar(id: Long): LlamadaDto = withContext(Dispatchers.IO) { api.colgar(id) }
    suspend fun sumar(id: Long, userId: Long): LlamadaDto = withContext(Dispatchers.IO) { api.sumar(id, SumarRequest(userId)) }
    suspend fun pasar(id: Long, userId: Long, directo: Boolean, nota: String?): LlamadaDto =
        withContext(Dispatchers.IO) { api.pasar(id, PasarRequest(userId, if (directo) "directo" else "presentar", nota?.takeIf { it.isNotBlank() })) }
    suspend fun pase(id: Long): PaseDto = withContext(Dispatchers.IO) { api.pase(id) }
    suspend fun entrarReunion(meetingId: Long): LlamadaDto = withContext(Dispatchers.IO) { api.entrarReunion(meetingId) }
    /** Con un API anterior que no lo tiene, ninguno: no se ofrece la sección «Clientes». */
    suspend fun clientesInvitables(): List<ClienteInvitableDto> =
        withContext(Dispatchers.IO) { runCatching { api.clientesInvitables() }.getOrDefault(emptyList()) }
    suspend fun invitarCliente(id: Long, clienteId: Long): ClienteInvitadoDto =
        withContext(Dispatchers.IO) { api.invitarCliente(id, InvitarClienteRequest(clienteId)) }
    suspend fun colegas(): List<ColegaDto> = withContext(Dispatchers.IO) {
        try {
            api.colegas()
        } catch (e: HttpException) {
            if (e.code() == 404) api.colegasChat() else throw e
        }
    }
}
