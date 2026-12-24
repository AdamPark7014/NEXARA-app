import Foundation

/// Los datos de una unidad (`PUT vehicles/ficha/:id`): qué se captura, qué falta y qué viaja. Espejo: `FichaDeUnidadRules.kt`.
enum FichaDeUnidadReglas {
    enum Tipo { case texto, entero, decimal }

    enum Campo: String, CaseIterable {
        case nombre, placas, marca, modelo, anio, numeroSerie, combustible, rendimientoOficial, tanqueLitros, odometroAlta

        var etiqueta: String {
            switch self {
            case .nombre: return "Nombre"
            case .placas: return "Placas"
            case .marca: return "Marca"
            case .modelo: return "Modelo"
            case .anio: return "Año"
            case .numeroSerie: return "Número de serie"
            case .combustible: return "Combustible"
            case .rendimientoOficial: return "Rendimiento de fábrica (km/L)"
            case .tanqueLitros: return "Tanque (litros)"
            case .odometroAlta: return "Kilometraje al registrarla"
            }
        }

        var tipo: Tipo {
            switch self {
            case .anio, .odometroAlta: return .entero
            case .rendimientoOficial, .tanqueLitros: return .decimal
            default: return .texto
            }
        }

        /// Los topes de la API; en un texto, el máximo son letras.
        var topes: (min: Double, max: Double) {
            switch self {
            case .nombre: return (0, 100)
            case .placas: return (0, 20)
            case .marca: return (0, 60)
            case .modelo: return (0, 80)
            case .anio: return (1950, 2100)
            case .numeroSerie: return (0, 30)
            case .combustible: return (0, 40)
            case .rendimientoOficial: return (0.1, 100)
            case .tanqueLitros: return (1, 500)
            case .odometroAlta: return (0, 2_000_000)
            }
        }
    }

    /// Lo que viaja de un dato: `nulo` lo borra.
    enum Valor: Encodable, Equatable {
        case texto(String), entero(Int), decimal(Double), nulo

        func encode(to encoder: Encoder) throws {
            var c = encoder.singleValueContainer()
            switch self {
            case .texto(let v): try c.encode(v)
            case .entero(let v): try c.encode(v)
            case .decimal(let v): try c.encode(v)
            case .nulo: try c.encodeNil()
            }
        }
    }

    static let identidad: [Campo] = [.nombre, .placas, .marca, .modelo, .anio, .numeroSerie]
    static let uso: [Campo] = [.rendimientoOficial, .tanqueLitros, .odometroAlta]
    static let combustibles = ["Gasolina", "Diésel", "Híbrido", "Eléctrico"]

    /// «12.0» se lee «12»: un número entero no enseña decimales.
    static func numero(_ valor: Double?) -> String {
        guard let valor else { return "" }
        return valor.truncatingRemainder(dividingBy: 1) == 0 ? String(Int(valor)) : String(valor)
    }

    static func valores(_ f: MantenimientoDeUnidad) -> [Campo: String] {
        let e = f.especificacion
        return [
            .nombre: f.vehiculo?.nombre ?? "",
            .placas: f.vehiculo?.placas ?? "",
            .marca: e?.marca ?? "",
            .modelo: e?.modelo ?? "",
            .anio: numero(e?.anio),
            .numeroSerie: e?.numeroSerie ?? "",
            .combustible: e?.combustible ?? "",
            .rendimientoOficial: numero(e?.rendimientoOficial),
            .tanqueLitros: numero(e?.tanqueLitros),
            .odometroAlta: numero(e?.odometroAlta),
        ]
    }

    /// «48,210» y «12.5». `nil` si no se entiende.
    static func leer(_ texto: String) -> Double? {
        guard let n = Double(texto.filter { $0 != "," && !$0.isWhitespace }), n.isFinite else { return nil }
        return n
    }

    private static func limpio(_ texto: String?) -> String {
        (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// El primer dato que la API rechazaría, dicho con su nombre; `nil` si todo se puede guardar.
    static func falta(_ valores: [Campo: String]) -> String? {
        if limpio(valores[.nombre]).isEmpty { return "Escribe el nombre." }
        for campo in Campo.allCases {
            let texto = limpio(valores[campo])
            if texto.isEmpty { continue }
            let (minimo, maximo) = campo.topes
            if campo.tipo == .texto {
                if Double(texto.count) > maximo { return "\(campo.etiqueta): hasta \(Int(maximo)) letras." }
                continue
            }
            guard let n = leer(texto) else { return "\(campo.etiqueta): escribe solo números." }
            if campo.tipo == .entero, n.truncatingRemainder(dividingBy: 1) != 0 { return "\(campo.etiqueta): sin decimales." }
            if n < minimo || n > maximo { return "\(campo.etiqueta): revisa la cifra." }
        }
        return nil
    }

    /// Solo lo que cambió. Un dato borrado viaja como `null` para que la API lo quite; lo que no se tocó ni se menciona.
    static func cambios(antes: [Campo: String], ahora: [Campo: String]) -> [String: Valor] {
        var salida: [String: Valor] = [:]
        for campo in Campo.allCases {
            let texto = limpio(ahora[campo])
            if texto == limpio(antes[campo]) { continue }
            if texto.isEmpty {
                salida[campo.rawValue] = .nulo
            } else if campo.tipo == .texto {
                salida[campo.rawValue] = .texto(texto)
            } else if let n = leer(texto) {
                salida[campo.rawValue] = campo.tipo == .entero ? .entero(Int(n)) : .decimal(n)
            }
        }
        return salida
    }
}
