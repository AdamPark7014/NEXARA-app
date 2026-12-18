import Foundation

/// Quién firma un viático después de la revisión de Liz (Adam, 18-12-2026; API `viaticos/autorizan-viaticos.ts`).
/// Paso 0 es la revisión de administración; desde el paso 1 firman dirección (`ceo`, cierra de una vez cualquier
/// monto) y el project manager (`coord_operaciones`, David, hasta $5,000). La API decide; esto solo evita enseñar un
/// botón que contestaría 403. Espejo de Android `ViaticoFirmaRules.kt`.
enum ViaticoFirmaRules {
    static let topeProjectManager: Double = 5_000

    /// Roles que firman después de la revisión de Liz, no antes.
    private static let despuesDeLaRevision: Set<String> = ["ceo", "coord_operaciones"]

    static let loAutorizaDireccion = "Lo autoriza dirección"

    /// `rol` nil = super admin, que firma cualquier paso. Lo asignado (origen `ASIGNACION`) no lo aprueba quien lo
    /// asignó, salvo dirección, y dirección lo puede cerrar desde el paso 0 (Adam, 18-12-2026).
    static func lePuedeTocar(
        rol: String?, paso: Int?, monto: Double,
        origen: String? = nil, asignadoPorId: Int? = nil, miId: Int? = nil
    ) -> Bool {
        guard let r = rol?.trimmingCharacters(in: .whitespaces).lowercased() else { return true }
        if loAsigneYo(rol: r, origen: origen, asignadoPorId: asignadoPorId, miId: miId) { return false }
        let asignado = origen?.uppercased() == "ASIGNACION" && asignadoPorId != nil
        if r == "ceo" && asignado { return true }
        guard despuesDeLaRevision.contains(r) else { return true }
        guard (paso ?? 0) >= 1 else { return false }
        return r == "ceo" || monto <= topeProjectManager
    }

    /// Quien mira lo asignó y no es dirección: en vez de «Aprobar» ve «Lo autoriza dirección».
    static func loAsigneYo(rol: String?, origen: String?, asignadoPorId: Int?, miId: Int?) -> Bool {
        guard let r = rol?.trimmingCharacters(in: .whitespaces).lowercased(), r != "ceo",
              let asignadoPorId, let miId else { return false }
        return origen?.uppercased() == "ASIGNACION" && asignadoPorId == miId
    }

    /// La clave del rol de quien mira; nil para super admin.
    static var miRol: String? {
        guard let user = SessionStore.shared.currentUser, !user.isSuperAdmin else { return nil }
        return user.roleKey
    }
}
