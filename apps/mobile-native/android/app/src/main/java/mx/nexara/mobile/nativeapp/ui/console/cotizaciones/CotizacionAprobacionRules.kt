package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionAutorizacionDto

/**
 * La firma de dirección antes de enviar (margen debajo del mínimo o monto sobre el tope). La regla la decide el servidor y
 * viene en la ficha (`autorizacion`); aquí solo se escoge el botón. Gemelo de `CotizacionAprobacionRules.swift` y de
 * `accionDelPanel` / `porQueEsaAccion` de la web.
 */
object CotizacionAprobacionRules {

    enum class Paso { LIBRE, PEDIR, ESPERAR }

    /** Solo cuenta en un borrador listo para salir: antes manda lo que le falta. */
    fun paso(borradorListo: Boolean, a: CotizacionAutorizacionDto?): Paso = when {
        !borradorListo || a?.motivo.isNullOrBlank() -> Paso.LIBRE
        a?.estado == "por_pedir" -> Paso.PEDIR
        a?.estado == "pendiente" -> Paso.ESPERAR
        else -> Paso.LIBRE
    }

    fun porQue(borradorListo: Boolean, a: CotizacionAutorizacionDto?, margenMinimo: Double?): String? = when {
        !borradorListo || a?.motivo.isNullOrBlank() -> null
        a?.estado == "autorizada" -> YA_AUTORIZADA
        a?.estado == "pendiente" -> "Ya la tiene dirección. Te avisamos cuando conteste."
        a?.motivo == "margen" -> "Con margen debajo de ${porcentaje(margenMinimo ?: 10.0)} %, la autoriza dirección antes de enviarse."
        else -> "Por su monto, la autoriza dirección antes de enviarse."
    }

    const val YA_AUTORIZADA = "Dirección ya la autorizó: se puede enviar."

    fun aviso(a: CotizacionAutorizacionDto): String =
        if (a.estado == "autorizada") YA_AUTORIZADA else "Se la pedimos a dirección. Te avisamos cuando conteste."

    private fun porcentaje(n: Double): String = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()
}
