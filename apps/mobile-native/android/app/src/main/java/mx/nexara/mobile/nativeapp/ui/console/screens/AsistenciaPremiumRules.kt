package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.attendanceCoord
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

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
    fun semana(dias: List<AttendanceDayDto>, hoy: LocalDate): List<DiaSemana> {
        val lunes = lunesDe(hoy)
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

    /** «2 sin entrada» o «Todos presentes» (lo que pide atención va primero y con su cifra). */
    fun atencionEquipo(r: ResumenEquipo): String = when {
        r.total == 0 -> "Sin equipo"
        r.sinEntrada == 0 -> "Todos con entrada"
        r.sinEntrada == 1 -> "1 sin entrada"
        else -> "${r.sinEntrada} sin entrada"
    }

    /** «5 de 7 con entrada» (y, si las hay, «· 1 justificada»): la línea que acompaña al anillo; el desglose por estado está en la tira. */
    fun detalleEquipo(r: ResumenEquipo): String = buildString {
        append("${r.conEntrada} de ${r.total} con entrada")
        if (r.justificadas == 1) append(" · 1 justificada") else if (r.justificadas > 1) append(" · ${r.justificadas} justificadas")
    }

    // ── Mapa del equipo y recorrido ─────────────────────────────────────────

    /** Un pin por persona con ubicación válida: círculo de marca con sus iniciales. Los puntos sin coordenadas válidas se omiten. */
    fun pinesEquipo(gps: List<GpsLocationDto>): List<NxPinMapa> = gps.mapNotNull { g ->
        val p = InicioMapaRules.punto(attendanceCoord(g.latitud), attendanceCoord(g.longitud)) ?: return@mapNotNull null
        val nombre = g.usuario?.nombre
        NxPinMapa(p, NxPinTipo.PERSONA, titulo = nombre, iniciales = inicialesDe(nombre))
    }

    /** El recorrido: los puntos válidos del día, en orden. */
    fun recorrido(puntos: List<GpsLocationDto>): List<mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa> = puntos.mapNotNull { g ->
        InicioMapaRules.punto(attendanceCoord(g.latitud), attendanceCoord(g.longitud))
    }

    /** «DR» para «Diego Ramírez Soto»; «D» con una sola palabra; «?» sin nombre. */
    fun inicialesDe(nombre: String?): String {
        val palabras = nombre?.trim()?.split(Regex("\\s+"))?.filter { it.isNotEmpty() }.orEmpty()
        return when (palabras.size) {
            0 -> "?"
            1 -> palabras[0].take(1).uppercase()
            else -> (palabras[0].take(1) + palabras[1].take(1)).uppercase()
        }
    }
}
