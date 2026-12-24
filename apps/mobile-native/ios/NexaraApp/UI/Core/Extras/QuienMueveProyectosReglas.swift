import Foundation

/// Quién abre y quién mueve un proyecto: lo mismo que revisa el servidor. Gemelo de `QuienMueveProyectosRules.kt`.
enum QuienMueveProyectosReglas {
    /// Consultan proyectos; el servidor no les recibe uno nuevo aunque vean clientes.
    private static let soloConsultan: Set<String> = ["ing_soporte", "enc_soporte", "lider_diseno"]

    /// Quien ve al cliente le abre su proyecto (Adam, 17-12-2026), aunque no administre actividades.
    static func abreNuevos(esSuperAdmin: Bool, permisos: [String], rol: String?) -> Bool {
        if esSuperAdmin || permisos.contains("activities.manage") { return true }
        if soloConsultan.contains((rol ?? "").lowercased()) { return false }
        return permisos.contains("clients.view") || permisos.contains("sales.view")
    }

    /// Quien lo lleva lo cambia, administre o no actividades. `gestiona` nil = API anterior, que no lo contesta.
    static func loCambia(esSuperAdmin: Bool, permisos: [String], gestiona: Bool?) -> Bool {
        gestiona ?? (esSuperAdmin || permisos.contains("activities.manage"))
    }
}
