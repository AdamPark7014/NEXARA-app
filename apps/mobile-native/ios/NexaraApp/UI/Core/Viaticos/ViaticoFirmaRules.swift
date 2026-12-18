import Foundation

/// Quién firma un viático después de la revisión de Liz (Adam, 18-12-2026; API `viaticos/autorizan-viaticos.ts`).
/// Paso 0 es la revisión de administración; desde el paso 1 firman dirección (`ceo`, cierra de una vez cualquier
/// monto) y el project manager (`coord_operaciones`, David, hasta $5,000). La API decide; esto solo evita enseñar un
/// botón que contestaría 403. Espejo de Android `ViaticoFirmaRules.kt`.
enum ViaticoFirmaRules {
    static let topeProjectManager: Double = 5_000

    /// Roles que firman después de la revisión de Liz, no antes.
    private static let despuesDeLaRevision: Set<String> = ["ceo", "coord_operaciones"]

    /// `rol` nil = super admin, que firma cualquier paso.
    static func lePuedeTocar(rol: String?, paso: Int?, monto: Double) -> Bool {
        guard let r = rol?.trimmingCharacters(in: .whitespaces).lowercased() else { return true }
        guard despuesDeLaRevision.contains(r) else { return true }
        guard (paso ?? 0) >= 1 else { return false }
        return r == "ceo" || monto <= topeProjectManager
    }

    /// La clave del rol de quien mira; nil para super admin.
    static var miRol: String? {
        guard let user = SessionStore.shared.currentUser, !user.isSuperAdmin else { return nil }
        return user.roleKey
    }
}
