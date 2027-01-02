package mx.nexara.mobile.nativeapp.ui.console.desempeno

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.DesempenoActividadDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.HerramientaTardeDto
import mx.nexara.mobile.nativeapp.data.api.ResumenFormaDto
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Periodo

/**
 * «En tiempo y forma»: en su día y con su evidencia completa. Qué cuenta lo decide la API
 * (`desempeno-forma.ts`); aquí solo se dice, con los textos de `lib/desempeno-ranking.ts`. Gemela de `DesempenoForma.swift`.
 */
object DesempenoForma {

    const val LA_MISMA_REGLA =
        "Una actividad va en tiempo y forma si se entregó ese mismo día, a tiempo y con su evidencia completa. " +
            "Lo que se cierra solo al terminar la jornada cuenta como no cumplida. El lugar lo da el índice."

    fun pct(n: Int?): String = n?.let { "$it %" } ?: "—"

    fun estrellas(n: Double?): String? = n?.let { "%.1f".format(java.util.Locale.US, it) }

    fun textoCambio(cambio: Int): String = when {
        cambio == 0 -> "igual"
        cambio > 0 -> "+$cambio"
        else -> "−${abs(cambio)}"
    }

    /** «7 de 8 hechas · 88 % en tiempo y forma»; `null` sin actividades o con un servidor anterior. */
    fun cuenta(f: ResumenFormaDto?): String? = when {
        f == null || f.total == 0 -> null
        f.noCumplidas > 0 -> "${f.hechas} de ${f.total} hechas"
        f.hechas == 1 -> "1 hecha"
        else -> "${f.hechas} hechas"
    }

    /** Con pocas actividades un «100 %» parecía una calificación: se dice cuántas («3 de 3»). */
    const val MINIMO_PARA_PORCENTAJE = 5

    fun enFormaTexto(f: ResumenFormaDto): String =
        if (f.total in 1 until MINIMO_PARA_PORCENTAJE) "${f.enForma} de ${f.total}" else pct(f.enFormaPct)

    /** Las que su jefe todavía no revisa: con ellas, «100 % con evidencia» daba por bueno lo que sigue abierto. */
    fun porRevisar(actividades: List<mx.nexara.mobile.nativeapp.data.api.DesempenoActividadDto>?): Int =
        actividades.orEmpty().count { it.estatus == POR_REVISAR }

    private const val POR_REVISAR = "Por Validar"

    /** El rótulo de la cifra: con algo sin revisar, «en tiempo y forma» lo daba por aprobado. */
    fun rotuloEnForma(porRevisar: Int): String = if (porRevisar > 0) "entregadas a tiempo" else "en tiempo y forma"

    fun hechas(f: ResumenFormaDto?): String? {
        if (f == null || f.total == 0) return null
        return listOfNotNull(cuenta(f), f.enFormaPct?.let { "${pct(it)} en tiempo y forma" }).joinToString(" · ")
    }

    /** «Evidencia 92 % · 4.5 estrellas · +6 contra el anterior»: solo lo que hay. */
    fun apoyo(fila: DesempenoFilaDto): String? = listOfNotNull(
        fila.forma?.evidenciaPct?.let { "Evidencia ${pct(it)}" },
        estrellas(fila.forma?.estrellas)?.let { "$it estrellas" },
        fila.cambio?.roundToInt()?.let { "${textoCambio(it).replaceFirstChar { c -> c.uppercase() }} ${if (it == 0) "que" else "contra"} el anterior" },
    ).joinToString(" · ").ifEmpty { null }

    // ── Día por día ──────────────────────────────────────────────────────────

    data class Columna(
        val corta: String,
        val nombre: String,
        val cumplidas: Int = 0,
        val observadas: Int = 0,
        val noCumplidas: Int = 0,
        /** A tiempo y con su evidencia, pero su jefe todavía no la revisa: en verde parecía ya aprobada. */
        val porRevisar: Int = 0,
    ) {
        val total get() = cumplidas + observadas + noCumplidas + porRevisar

        /** «jueves 17: 2 en tiempo y forma, 1 con falta». */
        val lectura: String
            get() = "$nombre: " + listOfNotNull(
                if (cumplidas > 0) "$cumplidas en tiempo y forma" else null,
                if (porRevisar > 0) "$porRevisar por revisar" else null,
                if (observadas > 0) "$observadas con falta" else null,
                if (noCumplidas > 0) "$noCumplidas no ${if (noCumplidas == 1) "cumplida" else "cumplidas"}" else null,
            ).joinToString(", ").ifEmpty { "sin actividades" }
    }

    private val LETRAS = listOf("L", "M", "M", "J", "V", "S", "D")
    private val DIAS_LARGOS = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    private fun fecha(iso: String?): LocalDate? = runCatching { LocalDate.parse(iso.orEmpty().take(10)) }.getOrNull()

    /** La semana día por día (sábado y domingo solo si hubo algo; con domingo sale también el sábado, sin saltarse un día) o el mes semana por semana. */
    fun columnas(p: Periodo, rango: DesempenoRules.Rango, actividades: List<DesempenoActividadDto>): List<Columna> {
        val cols = mutableListOf<Columna>()
        val donde = mutableMapOf<LocalDate, Int>()
        var d = rango.desde
        while (!d.isAfter(rango.hasta)) {
            if (p == Periodo.SEMANA) {
                cols += Columna(LETRAS[d.dayOfWeek.value - 1], "${DIAS_LARGOS[d.dayOfWeek.value - 1]} ${d.dayOfMonth}")
            } else if (cols.isEmpty() || d.dayOfWeek == DayOfWeek.MONDAY) {
                cols += Columna("${d.dayOfMonth}", "semana del ${d.dayOfMonth}")
            }
            donde[d] = cols.lastIndex
            d = d.plusDays(1)
        }
        actividades.forEach { a ->
            val i = donde[fecha(a.dia)] ?: return@forEach
            cols[i] = when (a.forma?.forma) {
                null -> cols[i]
                "cumplida" -> if (a.estatus == POR_REVISAR) cols[i].copy(porRevisar = cols[i].porRevisar + 1) else cols[i].copy(cumplidas = cols[i].cumplidas + 1)
                "observada" -> cols[i].copy(observadas = cols[i].observadas + 1)
                else -> cols[i].copy(noCumplidas = cols[i].noCumplidas + 1)
            }
        }
        return if (p == Periodo.MES) cols else cols.take(maxOf(5, cols.indexOfLast { it.total > 0 } + 1))
    }

    // ── Qué bajó el periodo ──────────────────────────────────────────────────

    data class Motivo(val clave: String, val titulo: String, val detalle: String, val actividades: List<DesempenoActividadDto>)

    private val TITULOS = listOf(
        "cierre" to ("Se cerró sola al terminar la jornada" to "Se cerraron solas al terminar la jornada"),
        "registrada" to ("Su jefe la registró como no cumplida" to "Su jefe las registró como no cumplidas"),
        "tarde" to ("Se entregó tarde" to "Se entregaron tarde"),
        "evidencia" to ("Quedó sin su evidencia completa" to "Quedaron sin su evidencia completa"),
        "devuelta" to ("Tiene la evidencia devuelta" to "Tienen la evidencia devuelta"),
        "despues" to ("Tardó más de lo planeado" to "Tardaron más de lo planeado"),
    )

    /** De lo que más pesa a lo que menos. Una actividad puede salir en dos renglones. */
    fun motivos(actividades: List<DesempenoActividadDto>): List<Motivo> = TITULOS.mapNotNull { (clave, titulos) ->
        val acts = actividades.filter { a -> if (clave == "despues") a.resultado == "BAJO" else clave in a.forma?.motivos.orEmpty() }
        if (acts.isEmpty()) return@mapNotNull null
        val causas = if (clave == "registrada") acts.mapNotNull { it.forma?.detalle?.ifBlank { null } }.distinct().take(2) else emptyList()
        Motivo(clave, if (acts.size == 1) titulos.first else titulos.second, (listOf(enQueDias(acts)) + causas).joinToString(" · "), acts)
    }.sortedByDescending { it.actividades.size }

    /** «Jueves y viernes», «Lunes, martes y jueves»; en un mes, las fechas. */
    private fun enQueDias(acts: List<DesempenoActividadDto>): String {
        val dias = acts.mapNotNull { fecha(it.dia) }.distinct().sorted()
        if (dias.isEmpty()) return "Sin fecha"
        if (dias.size > 4) return "En ${dias.size} días distintos"
        val conFecha = ChronoUnit.DAYS.between(dias.first(), dias.last()) >= 7
        val nombres = dias.map { if (conFecha) "${it.dayOfMonth} ${MESES[it.monthValue - 1]}" else DIAS_LARGOS[it.dayOfWeek.value - 1] }
        val texto = if (nombres.size == 1) nombres[0] else "${nombres.dropLast(1).joinToString(", ")} y ${nombres.last()}"
        return texto.replaceFirstChar { it.uppercase() }
    }

    /** «AN-0150 · jue 17 dic · 28 % más»: la línea de una actividad dentro de su motivo. */
    fun lineaDeMotivo(m: Motivo, a: DesempenoActividadDto): String = listOfNotNull(
        a.folio?.ifBlank { null },
        DesempenoRules.diaCorto(a.dia),
        when (m.clave) {
            "despues" -> a.desviacionPct?.let { "${it.roundToInt()} % más" }
            "tarde", "registrada" -> a.forma?.detalle?.ifBlank { null }
            else -> null
        },
    ).joinToString(" · ")

    fun lineaDeHerramienta(h: HerramientaTardeDto): String =
        "${h.dias} ${if (h.dias == 1) "día" else "días"} ${if (h.devuelta == true) "después de su fecha" else "y sigue afuera"}"

    /** «Entregada tarde · Sin evidencia completa», bajo la actividad. */
    fun faltas(a: DesempenoActividadDto): String? = a.forma?.motivos.orEmpty().mapNotNull {
        when (it) {
            "tarde" -> "Entregada tarde"
            "evidencia" -> "Sin evidencia completa"
            "devuelta" -> "Evidencia devuelta"
            else -> null
        }
    }.joinToString(" · ").ifEmpty { null }

    /** «Qué te bajó la semana», «Qué le bajó el mes». */
    fun tituloDeMotivos(p: Periodo, soyYo: Boolean): String =
        "Qué ${if (soyYo) "te" else "le"} bajó ${if (p == Periodo.SEMANA) "la semana" else "el mes"}"
}
