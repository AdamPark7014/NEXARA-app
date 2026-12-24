package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.TicketPorFacturarDto
import java.time.LocalDate

/**
 * Tickets aprobados que todavía no tienen factura (`gestion-viaticos/por-facturar`, espejo de `TicketsPorFacturar.tsx`): la contadora sube
 * el XML, el PDF o los dos, o los marca como no facturables. Sin Android: `FacturarTicketRulesTest`. Espejo iOS: `FacturarTicketRules`.
 */
object FacturarTicketRules {
    const val MAX_BYTES: Long = 12L * 1024 * 1024
    const val XML = "xml"
    const val PDF = "pdf"

    fun extension(nombre: String): String = nombre.trim().substringAfterLast('.', "").lowercase()

    /** `null` = se puede subir. Se revisa antes de leer el archivo completo. */
    fun rechazo(nombre: String, bytes: Long?): String? = when {
        extension(nombre) !in setOf(XML, PDF) -> "«$nombre» no es un XML ni un PDF."
        bytes != null && bytes > MAX_BYTES -> "«$nombre» pesa más de 12 MB, el máximo por archivo."
        else -> null
    }

    /** El servidor exige el tipo exacto; el selector a veces contesta otra cosa. */
    fun mime(nombre: String): String = if (extension(nombre) == XML) "application/xml" else "application/pdf"

    fun titulo(t: TicketPorFacturarDto): String =
        t.estacionComercio?.trim()?.ifEmpty { null } ?: t.tipo?.trim()?.lowercase()?.replaceFirstChar { it.uppercase() }?.ifEmpty { null } ?: "Ticket"

    fun dia(iso: String?): LocalDate? = iso?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    /** «Vence hoy», «Venció el 3 dic» o «Antes del 31 dic»; `null` sin fecha límite. */
    fun plazo(t: TicketPorFacturarDto, hoy: LocalDate, corta: (LocalDate) -> String): String? {
        val limite = dia(t.fechaLimiteFacturacion) ?: return if (t.venceHoy == true) "Vence hoy" else null
        return when {
            t.venceHoy == true || limite == hoy -> "Vence hoy"
            limite.isBefore(hoy) -> "Venció el ${corta(limite)}"
            else -> "Antes del ${corta(limite)}"
        }
    }

    fun urge(t: TicketPorFacturarDto, hoy: LocalDate): Boolean = t.venceHoy == true || dia(t.fechaLimiteFacturacion)?.isAfter(hoy) == false

    fun papeles(t: TicketPorFacturarDto): List<String> = (t.archivos ?: listOfNotNull(t.fotoUrl)).filterNotNull().filter { it.isNotBlank() }

    fun buscar(lista: List<TicketPorFacturarDto>, consulta: String): List<TicketPorFacturarDto> {
        val q = consulta.trim().lowercase()
        if (q.isEmpty()) return lista
        return lista.filter { t -> listOfNotNull(titulo(t), t.viatico?.User?.nombre, t.viatico?.motivo, t.monto?.toString()).any { it.lowercase().contains(q) } }
    }
}
