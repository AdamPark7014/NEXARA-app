import Foundation

/// Quién firma un viático (21-12-2026: «primero pasa por el project manager y luego por el dueño»; API
/// `viaticos/autorizan-viaticos.ts`): el project manager (`coord_operaciones`) en el paso 0 y dirección (`ceo`) desde el 1.
/// Administración los asigna, los atiende y los paga, pero no los aprueba. La API decide y ya dice por viático a quién le toca
/// (`puedeDecidir`); esto solo se usa si no lo manda, para no enseñar un botón que contestaría 403. Espejo de Android
/// `ViaticoFirmaRules.kt`.
enum ViaticoFirmaRules {
    /// Los viáticos que ya venían en camino: el project manager los firma desde el paso 1 hasta este monto.
    static let topeProjectManager: Double = 5_000

    /// Las mismas palabras que la web (`gestion-viaticos`).
    static let loAutorizaDireccion = "Lo autorizan el encargado de proyectos y dirección"

    /// `rol` nil = super admin, que firma cualquier paso. Lo asignado (origen `ASIGNACION`) no lo aprueba quien lo
    /// asignó, salvo dirección.
    static func lePuedeTocar(
        rol: String?, paso: Int?, monto: Double,
        origen: String? = nil, asignadoPorId: Int? = nil, miId: Int? = nil
    ) -> Bool {
        guard let r = rol?.trimmingCharacters(in: .whitespaces).lowercased() else { return true }
        if loAsigneYo(rol: r, origen: origen, asignadoPorId: asignadoPorId, miId: miId) { return false }
        let primerPaso = (paso ?? 0) < 1
        switch r {
        // Al arquitecto solo le tocan los de sus proyectos, y eso lo dice la API.
        case "coord_admin", "arquitecto": return false
        case "coord_operaciones": return primerPaso || monto <= topeProjectManager
        case "ceo": return !primerPaso
        default: return true
        }
    }

    /// Quien mira lo asignó y no es dirección: en vez de «Aprobar» ve quién lo autoriza.
    static func loAsigneYo(rol: String?, origen: String?, asignadoPorId: Int?, miId: Int?) -> Bool {
        guard let r = rol?.trimmingCharacters(in: .whitespaces).lowercased(), r != "ceo",
              let asignadoPorId, let miId else { return false }
        return origen?.uppercased() == "ASIGNACION" && asignadoPorId == miId
    }

    /// Asignar viáticos es de quien los administra; el arquitecto solo firma los de sus proyectos (24-12-2026).
    static func puedeAsignar(administra: Bool, rol: String?) -> Bool {
        administra && rol?.trimmingCharacters(in: .whitespaces).lowercased() != "arquitecto"
    }

    /// La clave del rol de quien mira; nil para super admin.
    static var miRol: String? {
        guard let user = SessionStore.shared.currentUser, !user.isSuperAdmin else { return nil }
        return user.roleKey
    }
}
