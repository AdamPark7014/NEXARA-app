package mx.nexara.mobile.nativeapp.data.offline

import android.content.Context
import mx.nexara.mobile.nativeapp.data.session.SessionRefresher

object NexaraOffline {
    private var queue: OfflineMutationQueue? = null
    private var cache: OfflineApiCache? = null
    private var media: OfflineMediaStore? = null

    fun install(context: Context) {
        val app = context.applicationContext
        NetworkMonitor.install(app)
        // La cola es una por teléfono: cada mutación anota quién la escribió y solo esa persona la ve y la reenvía.
        queue = OfflineMutationQueue(app, sesion = { DuenoDeCola.clave(SessionRefresher.storedSession()) })
        cache = OfflineApiCache(app)
        media = OfflineMediaStore(app)
    }

    fun mutationQueue(): OfflineMutationQueue =
        queue ?: error("NexaraOffline.install() not called")

    /** Nula si aún no se instala (pruebas y capturas). */
    fun colaSiHay(): OfflineMutationQueue? = queue

    fun apiCache(): OfflineApiCache =
        cache ?: error("NexaraOffline.install() not called")

    fun mediaStore(): OfflineMediaStore =
        media ?: error("NexaraOffline.install() not called")

    fun httpInterceptor(): OfflineHttpInterceptor? {
        val q = queue ?: return null
        val c = cache ?: return null
        val m = media ?: return null
        return OfflineHttpInterceptor(q, c, m)
    }
}
