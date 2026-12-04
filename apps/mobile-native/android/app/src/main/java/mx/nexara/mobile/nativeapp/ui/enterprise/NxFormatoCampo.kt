package mx.nexara.mobile.nativeapp.ui.enterprise

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Formatos de campo del sistema de apps (capataz, 03-12-2026). Puros y sin Compose para probarlos
 * en la JVM. Una sola forma de escribir cada cosa en TODAS las pantallas:
 *
 *  - Hora: 24 h («16:42»), en la zona de México. Nunca «4:42 p. m.».
 *  - Duración: «13 h», «1 h 30 min», «45 min». Sin segundos en listas.
 *  - Cronómetro de jornada: «2 h 30 min»; pasadas 24 h, «Sin salida desde el 3 dic».
 *  - Miles con coma («48,210 km»), porcentaje con espacio («75 %»).
 *  - Fecha: «2 dic»; con año solo si no es el actual («12 abr 1988»). Nunca ISO.
 */
object NxFormatoCampo {
    val ZONA_MEXICO: ZoneId = NxFormat.ZONA_MEXICO

    private val HORA_24: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm", Locale.forLanguageTag("es-MX"))
    private val MILES: java.text.DecimalFormat = java.text.DecimalFormat(
        "#,##0",
        java.text.DecimalFormatSymbols(Locale.US),
    )

    /** `16:42` en hora de México. */
    fun hora(instante: Instant, zona: ZoneId = ZONA_MEXICO): String =
        HORA_24.format(instante.atZone(zona))

    /** Una hora escrita por el API en ISO («2026-12-03T22:42:00Z») → `16:42`; `null` si no se entiende. */
    fun horaIso(iso: String?, zona: ZoneId = ZONA_MEXICO): String? {
        val texto = iso?.trim().orEmpty()
        if (texto.isEmpty()) return null
        val instante = runCatching { Instant.parse(texto) }.getOrNull()
            ?: runCatching { java.time.OffsetDateTime.parse(texto).toInstant() }.getOrNull()
            ?: return null
        return hora(instante, zona)
    }

    /**
     * Pasa «4:42 p. m.», «04:42 PM» o «16:42:05» a `16:42`. Lo que ya viene en 24 h se deja igual;
     * lo que no es una hora se devuelve sin tocar.
     */
    fun aHora24(texto: String?): String? {
        val t = texto?.trim().orEmpty()
        if (t.isEmpty()) return null
        val m = Regex("""^(\d{1,2}):(\d{2})(?::\d{2})?\s*([aApP])?\.?\s*[mM]?\.?$""").matchEntire(t) ?: return t
        var h = m.groupValues[1].toInt()
        val min = m.groupValues[2]
        when (m.groupValues[3].lowercase()) {
            "p" -> if (h < 12) h += 12
            "a" -> if (h == 12) h = 0
        }
        return "%02d:%s".format(h, min)
    }

    /** `13 h`, `1 h 30 min`, `45 min`, `0 min`. Los minutos negativos se toman como cero. */
    fun duracion(minutos: Long): String {
        val total = minutos.coerceAtLeast(0)
        val h = total / 60
        val m = total % 60
        return when {
            h == 0L -> "$m min"
            m == 0L -> "$h h"
            else -> "$h h $m min"
        }
    }

    fun duracion(minutos: Int): String = duracion(minutos.toLong())

    /** Igual que [duracion] pero desde milisegundos (se redondea al minuto más cercano hacia abajo). */
    fun duracionMs(ms: Long): String = duracion(ms.coerceAtLeast(0) / 60_000)

    /**
     * El tiempo que lleva abierta una jornada, para una lista: sin segundos y sin cifras como
     * «1428:08:59». Pasadas 24 h ya no es una jornada sino un olvido: «Sin salida desde el 3 dic».
     */
    fun transcurrido(
        desde: Instant,
        ahora: Instant,
        zona: ZoneId = ZONA_MEXICO,
        hoy: LocalDate = ahora.atZone(zona).toLocalDate(),
    ): String {
        val dur = Duration.between(desde, ahora)
        if (dur.isNegative) return duracion(0L)
        if (dur.toHours() >= 24) {
            val dia = desde.atZone(zona).toLocalDate()
            return "Sin salida desde el ${NxFormat.fechaCorta(dia, hoy)}"
        }
        return duracion(dur.toMinutes())
    }

    /** `48210` → `48,210`. */
    fun miles(valor: Long): String = MILES.format(valor)

    fun miles(valor: Double): String = MILES.format(Math.round(valor))

    /** `48210` → `48,210 km`. */
    fun km(valor: Double): String = "${miles(valor)} km"

    /** `75` → `75 %` (con espacio, como lo escribe la RAE y el resto de la app). */
    fun porcentaje(valor: Int): String = "$valor %"

    fun porcentaje(valor: Double): String = "${Math.round(valor)} %"

    /** `1988-04-12` o ISO con hora → `12 abr 1988`; sin año si es el actual. Nunca ISO. */
    fun fecha(iso: String?, hoy: LocalDate = NxFormat.hoyMexico()): String = NxFormat.date(iso, hoy)
}
