package mx.nexara.mobile.nativeapp.ui.chat

/**
 * El cuerpo de un mensaje que solo trae un adjunto. La API guarda «Archivo: <nombre>» como cuerpo cuando alguien manda un archivo, una foto o una
 * nota de voz sin escribir nada (contrato de la API v2: «las apps ya lo traducen a Nota de voz»). Ese texto es el nombre técnico del archivo, no algo que
 * alguien escribió: la burbuja ya dibuja el adjunto (reproductor, imagen o fila del archivo) y no lo repite arriba.
 */
object CuerpoAdjunto {
    private const val PREFIJO = "Archivo:"

    /** ¿El [cuerpo] es solo el nombre del adjunto («Archivo: nota-de-voz-…-23s.m4a»)? Un texto escrito por la persona nunca cuenta. */
    fun esSoloNombreDeArchivo(cuerpo: String?, nombreAdjunto: String?): Boolean {
        val c = cuerpo?.trim().orEmpty()
        if (!c.startsWith(PREFIJO, ignoreCase = true)) return false
        val resto = c.substring(PREFIJO.length).trim()
        val nombre = nombreAdjunto?.trim().orEmpty()
        // Con nombre conocido tiene que ser ese mismo; sin él, un cuerpo «Archivo: x.ext» de una sola palabra sigue siendo el del servidor.
        return if (nombre.isNotEmpty()) resto.equals(nombre, ignoreCase = true) else resto.isNotEmpty() && !resto.contains(' ')
    }

    /** El texto que de verdad se pinta en la burbuja: `null` si no hay (vacío o solo el nombre del adjunto). */
    fun textoVisible(cuerpo: String?, nombreAdjunto: String?): String? =
        cuerpo?.takeIf { it.isNotBlank() && !esSoloNombreDeArchivo(it, nombreAdjunto) }
}
