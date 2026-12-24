import Foundation

// Pedirle una actividad a un compañero (`apps/api/src/me/peer-requests.service.ts`), espejo de `SolicitudesCompanerosApi.kt`: si
// acepta, la actividad queda a su nombre.

struct CompaneroDeSolicitud: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var puesto: String?
}

struct ActividadDeCompanero: Decodable, Hashable {
    var id: Int
    var anNumber: String?
}

struct SolicitudCompanero: Decodable, Hashable, Identifiable {
    var id: Int
    var title: String?
    var description: String?
    /// `PENDING` · `ACCEPTED` · `REJECTED`.
    var status: String?
    var rejectReason: String?
    var createdAt: String?
    var fromUser: CompaneroDeSolicitud?
    var toUser: CompaneroDeSolicitud?
    var activity: ActividadDeCompanero?
}

struct SolicitudesCompaneros: Decodable {
    var sent: [SolicitudCompanero]?
    var received: [SolicitudCompanero]?
}

final class SolicitudesCompanerosRepository {
    static let shared = SolicitudesCompanerosRepository()
    private let api = ApiClient.shared
    private init() {}

    private struct Pedir: Encodable {
        let toUserId: Int
        let title: String
        let description: String?
    }

    func mias() async throws -> SolicitudesCompaneros {
        try ApiClient.decodeOne(try await api.get("me/activity-requests"))
    }

    /// Todo el personal activo menos uno mismo, sin recorte por organigrama.
    func companeros() async throws -> [CompaneroDeSolicitud] {
        try ApiClient.decodeOne(try await api.get("me/activity-requests/candidates"))
    }

    func pedir(a id: Int, titulo: String, detalle: String?) async throws {
        _ = try await api.postJSON("me/activity-requests", body: Pedir(toUserId: id, title: titulo, description: detalle), soloEnLinea: true)
    }

    func cancelar(_ id: Int) async throws {
        _ = try await api.postJSON("me/activity-requests/\(id)/cancelar", body: [String: String](), soloEnLinea: true)
    }

    func aceptar(_ id: Int) async throws {
        _ = try await api.patchJSON("me/activity-requests/\(id)/accept", body: [String: String](), soloEnLinea: true)
    }

    func rechazar(_ id: Int, motivo: String) async throws {
        _ = try await api.patchJSON("me/activity-requests/\(id)/reject", body: ["reason": motivo], soloEnLinea: true)
    }
}
