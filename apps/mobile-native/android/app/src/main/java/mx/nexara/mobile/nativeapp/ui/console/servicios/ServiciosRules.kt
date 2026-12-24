package mx.nexara.mobile.nativeapp.ui.console.servicios

import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Servicios en el teléfono (reestructura 14-12): el técnico en sitio. Espejo de `servicios-reglas.ts` solo en lo
 * que se pinta (etiquetas, qué botón toca); quién puede y qué falta lo sigue diciendo la API con su mensaje.
 */
object ServiciosRules {
    /** Pestañas de quien gestiona; el técnico solo ve los suyos. */
    enum class Vista(val etiqueta: String) { MIOS("Míos"), ABIERTOS("Abiertos"), TERMINADOS("Terminados"), CLIENTES("Clientes") }

    fun etiquetaEstado(estado: String?): String = when (estado) {
        "ABIERTO" -> "Sin asignar"
        "ASIGNADO" -> "Asignado"
        "EN_SITIO" -> "En sitio"
        "RESUELTO" -> "Resuelto"
        "CERRADO" -> "Cerrado"
        "CANCELADO" -> "Cancelado"
        else -> "Sin estado"
    }

    fun tonoEstado(estado: String?): NxTone = when (estado) {
        "ABIERTO" -> NxTone.Warning
        "EN_SITIO" -> NxTone.Info
        "RESUELTO" -> NxTone.Success
        "CANCELADO" -> NxTone.Danger
        else -> NxTone.Neutral
    }

    /** Solo se marca lo que pide prisa; «Normal» y «Baja» no ensucian la fila. */
    fun marcaPrioridad(prioridad: String?): Pair<String, NxTone>? = when (prioridad) {
        "URGENTE" -> "Urgente" to NxTone.Danger
        "ALTA" -> "Alta" to NxTone.Warning
        else -> null
    }

    /** «SE · Sucursal Centro (SE-014)» */
    fun lugar(cliente: String?, sucursal: String?, clave: String?): String {
        val suc = listOfNotNull(sucursal?.trim()?.ifEmpty { null }, clave?.trim()?.ifEmpty { null }?.let { "($it)" })
            .joinToString(" ").ifEmpty { null }
        return listOfNotNull(cliente?.trim()?.ifEmpty { null }, suc).joinToString(" · ")
    }

    fun lugar(t: ServicioTicketFilaDto): String = lugar(t.cliente?.nombre, t.sucursal?.nombre, t.sucursal?.clave)

    /** Urgentes primero, luego en sitio (lo que traes entre manos), luego el resto en el orden de la API. */
    fun ordenar(lista: List<ServicioTicketFilaDto>): List<ServicioTicketFilaDto> =
        lista.withIndex().sortedWith(
            compareBy<IndexedValue<ServicioTicketFilaDto>>(
                { if (it.value.prioridad == "URGENTE") 0 else 1 },
                { if (it.value.estado == "EN_SITIO") 0 else 1 },
                { it.index },
            ),
        ).map { it.value }

    enum class Accion { ENTRADA, SALIDA, NINGUNA }

    /** El botón grande del ticket: entrar si te toca y no has entrado, salir si estás dentro. */
    fun accion(t: ServicioTicketDto, miId: Long?): Accion = when {
        t.miVisitaAbierta != null -> Accion.SALIDA
        t.estado == "ASIGNADO" && miId != null && t.atiende?.id == miId -> Accion.ENTRADA
        else -> Accion.NINGUNA
    }

    data class Fotos(val antes: Int, val despues: Int)

    fun fotos(t: ServicioTicketDto): Fotos = Fotos(
        antes = t.evidencias.orEmpty().count { it.momento == "ANTES" },
        despues = t.evidencias.orEmpty().count { it.momento == "DESPUES" },
    )

    /** El mismo texto que `faltaParaResolver` de la API, para decirlo antes de que el técnico lo intente. */
    fun faltaParaResolver(f: Fotos): String? = when {
        f.antes < 1 && f.despues < 1 -> "Sube al menos una foto de antes y una de después."
        f.antes < 1 -> "Falta la foto de antes."
        f.despues < 1 -> "Falta la foto de después."
        else -> null
    }

    fun puedeResolver(t: ServicioTicketDto): Boolean = t.estado == "ASIGNADO" || t.estado == "EN_SITIO"

    fun puedeSubirFotos(t: ServicioTicketDto): Boolean = t.estado != "CERRADO" && t.estado != "CANCELADO"

    /** «1 h 25 min», «40 min». */
    fun duracion(minutos: Int?): String? {
        val m = minutos ?: return null
        if (m <= 0) return null
        val h = m / 60
        val r = m % 60
        return when {
            h == 0 -> "$r min"
            r == 0 -> "$h h"
            else -> "$h h $r min"
        }
    }
}
