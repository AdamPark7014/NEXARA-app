package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ExpedienteApi
import mx.nexara.mobile.nativeapp.data.api.ExpedienteEntradaDto
import mx.nexara.mobile.nativeapp.data.api.ExpedienteHistorialDto
import mx.nexara.mobile.nativeapp.data.api.NotaExpedienteRequest

/**
 * Historial de un registro (`expediente/:tipo/:id`).
 *
 * Va **sin** la capa offline, a propósito:
 * - una nota encolada contestaría `{"queued":true}` (202) en vez de la entrada creada, y la
 *   pantalla daría por hecho algo que todavía no está en el servidor;
 * - la caché de lecturas serviría un historial viejo sin avisar. Sin señal se dice «sin
 *   conexión» y se conserva en pantalla lo que ya se había leído.
 */
class ExpedienteRepository(context: Context) {
    private val authRepo = AuthRepository(context.applicationContext)

    private val api: ExpedienteApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(ExpedienteApi::class.java)

    suspend fun historial(tipo: String, registroId: Long, limite: Int = LIMITE): ExpedienteHistorialDto =
        withContext(Dispatchers.IO) { api.historial(tipo, registroId, limite) }

    suspend fun agregarNota(tipo: String, registroId: Long, nota: String): ExpedienteEntradaDto =
        withContext(Dispatchers.IO) { api.agregarNota(tipo, registroId, NotaExpedienteRequest(nota)) }

    companion object {
        /** Cuántas entradas se piden: las 100 más recientes. */
        const val LIMITE = 100
    }
}
