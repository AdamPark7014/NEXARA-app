package mx.nexara.mobile.nativeapp.ui.console.util

import java.text.Normalizer

/**
 * La búsqueda de las listas (Actividades, Viáticos, Vehículos, Aprobaciones): sin acentos ni mayúsculas, y con VARIAS palabras todas
 * tienen que aparecer (en el mismo campo o en distintos): «ana bomba» encuentra «Ana Pérez · Bomba de agua». Reglas puras; prueba:
 * `BuscarRulesTest`. Espejo iOS: el `localizedStandardContains` de cada lista.
 */
object BuscarRules {
    private val MARCAS = Regex("\\p{Mn}+")

    fun normalizar(texto: String?): String =
        Normalizer.normalize(texto.orEmpty(), Normalizer.Form.NFD).replace(MARCAS, "").lowercase().trim()

    /** Sin consulta (o solo espacios) todo coincide; con ella, cada palabra debe estar en algún campo. */
    fun coincide(consulta: String, campos: List<String?>): Boolean {
        val palabras = normalizar(consulta).split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (palabras.isEmpty()) return true
        val pajar = campos.joinToString(" ") { normalizar(it) }
        return palabras.all { pajar.contains(it) }
    }

    /** La lista filtrada por [consulta]; vacía la consulta devuelve la misma lista (sin copiarla). */
    fun <T> filtrar(lista: List<T>, consulta: String, campos: (T) -> List<String?>): List<T> =
        if (consulta.isBlank()) lista else lista.filter { coincide(consulta, campos(it)) }

    /** «Sin resultados para «ana»» (para el vacío de una lista filtrada). */
    fun sinResultados(consulta: String): String = "Nada coincide con «${consulta.trim()}»"
}
