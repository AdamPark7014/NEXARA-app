import Foundation

/// Alta y corrección de un artículo del almacén, sin pantalla. Gemela de `ArticuloRules.kt`; en la web, `lib/tipos-articulo.ts`.
/// El tipo decide cómo se cuenta y si lleva empaque. Las herramientas no van aquí: se dan de alta en Herramientas.
enum ArticuloReglas {
    enum Tipo: String, CaseIterable, Identifiable {
        case equipo = "EQUIPO"
        case consumible = "CONSUMIBLE"
        case medida = "MEDIDA"

        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .equipo: return "Equipo"
            case .consumible: return "Consumible"
            case .medida: return "Por medida"
            }
        }

        var ayuda: String {
            switch self {
            case .equipo: return "Se instala o se vende. Se cuenta por pieza."
            case .consumible: return "Se gasta. Se cuenta en piezas y se guarda por empaque."
            case .medida: return "Se mide en metros. Se guarda en bobina, rollo o tramo."
            }
        }

        var unidad: String { self == .medida ? "m" : "pz" }

        /// nil = no lleva.
        var empaque: String? {
            switch self {
            case .equipo: return nil
            case .consumible: return "Empaque"
            case .medida: return "Presentación"
            }
        }

        var ejemplos: String {
            switch self {
            case .equipo: return ""
            case .consumible: return "bote, bolsa, caja"
            case .medida: return "bobina, rollo, tramo"
            }
        }
    }

    struct Formulario: Equatable {
        var tipo: Tipo?
        var nombre = ""
        var sku = ""
        var categoria = ""
        var empaque = ""
        var trae = ""
    }

    private static func limpio(_ t: String?) -> String { (t ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    static func desde(_ a: ArticuloDeAlmacen) -> Formulario {
        let tipo = Tipo(rawValue: limpio(a.tipoArticulo).uppercased())
        let empaque = tipo?.empaque == nil ? nil : a.packagings?.first
        return Formulario(
            tipo: tipo, nombre: limpio(a.name), sku: limpio(a.sku), categoria: limpio(a.category),
            empaque: limpio(empaque?.nombre), trae: empaque?.piezasPorUnidad?.value.map(legible) ?? ""
        )
    }

    private static func numero(_ texto: String) -> Double? {
        guard let n = Double(limpio(texto).replacingOccurrences(of: ",", with: ".")), n.isFinite, n > 0 else { return nil }
        return n
    }

    private static func legible(_ n: Double) -> String { n == n.rounded() ? String(Int(n)) : String(n) }

    /// Lo primero que falta, o nil. `antes` es lo que ya tenía el artículo: nil en un alta.
    static func falta(_ f: Formulario, antes: Formulario?) -> String? {
        guard let tipo = f.tipo else { return "Elige qué es: de eso depende cómo se cuenta" }
        if limpio(f.nombre).isEmpty { return "Escribe el nombre del artículo" }
        // La API no quita la categoría ni el empaque: vaciarlos no haría nada y parecería que sí.
        if let antes, !antes.categoria.isEmpty, limpio(f.categoria).isEmpty { return "La categoría se cambia, no se quita: escribe otra" }
        if tipo.empaque == nil { return nil }
        let nombre = limpio(f.empaque)
        if nombre.isEmpty, limpio(f.trae).isEmpty {
            guard let antes, !antes.empaque.isEmpty else { return nil }
            return "El empaque se cambia, no se quita: escribe otro"
        }
        if nombre.isEmpty { return "Escribe en qué viene: \(tipo.ejemplos)" }
        if numero(f.trae) == nil { return tipo.unidad == "m" ? "Escribe cuántos metros trae" : "Escribe cuántas piezas trae" }
        return nil
    }

    /// «1 bote = 100 pz»; nil mientras falte algo.
    static func previa(_ f: Formulario) -> String? {
        guard let tipo = f.tipo, tipo.empaque != nil, let trae = numero(f.trae), !limpio(f.empaque).isEmpty else { return nil }
        return "1 \(limpio(f.empaque).lowercased()) = \(legible(trae)) \(tipo.unidad)"
    }

    /// En el alta van la unidad y la clave si la escribieron; al corregir, la unidad la ajusta la API y la clave no cambia.
    static func cuerpo(_ f: Formulario, alta: Bool) -> ArticuloCuerpo? {
        guard let tipo = f.tipo else { return nil }
        var c = ArticuloCuerpo(name: limpio(f.nombre), tipoArticulo: tipo.rawValue)
        if alta {
            c.sku = limpio(f.sku).isEmpty ? nil : limpio(f.sku)
            c.unitName = tipo.unidad
        }
        c.category = limpio(f.categoria).isEmpty ? nil : limpio(f.categoria)
        if tipo.empaque != nil, !limpio(f.empaque).isEmpty, let trae = numero(f.trae) {
            c.empaque = ArticuloCuerpo.Empaque(nombre: limpio(f.empaque), capacidad: trae)
        }
        return c
    }

    /// Las que ya existen y contienen lo escrito, para no dar de alta «Cableado» y «cableados».
    static func sugerencias(_ categorias: [String], escrito: String) -> [String] {
        let q = limpio(escrito).lowercased()
        if categorias.contains(where: { $0.lowercased() == q }) { return [] }
        return Array(categorias.filter { q.isEmpty || $0.lowercased().contains(q) }.prefix(4))
    }

    /// Un artículo nuevo no sale en Inventario hasta tener existencias: se dice cómo darle entrada.
    static func avisoDeAlta(_ a: ArticuloDeAlmacen) -> String {
        "«\(limpio(a.name))» dado de alta con la clave \(limpio(a.sku)). Para darle entrada, toca «Entrada» y búscalo por su nombre o su clave."
    }
}
