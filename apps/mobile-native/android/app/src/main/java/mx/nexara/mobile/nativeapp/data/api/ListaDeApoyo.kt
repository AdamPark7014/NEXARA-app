package mx.nexara.mobile.nativeapp.data.api

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Lee una lista que alimenta un formulario (personas, proyectos, clientes…). `null` si no llegó: una lista que falló no es una lista vacía,
 * y decir «no hay» manda a dar de alta un duplicado. A quien su puesto no se la enseña le llega vacía: reintentar no la va a traer.
 * Gemelo de `leerDeApoyo` en iOS y de `vaciaSinPermiso` en la web.
 */
suspend fun <T> leerDeApoyo(pedir: suspend () -> List<T>): List<T>? = try {
    withContext(Dispatchers.IO) { pedir() }
} catch (e: CancellationException) {
    throw e
} catch (e: Throwable) {
    if (e.isForbidden()) emptyList() else null
}

object ListaDeApoyoRules {
    /** «No se pudieron cargar los proyectos ni las personas», igual que la web. */
    fun titulo(nombres: List<String>): String {
        val lista = nombres.distinct()
        val unidos = if (lista.size <= 1) lista.firstOrNull().orEmpty() else "${lista.dropLast(1).joinToString(", ")} ni ${lista.last()}"
        return "No se pudieron cargar $unidos"
    }
}
