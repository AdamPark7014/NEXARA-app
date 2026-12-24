package mx.nexara.mobile.nativeapp.ui.console.more

/** Quién abre y quién mueve un proyecto: lo mismo que revisa el servidor. Gemelo de `QuienMueveProyectosReglas.swift`. */
object QuienMueveProyectosRules {
    /** Consultan proyectos; el servidor no les recibe uno nuevo aunque vean clientes. */
    private val SOLO_CONSULTAN = setOf("ing_soporte", "enc_soporte", "lider_diseno")

    /** Quien ve al cliente le abre su proyecto (Adam, 17-12-2026), aunque no administre actividades. */
    fun abreNuevos(esSuperAdmin: Boolean, permisos: Collection<String>, rol: String?): Boolean = when {
        esSuperAdmin || "activities.manage" in permisos -> true
        rol?.lowercase() in SOLO_CONSULTAN -> false
        else -> "clients.view" in permisos || "sales.view" in permisos
    }

    /** Quien lo lleva lo cambia, administre o no actividades. [gestiona] null = API anterior, que no lo contesta. */
    fun loCambia(esSuperAdmin: Boolean, permisos: Collection<String>, gestiona: Boolean?): Boolean =
        gestiona ?: (esSuperAdmin || "activities.manage" in permisos)
}
