package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.OpcionesDocumentoDto
import mx.nexara.mobile.nativeapp.data.api.OpcionesServicioCotizacionDto
import java.text.Normalizer

/**
 * Punto 8.2 de la reestructura (Adam, 13-12-2026: «tienen que a fuerzas generar su flujo para cotizarlo para un
 * proyecto o un servicio, o un cliente final»). Espejo de `apps/api/src/cotizaciones/destino-cotizacion.ts` y del
 * «Mandar a…» de la web (`MandarA.tsx`), con sus mismos nombres y textos. Sin Android: `MandarCotizacionTest`.
 */
enum class DestinoCotizacion(val clave: String, val etiqueta: String) {
    PROYECTO("PROYECTO", "Proyecto"),
    SERVICIO("SERVICIO", "Cliente de servicio"),
    OPERATIVO("OPERATIVO", "Cliente final"),
}

/** El destino y el id de su proyecto, cliente de servicio o cliente final. */
data class DestinoCotizacionElegido(val destino: DestinoCotizacion, val id: Long) {
    val esSuCliente: Boolean get() = destino == DestinoCotizacion.OPERATIVO && id == DestinoCotizacionRules.SU_CLIENTE
}

/** Para elegir: (id, texto). `clientesServicio` nulo = el módulo Servicios no contestó y la opción se apaga. */
data class OpcionesMandarA(
    val proyectos: List<Pair<Long, String>> = emptyList(),
    val clientesServicio: List<Pair<Long, String>>? = emptyList(),
    val clientesFinales: List<Pair<Long, String>> = emptyList(),
    /** De quién son los proyectos: a ese cliente ya se le conoce aunque no esté entre los finales. */
    val clientesDeProyecto: List<String> = emptyList(),
) {
    fun de(destino: DestinoCotizacion): List<Pair<Long, String>>? = when (destino) {
        DestinoCotizacion.PROYECTO -> proyectos
        DestinoCotizacion.SERVICIO -> clientesServicio
        DestinoCotizacion.OPERATIVO -> clientesFinales
    }
}

object DestinoCotizacionRules {

    /** «Su propio cliente»: todavía no está entre los clientes finales y se da de alta al mandarla. */
    const val SU_CLIENTE = 0L

    /** Solo cuando el servidor lo pide: una API vieja no manda el campo y no se estorba a nadie. */
    fun pide(d: CotizacionDetalleDto?): Boolean = d?.faltaDestino == true

    /** Con qué empieza elegido: su sección (lo que ya se ve en la lista) y, si no tiene, lo que dice su segmento. */
    fun sugerido(segmento: String?, seccion: String? = null): DestinoCotizacion? =
        DestinoCotizacion.entries.firstOrNull { it.clave == seccion?.trim()?.uppercase() } ?: when (segmento?.trim()?.uppercase()) {
            "OBRA", "LICITACION" -> DestinoCotizacion.PROYECTO
            "SERVICIO" -> DestinoCotizacion.SERVICIO
            else -> null
        }

    /** Lo que dice el botón principal mientras falta: lleva a elegirlo en vez de quedarse apagado. */
    fun botonFalta(destino: DestinoCotizacion?): String = "Elegir ${destino?.etiqueta?.lowercase() ?: "destino"}"

    /**
     * El cliente de la cotización ya está puesto: si en la lista del destino hay uno, y solo uno, con su nombre, va
     * elegido y no se vuelve a preguntar. Si no está entre los clientes finales, se da de alta al mandarla. Los proyectos sí se eligen: un cliente puede tener varios.
     */
    fun propio(destino: DestinoCotizacion?, opciones: OpcionesMandarA?, cliente: List<String?>): Pair<Long, String>? {
        if (destino == null || destino == DestinoCotizacion.PROYECTO) return null
        val nombres = cliente.map { llano(it) }.filter { it.isNotEmpty() }
        if (opciones == null) return null
        val lista = opciones.de(destino) ?: return null
        val iguales = lista.filter { llano(it.second) in nombres }
        if (iguales.isNotEmpty() || destino != DestinoCotizacion.OPERATIVO) return iguales.singleOrNull()
        // Ya se le lleva un proyecto o servicio: puede que vaya ahí, así que lo decide la persona (`conSuCliente`).
        return if (conocido(opciones, nombres)) null else suyo(opciones, cliente)
    }

    /** La lista para elegir, con el propio cliente de la cotización hasta arriba si no está entre los clientes finales. */
    fun conSuCliente(opciones: OpcionesMandarA?, cliente: List<String?>): OpcionesMandarA? {
        val nombres = cliente.map { llano(it) }.filter { it.isNotEmpty() }
        if (opciones == null || opciones.clientesFinales.any { llano(it.second) in nombres }) return opciones
        val suyo = suyo(opciones, cliente) ?: return opciones
        return opciones.copy(clientesFinales = listOf(suyo) + opciones.clientesFinales)
    }

    private fun suyo(opciones: OpcionesMandarA, cliente: List<String?>): Pair<Long, String>? {
        val nombre = cliente.firstNotNullOfOrNull { it?.trim()?.ifEmpty { null } } ?: return null
        return SU_CLIENTE to if (conocido(opciones, cliente.map { llano(it) }.filter { it.isNotEmpty() })) nombre else "$nombre (nuevo)"
    }

    private fun conocido(lista: OpcionesMandarA, nombres: List<String>): Boolean =
        (lista.clientesDeProyecto + lista.clientesServicio.orEmpty().map { it.second }).any { llano(it) in nombres }

    private fun llano(s: String?): String =
        Normalizer.normalize(s.orEmpty(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase().trim().replace(Regex("\\s+"), " ")

    /** La lista se abre directo solo si hay de dónde elegir; si no, se enseña la sección, con su error y «Reintentar». */
    fun abreLista(destino: DestinoCotizacion?, opciones: OpcionesMandarA?, error: String?): Boolean =
        destino != null && error == null && (opciones == null || opciones.de(destino) != null)

    /** Con el texto del servidor (`limpiarDestino`); null si ya está completo. */
    fun falta(destino: DestinoCotizacion?, id: Long?): String? = when {
        destino == null -> "Elige si va a un proyecto, a un cliente de servicio o a un cliente final."
        id == null -> "Elige el ${destino.etiqueta.lowercase()}."
        else -> null
    }

    fun elegido(destino: DestinoCotizacion?, id: Long?): DestinoCotizacionElegido? =
        if (destino != null && id != null) DestinoCotizacionElegido(destino, id) else null

    /** Texto del proyecto como en la web: «Título · Cliente (terminado)». */
    fun opcionesMandarA(doc: OpcionesDocumentoDto, servicio: OpcionesServicioCotizacionDto?): OpcionesMandarA = OpcionesMandarA(
        proyectos = doc.proyectos.orEmpty().mapNotNull { p ->
            val id = p.id ?: return@mapNotNull null
            val titulo = p.titulo?.trim().orEmpty().ifEmpty { "Proyecto $id" }
            val cliente = p.cliente?.trim()?.ifEmpty { null }?.let { " · $it" }.orEmpty()
            val terminado = if (p.terminado == true) " (terminado)" else ""
            id to "$titulo$cliente$terminado"
        },
        clientesServicio = servicio?.clientes?.mapNotNull { c -> c.id?.let { it to (c.nombre?.trim().orEmpty().ifEmpty { "Cliente $it" }) } },
        clientesDeProyecto = doc.proyectos.orEmpty().mapNotNull { it.cliente?.trim()?.ifEmpty { null } },
        clientesFinales = doc.clientesFinales.orEmpty().mapNotNull { c ->
            c.id?.let { it to (c.nombre?.trim().orEmpty().ifEmpty { "Cliente $it" }) }
        },
    )

    /** Lo que se dice cuando una lista está vacía. */
    fun vacio(destino: DestinoCotizacion): String = when (destino) {
        DestinoCotizacion.PROYECTO -> "No hay proyectos."
        DestinoCotizacion.SERVICIO -> "Aún no hay clientes de servicio."
        DestinoCotizacion.OPERATIVO -> "No hay clientes finales: da de alta al cliente en Operativo."
    }

    /** Aviso después de mandarla y marcarla. */
    fun avisoMandada(folio: String?, nombre: String): String =
        "${folio?.trim()?.ifEmpty { null } ?: "La cotización"} quedó en $nombre."
}
