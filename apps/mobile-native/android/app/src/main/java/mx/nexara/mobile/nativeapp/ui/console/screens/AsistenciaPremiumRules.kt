package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceEventDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.attendanceCoord
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.pinDePersona
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa

/**
 * Reglas de Asistencia A1 «Obra» (Adam, 20-12-2026: «los módulos a la altura del Inicio nuevo»), sin pantalla ni mapa: se prueban en
 * `AsistenciaPremiumRulesTest`. Mismo contrato que iOS (`AsistenciaPremiumReglas.swift`).
 *
 * Aquí solo se pone en palabras y en medidas lo que la API ya manda (checadas, precisión del GPS, minutos del día, equipo en campo).
 * La regla de negocio (quién checa, cuándo, desde dónde, qué cuenta como retardo) vive en la API y no se recalcula: por eso no hay
 * «A tiempo / Retardo» por día (el rango no lo trae) ni una meta distinta a la jornada legal.
 */
object AsistenciaPremiumRules {

    /** Jornada de un día: 8 h (la LFT de 2026 pone 40 h a la semana en 5 días). Solo mide el anillo; no decide nada. */
    const val META_DIA_MIN = 8 * 60

    /** Semana de 40 h (LFT 2026). */
    const val META_SEMANA_MIN = 40 * 60

    // ── Precisión del GPS ───────────────────────────────────────────────────

    enum class Calidad(val etiqueta: String) {
        BUENA("Buena"),
        REGULAR("Regular"),
        BAJA("Baja"),
    }

    /** Hasta 25 m el GPS ubica la puerta; hasta 100 m, la cuadra; más, solo la zona. */
    fun calidad(precisionM: Float?): Calidad? = when {
        precisionM == null || precisionM.isNaN() || precisionM <= 0f -> null
        precisionM <= 25f -> Calidad.BUENA
        precisionM <= 100f -> Calidad.REGULAR
        else -> Calidad.BAJA
    }

    /** «Precisión ±12 m» (null si el GPS no dijo cuánta). */
    fun precisionTexto(precisionM: Float?): String? {
        if (precisionM == null || precisionM.isNaN() || precisionM <= 0f) return null
        return "Precisión ±${Math.round(precisionM)} m"
    }

    // ── Horas ───────────────────────────────────────────────────────────────

    /** «5 h 08 min», «45 min», «2 h». */
    fun minutosTexto(minutos: Int): String {
        val m = minutos.coerceAtLeast(0)
        return when {
            m < 60 -> "$m min"
            m % 60 == 0 -> "${m / 60} h"
            else -> "${m / 60} h %02d min".format(m % 60)
        }
    }

    /** Lo trabajado del día contra la jornada (0–1); la barra del anillo. */
    fun avanceDia(minutos: Int, meta: Int = META_DIA_MIN): Float = (minutos.toFloat() / meta).coerceIn(0f, 1f)

    // ── La línea del día ────────────────────────────────────────────────────

    /** La línea va de las 07:00 a las 19:00 (la jornada de 10–18 con una hora de holgura a cada lado). */
    const val LINEA_INICIO_MIN = 7 * 60
    const val LINEA_FIN_MIN = 19 * 60

    /** Dónde cae un minuto del día en la línea (0–1), recortado a sus extremos. */
    fun posicionEnLinea(minutoDelDia: Int): Float =
        ((minutoDelDia - LINEA_INICIO_MIN).toFloat() / (LINEA_FIN_MIN - LINEA_INICIO_MIN)).coerceIn(0f, 1f)

    /** Las horas rotuladas bajo la línea. */
    val MARCAS_LINEA = listOf("08", "10", "12", "14", "16", "18")

    // ── Semana ──────────────────────────────────────────────────────────────

    data class DiaSemana(
        val fecha: LocalDate,
        val minutos: Int,
        val abierto: Boolean,
        val esHoy: Boolean,
        val futuro: Boolean,
        /** La primera entrada y la última salida del día, si el rango las trae. */
        val entrada: Instant? = null,
        val salida: Instant? = null,
        val justificada: Boolean = false,
    ) {
        /** «L», «M», «M»… (la inicial del día en español). */
        val inicial: String
            get() = fecha.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale("es", "MX")).uppercase(Locale("es", "MX"))

        val nombre: String
            get() = fecha.dayOfWeek.getDisplayName(TextStyle.FULL, Locale("es", "MX")).replaceFirstChar { it.uppercase() }
    }

    /** El lunes de la semana de [dia] (la semana laboral empieza el lunes). */
    fun lunesDe(dia: LocalDate): LocalDate = dia.with(DayOfWeek.MONDAY)

    /** Los siete días de la semana de [hoy] con lo trabajado en cada uno (`attendance/range`); sin dato, 0. */
    fun semana(
        dias: List<AttendanceDayDto>,
        hoy: LocalDate,
        lunes: LocalDate = lunesDe(hoy),
        checadas: List<AttendanceEventDto> = emptyList(),
        justificadas: Set<String> = emptySet(),
    ): List<DiaSemana> {
        val porDia = checadas.mapNotNull { e -> parseInstante(e.timestamp)?.let { it to e.type } }
            .groupBy { it.first.atZone(NxFormat.ZONA_MEXICO).toLocalDate() }
        val porFecha = dias.groupBy { it.date.take(10) }
        return (0..6).map { i ->
            val f = lunes.plusDays(i.toLong())
            val delDia = porFecha[f.toString()].orEmpty()
            DiaSemana(
                fecha = f,
                minutos = delDia.sumOf { it.totalMinutes }.coerceAtLeast(0),
                abierto = delDia.any { it.isOpen == true },
                esHoy = f == hoy,
                futuro = f.isAfter(hoy),
                entrada = porDia[f].orEmpty().filter { it.second.equals("entrada", true) }.minOfOrNull { it.first },
                salida = porDia[f].orEmpty().filter { it.second.equals("salida", true) }.maxOfOrNull { it.first },
                justificada = f.toString() in justificadas,
            )
        }
    }

    fun totalSemana(dias: List<DiaSemana>): Int = dias.sumOf { it.minutos }

    /** «27 h 40 min de 40 h». */
    fun resumenSemana(dias: List<DiaSemana>): String = "${minutosTexto(totalSemana(dias))} de ${META_SEMANA_MIN / 60} h"

    /** «37.2 h»: horas con un decimal (maqueta v4, igual que iOS `horasDecimal`). */
    fun horasDecimal(minutos: Int): String {
        val h = minutos.coerceAtLeast(0) / 60.0
        return if (h == Math.floor(h)) "${h.toInt()} h" else String.format(java.util.Locale.US, "%.1f h", h)
    }

    /** Días hábiles (lunes a viernes) que ya pasaron, contando hoy, y en cuántos hubo jornada. */
    fun diasConJornada(dias: List<DiaSemana>): Pair<Int, Int> {
        val pasados = dias.filter { !it.futuro && it.fecha.dayOfWeek.value <= 5 }
        return pasados.count { it.minutos > 0 || it.abierto } to pasados.size
    }

    /** TalkBack de la gráfica de la semana. */
    fun etiquetaSemana(dias: List<DiaSemana>): String =
        "Tu semana: " + dias.filter { !it.futuro }.joinToString(", ") { "${it.nombre} ${minutosTexto(it.minutos)}" } + ". " + resumenSemana(dias)

    // ── Equipo ──────────────────────────────────────────────────────────────

    data class ResumenEquipo(
        val enJornada: Int,
        val completos: Int,
        val sinEntrada: Int,
        val justificadas: Int,
        val total: Int,
    ) {
        /** Quienes ya checaron entrada (en jornada o completaron). */
        val conEntrada: Int get() = enJornada + completos
    }

    /** Cuenta al equipo SIN la persona que mira (su jornada va en su tarjeta); el estado es el que ya calcula [mapPersonas]. */
    fun resumenEquipo(personas: List<AttendancePersona>, yoId: Long?): ResumenEquipo {
        val equipo = personas.filter { it.userId != yoId }
        return ResumenEquipo(
            enJornada = equipo.count { it.estado == AttendanceEstado.PRESENTE },
            completos = equipo.count { it.estado == AttendanceEstado.COMPLETO },
            sinEntrada = equipo.count { it.estado == AttendanceEstado.AUSENTE },
            justificadas = equipo.count { it.estado == AttendanceEstado.JUSTIFICADA },
            total = equipo.size,
        )
    }

    /** Lo que dice el anillo del equipo: «7/9». */
    fun fraccionEquipo(r: ResumenEquipo): String = "${r.conEntrada}/${r.total}"

    /** Avance del anillo del equipo (0–1): quienes ya checaron entrada entre quienes deben. */
    fun avanceEquipo(r: ResumenEquipo): Float {
        val deben = (r.total - r.justificadas).coerceAtLeast(0)
        return if (deben == 0) 0f else (r.conEntrada.toFloat() / deben).coerceIn(0f, 1f)
    }

    /** «Nadie», «1 persona» o «3 personas». */
    fun personasTexto(cantidad: Int): String = when (cantidad) {
        0 -> "Nadie"
        1 -> "1 persona"
        else -> "$cantidad personas"
    }

    /** «Ricardo Hernández», «Ana y Luis» o «Ana, Luis y 2 más»; `null` sin nombres. */
    fun nombresTexto(nombres: List<String>): String? {
        val limpios = nombres.map { it.trim() }.filter { it.isNotEmpty() }
        return when (limpios.size) {
            0 -> null
            1 -> limpios[0]
            2 -> "${limpios[0]} y ${limpios[1]}"
            else -> "${limpios[0]}, ${limpios[1]} y ${limpios.size - 2} más"
        }
    }

    // ── Mapa del equipo y recorrido ─────────────────────────────────────────

    /** Un pin por persona con ubicación válida, con su foto (o sus iniciales): el mismo de Inicio. */
    fun pinesEquipo(gps: List<GpsLocationDto>, oscuro: Boolean): List<NxPinMapa> =
        InicioMapaRules.equipoEnCampo(gps, excluyendo = null).map { pinDePersona(it, atencion = null, oscuro = oscuro) }

    /** El recorrido: los puntos válidos del día, en orden. */
    fun recorrido(puntos: List<GpsLocationDto>): List<mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa> = puntos.mapNotNull { g ->
        InicioMapaRules.punto(attendanceCoord(g.latitud), attendanceCoord(g.longitud))
    }
}
