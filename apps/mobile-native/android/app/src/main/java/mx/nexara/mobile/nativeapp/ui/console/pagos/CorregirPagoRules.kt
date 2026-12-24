package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.data.api.PagoEmpleadoDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/**
 * Corregir o anular un pago ya registrado, como en la web. En borrador se corrige todo menos la persona; ya pagado solo el concepto,
 * la nota y el comprobante: su importe está en la póliza, así que se anula y se registra otra vez. Espejo: `CorregirPagoReglas.swift`.
 */
object CorregirPagoRules {
    /** [desde] y [hasta]: `YYYY-MM-DD`. */
    data class Borrador(val importe: String, val concepto: String, val desde: String, val hasta: String, val nota: String)

    fun borrador(p: PagoEmpleadoDto) = Borrador(
        importe = PagosRules.centavosDe(p)?.let { Dinero.formatear(it).replace(",", "") }.orEmpty(),
        concepto = p.concepto?.trim().orEmpty(),
        desde = p.periodFrom?.take(10).orEmpty(),
        hasta = p.periodTo?.take(10).orEmpty(),
        nota = p.note?.trim().orEmpty(),
    )

    fun puedeAbrir(p: PagoEmpleadoDto): Boolean =
        p.id != null && PagosRules.estadoDe(p) in setOf(PagosRules.Estado.BORRADOR, PagosRules.Estado.PAGADO)

    /** El importe y el periodo solo se mueven mientras el dinero no ha salido. */
    fun cambiaImporte(p: PagoEmpleadoDto): Boolean = PagosRules.estadoDe(p) == PagosRules.Estado.BORRADOR

    /** Solo lo que cambió: así un pago ligado a una semana o a un periodo acepta su nota sin tocar su importe. */
    fun cambios(p: PagoEmpleadoDto, b: Borrador): Map<String, String> = buildMap {
        val antes = borrador(p)
        if (b.concepto.trim() != antes.concepto) put("concepto", b.concepto.trim())
        if (b.nota.trim() != antes.nota) put("note", b.nota.trim())
        if (cambiaImporte(p)) {
            val centavos = Dinero.parsearCentavos(b.importe)
            if (centavos != null && centavos != PagosRules.centavosDe(p)) put("amount", Dinero.formatear(centavos).replace(",", ""))
            if (b.desde != antes.desde) put("periodFrom", b.desde)
            if (b.hasta != antes.hasta) put("periodTo", b.hasta)
        }
    }

    /** Lo primero que falta; `null` = se puede guardar. */
    fun falta(p: PagoEmpleadoDto, b: Borrador, conComprobante: Boolean): String? = when {
        cambiaImporte(p) && (Dinero.parsearCentavos(b.importe) ?: 0L) <= 0L -> "Escribe el importe."
        b.concepto.isBlank() -> "Escribe el concepto."
        cambiaImporte(p) && (b.desde.isBlank() || b.hasta.isBlank()) -> "Elige el periodo: desde y hasta."
        cambiaImporte(p) && b.hasta < b.desde -> "El periodo no puede terminar antes de empezar."
        cambios(p, b).isEmpty() && !conComprobante -> "Cambia algo para poder guardar."
        else -> null
    }

    /** Qué pasa al anular, antes de decir que sí. */
    fun mensajeAnular(p: PagoEmpleadoDto): String {
        val base = "${PagosRules.montoTexto(p)} a ${PagosRules.empleadoTexto(p)}. Sale de la lista y deja de contar."
        val contable = if (PagosRules.estadoDe(p) == PagosRules.Estado.PAGADO) " Se revierte en contabilidad y su recibo deja de valer." else ""
        return "$base$contable No se puede deshacer; si hace falta, se registra otra vez."
    }

    const val AVISO_CORREGIDO = "Pago corregido."
    const val AVISO_ANULADO = "Pago anulado."
}
