package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CategoriaMotivoDto
import mx.nexara.mobile.nativeapp.data.api.DecidirMotivoRequest
import mx.nexara.mobile.nativeapp.data.api.MotivoAvisoDto
import mx.nexara.mobile.nativeapp.data.api.MotivosAvisoApi
import mx.nexara.mobile.nativeapp.data.api.NuevoMotivoRequest

/**
 * Motivos de los avisos insistentes. Sin cola sin conexión a propósito: un motivo se manda en el momento (el jefe lo
 * revisa en el día); sin red, la app lo dice y la persona reintenta.
 */
class MotivosAvisoRepository(context: Context) {

    private val authRepo = AuthRepository(context)
    private val api: MotivosAvisoApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(MotivosAvisoApi::class.java)

    suspend fun catalogo(): Map<String, List<CategoriaMotivoDto>> = withContext(Dispatchers.IO) { api.catalogo() }
    suspend fun mios(): List<MotivoAvisoDto> = withContext(Dispatchers.IO) { api.mios() }
    suspend fun registrar(aviso: String, categoria: String, detalle: String): MotivoAvisoDto =
        withContext(Dispatchers.IO) { api.registrar(NuevoMotivoRequest(aviso, categoria, detalle)) }
    suspend fun porDecidir(): List<MotivoAvisoDto> = withContext(Dispatchers.IO) { api.porDecidir() }
    suspend fun decidir(id: Long, decision: String, nota: String? = null): MotivoAvisoDto =
        withContext(Dispatchers.IO) { api.decidir(id, DecidirMotivoRequest(decision, nota)) }
}
