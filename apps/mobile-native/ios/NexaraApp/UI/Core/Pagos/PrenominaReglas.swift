import Foundation

/// Prenómina de todo el equipo en un paso (`PrenominaPanel` de la web): lo sugerido por persona y un borrador para cada quien. El monto
/// lo calcula la API; aquí no se recalcula. Fechas `AAAA-MM-DD`. Espejo de `PrenominaRules.kt`.
enum PrenominaReglas {
    static func centavos(_ f: PrenominaFila) -> Int { Int(((f.suggestedAmount ?? 0) * 100).rounded()) }

    /// Sin monto sugerido la API no le crea borrador: no se deja elegir.
    static func seElige(_ f: PrenominaFila) -> Bool { f.userId != nil && centavos(f) > 0 }

    static func tiempo(_ minutos: Int?) -> String {
        let m = minutos ?? 0
        return m % 60 == 0 ? "\(m / 60) h" : "\(m / 60) h \(m % 60) min"
    }

    /// «5 días · 40 h · 2 h extra · 1 día sin salida».
    static func detalle(_ f: PrenominaFila) -> String {
        let dias = f.daysWithAttendance ?? 0
        let abiertos = (f.openDays ?? []).count
        var partes = [dias == 1 ? "1 día" : "\(dias) días", tiempo(f.totalMinutes)]
        if (f.approvedOvertimeMinutes ?? 0) > 0 { partes.append("\(tiempo(f.approvedOvertimeMinutes)) extra") }
        if abiertos > 0 { partes.append(abiertos == 1 ? "1 día sin salida" : "\(abiertos) días sin salida") }
        return partes.joined(separator: " · ")
    }

    static func monto(_ f: PrenominaFila) -> String {
        if centavos(f) > 0 { return Dinero.pesos(centavos(f)) }
        return f.sueldoSemanal == nil ? "Sin sueldo" : "Sin horas"
    }

    static func total(_ filas: [PrenominaFila], elegidas: Set<Int>) -> Int {
        filas.filter { f in f.userId.map { elegidas.contains($0) } ?? false }.reduce(0) { $0 + centavos($1) }
    }

    static func aviso(_ filas: [PrenominaFila]) -> String? {
        let sinSueldo = filas.filter { $0.sueldoSemanal == nil }.count
        let abiertos = filas.reduce(0) { $0 + ($1.openDays ?? []).count }
        var partes: [String] = []
        if sinSueldo > 0 {
            partes.append(sinSueldo == 1 ? "1 persona no tiene sueldo registrado." : "\(sinSueldo) personas no tienen sueldo registrado.")
        }
        if abiertos > 0 {
            partes.append(abiertos == 1 ? "Hay 1 jornada con entrada y sin salida." : "Hay \(abiertos) jornadas con entrada y sin salida.")
        }
        return partes.isEmpty ? nil : partes.joined(separator: " ")
    }

    static func faltaPeriodo(desde: String, hasta: String) -> String? {
        if desde.isEmpty || hasta.isEmpty { return "Elige el periodo: desde y hasta." }
        return hasta < desde ? "El periodo no puede terminar antes de empezar." : nil
    }

    static func etiquetaCrear(_ n: Int) -> String {
        switch n {
        case 0: return "Crear"
        case 1: return "Crear 1"
        default: return "Crear \(n)"
        }
    }

    /// Qué quedó hecho y a quién no se le creó, con su nombre.
    static func resultado(_ r: BorradoresCreados, filas: [PrenominaFila]) -> String {
        let hechos: String
        switch r.created ?? 0 {
        case 0: hechos = "No se creó ningún borrador."
        case 1: hechos = "Se creó 1 borrador. Dirección lo revisa antes de pagar."
        case let n: hechos = "Se crearon \(n) borradores. Dirección los revisa antes de pagar."
        }
        let saltados = (r.skipped ?? []).map { s -> String in
            let nombre = filas.first { $0.userId == s.userId }?.nombre ?? "Una persona"
            return (s.reason ?? "").hasPrefix("ya tiene") ? "\(nombre) ya tiene un pago en esas fechas." : "\(nombre) no tiene monto sugerido."
        }
        return ([hechos] + saltados).joined(separator: "\n")
    }
}
