import Foundation

// Guardias de fin de semana — espejo de `GuardiasRepository.kt` (`apps/api/src/guardias`).
// Sábado y domingo checa cualquiera; la guardia dice a quién le toca trabajar, le manda el aviso y marca si no
// llegó (Adam, 19-12-2026). Quién programa a quién lo decide el servidor (`puedeProgramar`, `personas`,
// `puedeQuitar`). Todo opcional: un campo que el servidor deje de mandar no tumba la pantalla.

struct PersonaGuardia: Decodable, Identifiable, Hashable {
    var id: Int
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
}

struct Guardia: Decodable, Identifiable, Hashable {
    var id: Int
    var userId: Int?
    /// `AAAA-MM-DD`.
    var fecha: String?
    var nota: String?
    var persona: PersonaGuardia?
    var puedeQuitar: Bool?
    /// `PROXIMA` · `ESPERANDO` · `LLEGO` · `NO_LLEGO` · `SIN_DATO`. Un API viejo no lo manda.
    var estado: String?
    /// Hora de su entrada de ese día (ISO), si checó.
    var entradaAt: String?
}

struct GuardiasRango: Decodable {
    var desde: String?
    var hasta: String?
    var hoy: String?
    var puedeProgramar: Bool?
    var personas: [PersonaGuardia]?
    var items: [Guardia]?
}

/// Leer puede salir de lo último guardado; programar y quitar **no se encolan**: una guardia que llega tarde
/// ya no avisa a tiempo, mejor que el jefe vea el error y lo vuelva a intentar.
final class GuardiasRepository {
    static let shared = GuardiasRepository()

    private init() {}

    func listar(desde: String, hasta: String) async throws -> GuardiasRango {
        let data = try await ApiClient.shared.get("guardias", query: ["desde": desde, "hasta": hasta])
        return try JSONDecoder().decode(GuardiasRango.self, from: data)
    }

    func programar(userId: Int, fecha: String, nota: String) async throws {
        struct Cuerpo: Encodable {
            let userId: Int
            let fecha: String
            let nota: String?
        }
        try await CoreRepository.requireOnline()
        let limpia = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.postJSON(
            "guardias",
            body: Cuerpo(userId: userId, fecha: fecha, nota: limpia.isEmpty ? nil : limpia)
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    func quitar(id: Int) async throws {
        try await CoreRepository.requireOnline()
        try await ApiClient.shared.delete("guardias/\(id)")
    }
}
