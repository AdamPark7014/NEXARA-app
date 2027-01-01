package mx.nexara.mobile.nativeapp.ui.console.desempeno

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.AtencionPersonaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoResumenDto

/**
 * Desempeño por rango (12.3) sin Android — espejo de `apps/web/lib/desempeno-ranking.ts` y
 * `apps/web/lib/atencion-solicitudes.ts`. La regla del índice vive en la API.
 */
object DesempenoRules {
    enum class Periodo(val etiqueta: String) { SEMANA("Semana"), MES("Mes") }

    data class Rango(val desde: LocalDate, val hasta: LocalDate)

    enum class Tono { EXITO, INFO, AVISO, PELIGRO, NEUTRO }

    /** La semana (lunes a domingo) o el mes que contiene `ref`. */
    fun periodoDe(p: Periodo, ref: LocalDate): Rango = when (p) {
        Periodo.MES -> Rango(ref.withDayOfMonth(1), ref.with(TemporalAdjusters.lastDayOfMonth()))
        Periodo.SEMANA -> {
            val lunes = ref.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            Rango(lunes, lunes.plusDays(6))
        }
    }

    fun moverPeriodo(p: Periodo, desde: LocalDate, paso: Int): Rango =
        periodoDe(p, if (p == Periodo.MES) desde.plusMonths(paso.toLong()) else desde.plusWeeks(paso.toLong()))

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
    private val MESES_LARGOS = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")
    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")

    /** «Esta semana», «Este mes», «7 – 13 dic», «28 dic – 3 ene» o «diciembre 2026». */
    fun etiquetaPeriodo(p: Periodo, r: Rango, hoy: LocalDate): String {
        if (r == periodoDe(p, hoy)) return if (p == Periodo.SEMANA) "Esta semana" else "Este mes"
        return fechasPeriodo(p, r)
    }

    /** Las fechas del periodo, sin «Esta semana»: van en gris junto a ese rótulo, como en iPhone. */
    fun fechasPeriodo(p: Periodo, r: Rango): String {
        val a = r.desde
        val b = r.hasta
        if (p == Periodo.MES) return "${MESES_LARGOS[a.monthValue - 1]} ${a.year}"
        return if (a.monthValue == b.monthValue) {
            "${a.dayOfMonth} – ${b.dayOfMonth} ${MESES[b.monthValue - 1]}"
        } else {
            "${a.dayOfMonth} ${MESES[a.monthValue - 1]} – ${b.dayOfMonth} ${MESES[b.monthValue - 1]}"
        }
    }

    fun esActual(p: Periodo, r: Rango, hoy: LocalDate): Boolean = r == periodoDe(p, hoy)

    /** «mié 17 dic». */
    fun diaCorto(iso: String?): String {
        val d = iso?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return "—"
        return "${DIAS[d.dayOfWeek.value - 1]} ${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
    }

    fun nivel(n: String?): Pair<String, Tono>? = when (n) {
        "ALTO" -> "Alto" to Tono.EXITO
        "EN_TIEMPO" -> "En tiempo" to Tono.INFO
        "BAJO" -> "Bajo" to Tono.AVISO
        else -> null
    }

    fun resultado(r: String?): Pair<String, Tono> = when (r) {
        "ALTO" -> "Antes del plan" to Tono.EXITO
        "EN_TIEMPO" -> "En tiempo" to Tono.INFO
        "BAJO" -> "Después del plan" to Tono.AVISO
        "NO_CUMPLIDA" -> "No cumplida" to Tono.PELIGRO
        "SIN_PLAN" -> "Sin horas planeadas" to Tono.NEUTRO
        else -> "Sin tiempo registrado" to Tono.NEUTRO
    }

    /** «2 h 30 min», «45 min», «—». */
    fun minutos(m: Double?): String {
        if (m == null) return "—"
        val r = m.roundToInt()
        val h = r / 60
        val mm = r % 60
        return when {
            h == 0 -> "$mm min"
            mm == 0 -> "$h h"
            else -> "$h h $mm min"
        }
    }

    /** El índice entre 50 y 150 se reparte en 0–1 (mínimo 0.04 para que se vea). */
    fun anchoBarra(indice: Double?): Float {
        if (indice == null) return 0f
        return ((indice - 50).coerceIn(4.0, 100.0) / 100.0).toFloat()
    }

    fun indiceTexto(indice: Double?): String = indice?.roundToInt()?.toString() ?: "—"

    /** «8 actividades · 1 no cumplida». */
    fun lecturaFila(r: DesempenoResumenDto): String {
        val partes = mutableListOf("${r.medidas} ${if (r.medidas == 1) "actividad" else "actividades"}")
        if (r.noCumplidas > 0) partes += "${r.noCumplidas} no ${if (r.noCumplidas == 1) "cumplida" else "cumplidas"}"
        return partes.joinToString(" · ")
    }

    /** No ha terminado nada en el periodo: ni cuenta ni hay de qué hablar. */
    fun sinNada(f: DesempenoFilaDto): Boolean =
        !f.soyYo && f.resumen.medidas == 0 && f.resumen.noCumplidas == 0 && (f.forma?.total ?: 0) == 0

    /** «6 personas» o, bajo quienes ya entregaron algo, «6 más». */
    fun sinNadaTexto(cuantos: Int, hayOtros: Boolean): String =
        if (hayOtros) "$cuantos más" else if (cuantos == 1) "1 persona" else "$cuantos personas"

    fun tuLugarTitulo(lugar: Int?, total: Int, minimo: Int, medidas: Int): String =
        if (lugar != null) "Vas en el lugar $lugar de $total" else {
            val faltan = (minimo - medidas).coerceAtLeast(0)
            "Te faltan $faltan ${if (faltan == 1) "actividad" else "actividades"} para entrar"
        }

    fun tuLugarDetalle(r: DesempenoResumenDto): String {
        if (r.medidas == 0 && r.noCumplidas == 0) return noCuentan(r) ?: "Cuentan las terminadas con horas planeadas y tiempo registrado."
        val indice = r.indice?.let { "Índice ${it.roundToInt()}: " }.orEmpty()
        val nc = if (r.noCumplidas > 0) " · ${r.noCumplidas} no cumplidas" else ""
        return "$indice${r.alto} antes del plan · ${r.enTiempo} en tiempo · ${r.bajo} después$nc"
    }

    /** Lo terminado que no suma para el lugar, y por qué: sin esto, «1 de 1 en tiempo y forma» se desmentía con «0 de 3». */
    fun noCuentan(r: DesempenoResumenDto): String? = when {
        r.sinMedir <= 0 -> null
        r.sinMedir == 1 -> "1 terminada no cuenta para el lugar: le ${queFalta(r)}."
        else -> "${r.sinMedir} terminadas no cuentan para el lugar: les ${queFalta(r)}."
    }

    private fun queFalta(r: DesempenoResumenDto): String = when (r.sinPlan) {
        r.sinMedir -> "faltan horas planeadas"
        0 -> "falta tiempo registrado"
        else -> "faltan horas planeadas o tiempo registrado"
    }

    fun vacioTitulo(algunoConMedidas: Boolean): String =
        if (algunoConMedidas) "Todavía nadie completa el mínimo" else "Sin actividades terminadas en este periodo"

    /** «1 hecha» junto a «Faltan 3» se desmentía: una hecha sin horas planeadas no cuenta, y aquí se dice cuántas sí. */
    fun faltanParaLugar(minimo: Int, medidas: Int): String =
        "$medidas de $minimo que cuentan"

    fun vacioDetalle(minimo: Int): String =
        "Para entrar al ranking hacen falta $minimo actividades terminadas con horas planeadas y tiempo registrado."

    /** 0.4 → «24 min», 3.5 → «3 h 30 min», 30 → «1 d 6 h». */
    fun horasCortas(horas: Double?): String {
        if (horas == null || horas.isNaN() || horas.isInfinite()) return "—"
        val min = (horas * 60).roundToInt()
        if (min == 0) return "< 1 min"
        if (min < 60) return "$min min"
        val h = min / 60
        val m = min % 60
        if (h < 24) return if (m > 0) "$h h $m min" else "$h h"
        val d = h / 24
        val hr = h % 24
        return if (hr > 0) "$d d $hr h" else "$d d"
    }

    /** Con una o dos solicitudes un «100 %» no dice nada: se espera a tener cinco. */
    fun bastan(atendidas: Int): Boolean = atendidas >= 5

    fun respuestas(atendidas: Int): String = if (atendidas == 1) "Respondió 1 solicitud" else "Respondió $atendidas solicitudes"

    fun tonoAtencion(a: AtencionPersonaDto): Tono = when {
        a.pendientesFueraDeMeta > 0 -> Tono.PELIGRO
        a.dentroDeMetaPct == null || !bastan(a.atendidas) -> Tono.NEUTRO
        a.dentroDeMetaPct >= 90 -> Tono.EXITO
        a.dentroDeMetaPct >= 70 -> Tono.AVISO
        else -> Tono.PELIGRO
    }

    data class Cifra(val etiqueta: String, val valor: String, val pie: String?, val tono: Tono?)

    /** «Meta: 4 h.» con la meta que manda la API. */
    fun subtituloAtencion(a: AtencionPersonaDto): String {
        val meta = a.metaHoras?.let { if (it % 1.0 == 0.0) "${it.toInt()}" else "$it" } ?: "4"
        return "Viáticos y vehículos: qué tan rápido los aprueba o rechaza. Meta: $meta h."
    }

    /** Las cuatro cifras de la tarjeta, como la web: A tiempo, Responde en, Atendidas, Esperando. */
    fun cifrasAtencion(a: AtencionPersonaDto): List<Cifra> {
        val esperando = when {
            a.pendientes == 0 -> "nada pendiente"
            a.pendientesFueraDeMeta > 0 ->
                "${a.pendientesFueraDeMeta} ${if (a.pendientesFueraDeMeta == 1) "pasada" else "pasadas"} de la meta · la más vieja ${horasCortas(a.masAntiguaHoras)}"
            else -> "la más vieja ${horasCortas(a.masAntiguaHoras)}"
        }
        return listOf(
            Cifra("A tiempo", a.dentroDeMetaPct?.takeIf { bastan(a.atendidas) }?.let { "${it.roundToInt()} %" } ?: "—", null, tonoAtencion(a)),
            // Con pocas solicitudes tampoco se mide la rapidez: «pocas para medir» junto a «< 1 min» se contradecía.
            Cifra("Responde en", horasCortas(a.medianaHoras), null, null).takeIf { bastan(a.atendidas) },
            Cifra("Atendidas", "${a.atendidas}", "${a.aprobadas} ${if (a.aprobadas == 1) "aprobada" else "aprobadas"} · ${a.rechazadas} ${if (a.rechazadas == 1) "rechazada" else "rechazadas"}", null),
            Cifra("Esperando", "${a.pendientes}", esperando, if (a.pendientesFueraDeMeta > 0) Tono.PELIGRO else null),
        ).filterNotNull()
    }

    /** «mié 17 dic · Plan 2 h · Real 2 h 30 min · +25 %». */
    fun tiemposActividad(
        dia: String?,
        planMin: Double?,
        realMin: Double?,
        desviacionPct: Double?,
        resultado: String?,
        estatus: String? = null,
    ): String {
        // Ya cuenta, pero su jefe todavía no la aprueba: el detalle dice «En revisión» y aquí parecía cerrada.
        val revision = if (estatus == "Por Validar") " · Por revisar" else ""
        val desv = if (desviacionPct != null && resultado != "NO_CUMPLIDA") {
            val v = desviacionPct.roundToInt()
            " · ${if (v > 0) "+" else ""}$v %"
        } else {
            ""
        }
        // «Real 0 min» parecía trabajo hecho en cero minutos: sin reloj se dice, y si ya lo dice la etiqueta no se repite.
        val real = when {
            realMin != null && realMin.roundToInt() > 0 -> " · Real ${minutos(realMin)}$desv"
            resultado == "SIN_TIEMPO" -> ""
            else -> " · sin tiempo registrado"
        }
        val plan = if (planMin != null && planMin > 0) " · Plan ${minutos(planMin)}" else ""
        return "${diaCorto(dia)}$revision$plan$real"
    }

    /** Horas con un decimal a lo más: «12», «12.5», «—». */
    fun horas(h: Double?): String = when {
        h == null -> "—"
        h % 1.0 == 0.0 -> "${h.toInt()}"
        else -> "%.1f".format(java.util.Locale.US, h)
    }
}
