package mx.nexara.mobile.nativeapp.ui.console.vehiculos

/**
 * Cuándo se pinta Vehículos. Quien revisa recibe la lista, los préstamos, lo que le toca decidir y los daños por revisar en
 * lecturas aparte; pintadas conforme llegaban, «Prestados» y «Te toca decidir» aparecían arriba y recorrían lo que ya se iba a
 * tocar. Se pinta todo junto. Espejo: `VehiculosCargaReglas.swift`.
 */
internal object VehiculosCargaRules {
    /** Tope de la espera: con una lectura lenta la pantalla no se queda en gris, aunque luego algo se acomode. */
    const val ESPERA_MAXIMA_MS = 4_000L

    /**
     * [listaLeida]: la lista ya contestó, bien o mal. [revisa]: la persona trae las lecturas de quien gestiona. [loDemasLeido]:
     * esas lecturas ya contestaron, bien o mal. A quien no revisa solo le llega la lista.
     */
    fun pintaTodo(listaLeida: Boolean, revisa: Boolean, loDemasLeido: Boolean, esperaVencida: Boolean): Boolean =
        listaLeida && (!revisa || loDemasLeido || esperaVencida)
}
