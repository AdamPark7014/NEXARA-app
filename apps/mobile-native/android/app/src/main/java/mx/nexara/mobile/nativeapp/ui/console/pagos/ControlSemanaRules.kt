package mx.nexara.mobile.nativeapp.ui.console.pagos

import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.CierreSemanaDto
import mx.nexara.mobile.nativeapp.data.api.ControlSemanaDto
import mx.nexara.mobile.nativeapp.data.api.DescuentoControlDto
import mx.nexara.mobile.nativeapp.data.api.DiaControlDto
import mx.nexara.mobile.nativeapp.data.api.FilaControlDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/** Textos y candados de «Control de la semana». El dinero lo calcula el servidor. Espejo: `ControlSemanaReglas.swift`. */
object ControlSemanaRules {
    /** Los mismos que acepta el servidor. */
    val LUGARES = listOf("Oficina", "Foráneo", "Descanso", "Guardia", "Vacaciones", "Permiso", "Falta justificada", "Falta")

    fun cerrada(c: ControlSemanaDto): Boolean = c.semana?.estado.orEmpty().uppercase().startsWith("CERRAD")

    fun estado(c: ControlSemanaDto): String {
        val s = c.semana
        val quien = if (cerrada(c)) s?.cerradaPor?.nombre else s?.reabiertaPor?.nombre
        return when {
            cerrada(c) -> if (quien != null) "Cerrada por $quien" else "Semana cerrada"
            quien != null -> listOfNotNull("Reabierta por $quien", s?.reabiertaMotivo?.takeIf { it.isNotBlank() }).joinToString(": ")
            else -> "Abierta: todavía se puede corregir"
        }
    }

    fun tiempo(horas: Double?): String {
        val min = ((horas ?: 0.0) * 60).roundToInt()
        val h = min / 60
        val m = min % 60
        return when {
            h == 0 -> "$m min"
            m == 0 -> "$h h"
            else -> "$h h $m min"
        }
    }

    fun detalleDia(d: DiaControlDto): String {
        val base = when {
            // «Sin registro» en su descanso sonaba a que le faltaba algo.
            d.entrada.isNullOrBlank() && d.lugar == "Descanso" && d.falta != true ->
                d.festivo?.let { f -> "Festivo" + (f.nombre?.takeIf { it.isNotBlank() }?.let { ": $it" } ?: "") } ?: "No le tocaba trabajar"
            d.entrada.isNullOrBlank() && d.porDecidir == true -> "Sin checada · RH decide si es falta"
            d.entrada.isNullOrBlank() -> "Sin registro"
            d.salida.isNullOrBlank() -> "Entró ${d.entrada}, sin salida"
            else -> "${d.entrada} a ${d.salida} · ${tiempo(d.horas)}"
        }
        if (d.lugarOrigen != "manual") return base
        return "$base · Lo cambió ${d.ajuste?.por?.takeIf { it.isNotBlank() } ?: "alguien del equipo"}"
    }

    fun porAceptar(f: FilaControlDto): List<DescuentoControlDto> =
        f.descuentos.orEmpty().filter { it.sugerido == true && it.aceptado != true }

    fun detalleDescuento(d: DescuentoControlDto): String = when {
        d.sugerido != true -> "Agregado a mano"
        d.aceptado == true -> "Sugerido, ya aceptado"
        else -> "Sugerido: no resta hasta aceptarlo"
    }

    /** La semana en una línea: «9 personas · 28 faltas · 320 h trabajadas · 2 descuentos por aceptar». */
    fun resumenEquipo(filas: List<FilaControlDto>): String {
        val porDecidir = filas.sumOf(::sinDecidir)
        val faltas = filas.sumOf { it.faltas ?: 0 } - porDecidir
        val horas = filas.filter { !it.dias.isNullOrEmpty() }.sumOf { it.horasTotales ?: 0.0 }
        val pendientes = filas.sumOf { porAceptar(it).size }
        return listOfNotNull(
            if (filas.size == 1) "1 persona" else "${filas.size} personas",
            when (faltas) {
                0 -> "sin faltas".takeIf { porDecidir == 0 }
                1 -> "1 falta"
                else -> "$faltas faltas"
            },
            "$porDecidir por decidir".takeIf { porDecidir > 0 },
            if (horas > 0) "${tiempo(horas)} trabajadas" else null,
            when (pendientes) {
                0 -> null
                1 -> "1 descuento por aceptar"
                else -> "$pendientes descuentos por aceptar"
            },
        ).joinToString(" · ")
    }

    /** Días sin registro que nadie ha decidido: todavía no son faltas. */
    private fun sinDecidir(f: FilaControlDto): Int = f.dias.orEmpty().count { it.falta == true && it.porDecidir == true }.coerceAtMost(f.faltas ?: 0)

    fun faltaDecidir(f: FilaControlDto): Boolean = sinDecidir(f) > 0

    /** Para cerrar la semana: primero la gente con algo por decidir; el resto, en el orden del servidor. */
    fun porDecidirPrimero(filas: List<FilaControlDto>): List<FilaControlDto> = filas.sortedBy { if (faltaDecidir(it)) 0 else 1 }

    /** Quien faltó va primero, luego lo que falta decidir: es lo que RH viene a revisar. Sin los vacíos. */
    fun porFaltas(filas: List<FilaControlDto>): List<Pair<String, List<FilaControlDto>>> {
        val (conFalta, resto) = filas.partition { (it.faltas ?: 0) > sinDecidir(it) }
        val (porDecidir, sinFalta) = resto.partition { sinDecidir(it) > 0 }
        // Quien no checa entrada no «cumplió sin faltas»: no hay con qué saberlo.
        val (noChecan, cumplieron) = sinFalta.partition { it.noRegistraEntrada == true }
        return listOf("Con faltas" to conFalta, "Por decidir" to porDecidir, "Sin faltas" to cumplieron, "No checan entrada" to noChecan).filter { it.second.isNotEmpty() }
    }

    /** Lo que se lee a la derecha del día. Una falta sin decidir todavía no es falta. */
    fun lugar(d: DiaControlDto): String = when {
        d.porDecidir == true -> "Por decidir"
        d.festivo != null && d.lugar == "Descanso" -> "Festivo"
        else -> d.lugar ?: "Sin dato"
    }

    /** «Faltó lun y mié · sin checada mar, por decidir»: qué días, que es lo que RH corrige. Null si no vienen los días o son más de cinco. */
    fun diasDeFalta(f: FilaControlDto): String? {
        val dias = f.dias.orEmpty().filter { it.falta == true }.mapNotNull { d ->
            runCatching { java.time.LocalDate.parse(d.fecha.orEmpty().take(10)) }.getOrNull()?.let { SEMANA[it.dayOfWeek.value - 1] to (d.porDecidir == true) }
        }
        if (dias.isEmpty() || dias.size > 5 || dias.size != (f.faltas ?: 0)) return null
        val (sinDecidir, decididas) = dias.partition { it.second }
        return listOfNotNull(
            decididas.takeIf { it.isNotEmpty() }?.let { "Faltó " + enLista(it.map { d -> d.first }) },
            sinDecidir.takeIf { it.isNotEmpty() }?.let { "sin checada " + enLista(it.map { d -> d.first }) + ", por decidir" },
        ).joinToString(" · ").replaceFirstChar { it.uppercase() }
    }

    private fun enLista(dias: List<String>): String = if (dias.size == 1) dias[0] else dias.dropLast(1).joinToString(", ") + " y " + dias.last()

    private val SEMANA = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")

    fun resumenPersona(f: FilaControlDto): String {
        val faltas = f.faltas ?: 0
        val pendientes = porAceptar(f).size
        return listOfNotNull(
            diasDeFalta(f) ?: when (faltas) {
                0 -> if (f.noRegistraEntrada == true) "No registra entrada" else "Sin faltas"
                1 -> "1 falta"
                else -> "$faltas faltas"
            },
            // A contabilidad el servidor no le manda los días: sin ellos «0 min» sería falso.
            tiempo(f.horasTotales).takeIf { !f.dias.isNullOrEmpty() && (f.horasTotales ?: 0.0) > 0 }?.let { "$it trabajadas" },
            when (pendientes) {
                0 -> null
                1 -> "1 descuento por aceptar"
                else -> "$pendientes descuentos por aceptar"
            },
        ).joinToString(" · ")
    }

    fun faltaDescuento(concepto: String, importe: String): String? = when {
        concepto.trim().length < 3 -> "Escribe de qué es el descuento"
        (Dinero.parsearCentavos(importe) ?: 0L) <= 0L -> "Escribe cuánto se descuenta"
        else -> null
    }

    fun faltaAjuste(importe: String, motivo: String): String? = when {
        (Dinero.parsearCentavos(importe) ?: 0L) <= 0L -> "Escribe de cuánto es el ajuste"
        motivo.trim().length < 5 -> "Escribe el motivo (mínimo 5 letras)"
        else -> null
    }

    fun faltaReabrir(motivo: String): String? =
        if (motivo.trim().length < 10) "Explica por qué se reabre (mínimo 10 letras)" else null

    /** Lo que va a pasar al cerrar, antes de confirmarlo. */
    fun textoCierre(filas: List<FilaControlDto>): String {
        val conPago = filas.count { it.pago?.id != null }
        val nuevos = filas.filter { it.pago?.id == null && PagoSemanalRules.centavos(it.total) > 0 }
        val sinMonto = filas.size - conPago - nuevos.size
        val extra = filas.sumOf { it.extrasMinutosPendientes ?: 0 }
        val sugeridos = filas.sumOf { porAceptar(it).size }
        val total = nuevos.sumOf { PagoSemanalRules.centavos(it.total) }
        val sinDecidir = filas.sumOf { f -> f.dias.orEmpty().count { it.porDecidir == true } }
        return listOfNotNull(
            when (sinDecidir) {
                0 -> null
                1 -> "Hay 1 falta por decidir."
                else -> "Hay $sinDecidir faltas por decidir."
            },
            when (nuevos.size) {
                0 -> "No se crea ningún pago nuevo."
                1 -> "Se crea 1 pago en borrador por ${Dinero.pesos(total)}."
                else -> "Se crean ${nuevos.size} pagos en borrador por ${Dinero.pesos(total)}."
            },
            if (conPago > 0) "${personas(conPago)} ya ${if (conPago == 1) "tiene" else "tienen"} su pago: no se duplica." else null,
            if (sinMonto > 0) "${personas(sinMonto)} sin monto a pagar." else null,
            if (extra > 0) "${tiempo(extra / 60.0)} extra sin aprobar no entran." else null,
            when (sugeridos) {
                0 -> null
                1 -> "1 descuento sugerido sin aceptar no se aplica."
                else -> "$sugeridos descuentos sugeridos sin aceptar no se aplican."
            },
            "Después ya no se puede corregir, salvo que se reabra con un motivo.",
        ).joinToString(" ")
    }

    fun resultadoCierre(r: CierreSemanaDto): String {
        val creados = r.creados ?: 0
        val actualizados = r.actualizados ?: 0
        val errores = r.errores ?: 0
        return listOfNotNull(
            when (creados) {
                0 -> "Semana cerrada, sin pagos nuevos."
                1 -> "Semana cerrada: se creó 1 pago en borrador."
                else -> "Semana cerrada: se crearon $creados pagos en borrador."
            },
            when (actualizados) {
                0 -> null
                1 -> "1 borrador que ya existía se actualizó."
                else -> "$actualizados borradores que ya existían se actualizaron."
            },
            if (errores > 0) "${personas(errores)} con error: revisa la lista de pagos." else null,
        ).joinToString(" ")
    }

    private fun personas(n: Int) = if (n == 1) "1 persona" else "$n personas"
}
