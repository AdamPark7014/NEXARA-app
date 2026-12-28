package mx.nexara.mobile.nativeapp.ui.chat

/**
 * Mensajes de video y stickers propios. Un mensaje es una cosa u otra por la carpeta donde lo guardó el servidor
 * (`apps/api/src/chat/medios-chat.ts`), igual que en iPhone y en la web.
 */
object ChatMedios {
    const val VIDEO_MAX_MS = 60_000L
    const val NOMBRE_STICKER = "sticker.webp"
    const val LADO_STICKER = 512
    private const val VIDEOS = "/uploads/chat/videos/"
    private const val STICKERS = "/uploads/chat/stickers/"

    fun esVideo(url: String?): Boolean = url?.startsWith(VIDEOS) == true

    fun esSticker(url: String?): Boolean = url?.startsWith(STICKERS) == true

    /** «Archivo: sticker.webp» → «Sticker»; `null` si es otro archivo. Los nombres los pone el servidor. */
    fun etiqueta(nombre: String?): String? = when {
        nombre == NOMBRE_STICKER -> "Sticker"
        nombre?.startsWith("mensaje-de-video.") == true -> "Mensaje de video"
        else -> null
    }

    /**
     * El recorte: la foto llena un cuadro de lado [cuadro] y la persona la mueve y la acerca. Devuelve el desplazamiento
     * permitido para que nunca quede un hueco dentro del cuadro.
     */
    fun limitar(desplazamiento: Float, ladoFoto: Float, zoom: Float, cuadro: Float): Float {
        val sobra = ((ladoFoto * zoom - cuadro) / 2f).coerceAtLeast(0f)
        return desplazamiento.coerceIn(-sobra, sobra)
    }

    /** El cuadro que se ve, en pixeles de la foto: izquierda, arriba y lado. [x] y [y]: cuánto se movió la foto en pantalla. */
    fun recorte(ancho: Int, alto: Int, zoom: Float, x: Float, y: Float, cuadro: Float): Triple<Int, Int, Int> {
        val corto = minOf(ancho, alto)
        val escala = cuadro / corto * zoom
        val lado = (cuadro / escala).toInt().coerceIn(1, corto)
        val izquierda = (ancho / 2f - x / escala - lado / 2f).toInt().coerceIn(0, ancho - lado)
        val arriba = (alto / 2f - y / escala - lado / 2f).toInt().coerceIn(0, alto - lado)
        return Triple(izquierda, arriba, lado)
    }
}
