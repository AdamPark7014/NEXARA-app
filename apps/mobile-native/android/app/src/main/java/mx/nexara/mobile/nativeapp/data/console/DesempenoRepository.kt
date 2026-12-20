package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AtencionPersonaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoApi
import mx.nexara.mobile.nativeapp.data.api.DesempenoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoRankingDto
import mx.nexara.mobile.nativeapp.data.api.MiLugarDto

/** Desempeño por rango (12.3): ranking, detalle de una persona y atención a solicitudes. */
class DesempenoRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: DesempenoApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(DesempenoApi::class.java)

    suspend fun ranking(desde: String, hasta: String, grupo: String?): DesempenoRankingDto =
        withContext(Dispatchers.IO) { api.ranking(desde, hasta, grupo) }

    suspend fun detalle(id: Long, desde: String, hasta: String): DesempenoDetalleDto =
        withContext(Dispatchers.IO) { api.detalle(id, desde, hasta) }

    /** Vacía si falla: la tarjeta no sale, como en la web. */
    suspend fun atencion(): List<AtencionPersonaDto> =
        withContext(Dispatchers.IO) { runCatching { api.atencion(30) }.getOrDefault(emptyList()) }

    /**
     * «Tu lugar» de Inicio (`periodo` = semana | mes). `null` si falla (sin señal, sesión vencida, API vieja): la tarjeta no sale en vez de
     * romper Inicio. La cancelación del que llama se respeta.
     */
    suspend fun miLugar(periodo: String): MiLugarDto? =
        withContext(Dispatchers.IO) {
            try {
                api.miLugar(periodo)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (_: Exception) {
                null
            }
        }
}
