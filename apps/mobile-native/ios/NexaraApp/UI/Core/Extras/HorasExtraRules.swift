import Foundation

/// Tiempo extra por aprobar. El sistema lo calcula; el jefe dice sí o no día por día, y puede autorizar menos. Quién puede
/// decidir y qué días faltan lo dice la API (`extraPorDecidir`). Web `HorasExtraPorAprobar.tsx`, Android `HorasExtraRules.kt`.
enum HorasExtraRules {
    private static let dias = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// Más de 12 h en un día casi siempre es una checada mal: la API no lo acepta.
    static let tope = 12 * 60
    static let paso = 15

    struct Persona: Identifiable, Hashable {
        let id: Int
        let nombre: String
        let dias: [KpiExtraPorDecidir]
    }

    static func clave(_ personaId: Int, _ fecha: String?) -> String { "\(personaId):\(fecha ?? "")" }

    /// Quién tiene días por decidir, por nombre; `decididos` son los que ya se decidieron en esta hoja.
    static func pendientes(_ filas: [KpiPersonaFila], decididos: Set<String> = [], solo: Int? = nil) -> [Persona] {
        filas.compactMap { f -> Persona? in
            guard let persona = f.persona, solo == nil || persona.id == solo else { return nil }
            let faltan = f.extraPorDecidir.filter { d in
                !(d.fecha ?? "").isEmpty && (d.minutos ?? 0) > 0 && !decididos.contains(clave(persona.id, d.fecha))
            }
            if faltan.isEmpty { return nil }
            return Persona(id: persona.id, nombre: persona.nombre.isEmpty ? "Sin nombre" : persona.nombre, dias: faltan)
        }
        .sorted { $0.nombre.lowercased() < $1.nombre.lowercased() }
    }

    static func cuantos(_ personas: [Persona]) -> Int { personas.reduce(0) { $0 + $1.dias.count } }

    /// «Aprobar horas extra · 3 días».
    static func boton(_ dias: Int) -> String { "Aprobar horas extra · \(dias) \(dias == 1 ? "día" : "días")" }

    /// «2 h 15 min».
    static func horas(_ min: Int) -> String {
        let h = min / 60
        let m = min % 60
        if h == 0 { return "\(m) min" }
        return m == 0 ? "\(h) h" : "\(h) h \(m) min"
    }

    private static var mexico: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        return c
    }

    /// «Martes 22 dic».
    static func dia(_ fecha: String?) -> String {
        let p = (fecha ?? "").split(separator: "-").compactMap { Int($0) }
        guard p.count == 3, (1...12).contains(p[1]),
              let d = mexico.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: 12)) else { return fecha ?? "" }
        return "\(dias[mexico.component(.weekday, from: d) - 1]) \(p[2]) \(meses[p[1] - 1])"
    }

    private static func hora(_ iso: String?) -> String? {
        guard let iso else { return nil }
        let conMs = ISO8601DateFormatter()
        conMs.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let f = conMs.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return nil }
        let c = mexico.dateComponents([.hour, .minute], from: f)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }

    /// «De 10:02 a 20:15 · salieron 2 h 15 min».
    static func detalle(_ d: KpiExtraPorDecidir) -> String {
        let calculado = horas(d.minutos ?? 0)
        guard let a = hora(d.entrada), let b = hora(d.salida) else { return "Salieron \(calculado)" }
        return "De \(a) a \(b) · salieron \(calculado)"
    }

    /// Lo que se autoriza si nadie lo cambia.
    static func porOmision(_ calculado: Int) -> Int { min(calculado, tope) }

    /// Baja al cuarto de hora anterior; nunca a cero: para no pagar nada se rechaza.
    static func menos(_ actual: Int) -> Int { max((actual - 1) / paso * paso, min(paso, actual)) }

    /// Sube al cuarto de hora siguiente, sin pasar de lo que salió.
    static func mas(_ actual: Int, calculado: Int) -> Int { min((actual / paso + 1) * paso, porOmision(calculado)) }

    /// Por qué no se autoriza todo lo que salió.
    static func aviso(_ calculado: Int) -> String? {
        calculado > tope ? "Son más de 12 h: revisa sus checadas. Aquí se autorizan 12 h como máximo." : nil
    }

    static func hecho(_ nombre: String, _ fecha: String?, minutos: Int, aprobar: Bool) -> String {
        let cuando = dia(fecha).lowercased()
        return aprobar ? "Aprobaste \(horas(minutos)) a \(nombre), \(cuando)." : "Rechazaste el extra de \(nombre), \(cuando)."
    }
}
