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
        APOYO("Pedirle apoyo a alguien"),
        CREAR_PROYECTO("Crear proyecto"),
        REVISAR("Marcar como revisada"),
        RETOMAR("Retomar como borrador"),
        DESCARTAR("Descartar", destructiva = true),
    }

    /** [puedeAsignar]: pedir apoyo deja una actividad, y el servidor solo se lo permite a quien reparte trabajo. */
    fun acciones(d: CotizacionDetalleDto, puedeAsignar: Boolean = false): List<Accion> =
        porEstado(d).filter { it != Accion.APOYO || puedeAsignar }

    /** Como `puedeGestionarActividades` del servidor. */
    fun puedeAsignar(superAdmin: Boolean, permisos: Collection<String>, rol: String?): Boolean =
        superAdmin || "activities.manage" in permisos || "console.admin" in permisos || rol?.trim()?.lowercase() == "enc_soporte"

    private fun porEstado(d: CotizacionDetalleDto): List<Accion> = when (CotizacionesRules.estado(d.estado)) {
        CotizacionesRules.Estado.BORRADOR -> listOf(Accion.PASAR, Accion.APOYO, Accion.REVISAR, Accion.DESCARTAR)
        CotizacionesRules.Estado.ENVIADA -> listOf(Accion.PERDER, Accion.REVISAR)
        CotizacionesRules.Estado.RECHAZADA, CotizacionesRules.Estado.VENCIDA -> listOf(Accion.RETOMAR, Accion.REVISAR)
        // Una ganada ya no cambia; si su proyecto no se pudo crear entonces, se crea ahora (como en la web).
        CotizacionesRules.Estado.APROBADA ->
            if (d.hilo != null && d.hilo.proyecto == null) listOf(Accion.CREAR_PROYECTO) else emptyList()
        else -> emptyList()
    }

    const val AVISO_REVISADA = "Quedaste registrado como «Revisó»."
    const val AVISO_PASADA = "Se la pasaste a tu compañero y ya le llegó el aviso."
    const val AVISO_APOYO = "Le llegó la actividad, con esta cotización abierta."
    fun avisoDeProyecto(error: String?): String =
        error?.trim()?.ifEmpty { null }?.let { "El proyecto no se pudo crear: $it" } ?: "Se creó su proyecto."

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

    /** Lo que se le pide a quien apoya va como indicaciones de su actividad. */
    const val NOTA_DE_APOYO_MAXIMA = 1000

    fun motivoValido(motivo: String): Boolean = motivo.trim().length >= MOTIVO_MINIMO

    /** «Ana López · Ventas», o solo el nombre. */
    fun lineaDeCompanero(c: CotizacionCompaneroDto): String =
        listOfNotNull(c.nombre, c.puesto).map { it.trim() }.filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { "Sin nombre" }
}
