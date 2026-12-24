package mx.nexara.mobile.nativeapp.llamadas

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AdmitirRequest
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.ColegaDto
import mx.nexara.mobile.nativeapp.data.api.EnviarResumenRequest
import mx.nexara.mobile.nativeapp.data.api.InvitarClienteRequest
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaHistorialDto
import mx.nexara.mobile.nativeapp.data.api.LlamadasApi
import mx.nexara.mobile.nativeapp.data.api.LlamarRequest
import mx.nexara.mobile.nativeapp.data.api.PasarRequest
import mx.nexara.mobile.nativeapp.data.api.PaseDto
import mx.nexara.mobile.nativeapp.data.api.ResumenClienteDto
import mx.nexara.mobile.nativeapp.data.api.ResumenEnviadoDto
import mx.nexara.mobile.nativeapp.data.api.SumarRequest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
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

    /** Como [activo], pero `null` si no se pudo saber: sin señal no se dice que están apagadas. */
    suspend fun encendidas(): Boolean? = withContext(Dispatchers.IO) { runCatching { api.estado().activo == true }.getOrNull() }

    /** ¿Las llamadas llevan minuta? (Parámetros › Llamadas). Si no se sabe, no se graba. */
    suspend fun minuta(): Boolean = withContext(Dispatchers.IO) { runCatching { api.estado().minuta == true }.getOrDefault(false) }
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
    suspend fun invitarClienteAReunion(meetingId: Long, clienteId: Long): ClienteInvitadoDto =
        withContext(Dispatchers.IO) { api.invitarClienteAReunion(meetingId, InvitarClienteRequest(clienteId)) }
    /** Las llamadas propias (dirección, todas), de 30 en 30; [antesDe] el id de la última que ya se tiene. */
    suspend fun historial(antesDe: Long? = null): List<LlamadaHistorialDto> = withContext(Dispatchers.IO) { api.historial(antesDe) }
    /** «Timbrarle otra vez» a quien le falta entrar a la videollamada de la reunión. */
    suspend fun timbrar(meetingId: Long, userId: Long) = withContext(Dispatchers.IO) { api.timbrar(meetingId, SumarRequest(userId)) }
    suspend fun admitir(id: Long, participanteId: Long, pasa: Boolean): LlamadaDto =
        withContext(Dispatchers.IO) { api.admitir(id, participanteId, AdmitirRequest(pasa)) }

    suspend fun subirParte(id: Long, parte: ParteLlamada) = withContext(Dispatchers.IO) {
        api.subirParte(
            id,
            listOf(
                MultipartBody.Part.createFormData("parte", parte.numero.toString()),
                MultipartBody.Part.createFormData("inicioMs", parte.inicioMs.toString()),
                MultipartBody.Part.createFormData("duracionMs", parte.duracionMs.toString()),
                MultipartBody.Part.createFormData("audio", "parte-${parte.numero}.aac", parte.audio.toRequestBody("audio/aac".toMediaType())),
            ),
        )
        Unit
    }

    suspend fun notas(id: Long): List<String> = withContext(Dispatchers.IO) { LlamadaMinuta.notasEnVivo(api.notas(id).notas) }

    /** `null` si no toca: la reunión no es una llamada de cliente, o quien mira no la atendió. */
    suspend fun resumenDeReunion(meetingId: Long): ResumenClienteDto? =
        withContext(Dispatchers.IO) { runCatching { api.resumenDeReunion(meetingId) }.getOrNull() }
    suspend fun enviarResumen(llamadaId: Long, texto: String, confirmarGuardia: Boolean): ResumenEnviadoDto =
        withContext(Dispatchers.IO) { api.enviarResumen(llamadaId, EnviarResumenRequest(texto, confirmarGuardia)) }

    suspend fun colegas(): List<ColegaDto> = withContext(Dispatchers.IO) {
        try {
            api.colegas()
        } catch (e: HttpException) {
            if (e.code() == 404) api.colegasChat() else throw e
        }
    }
}
