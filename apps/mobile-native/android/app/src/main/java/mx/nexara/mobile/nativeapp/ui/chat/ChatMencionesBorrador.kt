package mx.nexara.mobile.nativeapp.ui.chat

/**
 * Menciones en la barra de escritura como WhatsApp (Adam, 12-12-2026): al ligar a alguien o algo, el borrador
 * enseña solo «@Nombre» o la etiqueta, nunca el código `[@Nombre](user:3)`. El código se guarda aparte y se pone
 * en su lugar al enviar, que es lo que la API entiende (avisa a la persona y pinta la liga). Web: `lib/chat-mentions.ts`.
 */
internal object ChatMencionesBorrador {

    /** Una mención pendiente del borrador: lo que se ve y el código que se manda. */
    data class Mencion(val visible: String, val token: String)

    private val TOKEN = Regex("""^\[([^\]\n]+)\]\(([^)\s]+)\)$""")

    /** Lo que se enseña de un token: `[@Ana](user:3)` → «@Ana»; `[AN-0015 · Cámaras](/erp/…)` → «AN-0015 · Cámaras». */
    fun visible(token: String): String = TOKEN.matchEntire(token.trim())?.groupValues?.get(1) ?: token

    /** Agrega la mención al final del borrador con un espacio antes si hace falta y uno después. */
    fun agregar(borrador: String, token: String): Pair<String, Mencion> {
        val v = visible(token)
        val separador = if (borrador.isNotEmpty() && !borrador.last().isWhitespace()) " " else ""
        return "$borrador$separador$v " to Mencion(v, token)
    }

    /**
     * Cambia cada mención visible por su código, de izquierda a derecha (se pueden haber puesto en cualquier orden) y sin traslapes. Si la persona borró o cambió el texto
     * de una mención, esa ya no se encuentra y se manda tal cual quedó escrita (texto normal, sin aviso).
     */
    fun aMarkdown(texto: String, menciones: List<Mencion>): String {
        if (menciones.isEmpty()) return texto
        val salida = StringBuilder()
        var desde = 0
        val faltan = menciones.filter { it.visible.isNotEmpty() }.toMutableList()
        while (faltan.isNotEmpty()) {
            // La que aparece antes en el texto; en empate, la más larga («@Ana López» antes que «@Ana»).
            val m = faltan.filter { texto.indexOf(it.visible, desde) >= 0 }
                .minWithOrNull(compareBy({ texto.indexOf(it.visible, desde) }, { -it.visible.length })) ?: break
            faltan.remove(m)
            val i = texto.indexOf(m.visible, desde)
            salida.append(texto, desde, i).append(m.token)
            desde = i + m.visible.length
        }
        salida.append(texto, desde, texto.length)
        return salida.toString()
    }
}
