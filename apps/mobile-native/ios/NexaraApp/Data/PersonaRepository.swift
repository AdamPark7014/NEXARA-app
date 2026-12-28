import Foundation

/// Alguien en un renglón de la ficha (su jefe, su gente). Android `PersonaCortaDto`.
struct PersonaCorta: Identifiable, Equatable {
    let id: Int64
    let nombre: String
    let avatarUrl: String

    init(raw: [String: Any]) {
        id = StockParse.int64(raw["id"]) ?? 0
        nombre = StockParse.str(raw["nombre"])
        avatarUrl = StockParse.str(raw["avatarUrl"])
    }
}

/// `GET me/persona/:id`: lo que cualquier compañero puede ver de otro. Qué más se puede abrir (`puede`) lo decide la API; la app
/// solo pinta lo que viene en `true`. Android `FichaPersonaDto`.
struct FichaPersona: Equatable {
    let id: Int64
    let nombre: String
    let puesto: String
    let area: String
    let avatarUrl: String
    let activa: Bool
    let soyYo: Bool
    let jefe: PersonaCorta?
    let equipo: [PersonaCorta]
    let puedeActividades: Bool
    let puedeExpediente: Bool

    /// «Ingeniero de campo · Operaciones», sin repetir cuando el área y el puesto dicen lo mismo.
    var linea: String {
        let partes = [puesto, area].filter { !$0.isEmpty }
        return partes.count == 2 && partes[0] == partes[1] ? partes[0] : partes.joined(separator: " · ")
    }

    init(raw: [String: Any]) {
        let puede = (raw["puede"] as? [String: Any]) ?? [:]
        id = StockParse.int64(raw["id"]) ?? 0
        nombre = StockParse.str(raw["nombre"])
        puesto = StockParse.str(raw["puesto"])
        area = StockParse.str(raw["area"])
        avatarUrl = StockParse.str(raw["avatarUrl"])
        activa = raw["activa"] == nil ? true : ChatJSON.bool(raw["activa"])
        soyYo = ChatJSON.bool(raw["soyYo"])
        jefe = (raw["jefe"] as? [String: Any]).map(PersonaCorta.init).flatMap { $0.id > 0 ? $0 : nil }
        equipo = ((raw["equipo"] as? [[String: Any]]) ?? []).map(PersonaCorta.init).filter { $0.id > 0 }
        puedeActividades = ChatJSON.bool(puede["actividades"])
        puedeExpediente = ChatJSON.bool(puede["expediente"])
    }
}

enum PersonaRepository {
    static func ficha(_ userId: Int64) async throws -> FichaPersona {
        FichaPersona(raw: ConsoleHelpers.decodeMap(try await ApiClient.shared.get("me/persona/\(userId)")))
    }
}
