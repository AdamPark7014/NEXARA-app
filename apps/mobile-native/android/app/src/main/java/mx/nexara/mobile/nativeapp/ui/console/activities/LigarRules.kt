package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.LigarOpcionesDto
import mx.nexara.mobile.nativeapp.data.api.LigarPedidoDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto

/**
 * «Ligar» una actividad o un traslado (Adam, 17-12-2026: «falta asignarla a un proyecto o servicio y operativa o
 * administrativa… que salgan proyectos o clientes o ninguno»; «en traslados es muy importante que pongas de qué
 * servicio o proyecto, o si es solo de oficina»). Paridad con `apps/web/components/pizarra/LigarActividad.tsx` y
 * `apps/web/lib/ligar-actividad-api.ts`. La regla de verdad vive en la API (`donde-vive.ts`); aquí solo se arma el
 * pedido y se explica por qué «De campo» no se puede.
 */
object LigarRules {
    enum class Destino(val clave: String, val nombre: String, val frase: String) {
        PROYECTO("PROYECTO", "Proyecto", "Obra, levantamiento o cotización de un proyecto."),
        SERVICIO("SERVICIO", "Cliente de servicio", "Póliza, ticket o mantenimiento de un cliente."),
        COMERCIAL("COMERCIAL", "Cliente comercial", "Venta, entrega de equipo o levantamiento para un cliente comercial."),
        INTERNO("INTERNO", "Interna", "Oficina y pendientes internos: no es de ningún cliente."),
        ;

        companion object {
            /** NINGUNO es alias de INTERNO en la API; lo desconocido también cae en INTERNO. */
            fun de(clave: String?): Destino = entries.firstOrNull { it.clave == clave?.trim()?.uppercase() } ?: INTERNO
        }
    }

    const val CAMPO = "campo"
    const val ADMINISTRATIVA = "administrativa"

    data class Opcion(val id: Long, val nombre: String, val detalle: String?)

    /** Destinos que se ofrecen: quien solo liga a sus proyectos ve Proyecto e Interna. */
    fun destinos(o: LigarOpcionesDto?): List<Destino> =
        if (o?.soloProyectosPropios == true) listOf(Destino.PROYECTO, Destino.INTERNO) else Destino.entries.toList()

    /** De campo solo con un proyecto o un cliente de servicio, y nunca en una cotización o un plano. */
    fun admiteCampo(destino: Destino, soloAdministrativa: Boolean): Boolean =
        !soloAdministrativa && (destino == Destino.PROYECTO || destino == Destino.SERVICIO)

    fun claseFinal(destino: Destino, clase: String, soloAdministrativa: Boolean): String =
        if (admiteCampo(destino, soloAdministrativa) && clase == CAMPO) CAMPO else ADMINISTRATIVA

    /** Por qué «De campo» está apagado; null si se puede. */
    fun notaDeCampo(destino: Destino, soloAdministrativa: Boolean): String? = when {
        admiteCampo(destino, soloAdministrativa) -> null
        soloAdministrativa -> "Es una cotización o un plano: es administrativa."
        destino == Destino.INTERNO -> "El trabajo de campo es para un cliente."
        else -> "Lo de un cliente comercial cuenta como administrativo por ahora."
    }

    /** Lo que falta para guardar; null si está completo. */
    fun falta(destino: Destino, elegido: Long?): String? = when {
        elegido != null -> null
        destino == Destino.PROYECTO -> "Elige el proyecto."
        destino == Destino.SERVICIO -> "Elige el cliente de servicio."
        destino == Destino.COMERCIAL -> "Elige el cliente comercial."
        else -> null
    }

    /** Lo elegido al abrir, por destino: lo que ya tiene la actividad. */
    fun elegidosIniciales(o: LigarOpcionesDto): Map<Destino, Long?> {
        val a = o.actual
        return mapOf(
            Destino.PROYECTO to a?.projectId,
            Destino.SERVICIO to if (a?.projectId != null) null else a?.clientId,
            Destino.COMERCIAL to a?.clienteFinalId,
            Destino.INTERNO to null,
        )
    }

    fun opciones(o: LigarOpcionesDto?, destino: Destino, buscar: String): List<Opcion> {
        if (o == null) return emptyList()
        val base = when (destino) {
            Destino.PROYECTO -> o.proyectos.orEmpty().map { Opcion(it.id, it.nombre ?: "Proyecto ${it.id}", it.cliente) }
            Destino.SERVICIO -> o.clientesServicio.orEmpty().map { Opcion(it.id, it.nombre ?: "Cliente ${it.id}", null) }
            // Los del padrón van con id negativo (su ficha) hasta que la API les crea su cliente final, como la web.
            Destino.COMERCIAL -> (
                o.clientesComerciales.orEmpty().map { Opcion(it.id, it.nombre ?: "Cliente ${it.id}", null) } +
                    o.clientesDelPadron.orEmpty().map { Opcion(-it.salesClientId, it.nombre ?: "Cliente ${it.salesClientId}", null) }
                ).sortedWith(compareBy(ORDEN_ES) { it.nombre })
            Destino.INTERNO -> emptyList()
        }
        val q = normalizar(buscar)
        return if (q.isEmpty()) base else base.filter { normalizar("${it.nombre} ${it.detalle.orEmpty()}").contains(q) }
    }

    fun vacio(destino: Destino, buscando: Boolean): String = when {
        buscando -> "Nada coincide con la búsqueda."
        destino == Destino.SERVICIO -> "Aún no hay clientes de servicio."
        destino == Destino.COMERCIAL -> "Aún no hay clientes comerciales. Se dan de alta en Operativo › Clientes."
        else -> "No hay proyectos vigentes."
    }

    fun pedido(destino: Destino, elegido: Long?, clase: String, soloAdministrativa: Boolean): LigarPedidoDto =
        LigarPedidoDto(
            destino = destino.clave,
            projectId = elegido.takeIf { destino == Destino.PROYECTO },
            clientId = elegido.takeIf { destino == Destino.SERVICIO },
            clienteFinalId = elegido?.takeIf { destino == Destino.COMERCIAL && it > 0 },
            salesClientId = elegido?.takeIf { destino == Destino.COMERCIAL && it < 0 }?.let { -it },
            clase = claseFinal(destino, clase, soloAdministrativa),
        )

    /** «Proyecto Renovación CCTV · de campo», «Servicio de TEKSERVE · administrativa», «Interna (oficina) · administrativa». */
    fun resumen(o: LigarOpcionesDto): String {
        val a = o.actual
        val donde = when (Destino.de(a?.destino)) {
            Destino.PROYECTO -> o.proyectos?.firstOrNull { it.id == a?.projectId }?.nombre?.let { "Proyecto $it" } ?: "Proyecto"
            Destino.SERVICIO -> o.clientesServicio?.firstOrNull { it.id == a?.clientId }?.nombre?.let { "Servicio de $it" } ?: "Servicio"
            Destino.COMERCIAL ->
                o.clientesComerciales?.firstOrNull { it.id == a?.clienteFinalId }?.nombre?.let { "Cliente comercial $it" } ?: "Cliente comercial"
            Destino.INTERNO -> "Interna (oficina)"
        }
        return "$donde · ${if (a?.clase?.lowercase() == CAMPO) "de campo" else "administrativa"}"
    }

    /** «ANFORA · Planta», «Hotel Centro» o null: de quién es, en palabras (como `deQuienTexto` de la web). */
    fun deQuienTexto(a: TeamBoardOpenActivityDto?): String? {
        if (a == null) return null
        val partes = listOfNotNull(
            a.cliente?.takeIf { it.isNotBlank() },
            a.proyecto?.takeIf { it.isNotBlank() && it != a.cliente },
        )
        return partes.takeIf { it.isNotEmpty() }?.joinToString(" · ")
    }

    private val ORDEN_ES: java.text.Collator = java.text.Collator.getInstance(java.util.Locale.forLanguageTag("es"))

    private fun normalizar(t: String): String =
        Normalizer.normalize(t, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase().trim()
}
