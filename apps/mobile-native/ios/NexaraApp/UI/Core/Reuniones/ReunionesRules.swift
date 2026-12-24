import Foundation

/// Reglas de Reuniones, sin SwiftUI (se prueban en `ReunionesRulesTests`). Espejo de `ReunionesRules.kt`.
enum ReunionesRules {
    static let zona = TimeZone(identifier: "America/Mexico_City")!

    static let tipo: [String: String] = [
        "DIARIA": "Reunión diaria",
        "PLANEACION_SEMANAL": "Planeación semanal",
        "REVISION_AVANCES": "Revisión de avances",
        "CIERRE_SEMANAL": "Junta de cierre",
        "EXTRAORDINARIA": "Extraordinaria",
    ]

    private static var calendario: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        return c
    }

    private static func instante(_ texto: String?) -> Date? {
        guard let texto, !texto.isEmpty else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: texto) { return d }
        f.formatOptions = [.withInternetDateTime]
        if let d = f.date(from: texto) { return d }
        let solo = DateFormatter()
        solo.calendar = calendario
        solo.timeZone = zona
        solo.dateFormat = "yyyy-MM-dd"
        return solo.date(from: String(texto.prefix(10)))
    }

    private static let zonaUTC = TimeZone(identifier: "UTC")!

    /// Las fechas de una reunión y de un acuerdo son de solo día (`@db.Date`): la API las manda a medianoche UTC
    /// («2026-12-15T00:00:00.000Z»). Contadas en México caerían un día antes; esas se leen en UTC. Una hora de verdad
    /// (cualquier otra) sí se cuenta en México.
    private static func esSoloDia(_ d: Date) -> Bool {
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = zonaUTC
        let c = utc.dateComponents([.hour, .minute, .second], from: d)
        return c.hour == 0 && c.minute == 0 && c.second == 0
    }

    private static func calendarioDe(_ d: Date) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = esSoloDia(d) ? zonaUTC : zona
        return c
    }

    /// El día (año, mes, día): el de la fecha si es de solo día, y en México si trae hora.
    static func dia(_ fecha: String?) -> DateComponents? {
        guard let d = instante(fecha) else { return nil }
        return calendarioDe(d).dateComponents([.year, .month, .day], from: d)
    }

    /// «2026-12-15» del día de una fecha de la API, o `nil` si no se entiende.
    static func claveDeDia(_ fecha: String?) -> String? {
        guard let c = dia(fecha), let y = c.year, let m = c.month, let d = c.day else { return nil }
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    static func titulo(tipo t: String?, titulo: String?) -> String {
        let limpio = titulo?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return limpio.isEmpty ? (tipo[t ?? ""] ?? "Reunión") : limpio
    }

    /// De qué es («Proyecto · IPADE Santa Fe»). Una interna o una de un API anterior no dice nada en la lista.
    static func deQueEs(_ d: DeQueEsReunion?) -> String? {
        guard let d, let destino = d.destino, destino != "INTERNA" else { return nil }
        let t = (d.etiqueta ?? "").trimmingCharacters(in: .whitespaces)
        return t.isEmpty ? nil : t
    }

    /// En el detalle sí se dice siempre, también «Interna».
    static func deQueEsDetalle(_ d: DeQueEsReunion?) -> String { deQueEs(d) ?? "Interna" }
}
