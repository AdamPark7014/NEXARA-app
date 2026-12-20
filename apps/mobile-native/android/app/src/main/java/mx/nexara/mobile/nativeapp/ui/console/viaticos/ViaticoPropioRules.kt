package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.ViaticoDto

/**
 * Lo que se corrige en un viático propio (`PATCH viatics/:id`): cada campo va solo si cambió. [centavos] es el monto nuevo; con
 * [deshacerReparto] el cambio también quita el reparto entre actividades (el servidor no deja un monto distinto con el reparto viejo).
 */
data class ViaticoCambios(
    val categoria: String? = null,
    val motivo: String? = null,
    val centavos: Long? = null,
    val deshacerReparto: Boolean = false,
) {
    val vacio: Boolean get() = categoria == null && motivo == null && centavos == null
}

/**
 * Cancelar y corregir MI viático mientras nadie lo ha revisado (tanda 2 de «funciones que faltan», 20-12-2026). Reglas puras; prueba:
 * `ViaticoPropioRulesTest`. Espejo del servidor (`viaticoPropioSinTocar` en `viaticos.service.ts`): la app solo ofrece el botón cuando el
 * servidor lo va a aceptar, y si aun así contesta que no (alguien lo firmó en ese instante), se enseña su motivo.
 */
object ViaticoPropioRules {
    /** Tope del motivo del viático en el servidor (`@MaxLength(1000)`). */
    const val MOTIVO_MAX = 1000

    /**
     * ¿Se puede cancelar o corregir? Es mío, lo pedí yo (no me lo asignaron), sigue `Pendiente` en el primer paso, sin una sola firma
     * en el rastro y sin póliza. Con [miId] desconocido (sesión sin id) no se ofrece: es de quien lo pidió y no se puede comprobar.
     */
    fun puedeCancelarOEditar(v: ViaticoDto, miId: Long?): Boolean {
        if (miId == null || miId <= 0L) return false
        if (v.usuarioId == null || v.usuarioId != miId) return false
        if (!v.estaPendiente()) return false
        if ((v.approvalStep ?: 0) > 0) return false
        if (!v.origen.isNullOrBlank() && !v.origen.equals("SOLICITUD", ignoreCase = true)) return false
        if (!v.contabilidadRef.isNullOrBlank()) return false
        return !tieneFirmas(v.approvalTrail)
    }

    /** El rastro de aprobación trae algo (el servidor cuenta cualquier elemento, no solo las aprobaciones). */
    fun tieneFirmas(rastro: Any?): Boolean = (rastro as? List<*>).orEmpty().isNotEmpty()

    /** En cuántas actividades está repartido (0 = sin reparto). */
    fun repartidoEn(v: ViaticoDto): Int = v.repartos.orEmpty().size

    /** El texto que se escribe hoy en el campo del monto: «1000.00», sin comas. */
    fun montoTexto(v: ViaticoDto): String = montoInicial(v)

    /**
     * El aviso que se enseña ANTES de guardar cuando el monto nuevo deja descuadrado el reparto; `null` si no hay reparto o el monto no
     * cambia. Guardar quita el reparto (se puede volver a hacer desde «Repartir»).
     */
    fun avisoDeReparto(v: ViaticoDto, centavosNuevos: Long?): String? {
        val partes = repartidoEn(v)
        if (partes == 0 || centavosNuevos == null) return null
        if (centavosNuevos == Dinero.deApi(v.montoSolicitado)) return null
        return "Este viático está repartido entre $partes actividades. Al cambiar el monto se quita el reparto; " +
            "después lo repartes de nuevo."
    }

    /** La falla de un campo, o `null` si está bien. El motivo nunca queda vacío y el monto es un importe válido mayor que cero. */
    fun errorDeMotivo(motivo: String): String? = when {
        motivo.isBlank() -> "Di en qué se gastó"
        motivo.trim().length > MOTIVO_MAX -> "Máximo $MOTIVO_MAX caracteres"
        else -> null
    }

    fun errorDeMonto(texto: String): String? {
        val centavos = Dinero.parsearCentavos(texto)
        return if (centavos == null || centavos <= 0L) "Captura un importe mayor que cero" else null
    }

    /**
     * Los cambios contra el viático tal como está: solo lo que de verdad cambió (comparado ya recortado y en centavos). `null` si no
     * cambió nada o si algún campo no es válido; así «Guardar» no se enciende para mandar lo mismo.
     */
    fun cambios(original: ViaticoDto, categoria: String, motivo: String, montoTexto: String): ViaticoCambios? {
        if (errorDeMotivo(motivo) != null || errorDeMonto(montoTexto) != null) return null
        val centavos = Dinero.parsearCentavos(montoTexto) ?: return null
        val cambioMonto = centavos != Dinero.deApi(original.montoSolicitado)
        val cambios = ViaticoCambios(
            categoria = categoria.trim().takeIf { it.isNotEmpty() && !it.equals(original.categoria?.trim(), ignoreCase = true) },
            motivo = motivo.trim().takeIf { it != original.motivo?.trim().orEmpty() },
            centavos = centavos.takeIf { cambioMonto },
            deshacerReparto = cambioMonto && repartidoEn(original) > 0,
        )
        return cambios.takeUnless { it.vacio }
    }
}
