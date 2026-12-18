package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.realtime.ChatChannelUpdatedEvent

/**
 * Foto e ícono del canal (Adam, 18-12-2026; API a977eb296). El cuadro del canal enseña la foto; si no hay, el emoji que
 * eligió la IA sobre su color; si tampoco, las iniciales. Los mensajes directos llevan la foto de la persona.
 */
object ChatIconoCanal {
    /** `iconoColor` de la API → color ARGB. Los mismos tonos de la paleta de la web. */
    fun colorArgb(nombre: String?): Long? = when (nombre?.trim()?.lowercase()) {
        "azul" -> 0xFF2563EB
        "verde" -> 0xFF16A34A
        "ambar" -> 0xFFD97706
        "rojo" -> 0xFFDC2626
        "morado" -> 0xFF7C3AED
        "teal" -> 0xFF0D9488
        "rosa" -> 0xFFDB2777
        "gris" -> 0xFF64748B
        else -> null
    }

    /** Los directos no llevan foto de canal. */
    fun llevaFoto(kind: String): Boolean = !kind.equals("DIRECT", ignoreCase = true) && !kind.equals("DOCUMENT", ignoreCase = true)

    /** `chat:channel-updated` trae solo lo que cambió: se mezcla sin borrar lo demás. */
    fun mezclar(ch: ChatChannelDto, ev: ChatChannelUpdatedEvent): ChatChannelDto {
        if (ch.id != ev.id) return ch
        var r = ch
        if (ev.cambioTopic) r = r.copy(topic = ev.topic)
        if (ev.cambioFoto) r = r.copy(fotoUrl = ev.fotoUrl)
        if (ev.cambioIcono) r = r.copy(icono = ev.icono, iconoColor = ev.iconoColor)
        return r
    }
}
