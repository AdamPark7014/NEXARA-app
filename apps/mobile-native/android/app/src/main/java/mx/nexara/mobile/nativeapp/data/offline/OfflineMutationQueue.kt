package mx.nexara.mobile.nativeapp.data.offline

import android.content.Context
import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.SessionUser
import java.io.File

/**
 * Cola de mutaciones offline — equivalente a apps/web/lib/offline-queue.ts.
 * Persiste en disco y reintenta al recuperar conexión.
 */
@JsonClass(generateAdapter = true)
data class QueuedMutation(
    val id: String,
    val method: String,
    val url: String,
    val body: String? = null,
    val contentType: String = "application/json",
    val createdAt: Long = System.currentTimeMillis(),
    val attempts: Int = 0,
    val lastAttemptAt: Long? = null,
    val lastError: String? = null,
    val idempotencyKey: String? = null,
    /**
     * Quién la escribió ([DuenoDeCola.clave]); `null` = no se supo (o es de una versión anterior
     * de la app, que no lo anotaba).
     */
    val ownerKey: String? = null,
    /** El servidor lo negó y por qué. Ya no se reintenta solo: espera a que la persona lo revise; `null` = por enviar. */
    val rechazo: String? = null,
)

/**
 * Quién es el dueño de lo que espera en la cola. El archivo de la cola es **uno por teléfono**, y
 * un teléfono puede pasar de una persona a otra: lo que una escribió sin señal no se enseña ni se
 * reenvía con la sesión de la siguiente. Lo guardado espera a que su dueña vuelva a entrar.
 */
object DuenoDeCola {
    /** La clave de quien tiene la sesión abierta; `null` si no hay sesión o no se pudo leer. */
    fun clave(sesion: SessionUser?): String? {
        if (sesion == null || sesion.id <= 0L) return null
        // Un usuario de portal y uno del personal pueden compartir número de id: no son la misma persona.
        val tipo = if (sesion.isClient || sesion.isBranchUser) "p" else "u"
        return "$tipo${sesion.id}"
    }

    /**
     * ¿Esta mutación se puede ver y reenviar con la sesión [clave]? Sí si es de esa persona, y
     * también si no se sabe de quién es (la de una versión anterior) o no se sabe quién mira: en
     * esos casos la cola se porta como siempre.
     */
    fun esDe(m: QueuedMutation, clave: String?): Boolean =
        m.ownerKey == null || clave == null || m.ownerKey == clave
}

/**
 * @param sesion la clave de quien tiene la sesión abierta (ver [DuenoDeCola.clave]), leída cada
 *   vez. Sin ella (`null` o sin proveedor) la cola no distingue personas, como antes.
 */
class OfflineMutationQueue(
    context: Context,
    private val sesion: () -> String? = { null },
) {
    private val file = File(context.filesDir, "nexara_offline_queue.json")
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
    private val listType = Types.newParameterizedType(List::class.java, QueuedMutation::class.java)
    private val adapter = moshi.adapter<List<QueuedMutation>>(listType)
    private val listeners = mutableListOf<() -> Unit>()

    @Synchronized
    fun enqueue(item: QueuedMutation) {
        val next = todas().toMutableList()
        // El mismo envío tocado otra vez sin señal ya está esperando: no se guarda dos veces.
        if (item.idempotencyKey != null && next.any { it.idempotencyKey == item.idempotencyKey && it.rechazo == null }) return
        next.add(if (item.ownerKey == null) item.copy(ownerKey = claveActual()) else item)
        save(next)
        notifyChanged()
    }

    /** Lo que espera de la persona que tiene la sesión abierta (y lo que no tiene dueño conocido). */
    @Synchronized
    fun load(): List<QueuedMutation> {
        val clave = claveActual()
        return todas().filter { DuenoDeCola.esDe(it, clave) }
    }

    @Synchronized
    fun removeIds(ids: Set<String>) {
        if (ids.isEmpty()) return
        save(todas().filterNot { it.id in ids })
        notifyChanged()
    }

    @Synchronized
    fun upsert(item: QueuedMutation) {
        val next = todas().toMutableList()
        val idx = next.indexOfFirst { it.id == item.id }
        if (idx >= 0) next[idx] = item else next.add(item)
        save(next)
        notifyChanged()
    }

    /** Vacía lo de quien tiene la sesión abierta; lo de otra persona se queda. */
    @Synchronized
    fun clear() {
        val clave = claveActual()
        val resto = todas().filterNot { DuenoDeCola.esDe(it, clave) }
        if (resto.isEmpty()) {
            if (file.exists()) file.delete()
        } else {
            save(resto)
        }
        notifyChanged()
    }

    fun addListener(listener: () -> Unit) {
        synchronized(listeners) { listeners.add(listener) }
    }

    fun removeListener(listener: () -> Unit) {
        synchronized(listeners) { listeners.remove(listener) }
    }

    private fun claveActual(): String? = runCatching { sesion() }.getOrNull()

    /** Todo lo del archivo, de cualquier persona: lo único que se guarda de vuelta, para no perder lo ajeno. */
    private fun todas(): List<QueuedMutation> {
        if (!file.exists()) return emptyList()
        return runCatching { adapter.fromJson(file.readText()) }.getOrNull() ?: emptyList()
    }

    private fun notifyChanged() {
        val copy = synchronized(listeners) { listeners.toList() }
        copy.forEach { runCatching { it() } }
    }

    private fun save(items: List<QueuedMutation>) {
        // Primero a un lado y luego se cambia el nombre: si la app se cierra a media escritura, la cola anterior sigue entera.
        val nuevo = File(file.parentFile, file.name + ".nuevo")
        nuevo.writeText(adapter.toJson(items))
        if (!nuevo.renameTo(file)) {
            file.writeText(nuevo.readText())
            nuevo.delete()
        }
    }
}
