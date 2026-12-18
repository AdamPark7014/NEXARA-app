package mx.nexara.mobile.nativeapp.ui.console.reuniones

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.DeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto

/**
 * Reglas de Reuniones en el teléfono, sin Android (se prueban en la JVM: `ReunionesRulesTest`). Lo mismo que la
 * web (`lib/meetings-api.ts`): tipos, estados y el día en hora de México.
 */
object ReunionesRules {
    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val ES = Locale.forLanguageTag("es-MX")

    val TIPO = mapOf(
        "DIARIA" to "Reunión diaria",
        "PLANEACION_SEMANAL" to "Planeación semanal",
        "REVISION_AVANCES" to "Revisión de avances",
        "CIERRE_SEMANAL" to "Junta de cierre",
        "EXTRAORDINARIA" to "Extraordinaria",
    )
    val ESTADO = mapOf("PROGRAMADA" to "Programada", "REALIZADA" to "Realizada", "CANCELADA" to "Cancelada")
    val ESTADO_ACUERDO = mapOf("PENDIENTE" to "Pendiente", "EN_PROCESO" to "En proceso", "CUMPLIDO" to "Cumplido", "CANCELADO" to "Cancelado")

    enum class Pestana(val etiqueta: String) { REUNIONES("Reuniones"), MIS_ACUERDOS("Mis acuerdos") }

    /**
     * El día de la reunión. `fecha` y `fechaCompromiso` son columnas de solo fecha (`@db.Date`): llegan como
     * medianoche UTC y ese día es el que vale. Pasarlas a México las corría un día atrás (la reunión del 17 salía
     * «mié 16 dic», 18-12-2026). Un instante con hora sí se lee en México.
     */
    fun dia(fecha: String?): LocalDate? = fecha?.let {
        if (it.length == 10 || it.startsWith("T00:00:00", startIndex = 10)) {
            runCatching { LocalDate.parse(it.take(10)) }.getOrNull()
        } else {
            runCatching { Instant.parse(it).atZone(MX).toLocalDate() }.getOrNull() ?: runCatching { LocalDate.parse(it.take(10)) }.getOrNull()
        }
    }

    /** «jue 11 dic · 10:00»; sin hora, solo el día. */
    fun cuando(fecha: String?, hora: String?): String {
        val d = dia(fecha) ?: return "Sin fecha"
        val texto = d.format(DateTimeFormatter.ofPattern("EEE d MMM", ES)).replace(".", "")
        return if (hora.isNullOrBlank()) texto else "$texto · ${hora.trim()}"
    }

    data class Partes(val proximas: List<ReunionDto>, val pasadas: List<ReunionDto>)

    /** Próximas (programadas desde hoy) de la más cercana a la más lejana; el resto, de la más reciente a la más vieja. */
    fun partir(lista: List<ReunionDto>, hoy: LocalDate): Partes {
        val (prox, pas) = lista.partition { r -> r.estado == "PROGRAMADA" && (dia(r.fecha)?.let { !it.isBefore(hoy) } ?: false) }
        return Partes(
            proximas = prox.sortedWith(compareBy<ReunionDto> { dia(it.fecha) }.thenBy { it.horaInicio.orEmpty() }),
            pasadas = pas.sortedWith(compareByDescending<ReunionDto> { dia(it.fecha) }.thenByDescending { it.horaInicio.orEmpty() }),
        )
    }

    fun titulo(r: ReunionDto): String = r.titulo?.trim()?.ifEmpty { null } ?: TIPO[r.tipo] ?: "Reunión"

    /**
     * De qué es (la etiqueta que arma la API: «Proyecto · IPADE Santa Fe», «Cliente de servicio · TASK US»).
     * Una interna o una de un API anterior no dice nada en la lista: así se leen todas las viejas.
     */
    fun deQueEs(d: DeQueEsDto?): String? =
        d?.takeIf { it.destino != null && it.destino != "INTERNA" }?.etiqueta?.trim()?.ifEmpty { null }

    /** En el detalle sí se dice siempre, también «Interna». */
    fun deQueEsDetalle(d: DeQueEsDto?): String = deQueEs(d) ?: "Interna"

    /** «Proyecto · IPADE · Planeación semanal · 6 personas · 3 acuerdos». */
    fun resumen(r: ReunionDto): String = buildList {
        deQueEs(r.deQueEs)?.let(::add)
        TIPO[r.tipo]?.takeIf { it != r.titulo?.trim() }?.let(::add)
        r.asistentes?.takeIf { it > 0 }?.let { add(if (it == 1) "1 persona" else "$it personas") }
        r.acuerdos?.takeIf { it > 0 }?.let { add(if (it == 1) "1 acuerdo" else "$it acuerdos") }
    }.joinToString(" · ")

    /** El siguiente paso de un acuerdo mío: lo que dice el botón, o null si ya está cerrado. */
    fun siguienteEstado(a: AcuerdoDto): Pair<String, String>? = when (a.estado) {
        "PENDIENTE" -> "EN_PROCESO" to "Empezar"
        "EN_PROCESO" -> "CUMPLIDO" to "Marcar cumplido"
        else -> null
    }

    /** «Vence el jue 18 dic» / «Venció hace 3 días» / «Sin fecha compromiso». */
    fun plazo(a: AcuerdoDto): String {
        if (a.vencido == true && a.estado != "CUMPLIDO" && a.estado != "CANCELADO") {
            val d = a.diasVencido ?: 0
            return if (d <= 1) "Venció ayer" else "Venció hace $d días"
        }
        val d = dia(a.fechaCompromiso) ?: return "Sin fecha compromiso"
        return "Vence el " + d.format(DateTimeFormatter.ofPattern("EEE d MMM", ES)).replace(".", "")
    }

    /** Abiertos primero (vencidos arriba), luego cumplidos. */
    fun ordenarAcuerdos(lista: List<AcuerdoDto>): List<AcuerdoDto> = lista.sortedWith(
        compareBy<AcuerdoDto> { if (it.estado == "CUMPLIDO" || it.estado == "CANCELADO") 1 else 0 }
            .thenByDescending { if (it.vencido == true) it.diasVencido ?: 0 else -1 }
            .thenBy { dia(it.fechaCompromiso) ?: LocalDate.MAX },
    )
}
