package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * «Mis solicitudes» de vehículo (tanda 2 de «funciones que faltan», 20-12-2026): qué se ofrece sobre cada una y cómo se ve. Reglas puras;
 * prueba: `SolicitudVehiculoRulesTest`. Espejo iOS: `SolicitudVehiculoRules.swift`.
 *
 * `GET vehicles/mis-vehiculos` trae las últimas solicitudes tal cual, también la CANCELADA (no se filtra): se pinta «Cancelada» en gris y
 * nunca se ofrece cancelarla otra vez. La lista no dice si ya firmó alguien (`approvalStep`), así que «Cancelar solicitud» se ofrece en toda
 * `Pendiente` y, si el servidor contesta que ya avanzó, se enseña su texto («Esta solicitud ya avanzó…»).
 */
object SolicitudVehiculoRules {
    private fun estatus(valor: String?): String = valor?.trim()?.lowercase(Locale.ROOT).orEmpty()

    fun estaPendiente(s: SolicitudResumenDto): Boolean = estatus(s.estatusAprobacion).let { it.isEmpty() || it == "pendiente" }

    fun estaCancelada(s: SolicitudResumenDto): Boolean = estatus(s.estatusAprobacion).startsWith("cancelad")

    /** Solo lo pendiente que ya está guardado (con id) se cancela; lo aprobado, rechazado o cancelado no. */
    fun puedeCancelar(s: SolicitudResumenDto): Boolean = (s.id ?: 0L) > 0L && estaPendiente(s)

    /** El tono del chip: verde lo aprobado, rojo lo rechazado, gris lo cancelada (ya no espera nada) y ámbar lo que espera. */
    fun tono(s: SolicitudResumenDto): NxTone = when {
        estaCancelada(s) -> NxTone.Neutral
        estatus(s.estatusAprobacion) in setOf("aprobada", "aprobado") -> NxTone.Success
        estatus(s.estatusAprobacion) in setOf("rechazada", "rechazado") -> NxTone.Danger
        else -> NxTone.Warning
    }

    /** «Cancelada» (femenino: es una solicitud); lo demás lo pone `NxStatusLabels` desde la pantalla. */
    const val ETIQUETA_CANCELADA = "Cancelada"

    /** Qué se cancela, para la hoja de confirmación: «Nissan Frontier · TXA-12-34». */
    fun resumen(s: SolicitudResumenDto): String =
        listOfNotNull(
            s.nombreVehiculo?.takeIf { it.isNotBlank() },
            s.placasVehiculo?.takeIf { it.isNotBlank() },
        ).joinToString(" · ").ifBlank { "Solicitud de vehículo" }
}
