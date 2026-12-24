import Foundation

/// Un ticket aprobado que espera factura (`GET gestion-viaticos/por-facturar`).
struct TicketPorFacturar: Decodable, Identifiable, Hashable {
    let id: Int
    var tipo = ""
    var monto: Double?
    var comercio = ""
    /// `yyyy-MM-dd`, o vacío si no tiene.
    var limite = ""
    var venceHoy = false
    var archivos: [String] = []
    var viaticoId: Int?
    var motivo = ""
    var persona = ""

    init(id: Int, tipo: String = "", monto: Double? = nil, comercio: String = "", limite: String = "", venceHoy: Bool = false) {
        self.id = id
        self.tipo = tipo
        self.monto = monto
        self.comercio = comercio
        self.limite = limite
        self.venceHoy = venceHoy
    }

    private struct Persona: Decodable { let nombre: String? }
    private struct ViaticoRef: Decodable {
        let id: Int?
        let motivo: String?
        let User: Persona?
    }

    private enum CodingKeys: String, CodingKey {
        case id, tipo, monto, estacionComercio, fechaLimiteFacturacion, venceHoy, fotoUrl, archivos, viatico
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        tipo = (try? c.decode(String.self, forKey: .tipo)) ?? ""
        monto = (try? c.decode(Double.self, forKey: .monto)) ?? (try? c.decode(String.self, forKey: .monto)).flatMap(Double.init)
        comercio = (try? c.decode(String.self, forKey: .estacionComercio)) ?? ""
        limite = String(((try? c.decode(String.self, forKey: .fechaLimiteFacturacion)) ?? "").prefix(10))
        venceHoy = (try? c.decode(Bool.self, forKey: .venceHoy)) ?? false
        let todos = (try? c.decode([String?].self, forKey: .archivos)) ?? [try? c.decode(String.self, forKey: .fotoUrl)]
        archivos = todos.compactMap { $0 }.filter { !$0.isEmpty }
        let v = try? c.decode(ViaticoRef.self, forKey: .viatico)
        viaticoId = v?.id
        motivo = v?.motivo ?? ""
        persona = v?.User?.nombre ?? ""
    }
}

/// `puedeFacturarTickets`: solo la contadora los factura; la gestora ve la lista.
struct PorFacturar: Decodable {
    var items: [TicketPorFacturar]?
    var puedeFacturarTickets: Bool?
}

/// Tickets aprobados que todavía no tienen factura (espejo de `TicketsPorFacturar.tsx`): la contadora sube el XML, el PDF o los dos, o
/// los marca como no facturables. Espejo de `FacturarTicketRules.kt`.
enum FacturarTicketRules {
    static let maxBytes = 12 * 1024 * 1024

    static func ext(_ nombre: String) -> String {
        guard let punto = nombre.lastIndex(of: ".") else { return "" }
        return nombre[nombre.index(after: punto)...].trimmingCharacters(in: .whitespaces).lowercased()
    }

    /// `nil` = se puede subir. Se revisa antes de leer el archivo completo.
    static func rechazo(_ nombre: String, _ bytes: Int?) -> String? {
        guard ["xml", "pdf"].contains(ext(nombre)) else { return "«\(nombre)» no es un XML ni un PDF." }
        if let bytes, bytes > maxBytes { return "«\(nombre)» pesa más de 12 MB, el máximo por archivo." }
        return nil
    }

    static func campo(_ nombre: String) -> String { ext(nombre) == "xml" ? "facturaXml" : "facturaPdf" }

    static func mime(_ nombre: String) -> String { ext(nombre) == "xml" ? "application/xml" : "application/pdf" }

    static func titulo(_ t: TicketPorFacturar) -> String {
        let comercio = t.comercio.trimmingCharacters(in: .whitespaces)
        if !comercio.isEmpty { return comercio }
        let tipo = t.tipo.trimmingCharacters(in: .whitespaces).lowercased()
        return tipo.isEmpty ? "Ticket" : tipo.prefix(1).uppercased() + tipo.dropFirst()
    }

    /// «Vence hoy», «Venció el 3 dic» o «Antes del 31 dic»; `nil` sin fecha límite.
    static func plazo(_ t: TicketPorFacturar, hoy: String, corta: (String) -> String) -> String? {
        if t.venceHoy || (!t.limite.isEmpty && t.limite == hoy) { return "Vence hoy" }
        guard !t.limite.isEmpty else { return nil }
        return (t.limite < hoy ? "Venció el " : "Antes del ") + corta(t.limite)
    }

    static func urge(_ t: TicketPorFacturar, hoy: String) -> Bool { t.venceHoy || (!t.limite.isEmpty && t.limite <= hoy) }

    static func buscar(_ lista: [TicketPorFacturar], _ consulta: String) -> [TicketPorFacturar] {
        let q = consulta.trimmingCharacters(in: .whitespaces).lowercased()
        guard !q.isEmpty else { return lista }
        return lista.filter { t in
            [titulo(t), t.persona, t.motivo, t.monto.map { String($0) } ?? ""].contains { $0.lowercased().contains(q) }
        }
    }
}
