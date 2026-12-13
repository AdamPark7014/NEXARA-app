import Foundation

/// Usuarios en el iPhone, solo consulta (Adam, 13-12-2026) — Android `UsuariosRepository`. Lee `GET users`
/// (`users.controller.ts` → `findAllVisibleIam`), lo mismo que `/erp/users`: puesto, área, último acceso, bloqueo y
/// riesgo. Altas, cambios y bloqueos siguen en la computadora. Todo opcional: un campo que falte no tumba la pantalla.
struct UsuarioRef: Decodable, Hashable {
    var id: Int?
    var nombre: String?
}

struct UsuarioCuenta: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var email: String?
    var isActive: Bool?
    var employeeNumber: String?
    var role: UsuarioRef?
    var department: UsuarioRef?
    var manager: UsuarioRef?
    var lastLoginAt: String?
    var lastLoginDevice: String?
    var lockedUntil: String?
    var mfaEnabled: Bool?
    /// `low` · `medium` · `high`, calculado por la API.
    var riskLevel: String?
    var activeSessions: Int?
}

final class UsuariosRepository {
    static let shared = UsuariosRepository()
    private let api = ApiClient.shared
    private init() {}

    func usuarios() async throws -> [UsuarioCuenta] {
        try ApiClient.decodeList(try await api.get("users"))
    }
}
