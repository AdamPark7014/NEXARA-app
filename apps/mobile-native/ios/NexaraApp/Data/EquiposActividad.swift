import Foundation

/// Equipos de la actividad (modelo único, Adam 18-12-2026). Espejo de la web (`apps/web/lib/equipos-api.ts`,
/// b0a9aa3a7) y de Android (`EquiposRules`). Cada unidad se vuelve un punto a documentar con fotos.
struct CampoEquipo: Decodable, Hashable {
    let clave: String
    let etiqueta: String
    let tipo: String
}

struct FamiliaEquipo: Decodable, Identifiable, Hashable {
    let clave: String
    let nombre: String
    let campos: [CampoEquipo]
    var id: String { clave }
}

struct EquipoDelCatalogo: Decodable, Identifiable, Hashable {
    let clave: String
    let familia: String
    let nombre: String
    let marca: String?
    let modelo: String?
    var id: String { clave }
}

struct CatalogoEquipos: Decodable {
    let familias: [FamiliaEquipo]
    let equipos: [EquipoDelCatalogo]
}

struct EquipoElegido: Codable, Hashable {
    let clave: String?
    let familia: String
    let nombre: String
    var cantidad: Int
}

struct PuntoDeEquipo: Encodable, Equatable {
    let nombre: String
    let momentos: [String]
}

enum EquiposRules {
    static let maxPuntos = 40

    /// «Impresora · HP LaserJet M404».
    static func nombre(_ e: EquipoDelCatalogo) -> String {
        let extra = [e.marca, e.modelo].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
        return extra.isEmpty ? e.nombre : "\(e.nombre) · \(extra)"
    }

    /// Agregar uno ya puesto suma una unidad (máximo 200).
    static func poner(_ lista: [EquipoElegido], _ e: EquipoDelCatalogo) -> [EquipoElegido] {
        var out = lista
        if let i = out.firstIndex(where: { $0.clave == e.clave }) {
            out[i].cantidad = min(200, out[i].cantidad + 1)
        } else {
            out.append(EquipoElegido(clave: e.clave, familia: e.familia, nombre: nombre(e), cantidad: 1))
        }
        return out
    }

    /// «Cámara domo 1», «Cámara domo 2»… (una sola: sin número).
    static func puntosDeEquipo(_ nombre: String, _ cantidad: Int) -> [String] {
        let n = max(1, min(200, cantidad))
        return n == 1 ? [nombre] : (1...n).map { "\(nombre) \($0)" }
    }

    /// Levantamiento: antes; entrega y pruebas: después; lo demás: antes y después.
    static func momentos(_ tipoClave: String?) -> [String] {
        guard let t = tipoClave else { return ["ANTES", "DESPUES"] }
        if t.hasSuffix(".levantamiento") { return ["ANTES"] }
        if t.hasSuffix(".entrega") || t.hasSuffix(".pruebas") { return ["DESPUES"] }
        return ["ANTES", "DESPUES"]
    }

    /// Un punto por unidad, sin repetir nombres, máximo 40.
    static func puntos(_ equipos: [EquipoElegido], tipoClave: String?) -> [PuntoDeEquipo] {
        var ya = Set<String>()
        var out: [PuntoDeEquipo] = []
        for e in equipos {
            for n in puntosDeEquipo(e.nombre, e.cantidad) {
                if out.count >= maxPuntos { return out }
                guard ya.insert(n.lowercased()).inserted else { continue }
                out.append(PuntoDeEquipo(nombre: String(n.prefix(120)), momentos: momentos(tipoClave)))
            }
        }
        return out
    }

    static func unidades(_ equipos: [EquipoElegido]) -> Int { equipos.reduce(0) { $0 + $1.cantidad } }
}

enum EquiposRepository {
    private struct NuevoEquipo: Encodable { let familia: String; let nombre: String; let marca: String?; let modelo: String? }
    private struct Equipos: Encodable { let equipos: [EquipoElegido] }
    private struct Campos: Encodable { let campos: [PuntoDeEquipo] }

    static func buscar(_ q: String) async throws -> CatalogoEquipos {
        let texto = q.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.get("equipos-catalogo", query: texto.isEmpty ? [:] : ["q": texto])
        return try JSONDecoder().decode(CatalogoEquipos.self, from: data)
    }

    static func agregar(familia: String, nombre: String, marca: String?, modelo: String?) async throws -> EquipoDelCatalogo {
        let data = try await ApiClient.shared.postJSON(
            "equipos-catalogo",
            body: NuevoEquipo(familia: familia, nombre: nombre, marca: marca, modelo: modelo)
        )
        return try JSONDecoder().decode(EquipoDelCatalogo.self, from: data)
    }

    /// Equipos primero (para que la ficha los tenga) y luego un punto con fotos por unidad.
    /// `conPuntos: false` al autoasignarse (6d3c11ee0): elige sus equipos, los puntos con fotos los define quien asigna.
    static func ponerEquiposYPuntos(activityId: Int, equipos: [EquipoElegido], tipoClave: String?, conPuntos: Bool = true) async throws {
        _ = try await ApiClient.shared.putJSON("activities/\(activityId)/equipos", body: Equipos(equipos: equipos))
        guard conPuntos else { return }
        let puntos = EquiposRules.puntos(equipos, tipoClave: tipoClave)
        if !puntos.isEmpty {
            _ = try await ApiClient.shared.putJSON("activities/\(activityId)/evidencia-campos", body: Campos(campos: puntos))
        }
    }
}

/// `GET activities/:id/equipos` (f228482a4): cada equipo con los campos de su familia y lo llenado por unidad.
struct EquipoDeActividad: Identifiable {
    let id: Int
    let familia: String
    let nombre: String
    let cantidad: Int
    let campos: [CampoEquipo]
    let valores: [[String: Any]]

    init?(_ m: [String: Any]) {
        guard let id = ActivityParse.int(m["id"]) else { return nil }
        self.id = id
        familia = ActivityParse.str(m["familia"])
        nombre = ActivityParse.str(m["nombre"])
        cantidad = max(1, ActivityParse.int(m["cantidad"]) ?? 1)
        campos = (m["campos"] as? [[String: Any]] ?? []).map {
            CampoEquipo(clave: ActivityParse.str($0["clave"]), etiqueta: ActivityParse.str($0["etiqueta"]), tipo: ActivityParse.str($0["tipo"]))
        }
        valores = (m["valores"] as? [Any] ?? []).map { $0 as? [String: Any] ?? [:] }
    }
}

enum DatosEquiposRules {
    /// Una fila por unidad con cada campo de la familia ("" si no se ha llenado).
    static func filas(_ e: EquipoDeActividad) -> [[String: String]] {
        (0..<e.cantidad).map { i in
            var fila: [String: String] = [:]
            for c in e.campos {
                let v = i < e.valores.count ? e.valores[i][c.clave] : nil
                switch v {
                case nil, is NSNull: fila[c.clave] = ""
                case let n as NSNumber:
                    let d = n.doubleValue
                    fila[c.clave] = d == d.rounded() && abs(d) < 1e15 ? String(Int64(d)) : n.stringValue
                default: fila[c.clave] = "\(v!)"
                }
            }
            return fila
        }
    }

    /// Lo que se manda: por unidad, solo lo que trae texto.
    static func valores(_ filas: [[String: String]]) -> [[String: String]] {
        filas.map { f in
            f.compactMapValues { v in
                let t = v.trimmingCharacters(in: .whitespacesAndNewlines)
                return t.isEmpty ? nil : t
            }
        }
    }
}

extension EquiposRepository {
    private struct Valores: Encodable { let valores: [[String: String]] }

    static func deActividad(_ activityId: Int) async throws -> [EquipoDeActividad] {
        let data = try await ApiClient.shared.get("activities/\(activityId)/equipos")
        let arr = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
        return arr.compactMap(EquipoDeActividad.init)
    }

    static func guardarDatos(activityId: Int, filaId: Int, valores: [[String: String]]) async throws {
        _ = try await ApiClient.shared.patchJSON("activities/\(activityId)/equipos/\(filaId)", body: Valores(valores: valores))
    }
}
