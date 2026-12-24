package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.PropuestaDeTrasladoDto

/**
 * De qué proyecto es un traslado (Adam, 16-12-2026): todo traslado dice de qué proyecto o servicio es, y del título
 * («Traslado Tlaxcala») la API propone el cliente o el proyecto; la persona lo puede cambiar. Igual que
 * `apps/web/components/ops/TrasladoDestino.tsx`. La propuesta la hace la API; aquí solo se enseña.
 * Adam, 17-12-2026: «de qué servicio o proyecto, o si es solo de temas de oficina»: también un cliente de servicio
 * (id del cliente de operación) o «De oficina (interno)», que viaja como `trasladoDe: "INTERNO"` sin proyecto ni cliente.
 */
object TrasladoDestinoRules {
    /** Lo que se espera tras la última tecla antes de preguntar a la API. */
    const val ESPERA_MS = 500L

    private val PALABRA = Regex("(^|[^a-z0-9])traslados?([^a-z0-9]|$)")

    /** Mismo criterio que la API: la palabra «traslado(s)», con o sin acento. Solo evita preguntar de más. */
    fun pareceTraslado(titulo: String): Boolean {
        val sinAcentos = Normalizer.normalize(titulo, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()
        return PALABRA.containsMatchIn(sinAcentos)
    }

    /** Proyecto mínimo para estas reglas (id, título, cliente). */
    data class Proyecto(val id: Long, val titulo: String, val clienteId: Long?)

    /** Cliente de servicio: id del cliente de operación. */
    data class ClienteServicio(val id: Long, val nombre: String)

    /** Lo que se puede elegir en el campo. */
    sealed interface Eleccion {
        data class DeProyecto(val proyecto: Proyecto) : Eleccion
        data class DeServicio(val cliente: ClienteServicio) : Eleccion
        data object DeOficina : Eleccion
    }

    const val INTERNO = "INTERNO"

    /** Proyectos (o los del cliente propuesto); si no se quedó en un cliente, también clientes de servicio y oficina. */
    fun elecciones(
        respuesta: PropuestaDeTrasladoDto?,
        proyectos: List<Proyecto>,
        servicios: List<ClienteServicio>,
        todos: Boolean,
    ): List<Eleccion> {
        val base: List<Eleccion> = lista(respuesta, proyectos, todos).map { Eleccion.DeProyecto(it) }
        return if (ofreceOtroCliente(respuesta, todos)) base else base + servicios.map { Eleccion.DeServicio(it) } + Eleccion.DeOficina
    }

    fun texto(e: Eleccion, clienteDe: (Long) -> String?): String = when (e) {
        is Eleccion.DeProyecto -> clienteDe(e.proyecto.id)?.takeIf { it.isNotBlank() }?.let { "${e.proyecto.titulo} · $it" } ?: e.proyecto.titulo
        is Eleccion.DeServicio -> "${e.cliente.nombre} · cliente de servicio"
        Eleccion.DeOficina -> "De oficina (interno)"
    }

    /** Los proyectos que se ofrecen: si solo se sabe el cliente, los suyos (hasta que pida «Otro cliente…»). */
    fun lista(respuesta: PropuestaDeTrasladoDto?, proyectos: List<Proyecto>, todos: Boolean): List<Proyecto> {
        val p = respuesta?.propuesta
        return if (p != null && p.proyectoId == null && !todos) proyectos.filter { it.clienteId == p.clienteId } else proyectos
    }

    /** ¿Ofrece «Otro cliente…»? Solo cuando la lista quedó en los proyectos del cliente propuesto. */
    fun ofreceOtroCliente(respuesta: PropuestaDeTrasladoDto?, todos: Boolean): Boolean =
        respuesta?.propuesta?.let { it.proyectoId == null } == true && !todos

    /** El proyecto que se preelige al llegar la propuesta, si nadie lo ha cambiado a mano. */
    fun preelegido(respuesta: PropuestaDeTrasladoDto?, tocado: Boolean): Long? =
        if (tocado) null else respuesta?.propuesta?.proyectoId

    /** La nota bajo el campo, como la web. */
    fun nota(respuesta: PropuestaDeTrasladoDto, elegido: Proyecto?, tocado: Boolean, eleccion: Eleccion? = null): String {
        val p = respuesta.propuesta
        return when {
            eleccion == Eleccion.DeOficina -> "De oficina: sin proyecto ni cliente, su pasaje queda en Operativo."
            eleccion is Eleccion.DeServicio -> "Su pasaje y sus gastos entran al cliente de servicio ${eleccion.cliente.nombre}."
            elegido != null && p?.proyectoId != null && p.proyectoId == elegido.id && !tocado ->
                "Lo propuso el título: ${p.texto.orEmpty()}. Cámbialo si no es."
            elegido != null -> "Su pasaje y sus gastos entran a «${elegido.titulo}»."
            p != null && p.proyectoId == null -> "Parece de ${p.cliente.orEmpty()}: elige cuál de sus proyectos."
            respuesta.exigir ->
                "¿De qué es? Pon el cliente o el lugar en el título, por ejemplo «Traslado Tlaxcala», o elige el proyecto, el cliente de servicio o «De oficina». Si el cliente no está dado de alta, elige «De oficina» y luego se liga."
            else -> "Sin proyecto, su pasaje queda en Operativo."
        }
    }
}
