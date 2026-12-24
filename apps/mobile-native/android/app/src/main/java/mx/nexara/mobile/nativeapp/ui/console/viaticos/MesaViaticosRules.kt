package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.FilaMesaDto
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules

/**
 * Los tickets que revisa la gestora y los que factura la contadora, en el teléfono: aprobar y rechazar a la mano. Vehículos y multas
 * se atienden en su módulo. Sin Android: se prueba en la JVM (`MesaViaticosRulesTest`).
 */
object MesaViaticosRules {

    /** Lo que se puede hacer con una fila desde el teléfono. */
    enum class Accion { AUTORIZAR_VIATICO, REVISAR_TICKET, NINGUNA }

    /** Las mismas palabras que la web (`ETIQUETA` de la página). */
    fun etiqueta(urgencia: String): String = when (urgencia) {
        "ticket_hoy" -> "Vence hoy"
        "comprobacion" -> "Comprobación"
        "viatico" -> "Viático"
        "vehiculo" -> "Vehículo"
        "multa" -> "Multa"
        "mantenimiento" -> "Mantenimiento"
        "sin_responsable" -> "Falta responsable"
        else -> urgencia.ifBlank { "Pendiente" }
    }

    /** Los que esperan revisión: se aprueban en el paso «Tickets por revisar». */
    fun porRevisar(items: List<FilaMesaDto>): List<FilaMesaDto> = items.filter { accion(it) == Accion.REVISAR_TICKET }

    /** Los ya aprobados que hay que facturar hoy (pestaña «Por facturar», como en la web). */
    fun porFacturar(items: List<FilaMesaDto>): List<FilaMesaDto> = items.filter { it.clave.startsWith("ticket_hoy") }

    fun buscar(items: List<FilaMesaDto>, consulta: String): List<FilaMesaDto> =
        BuscarRules.filtrar(items, consulta) { f -> listOf(f.titulo, f.resumen, f.monto?.let { "%.0f %.2f".format(java.util.Locale.US, it, it) }) }

    fun accion(fila: FilaMesaDto): Accion = when {
        fila.urgencia == "viatico" && fila.puedeRevisar == true -> Accion.AUTORIZAR_VIATICO
        fila.clave.startsWith("ticket_pend") -> Accion.REVISAR_TICKET
        else -> Accion.NINGUNA
    }

    /** El texto del botón principal: el de la web para el viático, «Aprobar ticket» para el ticket. */
    fun textoAprobar(fila: FilaMesaDto): String = when (accion(fila)) {
        Accion.AUTORIZAR_VIATICO -> fila.accion?.trim()?.ifEmpty { null } ?: "Autorizar"
        Accion.REVISAR_TICKET -> "Aprobar ticket"
        Accion.NINGUNA -> ""
    }

    fun textoRechazar(fila: FilaMesaDto): String =
        if (accion(fila) == Accion.REVISAR_TICKET) "Rechazar ticket" else "Rechazar"

    /** El aviso tras aprobar, el mismo de la web. */
    fun avisoAprobado(fila: FilaMesaDto): String = when (accion(fila)) {
        Accion.REVISAR_TICKET -> "Ticket aprobado; pasó a la contadora."
        else -> if (fila.accion.orEmpty().contains("Christian")) "Enviado a Christian." else "Viático autorizado."
    }

    fun avisoRechazado(fila: FilaMesaDto): String =
        if (accion(fila) == Accion.REVISAR_TICKET) "Ticket rechazado." else "Viático rechazado."

    /**
     * Las filas de un viático (`via:` y `comp:` en la clave) lo abren en la app. Las de ticket traen el id del ticket: abren
     * el viático que la API diga en `viaticoId`. Vehículos y multas se atienden en su módulo: esas no abren nada.
     */
    fun abreViatico(fila: FilaMesaDto): Boolean = viaticoDe(fila) != null

    fun viaticoDe(fila: FilaMesaDto): Long? = when {
        fila.clave.startsWith("via:") || fila.clave.startsWith("comp:") -> fila.entidadId
        fila.clave.startsWith("ticket_") -> fila.viaticoId
        else -> null
    }?.takeIf { it > 0 }

    /** Los papeles que se abren desde la tarjeta: la foto del ticket, su voucher, su PDF. */
    fun papeles(fila: FilaMesaDto): List<String> = fila.archivos.orEmpty().filter { it.isNotBlank() }

    fun textoPapeles(cuantos: Int): String = if (cuantos == 1) "Ver ticket" else "Ver los $cuantos papeles"

    const val LIMITE = "El XML y el PDF de la factura se suben desde la computadora."
}
