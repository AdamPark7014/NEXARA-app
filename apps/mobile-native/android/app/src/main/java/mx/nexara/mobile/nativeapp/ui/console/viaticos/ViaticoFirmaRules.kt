package mx.nexara.mobile.nativeapp.ui.console.viaticos

/**
 * Quién firma un viático (21-12-2026: «primero pasa por el project manager y luego por el dueño»; API
 * `viaticos/autorizan-viaticos.ts`): el project manager (`coord_operaciones`) en el paso 0 y dirección (`ceo`) desde el 1.
 * Administración los asigna, los atiende y los paga, pero no los aprueba. La API decide y ya dice por viático a quién le toca
 * (`puedeDecidir`); esto solo se usa si no lo manda, para no enseñar un botón que contestaría 403. Espejo iOS: `ViaticoFirmaRules.swift`.
 */
object ViaticoFirmaRules {
    /** Los viáticos que ya venían en camino: el project manager los firma desde el paso 1 hasta este monto. */
    const val TOPE_PROJECT_MANAGER = 5_000.0

    /** Lo que alguien asignó (origen `ASIGNACION`) no lo aprueba quien lo asignó, salvo dirección. [rol] null = super admin. */
    fun lePuedeTocar(
        rol: String?,
        paso: Int?,
        monto: Double?,
        origen: String? = null,
        asignadoPorId: Long? = null,
        miId: Long? = null,
    ): Boolean {
        val r = rol?.trim()?.lowercase() ?: return true
        if (loAsigneYo(r, origen, asignadoPorId, miId)) return false
        val primerPaso = (paso ?: 0) < 1
        return when (r) {
            // Al arquitecto solo le tocan los de sus proyectos, y eso lo dice la API.
            "coord_admin", "arquitecto" -> false
            "coord_operaciones" -> primerPaso || (monto ?: 0.0) <= TOPE_PROJECT_MANAGER
            "ceo" -> !primerPaso
            else -> true
        }
    }

    /** Quien mira lo asignó y no es dirección: en vez de «Aprobar» ve quién lo autoriza. */
    fun loAsigneYo(rol: String?, origen: String?, asignadoPorId: Long?, miId: Long?): Boolean {
        val r = rol?.trim()?.lowercase() ?: return false
        if (r == "ceo" || asignadoPorId == null || miId == null) return false
        return origen.equals("ASIGNACION", ignoreCase = true) && asignadoPorId == miId
    }

    /** Asignar viáticos es de quien los administra; el arquitecto solo firma los de sus proyectos (24-12-2026). */
    fun puedeAsignar(administra: Boolean, rol: String?): Boolean = administra && rol?.trim()?.lowercase() != "arquitecto"

    /** Las mismas palabras que la web (`gestion-viaticos`). */
    const val LO_AUTORIZA_DIRECCION = "Lo autorizan el encargado de proyectos y dirección"
}
