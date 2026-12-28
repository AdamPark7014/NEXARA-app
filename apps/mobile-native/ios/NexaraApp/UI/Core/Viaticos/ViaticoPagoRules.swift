import Foundation

/// Quién ve «Registrar depósito» en el detalle de un viático. Pagar genera la póliza, y `PATCH viatics/:id/pagado`
/// pide `viatics.pay` (contabilidad, la gestora y dirección): administrar viáticos, que alcanza para
/// aprobar, ya no basta (los coordinadores aprueban pero no pagan). Espejo de `administraContabilidad` de Android.
/// Es una pista para no ofrecer lo que el servidor va a negar; su 403 sigue mandando y se enseña tal cual.
enum ViaticoPagoRules {
    /// `contabilidad.manage` sigue valiendo contra un servidor que todavía no reparte `viatics.pay`.
    static let permisosDePago: Set<String> = ["viatics.pay", "contabilidad.manage"]

    /// Superadmin (pasa cualquier candado) o el permiso exacto, como lo compara la API.
    static func administraContabilidad(isSuperAdmin: Bool, permisos: [String]) -> Bool {
        if isSuperAdmin { return true }
        return permisos.contains {
            permisosDePago.contains($0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased())
        }
    }

    /// El botón sale solo con el viático ya aprobado y permiso de contabilidad.
    static func puedePagar(estaAprobado: Bool, administraContabilidad: Bool) -> Bool {
        estaAprobado && administraContabilidad
    }

    /// Quien administra viáticos y ve uno aprobado pero no puede pagarlo: en vez de un hueco, se le dice quién lo hace.
    static func avisaQuePagaContabilidad(estaAprobado: Bool, administraViaticos: Bool, administraContabilidad: Bool) -> Bool {
        estaAprobado && administraViaticos && !administraContabilidad
    }

    static let avisoPagaContabilidad = "El depósito lo registra administración: aquí el viático ya quedó aprobado."
}

extension ViaticoSesion {
    /// `contabilidad.manage` o dirección: quien puede marcar un viático como pagado.
    static var administraContabilidad: Bool {
        guard let usuario = SessionStore.shared.currentUser else { return false }
        return ViaticoPagoRules.administraContabilidad(isSuperAdmin: usuario.isSuperAdmin, permisos: usuario.permissions)
    }
}
