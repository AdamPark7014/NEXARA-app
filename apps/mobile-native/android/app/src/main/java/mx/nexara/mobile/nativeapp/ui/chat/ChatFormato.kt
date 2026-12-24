package mx.nexara.mobile.nativeapp.ui.chat

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Cómo se escribe el tiempo y el tipo de cada conversación en el Chat (capataz, 03-12-2026). Sin
 * Android, para probarlo en la JVM. Todo en hora de México y en 24 h: nunca «05/10 19:24».
 */
internal object ChatFormato {
    private val DIA_LARGO: DateTimeFormatter =
        DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", Locale.forLanguageTag("es-MX"))

    /**
     * La hora de la fila de la lista de conversaciones: hoy «19:24», ayer «Ayer», otro día del año
     * «5 oct» y de otro año «5 oct 2025».
     */
    fun fila(
        instante: Instant,
        ahora: Instant = NxReloj.ahora(),
        zona: ZoneId = NxFormat.ZONA_MEXICO,
    ): String {
        val dia = instante.atZone(zona).toLocalDate()
        val hoy = ahora.atZone(zona).toLocalDate()
        return when (dia) {
            hoy -> NxFormatoCampo.hora(instante, zona)
            hoy.minusDays(1) -> "Ayer"
            else -> NxFormat.fechaCorta(dia, hoy)
        }
    }

    /** El separador de día dentro de una conversación: «Hoy», «Ayer», «Jueves 3 de diciembre». */
    fun etiquetaDia(
        instante: Instant,
        ahora: Instant = NxReloj.ahora(),
        zona: ZoneId = NxFormat.ZONA_MEXICO,
    ): String {
        val dia = instante.atZone(zona).toLocalDate()
        val hoy = ahora.atZone(zona).toLocalDate()
        return when (dia) {
            hoy -> "Hoy"
            hoy.minusDays(1) -> "Ayer"
            else -> {
                val largo = dia.format(DIA_LARGO).replaceFirstChar { it.uppercase() }
                if (dia.year == hoy.year) largo else "$largo de ${dia.year}"
            }
        }
    }

    /** `DIRECT`, `PRIVATE` o canal público, dicho en una frase. */
    fun etiquetaTipo(kind: String): String = when (kind.uppercase()) {
        "DIRECT" -> "Mensaje directo"
        "PRIVATE" -> "Canal privado"
        else -> "Canal público"
    }

    /**
     * El renglón gris bajo el nombre en la lista: el tema del canal. Nunca repite el tipo («Mensaje
     * directo · Mensaje directo»): si el API manda de tema el mismo texto que el tipo, no se enseña.
     */
    fun detalleCanal(kind: String, topic: String?): String? {
        val tema = topic?.trim().orEmpty()
        if (tema.isEmpty()) return null
        if (tema.equals(etiquetaTipo(kind), ignoreCase = true)) return null
        if (tema.equals("Mensaje directo", ignoreCase = true)) return null
        return tema
    }

    /** «1 miembro» · «12 miembros». */
    fun cuantosMiembros(n: Int): String = if (n == 1) "1 miembro" else "$n miembros"

    /**
     * El renglón bajo el título dentro de la conversación, igual que en iPhone: en un directo, el puesto de la persona
     * (o «Mensaje directo»); en un canal, cuántos miembros hay. Después, si está silenciado o es solo lectura.
     */
    fun subtituloCabecera(
        kind: String,
        topic: String?,
        miembros: Int,
        silenciado: Boolean,
        soloLectura: Boolean,
    ): String = buildList {
        if (kind.equals("DIRECT", ignoreCase = true)) add(detalleCanal(kind, topic) ?: etiquetaTipo(kind))
        else if (miembros > 0) add(cuantosMiembros(miembros))
        // Un canal silenciado tiene que decirlo: si no, se lee como que el chat no anda.
        if (silenciado) add("silenciado")
        if (soloLectura) add("solo lectura")
    }.joinToString(" · ")
}
