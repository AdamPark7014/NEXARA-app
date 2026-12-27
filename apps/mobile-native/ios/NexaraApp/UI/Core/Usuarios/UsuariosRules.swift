import Foundation

/// Usuarios en el teléfono: la misma lectura que `/erp/users` — Android
/// `UsuariosRules`. Los focos son las cuatro cifras de la web y filtran igual que su `visibleUsers`:
/// - Nunca han entrado: activa y sin `lastLoginAt`.
/// - Sin entrar en 30 días: activa, con acceso, y el último hace más de 30 días.
/// - Bloqueadas: `lockedUntil` en el futuro.
/// - Riesgo alto: `riskLevel == "high"` (lo calcula la API).
/// La búsqueda mira nombre, correo, puesto, número de empleado y área, sin acentos.
enum UsuariosRules {
    enum Foco: String, CaseIterable, Identifiable {
        case todas, nunca, sin30, bloqueadas, riesgoAlto
        var id: String { rawValue }
        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .nunca: return "Nunca han entrado"
            case .sin30: return "Sin entrar en 30 días"
            case .bloqueadas: return "Bloqueadas"
            case .riesgoAlto: return "Riesgo alto"
            }
        }
    }

    enum Estado: String {
        case bloqueada = "Bloqueada", activa = "Activa", inactiva = "Inactiva"
    }

    private static let mx = TimeZone(identifier: "America/Mexico_City") ?? .current

    private static func calendario() -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = mx
        return c
    }

    static func instante(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        let conFraccion = ISO8601DateFormatter()
        conFraccion.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = conFraccion.date(from: iso) { return d }
        return ISO8601DateFormatter().date(from: iso)
    }

    static func bloqueada(_ u: UsuarioCuenta, ahora: Date) -> Bool {
        guard let hasta = instante(u.lockedUntil) else { return false }
        return hasta > ahora
    }

    static func activa(_ u: UsuarioCuenta) -> Bool { u.isActive != false }

    static func estado(_ u: UsuarioCuenta, ahora: Date) -> Estado {
        if bloqueada(u, ahora: ahora) { return .bloqueada }
        return activa(u) ? .activa : .inactiva
    }

    static func cumple(_ u: UsuarioCuenta, foco: Foco, ahora: Date) -> Bool {
        switch foco {
        case .todas: return true
        case .nunca: return activa(u) && instante(u.lastLoginAt) == nil
        case .sin30:
            guard activa(u), let ultimo = instante(u.lastLoginAt) else { return false }
            return ultimo < ahora.addingTimeInterval(-30 * 86_400)
        case .bloqueadas: return bloqueada(u, ahora: ahora)
        case .riesgoAlto: return u.riskLevel == "high"
        }
    }

    static func conteos(_ lista: [UsuarioCuenta], ahora: Date) -> [Foco: Int] {
        Dictionary(uniqueKeysWithValues: Foco.allCases.map { f in (f, lista.filter { cumple($0, foco: f, ahora: ahora) }.count) })
    }

    /// Su puesto, el mismo que en «¿Quién va?» y el organigrama; sin puesto capturado, el nombre de su rol.
    static func puesto(_ u: UsuarioCuenta) -> String? {
        u.puesto?.trimmingCharacters(in: .whitespaces).nilSiVacio
            ?? u.role?.nombre?.trimmingCharacters(in: .whitespaces).nilSiVacio
    }

    static func area(_ u: UsuarioCuenta) -> String? {
        u.department?.nombre?.trimmingCharacters(in: .whitespaces).nilSiVacio
    }

    /// «Puesto · Área», lo que cabe bajo el nombre.
    static func subtitulo(_ u: UsuarioCuenta) -> String {
        let partes = [puesto(u), area(u)].compactMap { $0 }
        return partes.isEmpty ? (u.email ?? "") : partes.joined(separator: " · ")
    }

    private static func sinAcentos(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")).lowercased()
    }

    static func coincide(_ u: UsuarioCuenta, consulta: String) -> Bool {
        let q = sinAcentos(consulta.trimmingCharacters(in: .whitespaces))
        if q.isEmpty { return true }
        return [u.nombre, u.email, puesto(u), u.employeeNumber, area(u)].compactMap { $0 }.contains { sinAcentos($0).contains(q) }
    }

    /// Foco, búsqueda y orden por nombre.
    static func aplicar(_ lista: [UsuarioCuenta], foco: Foco, consulta: String, ahora: Date) -> [UsuarioCuenta] {
        lista.filter { cumple($0, foco: foco, ahora: ahora) && coincide($0, consulta: consulta) }
            .sorted { sinAcentos($0.nombre ?? "") < sinAcentos($1.nombre ?? "") }
    }

    private static func fecha(_ dia: Date, ahora: Date) -> String {
        let cal = calendario()
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = mx
        f.dateFormat = cal.component(.year, from: dia) == cal.component(.year, from: ahora) ? "d MMM" : "d MMM yyyy"
        return f.string(from: dia).replacingOccurrences(of: ".", with: "")
    }

    /// «Nunca ha entrado» · «Entró hoy» · «Entró ayer» · «Entró hace 5 días» · «Entró el 3 nov».
    static func ultimoAcceso(_ u: UsuarioCuenta, ahora: Date) -> String {
        guard let ultimo = instante(u.lastLoginAt) else { return "Nunca ha entrado" }
        let cal = calendario()
        let dias = cal.dateComponents([.day], from: cal.startOfDay(for: ultimo), to: cal.startOfDay(for: ahora)).day ?? 0
        switch dias {
        case ...0: return "Entró hoy"
        case 1: return "Entró ayer"
        case 2..<7: return "Entró hace \(dias) días"
        default: return "Entró el \(fecha(ultimo, ahora: ahora))"
        }
    }

    static func riesgo(_ nivel: String?) -> String {
        switch nivel {
        case "high": return "Alto"
        case "medium": return "Medio"
        default: return "Bajo"
        }
    }

    /// Hasta cuándo sigue bloqueada, en hora de México: «Bloqueada hasta las 14:30».
    static func bloqueadaHasta(_ u: UsuarioCuenta, ahora: Date) -> String? {
        guard let hasta = instante(u.lockedUntil), hasta > ahora else { return nil }
        let cal = calendario()
        let h = cal.component(.hour, from: hasta), m = cal.component(.minute, from: hasta)
        let hora = String(format: "%02d:%02d", h, m)
        if cal.isDate(hasta, inSameDayAs: ahora) { return "Bloqueada hasta las \(hora)" }
        return "Bloqueada hasta el \(fecha(hasta, ahora: ahora)), \(hora)"
    }
}
