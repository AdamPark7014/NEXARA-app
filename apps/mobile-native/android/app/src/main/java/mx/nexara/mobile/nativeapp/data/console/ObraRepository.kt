package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.LigarObraRequest
import mx.nexara.mobile.nativeapp.data.api.ObraApi
import mx.nexara.mobile.nativeapp.data.api.ObraLigadaDto
import mx.nexara.mobile.nativeapp.data.api.TiemposDeObraDto

/** Tiempos de obra: leer guarda lo último para verlo sin señal; ligar no se encola. */
class ObraRepository(context: Context) {
    private val authRepo = AuthRepository(context)

    private fun api(sinSenal: Boolean): ObraApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = sinSenal,
    ).create(ObraApi::class.java)

    private val lectura = api(sinSenal = true)
    private val escritura = api(sinSenal = false)

    suspend fun obra(): TiemposDeObraDto = withContext(Dispatchers.IO) { lectura.obra() }

    suspend fun ligar(actividadIds: List<Long>, projectId: Long): ObraLigadaDto =
        withContext(Dispatchers.IO) { escritura.ligar(LigarObraRequest(actividadIds, projectId)) }
}
