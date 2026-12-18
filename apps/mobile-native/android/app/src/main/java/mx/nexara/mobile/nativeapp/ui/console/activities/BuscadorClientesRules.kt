package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.SalesClientDto

/**
 * El buscador de «Cliente» al asignar con formato (Adam, 18-12-2026: «¿por qué no aparece nada?»). Antes la lista salía
 * solo al escribir dos letras y, sin coincidencias, no decía nada. Ahora enseña los clientes recientes de las tres listas
 * (proyecto, servicio y comercial), cada uno con su etiqueta, y dice por qué está vacío. Espejo de iOS.
 */
object BuscadorClientesRules {
    const val MAXIMO = 8

    private fun normal(s: String?): String =
        Normalizer.normalize(s.orEmpty(), Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase().trim()

    private fun inactivo(c: SalesClientDto) = normal(c.status) in setOf("inactivo", "inactiva", "inactive")

    /** Sin texto: los más recientes (la API ya los manda así). Con texto: por nombre o razón social, sin acentos. */
    fun opciones(clientes: List<SalesClientDto>, texto: String, maximo: Int = MAXIMO): List<SalesClientDto> {
        val activos = clientes.filterNot(::inactivo)
        val q = normal(texto)
        if (q.isEmpty()) return activos.take(maximo)
        return activos.filter { normal(it.name).contains(q) || normal(it.legalName).contains(q) }.take(maximo)
    }

    /** «Proyecto · Servicio», en el orden de las áreas; null si no trae lista. */
    fun etiqueta(c: SalesClientDto): String? {
        val raw = c.sectorNames.map { it.uppercase() }.toSet()
        val partes = listOf("PROYECTO" to "Proyecto", "CORPORATIVO" to "Servicio", "COMERCIAL" to "Comercial")
            .filter { it.first in raw }.map { it.second }
        return partes.joinToString(" · ").ifEmpty { null }
    }

    /** Por qué no sale nadie; null si hay opciones. */
    fun vacio(clientes: List<SalesClientDto>, texto: String): String? = when {
        clientes.isEmpty() -> "No se pudieron cargar los clientes. Revisa la señal y vuelve a abrir."
        opciones(clientes, texto).isEmpty() -> "Ningún cliente coincide con «${texto.trim()}»."
        else -> null
    }
}
