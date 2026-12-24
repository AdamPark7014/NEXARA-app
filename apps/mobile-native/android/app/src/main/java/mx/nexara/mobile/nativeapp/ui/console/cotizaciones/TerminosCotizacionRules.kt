package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.EditarCotizacionBody

/**
 * Los términos y las condiciones que salen en el PDF, como en «04 Propuesta económica» de la web. iOS:
 * `TerminosCotizacionRules.swift`. Los del segmento los arma el servidor; aquí solo viaja lo reescrito: los términos en
 * `note`, con su título, y entrega, garantía y vigencia en `opciones.condiciones`.
 */
object TerminosCotizacionRules {

    /** [base] es lo que sale si no se reescribe. */
    data class Termino(val clave: String, val titulo: String, val base: String, val texto: String) {
        val editado: Boolean get() = texto.trim() != base.trim()
    }

    /** En el orden en que se guardan; los títulos son los que lee el servidor. */
    private val TITULOS = linkedMapOf(
        "pago" to "Forma de pago",
        "alcance" to "Alcance de la cotización",
        "noIncluye" to "No incluye",
        "disponibilidad" to "Disponibilidad",
        "otras" to "Otras condiciones",
    )
    private val CONDICIONES = linkedMapOf("entrega" to "tiempoEntrega", "garantia" to "garantia", "vigencia" to "vigencia")

    const val ENTREGA = "15 días naturales, o según disponibilidad de inventario al confirmar el pedido."
    const val GARANTIA = "La otorgada por el fabricante."
    const val AVISO_GUARDADO = "Términos guardados."
    const val AVISO_ANTICIPO = "El anticipo está en 0 %, pero este texto todavía menciona un anticipo y así saldrá en el PDF."

    fun terminos(d: CotizacionDetalleDto): List<Termino> {
        val base = d.terminosBase?.partes.orEmpty().filter { it.clave in TITULOS }
        val hoy = d.terminos?.partes.orEmpty().associate { it.clave to it.texto.orEmpty() }
        val claves = base.mapNotNull { it.clave } + TITULOS.keys.filter { c -> base.none { it.clave == c } }
        val propios = claves.map { clave ->
            val b = base.firstOrNull { it.clave == clave }
            // Uno que está en el segmento y no en el PDF se vació a propósito.
            Termino(clave, b?.titulo ?: TITULOS.getValue(clave), b?.texto.orEmpty(), hoy[clave].orEmpty())
        }
        val c = condiciones(d)
        fun condicion(clave: String, titulo: String, omision: String) =
            Termino(clave, titulo, omision, c[CONDICIONES[clave]]?.toString()?.trim()?.ifEmpty { null } ?: omision)
        return propios + listOf(
            condicion("entrega", "Tiempo de entrega", d.deliveryTime?.trim()?.ifEmpty { null } ?: ENTREGA),
            condicion("garantia", "Garantía", GARANTIA),
            condicion("vigencia", "Vigencia", vigencia(d.issueDate, d.validUntil)),
        )
    }

    /** Apagados en «Personalizar» solo quedan la forma de pago y las condiciones. */
    fun incluidos(d: CotizacionDetalleDto): Boolean = mapa(d.opciones?.get("secciones"))["terminos"] != false

    fun visibles(lista: List<Termino>, incluidos: Boolean): List<Termino> =
        if (incluidos) lista else lista.filter { it.clave == "pago" || it.clave in CONDICIONES }

    /** Solo lo que cambió; null = nada. Una condición vacía vuelve a la de siempre; un término vacío no se imprime. */
    fun cuerpo(d: CotizacionDetalleDto, lista: List<Termino>, incluidos: Boolean): EditarCotizacionBody? {
        val antes = terminos(d).associateBy { it.clave }
        val cambios = lista.filter { it.texto.trim() != antes[it.clave]?.texto?.trim() }.map { it.clave }
        val note = if (cambios.any { it in TITULOS }) escribir(lista) else null
        val opciones = if (cambios.any { it in CONDICIONES } || incluidos != incluidos(d)) {
            val nuevas = lista.filter { it.clave in cambios && it.clave in CONDICIONES }
                .associate { CONDICIONES.getValue(it.clave) to if (it.editado) it.texto.trim() else "" }
            d.opciones.orEmpty() + mapOf(
                "condiciones" to (condiciones(d) + nuevas),
                "secciones" to (mapa(d.opciones?.get("secciones")) + ("terminos" to incluidos)),
            )
        } else {
            null
        }
        if (note == null && opciones == null) return null
        return EditarCotizacionBody(versionEsperada = d.updatedAt, note = note, opciones = opciones)
    }

    /** `Título:` y debajo el texto. Uno vaciado va con el título solo, para que el PDF no regrese el del segmento. */
    fun escribir(lista: List<Termino>): String = TITULOS.mapNotNull { (clave, titulo) ->
        val t = lista.firstOrNull { it.clave == clave }?.takeIf { it.editado } ?: return@mapNotNull null
        val texto = t.texto.replace("\r\n", "\n").replace('\r', '\n').trim()
        if (texto.isNotEmpty()) "$titulo:\n$texto" else "$titulo:".takeIf { clave != "otras" }
    }.joinToString("\n\n")

    /** Con el anticipo en 0, un texto que todavía lo menciona sale tal cual. */
    fun mencionaAnticipo(d: CotizacionDetalleDto, t: Termino): Boolean =
        d.depositPercent?.toDoubleOrNull() == 0.0 && d.segmento != "LICITACION" && t.editado && t.texto.contains("anticipo", ignoreCase = true)

    fun vigencia(emitida: String?, vence: String?): String {
        val desde = dia(emitida)
        val hasta = dia(vence)
        val dias = if (desde != null && hasta != null) ChronoUnit.DAYS.between(desde, hasta) else 0
        if (hasta == null || dias <= 0) return "La de la fecha de validez."
        return "$dias días naturales (vence el %02d/%02d/%d)".format(hasta.dayOfMonth, hasta.monthValue, hasta.year)
    }

    /** «2 partidas cuestan distinto hoy en CT» y la mayor diferencia. null = nada cambió. */
    fun avisoDeCostos(diferencias: List<Double>): Pair<String, String>? {
        val mayor = diferencias.filter { it.isFinite() }.maxByOrNull { Math.abs(it) } ?: return null
        val titulo = if (diferencias.size == 1) "1 partida cuesta distinto hoy en CT" else "${diferencias.size} partidas cuestan distinto hoy en CT"
        return titulo to "La mayor diferencia: ${if (mayor >= 0) "+" else "−"}${Math.round(Math.abs(mayor) * 100)} %"
    }

    private fun dia(s: String?): LocalDate? = s?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
    private fun mapa(v: Any?): Map<String, Any?> = (v as? Map<*, *>).orEmpty().entries.associate { it.key.toString() to it.value }
    private fun condiciones(d: CotizacionDetalleDto): Map<String, Any?> = mapa(d.opciones?.get("condiciones"))
}
