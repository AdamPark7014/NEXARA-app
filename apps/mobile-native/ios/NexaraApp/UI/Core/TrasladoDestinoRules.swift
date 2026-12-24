import Foundation

/// De qué proyecto es un traslado (Adam, 16-12-2026): todo traslado dice de qué proyecto o servicio es, y con el
/// título «Traslado Tlaxcala» el sistema propone el cliente y se puede cambiar. La propuesta la hace la API
/// (`GET activities/traslado-propuesta?titulo=`); aquí se enseña y se cambia. Igual que la web
/// (`components/ops/TrasladoDestino.tsx`).
struct PropuestaDeTrasladoApi: Decodable, Equatable {
    struct Propuesta: Decodable, Equatable {
        var proyectoId: Int?
        var clienteId: Int?
        var cliente: String?
        var porque: String?
        var texto: String?
    }

    var esTraslado: Bool = false
    /// `traslados.exigir_destino`: sin proyecto, el traslado no se guarda.
    var exigir: Bool = false
    var propuesta: Propuesta?

    private enum CodingKeys: String, CodingKey { case esTraslado, exigir, propuesta }

    init(esTraslado: Bool, exigir: Bool, propuesta: Propuesta?) {
        self.esTraslado = esTraslado
        self.exigir = exigir
        self.propuesta = propuesta
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        esTraslado = (try? c.decode(Bool.self, forKey: .esTraslado)) ?? false
        exigir = (try? c.decode(Bool.self, forKey: .exigir)) ?? false
        propuesta = try? c.decodeIfPresent(Propuesta.self, forKey: .propuesta)
    }
}

enum TrasladoDestinoRules {
    static let titulo = "¿De qué es este traslado?"
    /// Valor del selector para «De oficina (interno)»: ningún proyecto tiene id negativo.
    static let oficina = -1
    static let oficinaEtiqueta = "De oficina (interno)"

    /// Clientes de servicio en el mismo selector (Adam 17-12: «de qué servicio o proyecto, o si es solo de oficina»).
    /// Valor del selector: negativo y menor que `oficina`, para no chocar con proyectos ni con «De oficina».
    static func tagServicio(_ serviceClientId: Int) -> Int { -(serviceClientId + 1) }

    /// El id del cliente de operación si el valor del selector es un cliente de servicio.
    static func servicioDe(_ tag: Int?) -> Int? {
        guard let tag, tag < oficina else { return nil }
        return -tag - 1
    }

    /// Texto de un cliente de servicio en el selector, igual que Android.
    static func etiquetaServicio(_ nombre: String) -> String { "\(nombre) · cliente de servicio" }

    /// Los clientes de servicio solo se ofrecen si el título no dejó la lista en los proyectos de un cliente.
    static func ofreceServicios(_ r: PropuestaDeTrasladoApi?, verTodos: Bool) -> Bool { !soloCliente(r, verTodos: verTodos) }
    /// Espera después de la última tecla antes de preguntar (la web usa 500 ms).
    static let esperaNs: UInt64 = 500_000_000

    /// Mismo criterio que la API: la palabra «traslado(s)», con o sin acento. Solo evita preguntar de más.
    static func pareceTraslado(_ titulo: String) -> Bool {
        let limpio = titulo.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .lowercased()
        return limpio.range(of: "(^|[^a-z0-9])traslados?([^a-z0-9]|$)", options: .regularExpression) != nil
    }

    /// Solo hay cliente claro (sin proyecto) y la persona no pidió ver todos: la lista queda en sus proyectos.
    static func soloCliente(_ r: PropuestaDeTrasladoApi?, verTodos: Bool) -> Bool {
        guard let p = r?.propuesta else { return false }
        return p.proyectoId == nil && !verTodos
    }

    static func lista(_ proyectos: [CoreProjectOption], respuesta: PropuestaDeTrasladoApi?, verTodos: Bool) -> [CoreProjectOption] {
        guard soloCliente(respuesta, verTodos: verTodos), let cliente = respuesta?.propuesta?.clienteId else { return proyectos }
        return proyectos.filter { $0.clientId == cliente }
    }

    /// La nota bajo el selector, con las palabras de la web.
    static func nota(_ r: PropuestaDeTrasladoApi, elegido: CoreProjectOption?, tocado: Bool, deOficina: Bool = false,
                     servicio: String? = nil) -> String {
        if deOficina { return "De oficina: su pasaje queda en Operativo, sin proyecto ni cliente." }
        if let servicio { return "Su pasaje y sus gastos entran al cliente de servicio \(servicio)." }
        let p = r.propuesta
        if let elegido, let propuesto = p?.proyectoId, propuesto == elegido.id, !tocado {
            return "Lo propuso el título: \(p?.texto ?? elegido.title). Cámbialo si no es."
        }
        if let elegido { return "Su pasaje y sus gastos entran a «\(elegido.title)»." }
        if let p, p.proyectoId == nil { return "Parece de \(p.cliente ?? "ese cliente"): elige cuál de sus proyectos." }
        if r.exigir {
            return "¿De qué es? Pon el cliente o el lugar en el título, por ejemplo «Traslado Tlaxcala», o elige el proyecto, el cliente de servicio o «De oficina». Si el cliente no está dado de alta, elige «De oficina» y luego se liga."
        }
        return "Sin proyecto, su pasaje queda en Operativo."
    }

    /// El proyecto que se propone de entrada (si la persona no ha elegido otro).
    static func preelegido(_ r: PropuestaDeTrasladoApi, proyectos: [CoreProjectOption]) -> Int? {
        guard let id = r.propuesta?.proyectoId, proyectos.contains(where: { $0.id == id }) else { return nil }
        return id
    }
}

extension CoreRepository {
    /// `GET activities/traslado-propuesta?titulo=`.
    func propuestaDeTraslado(titulo: String, indicaciones: String = "") async throws -> PropuestaDeTrasladoApi {
        var consulta = ["titulo": String(titulo.prefix(300))]
        if !indicaciones.isEmpty { consulta["indicaciones"] = String(indicaciones.prefix(1000)) }
        let data = try await ApiClient.shared.get("activities/traslado-propuesta", query: consulta)
        return try JSONDecoder().decode(PropuestaDeTrasladoApi.self, from: data)
    }
}
