package mx.nexara.mobile.nativeapp.ui.console.ausencias

import java.time.LocalDate
import java.time.YearMonth
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.AusenciaDto
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/** Textos y cuentas de vacaciones y permisos. Sin Android: se prueba solo. Qué se autoriza y qué cuenta lo decide el API. */
object AusenciasRules {
    private val ES = Locale("es", "MX")

    const val VACACIONES = "VACATION"
    const val CON_GOCE = "PERSONAL"
    const val SIN_GOCE = "UNPAID"
    const val INCAPACIDAD = "SICK"

    /** Lo que se puede dar, con lo que implica en la nómina. */
    val TIPOS = listOf(
        Triple(VACACIONES, "Vacaciones", "Cuentan como justificadas y se pagan."),
        Triple(CON_GOCE, "Permiso con goce", "Falta justificada, se paga."),
        Triple(SIN_GOCE, "Permiso sin goce", "Falta justificada, no se paga."),
        Triple(INCAPACIDAD, "Incapacidad", "Por enfermedad, justificada."),
        Triple("BEREAVEMENT", "Luto", "Falta justificada, se paga."),
        Triple("MATERNITY", "Maternidad", "Falta justificada."),
        Triple("PATERNITY", "Paternidad", "Falta justificada, se paga."),
    )

    /** Lo que alguien pide, en sus palabras. */
    enum class Que(val texto: String, /** El botón dice qué se pide: «Enviar» dejaba pasar la opción que ya venía puesta. */ val boton: String) {
        VACACIONES("Vacaciones", "Pedir vacaciones"),
        DIA("Faltar uno o más días", "Pedir permiso"),
        HORAS("Salir antes o unas horas", "Pedir permiso"),
        INCAPACIDAD("Incapacidad", "Avisar incapacidad"),
    }

    fun tipoDe(que: Que, conGoce: Boolean): String = when (que) {
        Que.VACACIONES -> VACACIONES
        Que.INCAPACIDAD -> INCAPACIDAD
        else -> if (conGoce) CON_GOCE else SIN_GOCE
    }

    fun admiteHoras(tipo: String): Boolean = tipo == CON_GOCE || tipo == SIN_GOCE

    fun fecha(texto: String?): LocalDate? = runCatching { LocalDate.parse(texto.orEmpty().take(10)) }.getOrNull()

    /** «Diciembre 2026» */
    fun tituloMes(mes: YearMonth): String =
        "${mes.month.getDisplayName(java.time.format.TextStyle.FULL, ES)} ${mes.year}".replaceFirstChar { it.titlecase(ES) }

    private fun mesCorto(d: LocalDate): String = d.format(NxFormat.patron("MMM")).replace(".", "").lowercase(ES)

    /** «28 dic» · «28 al 31 dic» · «30 dic al 4 ene» */
    fun rangoCorto(desde: LocalDate, hasta: LocalDate): String = when {
        desde == hasta -> "${desde.dayOfMonth} ${mesCorto(desde)}"
        YearMonth.from(desde) == YearMonth.from(hasta) -> "${desde.dayOfMonth} al ${hasta.dayOfMonth} ${mesCorto(hasta)}"
        else -> "${desde.dayOfMonth} ${mesCorto(desde)} al ${hasta.dayOfMonth} ${mesCorto(hasta)}"
    }

    /** Los días tocados, juntos en rangos seguidos: cada rango es una solicitud. */
    fun enRangos(fechas: Collection<LocalDate>): List<Pair<LocalDate, LocalDate>> {
        val rangos = mutableListOf<Pair<LocalDate, LocalDate>>()
        fechas.toSortedSet().forEach { f ->
            val ultimo = rangos.lastOrNull()
            if (ultimo != null && ultimo.second.plusDays(1) == f) rangos[rangos.lastIndex] = ultimo.first to f else rangos += f to f
        }
        return rangos
    }

    /** Días sueltos en palabras: «28 al 31 dic, 4 ene». */
    fun fechasEnPalabras(fechas: Collection<LocalDate>): String = enRangos(fechas).joinToString(", ") { (a, b) -> rangoCorto(a, b) }

    /** Un domingo casi nunca se trabaja: se avisa, no se impide (hay quien sí tiene turno). */
    fun avisoDeDomingo(fechas: Collection<LocalDate>): String? {
        val domingos = fechas.filter { it.dayOfWeek == java.time.DayOfWeek.SUNDAY }
        if (domingos.isEmpty()) return null
        return (if (domingos.size == 1) "El ${rangoCorto(domingos[0], domingos[0])} es domingo" else "Elegiste ${domingos.size} domingos") + ": si no te toca trabajar, no hace falta pedirlo."
    }

    fun dias(n: Int): String = if (n == 1) "1 día" else "$n días"

    /** «Lunes 28 dic, de 16:00 a 18:00» · «28 al 31 dic · 4 días» */
    fun cuando(a: AusenciaDto): String {
        val desde = fecha(a.desde) ?: return ""
        val hasta = fecha(a.hasta) ?: desde
        if (!a.horaDesde.isNullOrBlank() && !a.horaHasta.isNullOrBlank()) {
            return "${HorariosRules.diaConMayuscula(a.desde)} ${mesCorto(desde)}, de ${a.horaDesde} a ${a.horaHasta}"
        }
        return "${rangoCorto(desde, hasta)} · ${dias(a.dias ?: 0)}"
    }

    fun estado(clave: String?): String = when (clave) {
        "PENDING" -> "Por aprobar"
        "APPROVED" -> "Aprobado"
        "REJECTED" -> "No aprobado"
        else -> "Cancelado"
    }

    fun cubre(a: AusenciaDto, d: LocalDate): Boolean {
        val desde = fecha(a.desde) ?: return false
        return !d.isBefore(desde) && !d.isAfter(fecha(a.hasta) ?: desde)
    }

    fun diasDe(a: AusenciaDto): List<LocalDate> {
        val desde = fecha(a.desde) ?: return emptyList()
        val hasta = fecha(a.hasta) ?: desde
        return generateSequence(desde) { it.plusDays(1) }.takeWhile { !it.isAfter(hasta) }.take(400).toList()
    }

    fun horasMal(desde: String, hasta: String): String? =
        if (HorariosRules.horaValida(desde) && HorariosRules.horaValida(hasta) && desde < hasta) null
        else "Revisa las horas: la de regreso va después."

    /** null = se puede enviar. */
    fun faltaParaPedir(que: Que, elegidos: Collection<LocalDate>, desde: String, hasta: String, motivo: String): String? = when {
        elegidos.isEmpty() -> "Toca en el calendario los días que necesitas."
        que == Que.HORAS && horasMal(desde, hasta) != null -> horasMal(desde, hasta)
        que != Que.VACACIONES && motivo.trim().length < 3 -> "Escribe el motivo, aunque sea corto."
        else -> null
    }
}
