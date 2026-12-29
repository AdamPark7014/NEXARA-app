package mx.nexara.mobile.nativeapp.data.chat

import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.File

/** Lo que hace falta para mandar una grabación después de cerrar la app. [archivo] es solo el nombre: la carpeta la pone quien lee. */
@JsonClass(generateAdapter = true)
data class GrabacionGuardada(
    val archivo: String,
    val duracionMs: Long? = null,
    val esVideo: Boolean = false,
    val canalId: Long = 0L,
    val padreId: Long? = null,
    val carrilId: Long? = null,
    /** Ya subida: se manda otra vez con la misma dirección y el servidor reconoce que es el mismo mensaje. */
    val url: String? = null,
    val nombre: String? = null,
)

/**
 * Notas de voz y mensajes de video que todavía no salen. Viven fuera de la caché (el teléfono la vacía cuando falta espacio),
 * en una carpeta por persona: si otra entra en el mismo teléfono, ni los ve ni los manda.
 */
class ChatGrabacionesGuardadas(raiz: File, usuarioId: Long) {
    val carpeta = File(raiz, "chat-grabaciones/$usuarioId")
    private val lista = File(carpeta, "pendientes.json")
    private val adapter = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        .adapter<List<GrabacionGuardada>>(Types.newParameterizedType(List::class.java, GrabacionGuardada::class.java))

    /** Las que siguen teniendo su archivo. */
    fun leer(): List<GrabacionGuardada> = synchronized(CANDADO) {
        runCatching { adapter.fromJson(lista.readText()) }.getOrNull().orEmpty().filter { File(carpeta, it.archivo).isFile }
    }

    /** Pasa la grabación de la caché a su carpeta. Si no se puede, se queda donde está y se manda igual. */
    fun mudar(cache: File): File = runCatching {
        carpeta.mkdirs()
        val destino = File(carpeta, cache.name)
        if (!cache.renameTo(destino)) {
            cache.copyTo(destino, overwrite = true)
            cache.delete()
        }
        destino
    }.getOrDefault(cache)

    /** Pone o actualiza. */
    fun poner(g: GrabacionGuardada) = escribir { l -> l.filter { it.archivo != g.archivo } + g }

    fun quitar(archivo: String) = escribir { l -> l.filter { it.archivo != archivo } }

    private fun escribir(cambio: (List<GrabacionGuardada>) -> List<GrabacionGuardada>) {
        synchronized(CANDADO) {
            runCatching {
                carpeta.mkdirs()
                // Primero a un archivo aparte: si la app se cierra a media escritura, la lista anterior sigue entera.
                val nuevo = File(carpeta, "pendientes.tmp")
                nuevo.writeText(adapter.toJson(cambio(leer())))
                if (!nuevo.renameTo(lista)) nuevo.copyTo(lista, overwrite = true)
            }
        }
    }

    private companion object {
        val CANDADO = Any()
    }
}
