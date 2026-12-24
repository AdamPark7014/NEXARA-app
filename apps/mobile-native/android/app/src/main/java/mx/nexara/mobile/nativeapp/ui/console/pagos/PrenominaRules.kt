package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.data.api.BorradoresCreadosDto
import mx.nexara.mobile.nativeapp.data.api.PrenominaFilaDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import kotlin.math.roundToLong

/**
 * Prenómina de todo el equipo en un paso (`PrenominaPanel` de la web): lo sugerido por persona y un borrador para cada quien. El monto
 * lo calcula la API; aquí no se recalcula. Fechas `YYYY-MM-DD`. Espejo: `PrenominaReglas.swift`.
 */
object PrenominaRules {
    fun centavos(f: PrenominaFilaDto): Long = ((f.suggestedAmount ?: 0.0) * 100).roundToLong()

    /** Sin monto sugerido la API no le crea borrador: no se deja elegir. */
    fun seElige(f: PrenominaFilaDto): Boolean = f.userId != null && centavos(f) > 0

    fun tiempo(minutos: Int?): String {
        val m = minutos ?: 0
        return if (m % 60 == 0) "${m / 60} h" else "${m / 60} h ${m % 60} min"
    }

    /** «5 días · 40 h · 2 h extra · 1 día sin salida». */
    fun detalle(f: PrenominaFilaDto): String {
        val dias = f.daysWithAttendance ?: 0
        val abiertos = f.openDays.orEmpty().size
        return listOfNotNull(
            if (dias == 1) "1 día" else "$dias días",
            tiempo(f.totalMinutes),
            "${tiempo(f.approvedOvertimeMinutes)} extra".takeIf { (f.approvedOvertimeMinutes ?: 0) > 0 },
            (if (abiertos == 1) "1 día sin salida" else "$abiertos días sin salida").takeIf { abiertos > 0 },
        ).joinToString(" · ")
    }

    fun monto(f: PrenominaFilaDto): String = when {
        centavos(f) > 0 -> Dinero.pesos(centavos(f))
        f.sueldoSemanal == null -> "Sin sueldo"
        else -> "Sin horas"
    }

    fun total(filas: List<PrenominaFilaDto>, elegidas: Set<Long>): Long = filas.filter { it.userId in elegidas }.sumOf(::centavos)

    fun aviso(filas: List<PrenominaFilaDto>): String? {
        val sinSueldo = filas.count { it.sueldoSemanal == null }
        val abiertos = filas.sumOf { it.openDays.orEmpty().size }
        return listOfNotNull(
            when (sinSueldo) {
                0 -> null
                1 -> "1 persona no tiene sueldo registrado."
                else -> "$sinSueldo personas no tienen sueldo registrado."
            },
            when (abiertos) {
                0 -> null
                1 -> "Hay 1 jornada con entrada y sin salida."
                else -> "Hay $abiertos jornadas con entrada y sin salida."
            },
        ).joinToString(" ").ifEmpty { null }
    }

    fun faltaPeriodo(desde: String, hasta: String): String? = when {
        desde.isBlank() || hasta.isBlank() -> "Elige el periodo: desde y hasta."
        hasta < desde -> "El periodo no puede terminar antes de empezar."
        else -> null
    }

    /** Qué quedó hecho y a quién no se le creó, con su nombre. */
    fun resultado(r: BorradoresCreadosDto, filas: List<PrenominaFilaDto>): String {
        val hechos = when (val n = r.created ?: 0) {
            0 -> "No se creó ningún borrador."
            1 -> "Se creó 1 borrador. Dirección lo revisa antes de pagar."
            else -> "Se crearon $n borradores. Dirección los revisa antes de pagar."
        }
        val saltados = r.skipped.orEmpty().map { s ->
            val nombre = filas.firstOrNull { it.userId == s.userId }?.nombre ?: "Una persona"
            if (s.reason.orEmpty().startsWith("ya tiene")) "$nombre ya tiene un pago en esas fechas." else "$nombre no tiene monto sugerido."
        }
        return (listOf(hechos) + saltados).joinToString("\n")
    }
}
