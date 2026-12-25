package mx.nexara.mobile.nativeapp.ui.console.pagos

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.TemporalAdjusters
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/** Textos y cuentas del pago semanal. Sin Android: se prueba solo. */
object PagoSemanalRules {
    private val ES = Locale("es", "MX")
    val FORMAS = listOf("transferencia" to "Transferencia", "deposito" to "Depósito", "efectivo" to "Efectivo", "otro" to "Otro")

    fun lunes(d: LocalDate): LocalDate = d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))

    private val MES_CORTO: DateTimeFormatter = NxFormat.patron("MMM")

    /**
     * «23 al 29 nov» (misma semana de un mes) o «30 nov al 6 dic» (cruza de mes). El año solo si no
     * es el actual: «28 dic al 3 ene 2027». Mismos meses abreviados que el resto de la app.
     */
    fun titulo(lunes: LocalDate, hoy: LocalDate = NxFormat.hoyMexico()): String {
        val dom = lunes.plusDays(6)
        val anio = if (dom.year != hoy.year) " ${dom.year}" else ""
        return if (lunes.month == dom.month) {
            "${lunes.dayOfMonth} al ${dom.dayOfMonth} ${dom.format(MES_CORTO)}$anio"
        } else {
            "${lunes.dayOfMonth} ${lunes.format(MES_CORTO)} al ${dom.dayOfMonth} ${dom.format(MES_CORTO)}$anio"
        }
    }

    /** Qué semana es, en palabras: «Esta semana», «Semana pasada», «Hace 3 semanas». Mismas palabras que en iPhone. */
    fun cualEs(lunes: LocalDate, hoy: LocalDate = NxFormat.hoyMexico()): String {
        val semanas = java.time.temporal.ChronoUnit.WEEKS.between(lunes(hoy), lunes(lunes))
        return when {
            semanas == 0L -> "Esta semana"
            semanas == -1L -> "Semana pasada"
            semanas == 1L -> "Próxima semana"
            semanas < 0 -> "Hace ${-semanas} semanas"
            else -> "Dentro de $semanas semanas"
        }
    }

    /**
     * El título del vacío según la semana elegida: la de hoy dice «esta semana»; cualquier otra dice
     * qué días fueron («Nadie cobró del 23 al 29 nov»), no «esta semana» en una semana pasada.
     */
    fun tituloVacio(lunes: LocalDate, hoy: LocalDate = NxFormat.hoyMexico()): String =
        if (lunes == lunes(hoy)) "Nadie cobra esta semana" else "Nadie cobró del ${titulo(lunes, hoy)}"

    const val SUBTITULO_VACIO = "Aquí salen las personas con nómina en la semana que elijas."

    fun centavos(v: Double?): Long = ((v ?: 0.0) * 100).roundToLong()

    fun pesos(v: Double?): String {
        val c = centavos(v)
        return (if (c < 0) "−" else "") + Dinero.pesos(abs(c))
    }

    fun ajuste(v: Double?): String = if (centavos(v) > 0) "+${pesos(v)}" else pesos(v)

    fun estado(clave: String?): String = when (clave) {
        "por_pagar" -> "Por pagar"
        "parcial" -> "Parcial, falta"
        "pagado" -> "Pagado"
        else -> "Sin monto"
    }

    fun forma(clave: String?): String = if (clave == "lista") "Pagado en la lista" else FORMAS.firstOrNull { it.first == clave }?.second ?: "Pago"

    /** null = se puede registrar. */
    fun faltaParaPagar(importe: String, saldo: Double?): String? {
        val c = Dinero.parsearCentavos(importe)
        val tope = centavos(saldo)
        return when {
            c == null || c <= 0L -> "Escribe cuánto pagas"
            c > tope -> "Solo faltan ${Dinero.pesos(tope)} por pagar"
            else -> null
        }
    }
}
