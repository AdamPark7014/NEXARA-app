package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ArticuloDto
import mx.nexara.mobile.nativeapp.data.api.ArticuloRequest
import mx.nexara.mobile.nativeapp.data.api.EmpaqueDeArticuloRequest

/**
 * Alta y corrección de un artículo del almacén, sin Android. Gemela de `ArticuloReglas.swift`; en la web, `lib/tipos-articulo.ts`.
 * El tipo decide cómo se cuenta y si lleva empaque. Las herramientas no van aquí: se dan de alta en Herramientas.
 */
object ArticuloRules {
    /** [empaque] nulo = no lleva. */
    enum class Tipo(val etiqueta: String, val ayuda: String, val unidad: String, val empaque: String?, val ejemplos: String) {
        EQUIPO("Equipo", "Se instala o se vende. Se cuenta por pieza.", "pz", null, ""),
        CONSUMIBLE("Consumible", "Se gasta. Se cuenta en piezas y se guarda por empaque.", "pz", "Empaque", "bote, bolsa, caja"),
        MEDIDA("Por medida", "Se mide en metros. Se guarda en bobina, rollo o tramo.", "m", "Presentación", "bobina, rollo, tramo"),
    }

    data class Formulario(
        val tipo: Tipo? = null,
        val nombre: String = "",
        val sku: String = "",
        val categoria: String = "",
        val empaque: String = "",
        val trae: String = "",
    )

    fun desde(a: ArticuloDto): Formulario {
        val tipo = Tipo.entries.firstOrNull { it.name == a.tipoArticulo?.trim()?.uppercase() }
        val empaque = a.packagings.orEmpty().firstOrNull().takeIf { tipo?.empaque != null }
        return Formulario(
            tipo = tipo,
            nombre = a.name.orEmpty().trim(),
            sku = a.sku.orEmpty().trim(),
            categoria = a.category.orEmpty().trim(),
            empaque = empaque?.nombre.orEmpty().trim(),
            trae = numero(empaque?.piezasPorUnidad.orEmpty())?.let(::legible).orEmpty(),
        )
    }

    private fun numero(texto: String): Double? = texto.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() && it > 0 }

    private fun legible(n: Double): String = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()

    /** Lo primero que falta, o null. [antes] es lo que ya tenía el artículo: null en un alta. */
    fun falta(f: Formulario, antes: Formulario?): String? {
        val tipo = f.tipo ?: return "Elige qué es: de eso depende cómo se cuenta"
        if (f.nombre.isBlank()) return "Escribe el nombre del artículo"
        // La API no quita la categoría ni el empaque: vaciarlos no haría nada y parecería que sí.
        if (antes != null && antes.categoria.isNotEmpty() && f.categoria.isBlank()) return "La categoría se cambia, no se quita: escribe otra"
        if (tipo.empaque == null) return null
        val nombre = f.empaque.trim()
        if (nombre.isEmpty() && f.trae.isBlank()) {
            return if (antes != null && antes.empaque.isNotEmpty()) "El empaque se cambia, no se quita: escribe otro" else null
        }
        if (nombre.isEmpty()) return "Escribe en qué viene: ${tipo.ejemplos}"
        if (numero(f.trae) == null) return if (tipo.unidad == "m") "Escribe cuántos metros trae" else "Escribe cuántas piezas trae"
        return null
    }

    /** «1 bote = 100 pz»; null mientras falte algo. */
    fun previa(f: Formulario): String? {
        val tipo = f.tipo?.takeIf { it.empaque != null } ?: return null
        val trae = numero(f.trae) ?: return null
        return f.empaque.trim().lowercase().takeIf { it.isNotEmpty() }?.let { "1 $it = ${legible(trae)} ${tipo.unidad}" }
    }

    /** En el alta van la unidad y la clave si la escribieron; al corregir, la unidad la ajusta la API y la clave no cambia. */
    fun cuerpo(f: Formulario, alta: Boolean): ArticuloRequest? {
        val tipo = f.tipo ?: return null
        val trae = numero(f.trae)
        val empaque = f.empaque.trim()
        return ArticuloRequest(
            name = f.nombre.trim(),
            tipoArticulo = tipo.name,
            sku = f.sku.trim().takeIf { alta && it.isNotEmpty() },
            category = f.categoria.trim().ifEmpty { null },
            unitName = tipo.unidad.takeIf { alta },
            empaque = if (tipo.empaque != null && empaque.isNotEmpty() && trae != null) EmpaqueDeArticuloRequest(empaque, trae) else null,
        )
    }

    /** Las que ya existen y contienen lo escrito, para no dar de alta «Cableado» y «cableados». */
    fun sugerencias(categorias: List<String>, escrito: String): List<String> {
        val q = escrito.trim()
        if (categorias.any { it.equals(q, ignoreCase = true) }) return emptyList()
        return categorias.filter { it.contains(q, ignoreCase = true) }.take(4)
    }

    /** Un artículo nuevo no sale en Inventario hasta tener existencias: se dice cómo darle entrada. */
    fun avisoDeAlta(a: ArticuloDto): String =
        "«${a.name.orEmpty()}» dado de alta con la clave ${a.sku.orEmpty()}. Para darle entrada, toca «Entrada» y búscalo por su nombre o su clave."
}
