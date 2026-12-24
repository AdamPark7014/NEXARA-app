import Foundation

// Una sola cotización abierta a quien no tiene el módulo, mientras dure su actividad (`apps/api/src/cotizacion-abierta`), espejo de
// `CotizacionAbiertaApi.kt`. Ni costo ni margen llegan aquí.

struct CotizacionAbierta: Decodable, Equatable {
    struct Partida: Decodable, Equatable {
        var id: Int?
        var name: String?
        var unit: String?
        var qty: Double?
        var unitPrice: Double?
    }

    /// `abierto` · `revocado` · `terminada`.
    var estado: String?
    var folio: String?
    var titulo: String?
    var cliente: String?
    var para: String?
    var otorgadoPor: String?
    var cambios: Int?
    var soyQuienLaTrabaja: Bool?
    var puedeCerrar: Bool?
    var puedeEditar: Bool?
    /// Se regresa al guardar: si alguien más guardó antes, el servidor contesta 409.
    var version: String?
    var partidas: [Partida]?
}

struct GuardarPartidasCuerpo: Encodable, Equatable {
    struct Partida: Encodable, Equatable {
        let id: Int?
        let name: String
        let unit: String?
        let qty: Int
        let unitPrice: Double
    }

    let version: String
    let partidas: [Partida]
}

final class CotizacionAbiertaRepository {
    static let shared = CotizacionAbiertaRepository()
    private let api = ApiClient.shared
    private init() {}

    /// `nil` si la actividad no tiene cotización abierta o a quien pregunta no le toca saberlo (contesta un cuerpo vacío).
    func leer(activityId: Int) async throws -> CotizacionAbierta? {
        let data = try await api.get("activities/\(activityId)/cotizacion-abierta")
        guard !data.isEmpty, data != Data("null".utf8) else { return nil }
        let abierta: CotizacionAbierta = try ApiClient.decodeOne(data)
        return abierta.folio == nil ? nil : abierta
    }

    /// Sin cola: guardar reemplaza todas las partidas, y encolado pisaría lo que otro ya guardó.
    func guardar(activityId: Int, _ cuerpo: GuardarPartidasCuerpo) async throws -> CotizacionAbierta {
        try ApiClient.decodeOne(
            try await api.putJSON("activities/\(activityId)/cotizacion-abierta", body: cuerpo, soloEnLinea: true)
        )
    }

    func cerrar(activityId: Int) async throws -> CotizacionAbierta {
        try ApiClient.decodeOne(
            try await api.postJSON("activities/\(activityId)/cotizacion-abierta/cerrar", body: [String: String](), soloEnLinea: true)
        )
    }
}
