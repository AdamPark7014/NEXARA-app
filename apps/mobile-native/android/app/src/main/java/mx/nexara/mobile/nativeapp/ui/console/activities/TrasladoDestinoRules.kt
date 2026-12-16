package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.PropuestaDeTrasladoDto

/**
 * De qué proyecto es un traslado (Adam, 16-12-2026): todo traslado dice de qué proyecto o servicio es, y del título
 * («Traslado Tlaxcala») la API propone el cliente o el proyecto; la persona lo puede cambiar. Igual que
 * `apps/web/components/ops/TrasladoDestino.tsx`. La propuesta la hace la API; aquí solo se enseña.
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
    fun nota(respuesta: PropuestaDeTrasladoDto, elegido: Proyecto?, tocado: Boolean): String {
        val p = respuesta.propuesta
        return when {
            elegido != null && p?.proyectoId != null && p.proyectoId == elegido.id && !tocado ->
                "Lo propuso el título: ${p.texto.orEmpty()}. Cámbialo si no es."
            elegido != null -> "Su pasaje y sus gastos entran a «${elegido.titulo}»."
            p != null && p.proyectoId == null -> "Parece de ${p.cliente.orEmpty()}: elige cuál de sus proyectos."
            respuesta.exigir -> "¿De qué proyecto es? Pon el cliente o el lugar en el título, por ejemplo «Traslado Tlaxcala», o elige el proyecto."
            else -> "Sin proyecto, su pasaje queda en Operativo."
        }
    }
}
