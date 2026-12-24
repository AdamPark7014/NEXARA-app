package mx.nexara.mobile.nativeapp.ui.console.horarios

import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.HorarioDeSiempreDto
import mx.nexara.mobile.nativeapp.data.api.HorarioDeSiempreRequest

/**
 * El horario de siempre de una persona, sin Android. Gemela de `HorarioDeSiempreReglas.swift`; en la web, `HorariosEquipo.tsx`.
 * Vacío no es un error: es «lo de la plantilla».
 */
object HorarioDeSiempreRules {
    data class Formulario(
        val entra: String = "",
        val sale: String = "",
        val dias: Set<Int> = emptySet(),
        val jornada: String = "",
        val tolerancia: String = "",
    ) {
        val plantilla: Boolean get() = copy(entra = entra.trim(), sale = sale.trim(), jornada = jornada.trim(), tolerancia = tolerancia.trim()) == Formulario()
        fun alternar(dia: Int) = copy(dias = if (dia in dias) dias - dia else dias + dia)
    }

    /** De lunes a domingo, con el número del servidor (0 domingo). */
    val DIAS = listOf(1 to "Lun", 2 to "Mar", 3 to "Mié", 4 to "Jue", 5 to "Vie", 6 to "Sáb", 0 to "Dom")
    private val HORA = Regex("""(\d{1,2}):(\d{2})""")

    fun desde(h: HorarioDeSiempreDto?) = Formulario(
        entra = h?.horaEntrada.orEmpty(),
        sale = h?.horaSalida.orEmpty(),
        dias = h?.dias.orEmpty().toSet(),
        jornada = h?.jornadaOrdinariaMin?.let { if (it % 60 == 0) "${it / 60}" else "${(it / 60.0 * 100).roundToInt() / 100.0}" }.orEmpty(),
        tolerancia = h?.graciaMin?.toString().orEmpty(),
    )

    /** «9:30» se guarda «09:30»; `null` si no es una hora. */
    fun hora(texto: String): String? {
        val m = HORA.matchEntire(texto.trim()) ?: return null
        val (h, min) = m.destructured
        if (h.toInt() > 23 || min.toInt() > 59) return null
        return "${h.padStart(2, '0')}:$min"
    }

    private fun minutosDeJornada(texto: String): Int? =
        texto.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it in 1.0..16.0 }?.let { (it * 60).roundToInt() }

    fun falta(f: Formulario): String? {
        if (f.entra.isNotBlank() && hora(f.entra) == null) return "Escribe la entrada como 09:30"
        if (f.sale.isNotBlank() && hora(f.sale) == null) return "Escribe la salida como 18:30"
        if (f.entra.isNotBlank() && hora(f.entra) == hora(f.sale)) return "La entrada y la salida no pueden ser la misma hora"
        if (f.jornada.isNotBlank() && minutosDeJornada(f.jornada) == null) return "La jornada va de 1 a 16 horas"
        if (f.tolerancia.isNotBlank() && f.tolerancia.trim().toIntOrNull()?.takeIf { it in 0..180 } == null) {
            return "La tolerancia va de 0 a 180 minutos"
        }
        return null
    }

    fun cuerpo(userId: Long, f: Formulario) = HorarioDeSiempreRequest(
        userId = userId,
        horaEntrada = hora(f.entra),
        horaSalida = hora(f.sale),
        dias = f.dias.sorted(),
        graciaMin = f.tolerancia.trim().toIntOrNull(),
        jornadaOrdinariaMin = minutosDeJornada(f.jornada),
    )
}
