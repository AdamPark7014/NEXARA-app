package mx.nexara.mobile.nativeapp.ui.console.incidencias

import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.DecidirIncidenciaBody
import mx.nexara.mobile.nativeapp.data.api.IncidenciaDetalleDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaFilaDto
import mx.nexara.mobile.nativeapp.data.api.OpcionIncidenciaDto

/**
 * Cómo se lee y qué pide cada incidencia (24-12-2026). Qué procede lo decide el servidor. Gemela de
 * `IncidenciasRhReglas.swift`; mismos textos que la web (`PanelIncidencia`, `QueProcede`).
 */
object IncidenciasRhRules {
    const val POR_DECIDIR = "POR_DECIDIR"
    const val CON_DIRECCION = "CON_DIRECCION"
    const val MINIMO_VERSION = 5
    const val TOPE_VERSION = 2000
    const val MINIMO_MOTIVO = 3

    /** Las que pueden esperar a que alguien decida qué procede; lo demás es un dato de nómina. */
    fun seDecide(tipo: String): Boolean = tipo == "RETARDO" || tipo == "FALTA_INJUSTIFICADA" || tipo == "OTRO"

    /** [conDia]: si cada renglón dice su día; agrupadas por día ya lo dice el título. */
    data class Grupo(val titulo: String, val filas: List<IncidenciaFilaDto>, val conDia: Boolean = true)

    /** Desde cuántas se separan por día: siete renglones iguales no se distinguían. */
    private const val MINIMO_POR_DIA = 5

    fun porDia(g: Grupo, hoy: LocalDate): List<Grupo> {
        if (g.filas.size < MINIMO_POR_DIA || g.filas.any { it.fecha.isNullOrBlank() }) return listOf(g)
        return g.filas.groupBy { it.fecha.orEmpty().take(10) }.toSortedMap(reverseOrder())
            .map { (dia, filas) -> Grupo("${g.titulo} · ${cuando(dia, hoy)}", filas, conDia = false) }
    }

    /** Primero lo que espera a quien mira (nunca lo suyo), luego lo que espera a otra persona y al final lo cerrado. */
    fun grupos(filas: List<IncidenciaFilaDto>, autoriza: Boolean, yo: Long?): List<Grupo> {
        fun meToca(f: IncidenciaFilaDto) = f.persona?.id != yo &&
            (f.situacion?.clave == POR_DECIDIR || (autoriza && f.situacion?.clave == CON_DIRECCION))
        val abierta = { f: IncidenciaFilaDto -> f.situacion?.clave == POR_DECIDIR || f.situacion?.clave == CON_DIRECCION }
        return listOf(
            Grupo("Te toca decidir", filas.filter(::meToca)),
            Grupo("En espera", filas.filter { !meToca(it) && abierta(it) }),
            Grupo("Cerradas", filas.filter { !abierta(it) }),
        ).filter { it.filas.isNotEmpty() }
    }

    private val ES = Locale("es", "MX")
    private val ZONA = ZoneId.of("America/Mexico_City")

    /** «Hoy», «Ayer», «Lun 14», o «Lun 14 nov» si es de otro mes. */
    fun cuando(dia: String?, hoy: LocalDate): String {
        val d = runCatching { LocalDate.parse(dia.orEmpty().take(10)) }.getOrNull() ?: return ""
        if (d == hoy) return "Hoy"
        if (d == hoy.minusDays(1)) return "Ayer"
        val mes = if (YearMonth.from(d) == YearMonth.from(hoy)) "" else " " + texto(d, "MMM") + if (d.year == hoy.year) "" else " ${d.year}"
        return mayuscula(texto(d, "EEE")) + " ${d.dayOfMonth}$mes"
    }

    private fun texto(d: LocalDate, patron: String) = d.format(DateTimeFormatter.ofPattern(patron, ES)).replace(".", "")

    private fun mayuscula(t: String) = t.replaceFirstChar { it.uppercase(ES) }

    /** «Hoy 9:30», «Mar 15 18:05». */
    fun momento(iso: String?, hoy: LocalDate): String {
        val t = runCatching { Instant.parse(iso.orEmpty()).atZone(ZONA) }.getOrNull() ?: return ""
        return "${cuando(t.toLocalDate().toString(), hoy)} ${hora(iso)}"
    }

    fun hora(iso: String?): String =
        runCatching { Instant.parse(iso.orEmpty()).atZone(ZONA).format(DateTimeFormatter.ofPattern("H:mm")) }.getOrDefault("")

    fun nombreDelMes(mes: YearMonth, hoy: LocalDate): String =
        mayuscula(texto(mes.atDay(1), "MMMM")) + if (mes.year == hoy.year) "" else " ${mes.year}"

    fun primerNombre(nombre: String?): String = nombre.orEmpty().trim().split(Regex("\\s+")).first()

    /** «Israel, David y tú». */
    fun enLista(nombres: List<String>): String {
        if (nombres.size < 2) return nombres.joinToString("")
        val ultimo = nombres.last()
        val y = if (Regex("^h?i(?!e)", RegexOption.IGNORE_CASE).containsMatchIn(ultimo)) "e" else "y"
        return "${nombres.dropLast(1).joinToString(", ")} $y $ultimo"
    }

    fun quienesLaVen(d: IncidenciaDetalleDto): String? = d.laVen.orEmpty().takeIf { it.isNotEmpty() }
        ?.let { l -> "La ven ${enLista(l.map { if (it == "tú" || it == "Dirección") it else primerNombre(it) })}." }

    // ── Qué procede ──────────────────────────────────────────────────────────

    data class Campo(val etiqueta: String, val pista: String?, val minimo: Int)

    fun conMonto(o: OpcionIncidenciaDto?): Boolean = o?.clave == "DESCUENTO" && o.causa == "ADEUDO"

    fun campo(o: OpcionIncidenciaDto): Campo = when {
        o.clave == "JUSTIFICADA" -> Campo("Por qué se justifica", "Queda en Asistencia y en su expediente.", 10)
        conMonto(o) -> Campo("De qué es el adeudo", null, 5)
        o.clave == "LLAMADA_ATENCION" -> Campo("Qué se agrega en la hoja (opcional)", "Lo que pasó ya va escrito.", 0)
        else -> Campo("Nota (opcional)", null, 0)
    }

    fun monto(texto: String): Double? = texto.trim().replace(",", "").removePrefix("$").toDoubleOrNull()?.takeIf { it > 0 }

    /** Qué falta para guardar la medida; null = nada. [actual]: la que ya tiene, elegir la misma no cambia nada. */
    fun falta(o: OpcionIncidenciaDto?, actual: String?, nota: String, monto: String): String? {
        if (o == null || o.clave == actual || o.noProcede != null) return "Elige qué procede"
        if (conMonto(o) && monto(monto) == null) return "Escribe de cuánto es"
        val c = campo(o)
        return if (nota.trim().length < c.minimo) "${c.etiqueta}: al menos ${c.minimo} letras" else null
    }

    fun cuerpo(o: OpcionIncidenciaDto, nota: String, monto: String) = DecidirIncidenciaBody(
        medida = o.clave.orEmpty(),
        nota = nota.trim().ifEmpty { null },
        monto = if (conMonto(o)) monto(monto) else null,
        causa = if (o.clave == "DESCUENTO") o.causa else null,
    )

    fun accion(o: OpcionIncidenciaDto?, autoriza: Boolean): String = when {
        o?.clave != "DESCUENTO" -> "Guardar"
        autoriza -> "Descontar"
        else -> "Mandar a Dirección"
    }

    fun hecho(medida: String?, autoriza: Boolean): String = when (medida) {
        "SOLO_REGISTRO" -> "Queda en su expediente."
        "LLAMADA_ATENCION" -> "La hoja quedó lista en «Medidas» para que la firme de enterado."
        "DESCUENTO" -> if (autoriza) "El descuento ya está en su nómina." else "Dirección ya tiene el descuento por aprobar."
        "JUSTIFICADA" -> "Quedó justificada también en Asistencia."
        else -> "Quedó sin efecto."
    }

    /** Lo que Recursos Humanos capturó con monto (un préstamo) no es un castigo: solo falta que entre a la nómina. */
    fun soloCaptura(d: IncidenciaDetalleDto): Boolean = d.decision?.clave != "DESCUENTO"

    fun decidido(d: IncidenciaDetalleDto, pesos: (Double) -> String): String? {
        val x = d.decision ?: return null
        val que = when (x.clave) {
            "SOLO_REGISTRO" -> "Solo queda registrada."
            "LLAMADA_ATENCION" -> "Llamada de atención por escrito."
            "DESCUENTO" -> "Descuento."
            "JUSTIFICADA" -> "Falta justificada."
            else -> "Sin efecto."
        }
        val monto = (x.montoPropuesto ?: d.monto)?.takeIf { x.clave != "SIN_EFECTO" }
        val cuanto = when {
            monto != null -> "${pesos(monto)}."
            x.causa == "DIA_NO_TRABAJADO" && x.direccion?.por == null -> "El día que no trabajó."
            else -> null
        }
        return listOfNotNull(que, cuanto, x.nota?.trim()?.ifEmpty { null }).joinToString(" ")
    }

    fun quienDecidio(d: IncidenciaDetalleDto, hoy: LocalDate): String? {
        val x = d.decision ?: return null
        val quien = x.por?.let { "$it, ${momento(x.at, hoy).lowercase(ES)}".trimEnd(' ', ',') + "." }
            ?: "Quedó así al llegar; nadie tuvo que decidirla."
        val direccion = when {
            x.direccion?.por != null -> "Lo aprobó ${x.direccion.por}."
            d.situacion?.clave != CON_DIRECCION -> null
            soloCaptura(d) -> "Falta que Dirección lo pase a la nómina."
            else -> "Falta que Dirección lo autorice."
        }
        return listOfNotNull(quien, direccion).joinToString(" ")
    }

    fun hoja(estado: String?): String? = when (estado) {
        "BORRADOR" -> "La hoja está lista; falta entregársela."
        "NOTIFICADA" -> "Ya se le entregó; falta su firma."
        "FIRMADA" -> "Ya la firmó de enterado."
        "CERRADA" -> "Firmada y cerrada."
        "ANULADA" -> "La hoja se anuló."
        else -> null
    }

    fun faltaVersion(texto: String): String? = when {
        texto.trim().length < MINIMO_VERSION -> "Cuenta qué pasó (mínimo 5 letras)"
        texto.trim().length > TOPE_VERSION -> "Escribe hasta 2,000 letras"
        else -> null
    }

    /** Qué hay de su versión cuando todavía no la escribe. */
    fun sinVersion(d: IncidenciaDetalleDto, mia: Boolean): String {
        val abierta = d.situacion?.clave == POR_DECIDIR
        return when {
            d.version?.pedidaAt != null -> if (abierta) "Aún no responde." else "No respondió."
            !abierta -> "No la escribió."
            mia -> "Aún no la escribes."
            else -> "No se le ha pedido."
        }
    }

    fun cuenta(d: IncidenciaDetalleDto): String {
        val n = d.en90Dias ?: 0
        return "${if (n == 1) "1 incidencia" else "$n incidencias"} en 90 días · ${d.delMismoTipo ?: 0} del mismo tipo"
    }
}
