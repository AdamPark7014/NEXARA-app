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

    /**
     * Lo que alguien asignó (origen `ASIGNACION`) no lo aprueba quien lo asignó, salvo dirección. Lo que asigna Liz va
     * David (paso 0, sin tope) → dirección (paso 1) (Adam, 18-12-2026; API `CADENA_ASIGNADO_POR_ADMIN`). La app no sabe
     * el rol de quien asignó: con un asignado deja a David en el paso 0, y el 403 de la API corrige el caso raro.
     */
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
        val asignado = origen.equals("ASIGNACION", ignoreCase = true) && asignadoPorId != null
        if (r !in DESPUES_DE_LA_REVISION) return true
        if (asignado && r == "coord_operaciones" && (paso ?: 0) == 0) return true
        if ((paso ?: 0) < 1) return false
        return r == "ceo" || (monto ?: 0.0) <= TOPE_PROJECT_MANAGER
    }

    /** Quien mira lo asignó y no es dirección: en vez de «Aprobar» ve «Lo autoriza dirección». */
    fun loAsigneYo(rol: String?, origen: String?, asignadoPorId: Long?, miId: Long?): Boolean {
        val r = rol?.trim()?.lowercase() ?: return false
        if (r == "ceo" || asignadoPorId == null || miId == null) return false
        return origen.equals("ASIGNACION", ignoreCase = true) && asignadoPorId == miId
    }

    /** Las mismas palabras que la web (`gestion-viaticos`, 18-12-2026). */
    const val LO_AUTORIZA_DIRECCION = "Lo autorizan David y dirección"
}
