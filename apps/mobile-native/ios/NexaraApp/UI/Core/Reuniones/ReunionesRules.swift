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
    static let estado: [String: String] = ["PROGRAMADA": "Programada", "REALIZADA": "Realizada", "CANCELADA": "Cancelada"]
    static let estadoAcuerdo: [String: String] = [
        "PENDIENTE": "Pendiente", "EN_PROCESO": "En proceso", "CUMPLIDO": "Cumplido", "CANCELADO": "Cancelado",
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

    private static func clave(_ c: DateComponents?) -> Int {
        guard let c, let y = c.year, let m = c.month, let d = c.day else { return Int.min }
        return y * 10000 + m * 100 + d
    }

    /// «vie 11 dic · 10:00»; sin hora, solo el día.
    static func cuando(_ fecha: String?, hora: String?) -> String {
        guard let d = instante(fecha) else { return "Sin fecha" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = esSoloDia(d) ? zonaUTC : zona
        f.dateFormat = "EEE d MMM"
        let texto = f.string(from: d).replacingOccurrences(of: ".", with: "")
        let h = hora?.trimmingCharacters(in: .whitespaces) ?? ""
        return h.isEmpty ? texto : "\(texto) · \(h)"
    }

    /// Próximas (programadas desde hoy) de la más cercana a la más lejana; el resto, de la más reciente a la más vieja.
    static func partir(_ lista: [ReunionFila], hoy: Date = Date()) -> (proximas: [ReunionFila], pasadas: [ReunionFila]) {
        let hoyClave = clave(calendario.dateComponents([.year, .month, .day], from: hoy))
        let proximas = lista.filter { $0.estado == "PROGRAMADA" && clave(dia($0.fecha)) >= hoyClave }
        let ids = Set(proximas.map(\.id))
        let pasadas = lista.filter { !ids.contains($0.id) }
        return (
            proximas.sorted { (clave(dia($0.fecha)), $0.horaInicio ?? "") < (clave(dia($1.fecha)), $1.horaInicio ?? "") },
            pasadas.sorted { (clave(dia($0.fecha)), $0.horaInicio ?? "") > (clave(dia($1.fecha)), $1.horaInicio ?? "") }
        )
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

    /// «Proyecto · IPADE · Junta de cierre · 6 personas · 1 acuerdo».
    static func resumen(_ r: ReunionFila) -> String {
        var partes: [String] = []
        if let d = deQueEs(r.deQueEs) { partes.append(d) }
        if let t = tipo[r.tipo ?? ""], t != r.titulo?.trimmingCharacters(in: .whitespaces) { partes.append(t) }
        if let n = r.asistentes, n > 0 { partes.append(n == 1 ? "1 persona" : "\(n) personas") }
        if let n = r.acuerdos, n > 0 { partes.append(n == 1 ? "1 acuerdo" : "\(n) acuerdos") }
        return partes.joined(separator: " · ")
    }

    /// El siguiente paso de un acuerdo mío: (estado, texto del botón), o nil si ya está cerrado.
    static func siguienteEstado(_ a: AcuerdoReunion) -> (estado: String, boton: String)? {
        switch a.estado {
        case "PENDIENTE": return ("EN_PROCESO", "Empezar")
        case "EN_PROCESO": return ("CUMPLIDO", "Marcar cumplido")
        default: return nil
        }
    }

    static func cerrado(_ a: AcuerdoReunion) -> Bool { a.estado == "CUMPLIDO" || a.estado == "CANCELADO" }

    static func vencido(_ a: AcuerdoReunion) -> Bool { a.vencido == true && !cerrado(a) }

    /// «Vence el jue 18 dic» / «Venció hace 3 días» / «Sin fecha compromiso».
    static func plazo(_ a: AcuerdoReunion) -> String {
        if vencido(a) {
            let d = a.diasVencido ?? 0
            return d <= 1 ? "Venció ayer" : "Venció hace \(d) días"
        }
        guard a.fechaCompromiso != nil, instante(a.fechaCompromiso) != nil else { return "Sin fecha compromiso" }
        return "Vence el " + cuando(a.fechaCompromiso, hora: nil)
    }

    /// Abiertos primero (los más vencidos arriba), luego por fecha compromiso; cumplidos al final.
    static func ordenarAcuerdos(_ lista: [AcuerdoReunion]) -> [AcuerdoReunion] {
        lista.sorted { a, b in
            let ca = cerrado(a) ? 1 : 0, cb = cerrado(b) ? 1 : 0
            if ca != cb { return ca < cb }
            let va = vencido(a) ? (a.diasVencido ?? 0) : -1, vb = vencido(b) ? (b.diasVencido ?? 0) : -1
            if va != vb { return va > vb }
            let fa = clave(dia(a.fechaCompromiso)), fb = clave(dia(b.fechaCompromiso))
            return (fa == Int.min ? Int.max : fa) < (fb == Int.min ? Int.max : fb)
        }
    }
}
