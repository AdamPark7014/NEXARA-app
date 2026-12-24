package mx.nexara.mobile.nativeapp.ui.console.festivos

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.DiaFestivoDto
import mx.nexara.mobile.nativeapp.data.api.GuardarFestivoRequest

/** Lo que se está escribiendo de un día. Se guarda completo: el servidor lo reemplaza. */
data class BorradorFestivo(
    /** Día de la empresa que aún no existe: se eligen fecha y nombre. */
    val nuevo: Boolean,
    val deLey: Boolean,
    /** Dirección ya lo había marcado: se puede quitar. */
    val guardado: Boolean,
    val fecha: String,
    val nombre: String,
    val modo: String,
    val horaEntrada: String,
    val horaSalida: String,
    val soloAlgunos: Boolean,
    val personas: Set<Long>,
    val pagoDoble: Boolean,
    val avisar: Boolean,
    val nota: String,
)

/** Textos y reglas del calendario de festivos, los mismos que la web (`FestivosPanel.tsx`). Gemelo de `CalendarioFestivosReglas.swift`. */
object CalendarioFestivosRules {
    const val NO_SE_LABORA = "NO_SE_LABORA"
    const val HORARIO = "HORARIO"
    const val COMPLETA = "COMPLETA"
    const val NOMBRE_MAX = 120
    const val NOTA_MAX = 300
    const val DIAS_DE_AVISO = 3

    /** Modo, título y qué implica. */
    val MODOS = listOf(
        Triple(NO_SE_LABORA, "No se labora", "Descanso pagado para todos. Nadie checa ni recibe recordatorio."),
        Triple(HORARIO, "Con horario propio", "Medio día u horario corto. El retardo se mide con este horario."),
        Triple(COMPLETA, "Jornada completa", "Cada quien con su horario de siempre; solo cambia el pago."),
    )

    private val ES = Locale("es", "MX")
    private val HORA = Regex("^([01]\\d|2[0-3]):([0-5]\\d)$")

    fun fecha(texto: String?): LocalDate? = runCatching { LocalDate.parse(texto.orEmpty().take(10)) }.getOrNull()

    fun esFinDeSemana(fecha: String): Boolean =
        fecha(fecha)?.dayOfWeek.let { it == DayOfWeek.SATURDAY || it == DayOfWeek.SUNDAY }

    /** «lunes 16 de noviembre». */
    fun fechaLarga(fecha: String): String =
        fecha(fecha)?.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", ES))?.lowercase(ES) ?: fecha

    /** «lun 16 nov 2026»: la lista cruza de año. */
    fun fechaCorta(fecha: String?): String =
        fecha(fecha)?.format(DateTimeFormatter.ofPattern("EEE d MMM yyyy", ES))?.replace(".", "")?.lowercase(ES) ?: fecha.orEmpty()

    fun seLabora(f: DiaFestivoDto): Boolean = f.finDeSemana != true && (f.modo == HORARIO || f.modo == COMPLETA)

    fun comoSeTrabaja(f: DiaFestivoDto): String = when {
        f.finDeSemana == true -> "Cae en fin de semana"
        f.modo == HORARIO && f.horaEntrada != null && f.horaSalida != null -> "Se labora ${f.horaEntrada} a ${f.horaSalida}"
        f.modo == COMPLETA -> "Se labora completo"
        else -> "No se labora"
    }

    fun quienTrabaja(f: DiaFestivoDto): String {
        val n = f.personas.orEmpty().size
        return when {
            f.finDeSemana == true -> "Solo quien tenga guardia"
            !seLabora(f) -> "Todo el equipo descansa"
            n == 0 -> "Trabaja todo el equipo"
            n == 1 -> "Trabaja 1 persona, el resto descansa"
            else -> "Trabajan $n personas, el resto descansa"
        }
    }

    fun minutos(entrada: String, salida: String): Int? {
        fun m(v: String) = HORA.matchEntire(v)?.let { it.groupValues[1].toInt() * 60 + it.groupValues[2].toInt() }
        val e = m(entrada) ?: return null
        val s = m(salida) ?: return null
        return (s - e).takeIf { it > 0 }
    }

    fun borrador(f: DiaFestivoDto?, hoy: LocalDate): BorradorFestivo = BorradorFestivo(
        nuevo = f == null,
        deLey = f?.origen == "LEY",
        guardado = f?.guardado == true,
        fecha = f?.fecha?.take(10) ?: hoy.plusDays(1).toString(),
        nombre = f?.nombre.orEmpty(),
        modo = f?.modo ?: NO_SE_LABORA,
        horaEntrada = f?.horaEntrada ?: "10:00",
        horaSalida = f?.horaSalida ?: "14:00",
        soloAlgunos = !f?.personas.isNullOrEmpty(),
        personas = f?.personas.orEmpty().toSet(),
        pagoDoble = f?.pagoDoble ?: true,
        avisar = f?.avisar ?: true,
        nota = f?.nota.orEmpty(),
    )

    /** Por qué todavía no se puede guardar; null = listo. [existentes] son las fechas que ya están en el calendario. */
    fun falta(b: BorradorFestivo, hoy: LocalDate, existentes: Set<String>): String? {
        val dia = fecha(b.fecha) ?: return "Elige la fecha"
        val labora = !esFinDeSemana(b.fecha) && b.modo != NO_SE_LABORA
        return when {
            b.nuevo && dia.isBefore(hoy) -> "Elige un día de hoy en adelante"
            // Guardar encima reemplazaría sin avisar lo que ya se había decidido de ese día.
            b.nuevo && b.fecha in existentes -> "Ese día ya está en la lista: edítalo ahí"
            !b.deLey && b.nombre.isBlank() -> "Escribe el nombre del día"
            labora && b.modo == HORARIO && minutos(b.horaEntrada, b.horaSalida) == null -> "La salida va después de la entrada"
            labora && b.soloAlgunos && b.personas.isEmpty() -> "Elige quién trabaja"
            else -> null
        }
    }

    /** En fin de semana siempre es descanso: el servidor rechaza cualquier otro modo. */
    fun cuerpo(b: BorradorFestivo): GuardarFestivoRequest {
        val modo = if (esFinDeSemana(b.fecha)) NO_SE_LABORA else b.modo
        return GuardarFestivoRequest(
            nombre = b.nombre.trim().ifEmpty { null },
            modo = modo,
            horaEntrada = b.horaEntrada.takeIf { modo == HORARIO },
            horaSalida = b.horaSalida.takeIf { modo == HORARIO },
            personas = if (modo != NO_SE_LABORA && b.soloAlgunos) b.personas.sorted() else emptyList(),
            pagoDoble = b.pagoDoble,
            avisar = b.avisar,
            nota = b.nota.trim().ifEmpty { null },
        )
    }

    fun etiquetaQuitar(deLey: Boolean): String = if (deLey) "Volver a «no se labora»" else "Quitar el día"

    fun textoQuitar(b: BorradorFestivo): String =
        if (b.deLey) "El ${fechaLarga(b.fecha)} vuelve a ser descanso para todo el equipo."
        else "El ${fechaLarga(b.fecha)} deja de ser descanso: se trabaja como cualquier día."
}
