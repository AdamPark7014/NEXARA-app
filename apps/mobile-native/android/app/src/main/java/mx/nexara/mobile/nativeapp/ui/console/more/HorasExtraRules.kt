package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.KpiExtraPorDecidirDto
import mx.nexara.mobile.nativeapp.data.api.KpiPersonaFilaDto

/**
 * Tiempo extra por aprobar. El sistema lo calcula; el jefe dice sí o no día por día, y puede autorizar menos. Quién puede
 * decidir y qué días faltan lo dice la API (`extraPorDecidir`). Web `HorasExtraPorAprobar.tsx`, iOS `HorasExtraRules.swift`.
 */
object HorasExtraRules {
    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val DIAS = listOf("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** Más de 12 h en un día casi siempre es una checada mal: la API no lo acepta. */
    const val TOPE = 12 * 60
    const val PASO = 15

    data class Persona(val id: Long, val nombre: String, val avatarUrl: String?, val dias: List<KpiExtraPorDecidirDto>)

    fun clave(personaId: Long, fecha: String?): String = "$personaId:$fecha"

    /** Quién tiene días por decidir, por nombre; [decididos] son los que ya se decidieron en esta hoja. */
    fun pendientes(filas: List<KpiPersonaFilaDto>?, decididos: Set<String> = emptySet(), solo: Long? = null): List<Persona> =
        filas.orEmpty().mapNotNull { f ->
            val id = f.persona?.id ?: return@mapNotNull null
            if (solo != null && id != solo) return@mapNotNull null
            val dias = f.extraPorDecidir.orEmpty().filter { !it.fecha.isNullOrBlank() && (it.minutos ?: 0) > 0 && clave(id, it.fecha) !in decididos }
            if (dias.isEmpty()) null else Persona(id, f.persona.nombre?.trim()?.ifEmpty { null } ?: "Sin nombre", f.persona.avatarUrl, dias)
        }.sortedBy { it.nombre.lowercase() }

    fun cuantos(personas: List<Persona>): Int = personas.sumOf { it.dias.size }

    /** «Aprobar horas extra · 3 días». */
    fun boton(dias: Int): String = "Aprobar horas extra · $dias ${if (dias == 1) "día" else "días"}"

    /** «2 h 15 min». */
    fun horas(min: Int): String {
        val h = min / 60
        val m = min % 60
        return when {
            h == 0 -> "$m min"
            m == 0 -> "$h h"
            else -> "$h h $m min"
        }
    }

    /** «Martes 22 dic». */
    fun dia(fecha: String?): String {
        val d = runCatching { LocalDate.parse(fecha.orEmpty()) }.getOrNull() ?: return fecha.orEmpty()
        return "${DIAS[d.dayOfWeek.value - 1]} ${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
    }

    private fun hora(iso: String?): String? {
        val t = runCatching { Instant.parse(iso.orEmpty()).atZone(MX) }.getOrNull() ?: return null
        return "%02d:%02d".format(t.hour, t.minute)
    }

    /** «De 10:02 a 20:15 · salieron 2 h 15 min». */
    fun detalle(d: KpiExtraPorDecidirDto): String {
        val a = hora(d.entrada)
        val b = hora(d.salida)
        val calculado = "salieron ${horas(d.minutos ?: 0)}"
        return if (a != null && b != null) "De $a a $b · $calculado" else calculado.replaceFirstChar { it.uppercase() }
    }

    /** Lo que se autoriza si nadie lo cambia. */
    fun porOmision(calculado: Int): Int = calculado.coerceAtMost(TOPE)

    /** Baja al cuarto de hora anterior; nunca a cero: para no pagar nada se rechaza. */
    fun menos(actual: Int): Int = ((actual - 1) / PASO * PASO).coerceAtLeast(minOf(PASO, actual))

    /** Sube al cuarto de hora siguiente, sin pasar de lo que salió. */
    fun mas(actual: Int, calculado: Int): Int = ((actual / PASO + 1) * PASO).coerceAtMost(porOmision(calculado))

    /** Por qué no se autoriza todo lo que salió. */
    fun aviso(calculado: Int): String? =
        if (calculado > TOPE) "Son más de 12 h: revisa sus checadas. Aquí se autorizan 12 h como máximo." else null

    fun hecho(nombre: String, dia: String?, minutos: Int, aprobar: Boolean): String {
        val cuando = dia(dia).replaceFirstChar { it.lowercase() }
        return if (aprobar) "Aprobaste ${horas(minutos)} a $nombre, $cuando." else "Rechazaste el extra de $nombre, $cuando."
    }
}
