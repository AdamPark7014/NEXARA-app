import Foundation

/// Tiempos de obra (`GET me/obra`): lo que de verdad tomó cada trabajo contra lo que se calculó.
struct TiemposObra: Decodable, Equatable {
    /// `calculadoMin` nil: a ese trabajo nadie le calculó tiempo.
    struct PorTipo: Decodable, Equatable, Identifiable {
        let tipo: String
        var veces: Int?
        var realMin: Double?
        var calculadoMin: Double?
        var id: String { tipo }
    }

    struct PorSitio: Decodable, Equatable, Identifiable {
        let sitio: String
        var actividades: Int?
        var minutos: Double?
        var sinProyecto: [Int]?
        var id: String { sitio }
    }

    var actividades: Int?
    var minutos: Int?
    var ligadas: Int?
    var porTipo: [PorTipo]?
    var porSitio: [PorSitio]?
}

struct ObraLigada: Decodable, Equatable {
    var ligadas: Int?
    var omitidas: Int?
}

final class ObraRepository {
    static let shared = ObraRepository()

    private struct Ligar: Encodable {
        let actividadIds: [Int]
        let projectId: Int
    }

    func obra() async throws -> TiemposObra {
        try JSONDecoder().decode(TiemposObra.self, from: try await ApiClient.shared.get("me/obra"))
    }

    /// Solo liga: no cambia el estatus ni avisa. Salta las que otro ya ligó. No se encola.
    func ligar(_ actividadIds: [Int], a projectId: Int) async throws -> ObraLigada {
        let data = try await ApiClient.shared.postJSON(
            "me/obra/ligar", body: Ligar(actividadIds: actividadIds, projectId: projectId), soloEnLinea: true
        )
        return try JSONDecoder().decode(ObraLigada.self, from: data)
    }
}
