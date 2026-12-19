import Foundation

/// Modelo único de actividades (Adam, 18-12-2026; API d74323fef `GET activities/tipos`; Android `TiposActividadRules`):
/// Área → Tipo. El catálogo vive en la API; aquí solo cómo se filtra y qué fija cada tipo.
struct AreaActividad: Decodable, Identifiable, Hashable {
    let clave: String
    let nombre: String
    let ayuda: String
    var id: String { clave }
}

struct TipoActividad: Decodable, Identifiable, Hashable {
    let clave: String
    let area: String
    let nombre: String
    let ayuda: String
    let coreKind: String
    let ticketType: String
    let ticketTypeCustom: String?
    let titulo: String?
    let pide: [String]
    let cierre: String
    /// Dónde se hace (auditoría 19-12): `escritorio` (sin foto de entrada ni salida) o `campo`. API vieja: no viene.
    var lugar: String? = nil
    var id: String { clave }

    var kind: CoreActivityKind? { CoreActivityKind(rawValue: coreKind) }
    var pideProyecto: Bool { pide.contains("proyecto") }
    var pideHorario: Bool { pide.contains("horario") }
    var cierreTexto: String { "Se da por terminada con: \(cierre.lowercased())." }
    /// Lo que el formulario va a pedir después (Android `pideTexto`); nil = nada especial.
    var pideTexto: String? {
        let nombres: [String: String] = [
            "proyecto": "proyecto", "clienteServicio": "cliente de servicio", "clienteFinal": "cliente final",
            "horario": "día y hora", "equipos": "equipos",
        ]
        var vistos: [String] = []
        for p in pide { if let n = nombres[p], !vistos.contains(n) { vistos.append(n) } }
        return vistos.isEmpty ? nil : "Te va a pedir: " + vistos.joined(separator: " · ")
    }
    /// Con qué se cierra y qué pide, en un solo pie.
    var resumenTexto: String { [cierreTexto, pideTexto].compactMap { $0 }.joined(separator: "\n") }
}

struct CatalogoTipos: Decodable {
    let areas: [AreaActividad]
    let tipos: [TipoActividad]
}

enum TiposActividadRules {
    /// Solo los tipos cuyo `coreKind` se le puede asignar a esa persona; áreas sin tipos no salen (igual que la web).
    static func permitidos(_ catalogo: CatalogoTipos?, kinds: [CoreActivityKind]) -> (areas: [AreaActividad], tipos: [TipoActividad]) {
        guard let catalogo else { return ([], []) }
        let claves = Set(kinds.map(\.rawValue))
        let tipos = catalogo.tipos.filter { claves.contains($0.coreKind) }
        let areas = catalogo.areas.filter { a in tipos.contains(where: { $0.area == a.clave }) }
        return (areas, tipos)
    }

    static func simboloDeArea(_ clave: String) -> String {
        switch clave {
        case "proyectos": return CoreActivityKind.proyecto.symbol
        case "servicios": return CoreActivityKind.servicio.symbol
        case "comercial": return CoreActivityKind.comercial.symbol
        default: return CoreActivityKind.tarea.symbol
        }
    }

    static func cargar() async -> CatalogoTipos? {
        guard let data = try? await ApiClient.shared.get("activities/tipos") else { return nil }
        return try? JSONDecoder().decode(CatalogoTipos.self, from: data)
    }
}
