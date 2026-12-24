package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionCompaneroDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto

/**
 * «Otras acciones» de la ficha: lo que la web ofrece en el seguimiento además del botón principal (`planDeAcciones` de
 * `apps/web/lib/cotizaciones-detalle.ts`). Gemelo de `CotizacionAccionesRules.swift`: mismas acciones, orden y textos.
 * El servidor decide en última instancia; aquí solo se ordena qué se ofrece en cada estado.
 */
object CotizacionSeguimientoRules {

    enum class Accion(val titulo: String, val destructiva: Boolean = false) {
        PERDER("La perdimos"),
        PASAR("Pasar a un compañero"),
        REVISAR("Marcar como revisada"),
        RETOMAR("Retomar como borrador"),
        DESCARTAR("Descartar", destructiva = true),
    }

    fun acciones(d: CotizacionDetalleDto): List<Accion> = when (CotizacionesRules.estado(d.estado)) {
        CotizacionesRules.Estado.BORRADOR -> listOf(Accion.PASAR, Accion.REVISAR, Accion.DESCARTAR)
        CotizacionesRules.Estado.ENVIADA -> listOf(Accion.PERDER, Accion.REVISAR)
        CotizacionesRules.Estado.RECHAZADA, CotizacionesRules.Estado.VENCIDA -> listOf(Accion.RETOMAR, Accion.REVISAR)
        // Una ganada ya no cambia.
        else -> emptyList()
    }

    const val AVISO_REVISADA = "Quedaste registrado como «Revisó»."
    const val AVISO_PASADA = "Se la pasaste a tu compañero y ya le llegó el aviso."
    const val AVISO_RETOMADA = "Quedó como borrador. Ya puedes editarla."
    const val AVISO_DESCARTADA = "Cotización descartada."
    const val AVISO_PERDIDA = "Quedó como perdida, con su motivo."

    /** Los motivos de un toque de la web. */
    val MOTIVOS_DE_PERDIDA = listOf(
        "Por precio",
        "Se fue con otro",
        "Por tiempo de entrega",
        "Ya no lo necesita",
        "Dejó de contestar",
    )

    /** El servidor pide al menos 5 letras de motivo (`RechazarCotizacionDto`) y deja la nota en 500. */
    const val MOTIVO_MINIMO = 5
    const val NOTA_MAXIMA = 500

    fun motivoValido(motivo: String): Boolean = motivo.trim().length >= MOTIVO_MINIMO

    /** «Ana López · Ventas», o solo el nombre. */
    fun lineaDeCompanero(c: CotizacionCompaneroDto): String =
        listOfNotNull(c.nombre, c.puesto).map { it.trim() }.filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { "Sin nombre" }
}
