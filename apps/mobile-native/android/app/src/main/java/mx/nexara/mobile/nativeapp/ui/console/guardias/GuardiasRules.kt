package mx.nexara.mobile.nativeapp.ui.console.guardias

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.GuardiaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/** Textos y reglas de Guardias, los mismos que la web (`GuardiasPanel.tsx`). Sin Android: se prueba solo. */
object GuardiasRules {
    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val ES = Locale("es", "MX")
    const val NOTA_MAX = 300

    /** Lo mismo que la web: una semana atrás para ver quién no llegó y cinco hacia adelante para programar. */
    const val DIAS_ATRAS = 7L
    const val DIAS_ADELANTE = 35L

    fun hoy(): LocalDate = NxReloj.hoyEn(MX)

    fun fecha(texto: String?): LocalDate? = runCatching { LocalDate.parse(texto.orEmpty().take(10)) }.getOrNull()

    fun esFinDeSemana(d: LocalDate): Boolean = d.dayOfWeek == DayOfWeek.SATURDAY || d.dayOfWeek == DayOfWeek.SUNDAY

    /** «sáb 19 dic». */
    fun diaCorto(d: LocalDate): String =
        d.format(DateTimeFormatter.ofPattern("EEE d MMM", ES)).replace(".", "").lowercase(ES)

    /** «Hoy · sáb 19 dic», «Mañana · dom 20 dic» o «sáb 26 dic». */
    fun etiquetaDia(d: LocalDate, hoy: LocalDate): String = when (d) {
        hoy -> "Hoy · ${diaCorto(d)}"
        hoy.plusDays(1) -> "Mañana · ${diaCorto(d)}"
        else -> diaCorto(d)
    }

    /** Sábados y domingos de hoy en adelante dentro del rango: los días que se pueden programar. */
    fun diasProgramables(hoy: LocalDate, hasta: LocalDate): List<LocalDate> =
        generateSequence(hoy) { it.plusDays(1) }.takeWhile { !it.isAfter(hasta) }.filter(::esFinDeSemana).toList()

    /** Sábado de cada fin de semana con guardias o por venir, del más cercano al más lejano. */
    data class FinDeSemana(val sabado: LocalDate, val dias: List<LocalDate>, val pasado: Boolean)

    fun finesDeSemana(desde: LocalDate, hasta: LocalDate, hoy: LocalDate): List<FinDeSemana> {
        val primero = desde.with(DayOfWeek.SATURDAY).let { if (it.isAfter(desde)) it.minusWeeks(1) else it }
        return generateSequence(primero) { it.plusWeeks(1) }
            .takeWhile { !it.isAfter(hasta) }
            .map { sab ->
                val dias = listOf(sab, sab.plusDays(1)).filter { !it.isBefore(desde) && !it.isAfter(hasta) }
                FinDeSemana(sab, dias, pasado = dias.isNotEmpty() && dias.all { it.isBefore(hoy) })
            }
            .filter { it.dias.isNotEmpty() }
            .toList()
    }

    enum class Tono { Exito, Peligro, Aviso, Ninguno }

    /** Lo que se dice de cada guardia: «Llegó 7:03», «No llegó», «Sin entrada» o nada si aún no toca. */
    fun estado(g: GuardiaDto): Pair<String, Tono>? = when (g.estado) {
        "LLEGO" -> (NxFormatoCampo.horaIso(g.entradaAt)?.let { "Llegó $it" } ?: "Llegó") to Tono.Exito
        "NO_LLEGO" -> "No llegó" to Tono.Peligro
        "ESPERANDO" -> "Sin entrada" to Tono.Aviso
        else -> null
    }

    fun faltaron(guardias: List<GuardiaDto>): Int = guardias.count { it.estado == "NO_LLEGO" }

    fun insigniaFin(guardias: List<GuardiaDto>): String? {
        val no = faltaron(guardias)
        if (no > 0) return if (no == 1) "1 no llegó" else "$no no llegaron"
        val total = guardias.size
        return when (total) {
            0 -> null
            1 -> "1 de guardia"
            else -> "$total de guardia"
        }
    }

    /** null = se puede mandar. */
    fun falta(persona: Long?, dia: LocalDate?): String? = when {
        persona == null -> "Elige a la persona"
        dia == null -> "Elige el día"
        else -> null
    }

    fun textoQuitar(nombre: String, dia: LocalDate): String =
        "$nombre ya no tendrá guardia el ${diaCorto(dia)} ni recibirá el aviso."
}
