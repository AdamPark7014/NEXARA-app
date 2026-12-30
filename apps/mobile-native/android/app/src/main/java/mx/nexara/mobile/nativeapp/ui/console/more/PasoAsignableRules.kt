package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.FlujoProyectoDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto
import mx.nexara.mobile.nativeapp.ui.console.activities.TipoActividadDto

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

    /** Los tipos que son un paso del proyecto: tienen lista de qué documentar (y la redacta la IA). */
    private val TIPO_DE_PASO = mapOf(
        "levantamiento" to "proyectos.levantamiento", "planos" to "proyectos.planos", "cierre" to "proyectos.cierre",
    )

    fun tipoDePaso(paso: String?): String? = TIPO_DE_PASO[paso]

    fun pasoDeTipo(clave: String?): String? = TIPO_DE_PASO.entries.firstOrNull { it.value == clave }?.key

    /** Lo que se puede hacer dentro de un proyecto, el levantamiento incluido (Adam, 24-12-2026). */
    fun tiposDeProyecto(catalogo: CatalogoTiposDto?): List<TipoActividadDto> = catalogo?.tipos.orEmpty().filter { it.area == "proyectos" }

    /** «Levantamiento: Plaza Norte»; vacío si el tipo no trae arranque (una instalación), para que se escriba. */
    fun tituloDeTipo(tipo: TipoActividadDto?, proyecto: String?): String =
        tipo?.titulo?.let { "$it${proyecto.orEmpty()}".take(200) }.orEmpty()

    /** El arranque cambia con el tipo mientras no se haya escrito algo propio. */
    fun tituloAlCambiarTipo(actual: String, antes: TipoActividadDto?, nuevo: TipoActividadDto?, proyecto: String?): String =
        if (actual.isBlank() || actual == tituloDeTipo(antes, proyecto)) tituloDeTipo(nuevo, proyecto) else actual

    /** El paso que toca, si se trabaja como actividad y todavía no tiene una (igual que la web). */
    fun pasoActual(flujo: FlujoProyectoDto?, actividades: Int = 0): String? {
        val clave = flujo?.actual ?: return null
        if (clave !in NOMBRE) return null
        val paso = flujo.pasos?.firstOrNull { it.clave == clave }
        if (clave == "levantamiento" && paso?.detalle?.contains("programado", ignoreCase = true) == true) return null
        // Con el trabajo ya repartido, «Toca: instalación» pedía asignar lo que ya está en curso o por revisar.
        if (clave == "cronologia" && actividades > 0) return null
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
