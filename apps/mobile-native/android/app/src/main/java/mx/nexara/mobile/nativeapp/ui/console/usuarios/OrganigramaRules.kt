package mx.nexara.mobile.nativeapp.ui.console.usuarios

import java.text.Collator
import java.text.Normalizer
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.PersonaOrgDto

/** Quién reporta a quién, como la lista de `/erp/organigrama` en pantalla angosta. iOS `OrganigramaRules`. */
object OrganigramaRules {
    /** Con más gente que esta hace falta buscar. */
    const val CON_BUSQUEDA = 12

    /** Más sangría que esta deja el nombre sin espacio en el teléfono. */
    const val NIVEL_MAXIMO = 4

    data class Fila(val persona: PersonaOrgDto, val nivel: Int, val alLadoDe: String?)

    /** Cada persona seguida de su gente. */
    fun filas(raices: List<PersonaOrgDto>): List<Fila> {
        val nombres = HashMap<Long, String>()
        fun nombrar(p: PersonaOrgDto) {
            nombres[p.id] = p.nombre.orEmpty()
            p.children.orEmpty().forEach(::nombrar)
        }
        raices.forEach(::nombrar)
        val salida = mutableListOf<Fila>()
        fun agregar(p: PersonaOrgDto, nivel: Int) {
            salida += Fila(p, minOf(nivel, NIVEL_MAXIMO), p.lateralDeId?.let { nombres[it] })
            p.children.orEmpty().forEach { agregar(it, nivel + 1) }
        }
        raices.forEach { agregar(it, 0) }
        return salida
    }

    /** Al buscar se quita la sangría: lo que sale ya no está junto a su jefe. */
    fun buscar(filas: List<Fila>, consulta: String): List<Fila> {
        val q = plano(consulta.trim())
        if (q.isEmpty()) return filas
        return filas.filter { f -> listOf(f.persona.nombre, f.persona.puesto, f.persona.department?.nombre).any { plano(it.orEmpty()).contains(q) } }
            .map { it.copy(nivel = 0) }
    }

    fun aCargo(p: PersonaOrgDto): Int = p.children.orEmpty().sumOf { 1 + aCargo(it) }

    fun subtitulo(fila: Fila): String = listOfNotNull(
        fila.persona.puesto?.trim()?.ifEmpty { null },
        aCargo(fila.persona).takeIf { it > 0 }?.let { "$it a cargo" },
        fila.alLadoDe?.ifEmpty { null }?.let { "Al lado de $it" },
    ).joinToString(" · ")

    /** Nadie puede reportar a su propia gente: se quitan la persona y todo lo que cuelga de ella. */
    fun opciones(filas: List<Fila>, persona: PersonaOrgDto): List<PersonaOrgDto> {
        val propios = filas(listOf(persona)).map { it.persona.id }.toSet()
        val orden = Collator.getInstance(Locale("es", "MX"))
        return filas.map { it.persona }.filter { it.id !in propios }.sortedWith { a, b -> orden.compare(a.nombre.orEmpty(), b.nombre.orEmpty()) }
    }

    /** Cambiar de jefe cambia quién le aprueba; se dice antes de guardar. */
    fun avisoDeJefe(antes: Long?, ahora: Long?, nombre: String?): String? = when {
        antes == ahora -> null
        ahora == null -> "Se queda sin jefe: nadie recibirá sus solicitudes como jefe directo."
        else -> "Sus solicitudes y su equipo pasan a ${nombre.orEmpty()}."
    }

    private fun plano(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()
}
