package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import java.util.Locale

/**
 * Cómo se nombra un proyecto en un selector, igual que la web (`lib/proyecto-etiqueta.ts`). Adam, 18-12-2026: «esto
 * de Ibero Puebla es un proyecto, pero no me deja ver qué es… Gestión de vigilancia»; «no me deja seleccionar Bodega
 * Cuautitlán». El título solo no dice de quién es, y un selector de proyectos no esconde los de otros clientes.
 */
object ProyectoEtiquetaRules {
    private fun normal(t: String): String =
        Normalizer.normalize(t, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase(Locale.ROOT).trim()

    /** «Gestión de vigilancia · IBERO PUEBLA»; si el título ya trae al cliente, no se repite. */
    fun etiqueta(titulo: String?, cliente: String?): String {
        val t = titulo.orEmpty().trim()
        val c = cliente.orEmpty().trim()
        if (c.isEmpty()) return t
        if (t.isEmpty()) return c
        return if (normal(t).contains(normal(c))) t else "$t · $c"
    }

    /** Los del cliente elegido primero y luego los demás (ninguno se esconde). Sin cliente, el orden de siempre. */
    fun <T, K> ordenar(lista: List<T>, clienteId: K?, clienteDe: (T) -> K?): List<T> {
        if (clienteId == null) return lista
        val (del, otros) = lista.partition { clienteDe(it) == clienteId || clienteDe(it) == null }
        return del + otros
    }
}
