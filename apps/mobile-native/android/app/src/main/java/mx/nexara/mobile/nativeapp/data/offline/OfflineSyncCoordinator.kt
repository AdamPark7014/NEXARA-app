package mx.nexara.mobile.nativeapp.data.offline

import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.apiBaseUrl
import mx.nexara.mobile.nativeapp.data.session.SessionRefresher
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

data class OfflineSyncStatus(
    val isSyncing: Boolean = false,
    val lastSyncAt: Long? = null,
    val lastReplayed: Int = 0,
    val lastPending: Int = 0,
)

object OfflineSyncCoordinator {
    /** Lo que el servidor niega de fijo: insistir no sirve. No se borra, se queda con su motivo (ver [ReglasDeCola]). */
    private val PERMANENT_CLIENT = setOf(400, 403, 404, 409, 410, 422)

    private val _syncStatus = MutableStateFlow(OfflineSyncStatus())
    val syncStatus: StateFlow<OfflineSyncStatus> = _syncStatus.asStateFlow()

    private val mutex = Mutex()
    /** El cliente con el que sale lo encolado. Solo las pruebas lo reemplazan (por uno sin red). */
    @Volatile
    internal var client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()

    /**
     * La petición con la que sale lo encolado, igual para el reenvío automático ([replay]) y para
     * «Enviar ahora» ([replaySingle]): una sola forma de armarla, así que las dos mandan lo mismo.
     *
     * Lleva la `Idempotency-Key` que se guardó con la mutación, **la misma** en cada intento: es lo
     * que permite al servidor contestar la nota ya guardada en vez de guardar otra si un intento
     * anterior sí llegó y solo se perdió la respuesta.
     *
     * Misma identidad que Retrofit: sin ella una checada reenviada llegaba como «Escritorio · PC»
     * y el servidor la rechazaba por venir de la web.
     */
    internal fun peticionDeReenvio(item: QueuedMutation, bearerToken: String, body: RequestBody?): Request {
        val reqBuilder = ApiClient.aplicarIdentidad(Request.Builder())
            .url(item.url)
            .method(item.method, body)
            .header("Authorization", "Bearer $bearerToken")
            .header("Content-Type", item.contentType)
        val idem = item.idempotencyKey
        if (!idem.isNullOrBlank()) {
            reqBuilder.header("Idempotency-Key", idem)
        }
        return reqBuilder.build()
    }

    /**
     * Manda lo que espera, de lo más viejo a lo más nuevo. Lo que el servidor negó no se reintenta solo.
     *
     * @param forzar la persona tocó «Reintentar»: sale ya, sin esperar el compás entre intentos.
     */
    suspend fun replay(queue: OfflineMutationQueue, bearerToken: String?, forzar: Boolean = false) = mutex.withLock {
        if (bearerToken.isNullOrBlank()) return@withLock
        if (!NetworkMonitor.isOnline.value) return@withLock

        val pending = queue.load().filter { it.rechazo == null }
        if (pending.isEmpty()) {
            _syncStatus.value = OfflineSyncStatus(
                isSyncing = false,
                lastSyncAt = System.currentTimeMillis(),
                lastReplayed = 0,
                lastPending = 0,
            )
            return@withLock
        }

        _syncStatus.value = _syncStatus.value.copy(isSyncing = true)
        var enviadas = 0
        val sesion = Sesion(bearerToken)
        // Los asuntos con un envío que todavía no sale: lo que sigue de ese mismo asunto espera su turno.
        val detenidos = mutableSetOf<String>()
        try {
            withContext(Dispatchers.IO) {
                for (item in pending) {
                    // De otro servidor (otra compilación) o de lo que ya no se encola: nunca saldrán.
                    if (!item.url.startsWith(apiBaseUrl()) || !OfflineHttpInterceptor.isQueueable(item.url, item.method)) {
                        quitar(queue, item)
                        Log.w("OfflineSync", "Dropping ${item.id}: not for this API")
                        continue
                    }
                    val asunto = ReglasDeCola.asunto(item.url)
                    if (asunto in detenidos) continue
                    if (!forzar && !ReglasDeCola.leToca(item, System.currentTimeMillis())) {
                        detenidos += asunto
                        continue
                    }
                    when (enviar(queue, item, sesion)) {
                        Veredicto.ENVIADA -> enviadas++
                        Veredicto.RECHAZADA -> Unit
                        Veredicto.REINTENTAR -> detenidos += asunto
                        Veredicto.DETENER -> break
                    }
                    // Pequeña pausa entre mutaciones para no saturar.
                    delay(80)
                }
            }
        } finally {
            _syncStatus.value = OfflineSyncStatus(
                isSyncing = false,
                lastSyncAt = System.currentTimeMillis(),
                lastReplayed = enviadas,
                lastPending = queue.load().size,
            )
        }
        Log.i("OfflineSync", "Replayed $enviadas/${pending.size} mutations")
    }

    /** Reintenta una sola mutación por id (swipe o acción en cola), también una que el servidor había negado. */
    suspend fun replaySingle(
        queue: OfflineMutationQueue,
        bearerToken: String?,
        itemId: String,
    ): Boolean = mutex.withLock {
        if (bearerToken.isNullOrBlank()) return@withLock false
        if (!NetworkMonitor.isOnline.value) return@withLock false

        val item = queue.load().find { it.id == itemId } ?: return@withLock false

        _syncStatus.value = _syncStatus.value.copy(isSyncing = true)
        var salio = false
        try {
            salio = withContext(Dispatchers.IO) { enviar(queue, item, Sesion(bearerToken)) == Veredicto.ENVIADA }
        } finally {
            _syncStatus.value = OfflineSyncStatus(
                isSyncing = false,
                lastSyncAt = System.currentTimeMillis(),
                lastReplayed = if (salio) 1 else 0,
                lastPending = queue.load().size,
            )
        }
        salio
    }

    /** El token con el que se reenvía; cambia si a media cola hubo que renovar la sesión. */
    private class Sesion(var token: String)

    /** Manda una y deja la cola como corresponde. Es lo mismo para el reenvío automático y para «Reintentar». */
    private fun enviar(queue: OfflineMutationQueue, item: QueuedMutation, sesion: Sesion): Veredicto = try {
        var renovacion = Renovacion.NO_HIZO_FALTA
        var (estado, cuerpo) = llamar(item, sesion.token)
        // El token venció mientras esperaba en la cola: se renueva y se manda otra vez.
        if (estado == 401) {
            when (val r = SessionRefresher.refreshBlocking(sesion.token)) {
                is SessionRefresher.Result.Refreshed -> {
                    sesion.token = r.token
                    renovacion = Renovacion.RENOVADA
                    val otra = llamar(item, r.token)
                    estado = otra.first
                    cuerpo = otra.second
                }
                SessionRefresher.Result.Revoked -> renovacion = Renovacion.REVOCADA
                else -> renovacion = Renovacion.FALLIDA
            }
        }
        val veredicto = ReglasDeCola.veredicto(estado, renovacion, PERMANENT_CLIENT)
        when (veredicto) {
            Veredicto.ENVIADA -> quitar(queue, item)
            Veredicto.RECHAZADA ->
                if (ReglasDeCola.avisaPorSuCuenta(item.url)) {
                    quitar(queue, item)
                } else {
                    queue.upsert(
                        item.copy(
                            attempts = item.attempts + 1,
                            lastAttemptAt = System.currentTimeMillis(),
                            lastError = "HTTP $estado",
                            rechazo = ReglasDeCola.motivo(estado, cuerpo),
                        ),
                    )
                }
            Veredicto.REINTENTAR -> aplazar(queue, item, "HTTP $estado")
            Veredicto.DETENER -> Unit
        }
        veredicto
    } catch (e: FotoPerdida) {
        queue.upsert(item.copy(rechazo = "La foto ya no está en el teléfono. Tómala otra vez y descarta este cambio."))
        Veredicto.RECHAZADA
    } catch (e: Exception) {
        Log.w("OfflineSync", "replay failed ${item.id}: ${e.message}")
        aplazar(queue, item, e.message?.take(120))
        Veredicto.REINTENTAR
    }

    private fun aplazar(queue: OfflineMutationQueue, item: QueuedMutation, error: String?) = queue.upsert(
        item.copy(attempts = item.attempts + 1, lastAttemptAt = System.currentTimeMillis(), lastError = error, rechazo = null),
    )

    private fun quitar(queue: OfflineMutationQueue, item: QueuedMutation) {
        queue.removeIds(setOf(item.id))
        NexaraOffline.mediaStore().purgeRefsInBody(item.body)
    }

    private class FotoPerdida : IOException()

    private fun llamar(item: QueuedMutation, token: String): Pair<Int, String?> {
        val binMatch = Regex("^nexara-media-bin://([0-9a-fA-F\\-]{36})$").matchEntire(item.body?.trim().orEmpty())
        val body = if (binMatch != null) {
            val bytes = NexaraOffline.mediaStore().loadBytes(binMatch.groupValues[1]) ?: throw FotoPerdida()
            bytes.toRequestBody(item.contentType.toMediaType())
        } else {
            val texto = NexaraOffline.mediaStore().expandMediaRefs(item.body)
            // OkHttp no deja mandar POST, PUT ni PATCH sin cuerpo: tronaba aquí y el cambio no salía nunca.
            texto?.toRequestBody(item.contentType.toMediaType())
                ?: if (item.method == "DELETE") null else ByteArray(0).toRequestBody(item.contentType.toMediaType())
        }
        return client.newCall(peticionDeReenvio(item, token, body)).execute().use { res ->
            res.code to if (res.isSuccessful) null else runCatching { res.peekBody(8_192).string() }.getOrNull()
        }
    }
}
