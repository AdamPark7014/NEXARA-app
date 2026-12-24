import Foundation

/// Operativo (reestructura 14-12): lo que se pinta de `operativo-reglas.ts`. Espejo de Android `OperativoRules.kt`;
/// pruebas en `OperativoRulesTests`.
enum OperativoRules {
    enum Vista: String, CaseIterable {
        case tareas = "Tareas"
        /// Las actividades comerciales: en el área Comercial se llaman «Ventas» (como la web, 18-12-2026).
        case comercial = "Ventas"
        case clientes = "Clientes"
        /// Quien escribió y sigue esperando; a quien ya es cliente se le manda directo (5.4).
        case prospectos = "Prospectos"

        var tipoApi: String? {
            switch self {
            case .tareas: return "tarea"
            case .comercial: return "comercial"
            case .clientes, .prospectos: return nil
            }
        }
    }

    /// Las cuatro áreas de Nexara (Adam, 18-12-2026): Interna, Proyectos, Servicios y Comercial. Proyectos y
    /// Servicios tienen su módulo; aquí viven las otras dos, como la web (`erp/operativo`). Interna: lo de la
    /// oficina (en el teléfono, las tareas; actividades y traslados están en Actividades). Comercial: clientes
    /// finales, ventas y prospectos, sin traslados.
    enum Area: String, CaseIterable {
        /// En la web el área es `interna`, pero se rotula «Operativo», como su tarjeta del Inicio (18-12-2026).
        case interna = "Operativo"
        case comercial = "Comercial"

        var vistas: [Vista] {
            switch self {
            case .interna: return [.tareas]
            case .comercial: return [.clientes, .comercial, .prospectos]
            }
        }
    }

    static func area(de v: Vista) -> Area { Area.allCases.first { $0.vistas.contains(v) } ?? .interna }

    /// El área que pidió la tarjeta del Inicio que abrió Operativo (Comercial u Operativo). La pantalla la toma una
    /// vez al abrir y la borra; sin tarjeta (lanzadera, menú) se queda en Tareas.
    static var areaPedida: Area?

    /// Lo que abre cada tarjeta del Inicio dentro de Operativo; nil = no es de este módulo.
    static func area(deTarjeta v: ModulosRules.Vertiente) -> Area? {
        switch v {
        case .comercial: return .comercial
        case .operativo: return .interna
        case .proyectos, .servicios: return nil
        }
    }

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// Días desde el 1-1-1970 de `aaaa-mm-dd` (algoritmo civil). nil si no se lee.
    static func dia(de iso: String?) -> Int? {
        guard let iso else { return nil }
        let p = String(iso.trimmingCharacters(in: .whitespaces).prefix(10)).split(separator: "-")
        guard p.count == 3, let y0 = Int(p[0]), let m = Int(p[1]), let d = Int(p[2]), (1...12).contains(m), (1...31).contains(d) else { return nil }
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146097 + doe - 719468
    }

    static func iso(dia dias: Int) -> String {
        let z = dias + 719468
        let era = (z >= 0 ? z : z - 146096) / 146097
        let doe = z - era * 146097
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let d = doy - (153 * mp + 2) / 5 + 1
        let m = mp < 10 ? mp + 3 : mp - 9
        let y = yoe + era * 400 + (m <= 2 ? 1 : 0)
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    /// Hoy en México: las entregas se cuentan contra el día de la oficina.
    static func hoyMexico(_ ahora: Date = Date()) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: ahora)
    }

    /// «Venció hace 2 días», «Para hoy», «Para mañana» o «Para el 18 dic». nil sin fecha.
    static func entrega(_ iso: String?, hoy: String) -> (texto: String, tono: NxTone)? {
        guard let d = dia(de: iso), let base = dia(de: hoy), let iso else { return nil }
        let n = d - base
        if n < 0 { return (n == -1 ? "Venció ayer" : "Venció hace \(-n) días", .danger) }
        if n == 0 { return ("Para hoy", .warning) }
        if n == 1 { return ("Para mañana", .neutral) }
        let p = String(iso.trimmingCharacters(in: .whitespaces).prefix(10)).split(separator: "-")
        return ("Para el \(Int(p[2]) ?? 0) \(meses[(Int(p[1]) ?? 1) - 1])", .neutral)
    }

    /// Lo vencido primero, luego por fecha; sin fecha al final, en el orden de la API.
    static func ordenar(_ lista: [OperativoActividad]) -> [OperativoActividad] {
        lista.enumerated()
            .sorted { a, b in
                let da = dia(de: a.element.entrega) ?? Int.max
                let db = dia(de: b.element.entrega) ?? Int.max
                return da != db ? da < db : a.offset < b.offset
            }
            .map { $0.element }
    }

    static func subtitulo(_ a: OperativoActividad) -> String {
        [a.folio, a.clienteFinal?.nombre, a.responsable?.nombre]
            .compactMap { $0?.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    static func filtrar(_ lista: [ClienteFinalFila], _ consulta: String) -> [ClienteFinalFila] {
        let q = consulta.trimmingCharacters(in: .whitespaces).lowercased()
        if q.isEmpty { return lista }
        return lista.filter { c in [c.nombre, c.contacto, c.telefono].compactMap { $0 }.contains { $0.lowercased().contains(q) } }
    }

    /// «3 ventas · 1 cotización».
    static func conteo(ventas: Int?, cotizaciones: Int?) -> String? {
        var partes: [String] = []
        let v = ventas ?? 0, c = cotizaciones ?? 0
        if v > 0 { partes.append(v == 1 ? "1 venta" : "\(v) ventas") }
        if c > 0 { partes.append(c == 1 ? "1 cotización" : "\(c) cotizaciones") }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// `tel:` con los dígitos; nil con menos de 7 (como la API).
    static func marcar(_ telefono: String?) -> String? {
        let t = telefono?.trimmingCharacters(in: .whitespaces) ?? ""
        let digitos = t.filter(\.isNumber)
        guard digitos.count >= 7 else { return nil }
        return "tel:" + (t.hasPrefix("+") ? "+" : "") + digitos
    }

    /// WhatsApp: 10 dígitos son de México (52).
    static func whatsapp(_ telefono: String?) -> String? {
        let digitos = (telefono ?? "").filter(\.isNumber)
        guard digitos.count >= 10 else { return nil }
        return "https://wa.me/" + (digitos.count == 10 ? "52" + digitos : digitos)
    }

    /// «$12,500» o «$1,234.50».
    static func pesos(_ total: Double) -> String {
        let centavos = Int((total * 100).rounded())
        let enteros = abs(centavos) / 100, resto = abs(centavos) % 100
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.numberStyle = .decimal
        f.groupingSeparator = ","
        f.usesGroupingSeparator = true
        let conComas = f.string(from: NSNumber(value: enteros)) ?? "\(enteros)"
        return (centavos < 0 ? "-$" : "$") + conComas + (resto != 0 ? String(format: ".%02d", resto) : "")
    }

    /// El mismo texto que `limpiarActividadOperativa`.
    static func faltaTarea(_ titulo: String) -> String? {
        titulo.trimmingCharacters(in: .whitespacesAndNewlines).count < 4 ? "Escribe qué hay que hacer (al menos 4 letras)." : nil
    }

    enum Cuando: String, CaseIterable {
        case sinFecha = "Sin fecha", hoy = "Hoy", manana = "Mañana"
        var dias: Int? { switch self { case .sinFecha: return nil; case .hoy: return 0; case .manana: return 1 } }
    }

    static func fecha(_ cuando: Cuando, hoy: String) -> String? {
        guard let d = cuando.dias, let base = dia(de: hoy) else { return nil }
        return iso(dia: base + d)
    }
}
