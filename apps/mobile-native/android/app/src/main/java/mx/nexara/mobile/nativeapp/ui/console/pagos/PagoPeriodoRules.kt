package mx.nexara.mobile.nativeapp.ui.console.pagos

import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.AsistenciaNominaDto
import mx.nexara.mobile.nativeapp.data.api.DescuentoSugeridoDto
import mx.nexara.mobile.nativeapp.data.api.DiaDeNominaDto
import mx.nexara.mobile.nativeapp.data.api.YaPagadoDto
import mx.nexara.mobile.nativeapp.ui.console.guardias.GuardiasRules
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.recibos.RecibosNominaRules

/** De qué día a qué día se paga, los dos incluidos. */
data class Periodo(val desde: LocalDate, val hasta: LocalDate) {
    val dias: Int get() = ChronoUnit.DAYS.between(desde, hasta).toInt() + 1
}

/** Fechas, cuentas y textos de pagar un periodo. Sin Android: se prueba solo. Los importes los calcula el API. */
object PagoPeriodoRules {
    /** El aviso de la API «Tiene 1 h 2 min extra sin aprobar…»: ahí se ofrece ir a aprobarlas. */
    fun faltanHorasPorAprobar(avisos: List<String>?): Boolean = avisos.orEmpty().any { "extra sin aprobar" in it }

    enum class Tipo(val texto: String) { SEMANA("Semana"), QUINCENA("Quincena"), MES("Mes"), FECHAS("Fechas") }

    const val EFECTIVO = "efectivo"
    val FORMAS = listOf("transferencia" to "Transferencia", "deposito" to "Depósito", EFECTIVO to "Efectivo")

    /** El tope del API. */
    const val MAX_DIAS = 92

    /** La semana (lunes a domingo), la quincena (1 al 15, 16 al fin) o el mes que contiene ese día. */
    fun periodoDe(tipo: Tipo, dia: LocalDate): Periodo {
        val mes = YearMonth.from(dia)
        return when {
            tipo == Tipo.MES -> Periodo(mes.atDay(1), mes.atEndOfMonth())
            tipo == Tipo.QUINCENA && dia.dayOfMonth <= 15 -> Periodo(mes.atDay(1), mes.atDay(15))
            tipo == Tipo.QUINCENA -> Periodo(mes.atDay(16), mes.atEndOfMonth())
            else -> PagoSemanalRules.lunes(dia).let { Periodo(it, it.plusDays(6)) }
        }
    }

    /** El periodo de al lado, del mismo tamaño. */
    fun mover(tipo: Tipo, p: Periodo, hacia: Int): Periodo {
        if (tipo != Tipo.FECHAS) return periodoDe(tipo, if (hacia < 0) p.desde.minusDays(1) else p.hasta.plusDays(1))
        val n = p.dias.toLong() * hacia
        return Periodo(p.desde.plusDays(n), p.hasta.plusDays(n))
    }

    /** El primer toque empieza el rango y el segundo lo cierra, en cualquier orden. */
    fun tocar(desde: LocalDate?, hasta: LocalDate?, dia: LocalDate): Pair<LocalDate, LocalDate?> = when {
        desde == null || hasta != null -> dia to null
        dia.isBefore(desde) -> dia to desde
        else -> desde to dia
    }

    fun diasEntre(desde: LocalDate, hasta: LocalDate): Set<LocalDate> =
        generateSequence(desde) { it.plusDays(1) }.takeWhile { !it.isAfter(hasta) }.take(400).toSet()

    /** De un periodo pagado a medias, los días que faltan (los de después; si no hay, los de antes). */
    fun loQueFalta(p: Periodo, pagado: YaPagadoDto?): Periodo? {
        val desde = runCatching { LocalDate.parse(pagado?.desde.orEmpty()) }.getOrNull() ?: return null
        val hasta = runCatching { LocalDate.parse(pagado?.hasta.orEmpty()) }.getOrNull() ?: return null
        return when {
            hasta.isBefore(p.hasta) -> Periodo(hasta.plusDays(1), p.hasta)
            desde.isAfter(p.desde) -> Periodo(p.desde, desde.minusDays(1))
            else -> null
        }
    }

    fun titulo(p: Periodo): String =
        RecibosNominaRules.periodoCorto(p.desde.toString(), p.hasta.toString())

    private fun veces(n: Int, uno: String, varios: String) = "$n ${if (n == 1) uno else varios}"

    /** «9 de 11» solo si cuadra: lo trabajado hoy o en descanso no está en los esperados, y «1 de 4» junto a 4 faltas no se entiende. */
    private fun diasDe(a: AsistenciaNominaDto): String {
        val esperados = a.diasEsperados ?: 0
        val trabajados = a.diasTrabajados ?: 0
        return if (trabajados + (a.faltasInjustificadas ?: 0) <= esperados) "$trabajados de $esperados" else "$trabajados"
    }

    /** «9 de 11 días · 2 faltas · 1 retardo»: solo lo que hay. */
    fun asistenciaCorta(a: AsistenciaNominaDto?): String {
        if (a == null) return "Sin asistencia"
        val esperados = a.diasEsperados ?: 0
        val trabajados = a.diasTrabajados ?: 0
        if (esperados == 0 && trabajados == 0) return "Sin días por checar"
        fun si(n: Int?, texto: (Int) -> String) = n?.takeIf { it > 0 }?.let(texto)
        return listOfNotNull(
            diasDe(a).let { d -> if (" de " in d) "$d ${if (esperados == 1) "día" else "días"}" else "$d ${if (trabajados == 1) "día trabajado" else "días trabajados"}" },
            si(a.faltasInjustificadas) { veces(it, "falta", "faltas") },
            si(a.faltasJustificadas) { veces(it, "justificada", "justificadas") },
            si(a.vacaciones) { "$it de vacaciones" },
            si(a.festivosTrabajados) { veces(it, "festivo trabajado", "festivos trabajados") },
            si(a.retardos) { veces(it, "retardo", "retardos") },
            si(a.minutosExtraAprobados) { "${HorariosRules.horas(it)} extra".replace(' ', '\u00A0') },
        ).joinToString(" · ")
    }

    /** «2: lun 28 dic, mar 29 dic»: con qué días preguntar o justificar. Con más de tres, los primeros y cuántos quedan. */
    private fun conDias(n: Int?, dias: List<DiaDeNominaDto>, lugar: String): String {
        val fechas = dias.filter { it.lugar == lugar }.mapNotNull { d -> runCatching { LocalDate.parse(d.fecha.orEmpty().take(10)) }.getOrNull() }.sorted()
        if ((n ?: 0) == 0 || fechas.isEmpty()) return "${n ?: 0}"
        val resto = fechas.size - 3
        return "$n: ${fechas.take(3).joinToString(", ") { GuardiasRules.diaCorto(it) }}${if (resto > 0) " y $resto más" else ""}"
    }

    /** Los ocho datos de asistencia que también lleva el recibo. Con [dias], las faltas dicen de cuándo son. */
    fun asistenciaEnDatos(a: AsistenciaNominaDto, dias: List<DiaDeNominaDto> = emptyList()): List<Pair<String, String>> {
        fun cuanto(n: Int?, min: Int?) = if ((n ?: 0) > 0) "${veces(n ?: 0, "vez", "veces")}, ${HorariosRules.horas(min)}" else "Nunca"
        return listOf(
            "Días trabajados" to diasDe(a),
            "Faltas sin justificar" to conDias(a.faltasInjustificadas, dias, "Falta"),
            "Faltas justificadas" to conDias(a.faltasJustificadas, dias, "Falta justificada"),
            "Vacaciones y permisos" to "${(a.vacaciones ?: 0) + (a.permisos ?: 0)}",
            "Horas trabajadas" to if ((a.minutosTrabajados ?: 0) + (a.minutosEsperados ?: 0) == 0) "Ninguna" else "${HorariosRules.horas(a.minutosTrabajados)} de ${HorariosRules.horas(a.minutosEsperados)}",
            "Horas extra pagadas" to if ((a.minutosExtraAprobados ?: 0) > 0) HorariosRules.horas(a.minutosExtraAprobados) else "Ninguna",
            "Llegó tarde" to cuanto(a.retardos, a.minutosTarde),
            "Salió antes sin permiso" to cuanto(a.salidasAntes, a.minutosAntes),
        )
    }

    /** El total con lo que se va eligiendo; el API lo vuelve a sumar y avisa si no cuadra. */
    fun totalElegido(total: Double?, sugeridos: List<DescuentoSugeridoDto>, descontar: Set<String>, ajuste: Long): Long =
        PagoSemanalRules.centavos(total) - sugeridos.filter { it.fecha in descontar }.sumOf { PagoSemanalRules.centavos(it.monto) } + ajuste

    /** «-1234.50»: sin comas, para el servidor. */
    fun decimal(centavos: Long): String = BigDecimal.valueOf(centavos, 2).toPlainString()

    fun forma(clave: String?): String = FORMAS.firstOrNull { it.first == clave }?.second ?: "Pago"

    /** null = se puede pagar. [ajuste] es null si no se quiso ajustar; 0 si falta el importe. */
    fun faltaParaPagar(total: Long, forma: String, conComprobante: Boolean, ajuste: Long?, motivo: String): String? = when {
        ajuste == 0L -> "Escribe cuánto sumar o restar en el ajuste."
        ajuste != null && motivo.trim().length < 5 -> "Escribe el motivo del ajuste (al menos 5 letras)."
        total <= 0L -> "El total queda en cero: no hay nada que pagar."
        forma != EFECTIVO && !conComprobante -> "Adjunta el comprobante de la transferencia o del depósito."
        else -> null
    }
}
