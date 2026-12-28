package mx.nexara.mobile.nativeapp.ui.chat

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.ChatMencionableDto

/** Lo que el redactor necesita para ofrecer la @: a quién y con qué menciones ya puestas. */
internal class ChatArrobaEnBarra(
    val personas: List<ChatMencionableDto>,
    val conNexi: Boolean,
    /** Las del borrador: al elegir a alguien se agrega aquí y viaja con su código al enviar. */
    val menciones: MutableList<ChatMencionesBorrador.Mencion>,
    /** Botón @ dentro del campo; en un directo sobra (escribir @ sigue sirviendo). */
    val conBoton: Boolean = true,
)

/**
 * La @ como en WhatsApp (Adam, 27-12-2026): en cuanto se escribe, salen las personas de la conversación, y en un grupo Nexi
 * hasta arriba. Actividades, cotizaciones y lo demás no van aquí: van en «Adjuntar o ligar». Sin Android: `ChatArrobaTest`.
 */
internal object ChatArroba {
    /** Lo que se está escribiendo tras la @: dónde empieza y qué lleva. */
    data class Consulta(val inicio: Int, val fin: Int, val texto: String)

    /** Una fila de la lista. `id` 0 es Nexi, igual que en la API. */
    data class Sugerencia(val id: Long, val nombre: String, val detalle: String?, val avatarUrl: String? = null) {
        val esNexi: Boolean get() = id == 0L
        val mencion: ChatMencionesBorrador.Mencion get() = nombre.replace(Regex("""[\[\]()\n]"""), "").trim().let {
            ChatMencionesBorrador.Mencion("@$it", "[@$it](user:$id)")
        }
    }

    val NEXI = Sugerencia(0L, ChatAsistente.NOMBRE, "Asistente con IA")
    private const val MAX = 40

    /** `null` si el cursor no está escribiendo una @. La @ de un correo («ana@…») y la de alguien ya elegido no cuentan. */
    fun consulta(texto: String, cursor: Int, menciones: List<ChatMencionesBorrador.Mencion> = emptyList()): Consulta? {
        val fin = cursor.coerceIn(0, texto.length)
        val inicio = texto.lastIndexOf('@', (fin - 1).coerceAtLeast(0))
        if (fin == 0 || inicio < 0 || inicio >= fin) return null
        if (inicio > 0 && !texto[inicio - 1].isWhitespace() && texto[inicio - 1] !in "([¿¡\"") return null
        val q = texto.substring(inicio + 1, fin)
        if (q.length > MAX || '\n' in q || q.startsWith(" ")) return null
        if (menciones.any { it.visible.startsWith("@") && texto.startsWith(it.visible, inicio) && fin >= inicio + it.visible.length }) return null
        return Consulta(inicio, fin, q)
    }

    private fun llano(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase().trim()

    /** Quién coincide: el principio de cualquiera de sus nombres. Con la @ sola, todos. Primero los que ya están en el grupo. */
    fun sugerencias(consulta: String, personas: List<ChatMencionableDto>, conNexi: Boolean): List<Sugerencia> {
        val q = llano(consulta)
        val coincide = { nombre: String -> llano(nombre).let { n -> q.isEmpty() || n.startsWith(q) || n.contains(" $q") } }
        return buildList {
            if (conNexi && (coincide(NEXI.nombre) || "ia".startsWith(q) || "asistente".startsWith(q))) add(NEXI)
            personas.filter { coincide(it.nombre) }.sortedByDescending { it.enGrupo }.forEach {
                add(Sugerencia(it.id, it.nombre, if (it.enGrupo) it.puesto else "No está en el grupo", it.avatarUrl))
            }
        }
    }

    /** El botón @: pone la @ donde está el cursor, separada de lo que hubiera antes. */
    fun empezar(texto: String, cursor: Int): Pair<String, Int> {
        val i = cursor.coerceIn(0, texto.length)
        val nuevo = if (i > 0 && !texto[i - 1].isWhitespace()) " @" else "@"
        return (texto.substring(0, i) + nuevo + texto.substring(i)) to (i + nuevo.length)
    }

    /** El id de «user:7»; `null` para Nexi (`user:0`) y para cualquier otra liga. */
    fun idDePersona(href: String): Long? = href.trim().takeIf { it.startsWith("user:") }?.removePrefix("user:")?.toLongOrNull()?.takeIf { it > 0L }

    /** Cambia lo que se iba escribiendo por «@Nombre » y dice dónde queda el cursor. */
    fun poner(texto: String, c: Consulta, s: Sugerencia): Pair<String, Int> {
        val resto = texto.substring(c.fin)
        val puesto = s.mencion.visible + if (resto.startsWith(" ")) "" else " "
        return (texto.substring(0, c.inicio) + puesto + resto) to (c.inicio + s.mencion.visible.length + 1)
    }
}
