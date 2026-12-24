import Foundation

/// `suggestedAmount` nil = no tiene sueldo semanal registrado. `openDays`: días con entrada y sin salida.
struct PrenominaFila: Decodable, Equatable {
    var userId: Int?
    var nombre: String?
    var totalMinutes: Int?
    var daysWithAttendance: Int?
    var approvedOvertimeMinutes: Int?
    var openDays: [String]?
    var sueldoSemanal: Double?
    var suggestedAmount: Double?
}

struct BorradoresCreados: Decodable {
    struct Saltado: Decodable {
        var userId: Int?
        var reason: String?
    }

    var created: Int?
    var skipped: [Saltado]?
}

/// Prenómina de todo el equipo (`employee-payments/preview-period` y `prenomina/batch`). Solo con señal: crea pagos.
enum PrenominaRepository {
    static func filas(desde: String, hasta: String) async throws -> [PrenominaFila] {
        struct Respuesta: Decodable { var rows: [PrenominaFila]? }
        let data = try await ApiClient.shared.get("employee-payments/preview-period", query: ["from": desde, "to": hasta])
        return try JSONDecoder().decode(Respuesta.self, from: data).rows ?? []
    }

    static func crearBorradores(desde: String, hasta: String, personas: [Int]) async throws -> BorradoresCreados {
        struct Cuerpo: Encodable { let from: String; let to: String; let userIds: [Int] }
        let cuerpo = Cuerpo(from: desde, to: hasta, userIds: personas)
        let data = try await ApiClient.shared.postJSON("employee-payments/prenomina/batch", body: cuerpo, soloEnLinea: true)
        return try JSONDecoder().decode(BorradoresCreados.self, from: data)
    }
}
