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
    /// El tipo pide «Sistema» (API 96ec38a97: proyectos levantamiento…retiro y servicios preventivo/correctivo/emergencia).
    /// API vieja: no viene = `false`.
    var pideSistema: Bool = false
    /// `administrativo` · `campo` (Operativo) · `arranque` (Servicios).
    var grupo: String? = nil
    var id: String { clave }

    private enum CodingKeys: String, CodingKey {
        case clave, area, nombre, ayuda, coreKind, ticketType, ticketTypeCustom, titulo, pide, cierre, lugar, pideSistema, grupo
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        clave = try c.decode(String.self, forKey: .clave)
        area = try c.decode(String.self, forKey: .area)
        nombre = try c.decode(String.self, forKey: .nombre)
        ayuda = try c.decode(String.self, forKey: .ayuda)
        coreKind = try c.decode(String.self, forKey: .coreKind)
        ticketType = try c.decode(String.self, forKey: .ticketType)
        ticketTypeCustom = try c.decodeIfPresent(String.self, forKey: .ticketTypeCustom)
        titulo = try c.decodeIfPresent(String.self, forKey: .titulo)
        pide = try c.decode([String].self, forKey: .pide)
        cierre = try c.decode(String.self, forKey: .cierre)
        lugar = try c.decodeIfPresent(String.self, forKey: .lugar)
        pideSistema = (try? c.decodeIfPresent(Bool.self, forKey: .pideSistema)) ?? false
        grupo = try? c.decodeIfPresent(String.self, forKey: .grupo)
    }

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

/// «Otro…» del campo Sistema tal como lo manda la API (`sistemaOtro`): el prefijo con que se guarda y los límites del texto.
struct SistemaOtroCatalogo: Decodable, Hashable {
    var prefijo: String?
    var etiqueta: String?
    var min: Int?
    var max: Int?
}

struct GrupoTipos: Decodable, Hashable {
    let clave: String
    let nombre: String
}

struct CatalogoTipos: Decodable {
    let areas: [AreaActividad]
    let tipos: [TipoActividad]
    /// Los ocho sistemas del catálogo (API 96ec38a97). API vieja: no viene y se usa el respaldo de `SistemasActividadRules`.
    var sistemas: [String]? = nil
    var sistemaOtro: SistemaOtroCatalogo? = nil
    var grupos: [GrupoTipos]? = nil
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

    /// Los tipos del área fija que esa persona puede recibir, con su grupo por delante; el que ya trae la tarjeta sale siempre.
    static func delArea(_ catalogo: CatalogoTipos?, area: String, kinds: [CoreActivityKind]?, actual: String) -> [(tipo: TipoActividad, nombre: String)] {
        guard let catalogo else { return [] }
        let grupos = catalogo.grupos ?? []
        let claves = kinds.map { Set($0.map(\.rawValue)) }
        let suyos = catalogo.tipos.filter { tipo in
            tipo.area == area && (tipo.clave == actual || (claves?.contains(tipo.coreKind) ?? true))
        }
        // Primero los que van sueltos y luego grupo por grupo, sin cambiar el orden del catálogo.
        var salida: [(tipo: TipoActividad, nombre: String)] = []
        for tipo in suyos where !grupos.contains(where: { $0.clave == tipo.grupo }) {
            salida.append((tipo: tipo, nombre: tipo.nombre))
        }
        for grupo in grupos {
            for tipo in suyos where tipo.grupo == grupo.clave {
                salida.append((tipo: tipo, nombre: "\(grupo.nombre) · \(tipo.nombre)"))
            }
        }
        return salida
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
