package mx.nexara.mobile.nativeapp.ui.console.viaticos

/**
 * Quién firma un viático después de la revisión de Liz (Adam, 18-12-2026; API `viaticos/autorizan-viaticos.ts`).
 * Paso 0 es la revisión de administración; desde el paso 1 firman dirección (`ceo`, cierra de una vez cualquier monto)
 * y el project manager (`coord_operaciones`, David, hasta $5,000). La API decide; esto solo evita enseñar un botón que
 * contestaría 403. Espejo iOS: `ViaticoFirmaRules.swift`.
 */
object ViaticoFirmaRules {
    const val TOPE_PROJECT_MANAGER = 5_000.0

    /** Roles que firman después de la revisión de Liz, no antes. */
    private val DESPUES_DE_LA_REVISION = setOf("ceo", "coord_operaciones")

    fun lePuedeTocar(rol: String?, paso: Int?, monto: Double?): Boolean {
        val r = rol?.trim()?.lowercase() ?: return true
        if (r !in DESPUES_DE_LA_REVISION) return true
        if ((paso ?: 0) < 1) return false
        return r == "ceo" || (monto ?: 0.0) <= TOPE_PROJECT_MANAGER
    }
}
