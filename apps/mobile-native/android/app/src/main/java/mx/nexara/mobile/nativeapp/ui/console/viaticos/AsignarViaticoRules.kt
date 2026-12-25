package mx.nexara.mobile.nativeapp.ui.console.viaticos

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters

/** Lo que se manda a `viatics/assign/lote`. [centavos] es lo de cada persona; las fechas van `YYYY-MM-DD` o vacías. */
data class AsignacionDeViatico(
    val personas: List<Long>,
    /** `null` cuando va ligado a una actividad: se carga a lo que diga ella. */
    val destino: DestinoElegido?,
    val centavos: Long,
    val categoria: String,
    val motivo: String = "",
    val actividades: List<Long> = emptyList(),
    val vehiculoId: Long? = null,
    val desde: String = "",
    val hasta: String = "",
)

/** Lo que decide «Asignar viático». Sin Android: `AsignarViaticoRulesTest`. Espejo: `AsignarViaticoRules.swift`. */
object AsignarViaticoRules {
    /** El tope de personas del servidor en una sola captura. */
    const val MAX_PERSONAS = 50

    /** Lo primero que falta, en una frase; `null` si ya se puede asignar. El concepto es opcional, como en la web. */
    fun falta(
        personas: Collection<Long>,
        destino: DestinoElegido?,
        centavos: Long,
        desde: String = "",
        hasta: String = "",
        conActividad: Boolean = false,
    ): String? = when {
        personas.isEmpty() -> "Elige a quién se le asigna"
        personas.size > MAX_PERSONAS -> "Son demasiadas personas: hasta $MAX_PERSONAS a la vez"
        destino == null && !conActividad -> "Di si es de un proyecto, de un servicio u operativo"
        centavos <= 0L -> "Captura cuánto recibe cada quien"
        desde.isNotEmpty() && hasta.isNotEmpty() && hasta < desde -> "El periodo termina antes de empezar"
        else -> null
    }

    /** «3 personas × $500.00 = $1,500.00»: el error caro es capturar el total creyendo que es por persona. */
    fun cuenta(personas: Int, centavos: Long, actividades: Int): String {
        val quienes = if (personas == 1) "1 persona" else "$personas personas"
        val reparto = when {
            actividades > 1 -> ", repartido entre $actividades actividades"
            actividades == 1 -> ", sobre 1 actividad"
            else -> ""
        }
        return "$quienes × ${Dinero.pesos(centavos)} = ${Dinero.pesos(centavos * personas)}$reparto"
    }

    fun avisoAsignado(creados: Int, totalCentavos: Long): String =
        (if (creados == 1) "1 viático asignado" else "$creados viáticos asignados") + " · ${Dinero.pesos(totalCentavos)} en total"

    /** Lo que asigna dirección ya sale autorizado; lo de la gestora espera sus firmas. */
    fun detalleAsignado(estatus: List<String?>): String = when {
        estatus.isNotEmpty() && estatus.all { it == "Aprobado" } -> "Ya va autorizado, falta depositarlo"
        estatus.size == 1 -> "Le avisamos en unos segundos"
        else -> "Les avisamos en unos segundos"
    }

    /** Lunes a domingo de la semana de [hoy]. */
    fun semana(hoy: LocalDate): Pair<String, String> {
        val lunes = hoy.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
        return lunes.toString() to lunes.plusDays(6).toString()
    }

    fun filtrarPersonas(personas: List<Pair<Long, String>>, consulta: String): List<Pair<Long, String>> {
        val q = consulta.trim().lowercase()
        return if (q.isEmpty()) personas else personas.filter { (_, nombre) -> nombre.lowercase().contains(q) }
    }

    fun alternar(elegidas: List<Long>, id: Long): List<Long> = if (id in elegidas) elegidas - id else elegidas + id
}
