package mx.nexara.mobile.nativeapp.ui.console.archivo

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto

/**
 * El archivo de lo vencido (Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… se pueden reactivar…
 * que quede un archivo y que los puedas ver»), igual que la web: qué es, por qué está ahí, abrirlo y reactivarlo.
 * La regla de qué se archiva vive en la API; aquí solo se presenta.
 */
object ArchivoRules {
    enum class Tipo(val titulo: String, val explicacion: String, val vacio: String) {
        COTIZACIONES(
            "Archivo de cotizaciones",
            "Las que pasaron su vigencia quedan aquí. «Reactivar» la regresa como borrador con vigencia nueva.",
            "No hay cotizaciones en el archivo.",
        ),
        PROYECTOS(
            "Archivo de proyectos",
            "Los planeados o en pausa que pasaron su fecha de fin quedan aquí. Para reactivar uno se pone su nueva fecha de fin.",
            "No hay proyectos en el archivo.",
        ),
    }

    data class Fila(val id: Long, val titulo: String, val detalle: String, val vencioFin: Boolean = false)

    private val ESTADO_PROYECTO = mapOf(
        "PLANNED" to "Planeado",
        "ON_HOLD" to "En pausa",
        "ACTIVE" to "En curso",
        "COMPLETED" to "Terminado",
        "CANCELLED" to "Cancelado",
    )

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** «2026-12-01T…» → «1 dic 2026»; null si no se puede leer. */
    fun fecha(iso: String?): String? {
        val d = dia(iso) ?: return null
        return "${d.dayOfMonth} ${MESES[d.monthValue - 1]} ${d.year}"
    }

    private fun dia(iso: String?): LocalDate? = iso?.takeIf { it.length >= 10 }?.let { runCatching { LocalDate.parse(it.take(10)) }.getOrNull() }

    fun deCotizacion(c: CotizacionResumenDto): Fila? {
        val id = c.id ?: return null
        val cliente = c.clienteEmpresa?.takeIf { it.isNotBlank() } ?: c.clienteNombre?.takeIf { it.isNotBlank() } ?: "Sin cliente"
        val detalle = listOfNotNull(
            c.estadoEtiqueta?.takeIf { it.isNotBlank() },
            fecha(c.validUntil)?.let { "venció el $it" },
        ).joinToString(" · ")
        return Fila(id, "${c.folio ?: "#$id"} · $cliente", detalle)
    }

    fun deProyecto(p: ProyectoResumenDto, hoy: LocalDate): Fila? {
        val id = p.id ?: return null
        val nombre = p.title?.takeIf { it.isNotBlank() } ?: "Proyecto #$id"
        val cliente = p.client?.name?.takeIf { it.isNotBlank() }
        val fin = dia(p.endDate)
        val detalle = listOfNotNull(
            ESTADO_PROYECTO[p.status] ?: p.status,
            fecha(p.endDate)?.let { "su fin era el $it" },
        ).joinToString(" · ")
        return Fila(id, if (cliente != null) "$nombre · $cliente" else nombre, detalle, vencioFin = fin != null && fin.isBefore(hoy))
    }

    /** La fecha nueva que se escribe (AAAA-MM-DD): válida y de hoy en adelante; si no, por qué no. */
    fun problemaDeFecha(texto: String, hoy: LocalDate): String? {
        val d = runCatching { LocalDate.parse(texto.trim()) }.getOrNull() ?: return "Escribe la fecha como 2027-01-31."
        return if (d.isBefore(hoy)) "Esa fecha ya pasó: elige una de hoy en adelante." else null
    }
}
