package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto

/** Ligar la cotización al asignar (ff58df40a, espejo de `opcionesCotizacion` de `OpsActivityForm.tsx`). Espejo iOS: `CotizacionLigaRules.swift`. */
object CotizacionLigaRules {
    private fun norm(t: String?): String =
        Normalizer.normalize(t.orEmpty().lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "")

    /** Las del cliente elegido; si no hay, las 40 más recientes. La ya elegida siempre queda en la lista. */
    fun opciones(todas: List<CotizacionResumenDto>, cliente: String?, elegida: Long?): List<CotizacionResumenDto> {
        val conId = todas.filter { it.id != null }
        if (conId.isEmpty()) return emptyList()
        val c = norm(cliente)
        val delCliente = if (c.isNotEmpty()) conId.filter { norm(it.clienteEmpresa).contains(c) || norm(it.clienteNombre).contains(c) } else emptyList()
        val lista = delCliente.ifEmpty { conId.take(40) }
        val ya = conId.firstOrNull { it.id == elegida }
        return if (ya != null && ya !in lista) listOf(ya) + lista else lista
    }

    /** «COT-0012 · Bodega Norte · Enviada». */
    fun etiqueta(c: CotizacionResumenDto): String =
        listOfNotNull(
            c.folio?.takeIf { it.isNotBlank() } ?: "#${c.id}",
            (c.clienteEmpresa?.takeIf { it.isNotBlank() } ?: c.clienteNombre?.takeIf { it.isNotBlank() }) ?: "Sin cliente",
            c.estadoEtiqueta?.takeIf { it.isNotBlank() },
        ).joinToString(" · ")
}
