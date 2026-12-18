package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.FlujoProyectoDto

/**
 * Cada paso del proyecto se asigna como actividad (Adam, 18-12-2026; web 89e736cc4): «el paso de levantamiento es como
 * una actividad donde asignas gente y deben documentar lo que les indiques, y debes poder hacerlo con IA».
 */
object PasoAsignableRules {
    val NOMBRE: Map<String, String> = linkedMapOf(
        "levantamiento" to "Levantamiento",
        "planos" to "Planos",
        "cronologia" to "Instalación",
        "cierre" to "Cierre y entrega",
    )

    /** El paso que toca, si se trabaja como actividad y todavía no tiene una (igual que la web). */
    fun pasoActual(flujo: FlujoProyectoDto?): String? {
        val clave = flujo?.actual ?: return null
        if (clave !in NOMBRE) return null
        val paso = flujo.pasos?.firstOrNull { it.clave == clave }
        if (clave == "levantamiento" && paso?.detalle?.contains("programado", ignoreCase = true) == true) return null
        return clave
    }

    fun tituloInicial(paso: String, proyecto: String?): String =
        "${NOMBRE[paso] ?: paso}: ${proyecto.orEmpty()}".trim().take(200)

    /** Una cosa por renglón, con «• » al frente, sin renglones vacíos (lo mismo que manda la web). */
    fun indicacionesComoTexto(texto: String): String? =
        texto.lines()
            .map { it.replace(Regex("^[•\\-*]\\s*"), "").trim() }
            .filter { it.isNotEmpty() }
            .joinToString("\n") { "• $it" }
            .ifEmpty { null }
}
