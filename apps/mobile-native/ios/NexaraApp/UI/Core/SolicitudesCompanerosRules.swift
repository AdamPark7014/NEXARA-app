import Foundation

/// Pedirle una actividad a un compañero, en palabras (web `SolicitudesEquipoView.tsx`). Android `SolicitudesCompanerosRules.kt`.
enum SolicitudesCompanerosRules {
    static let minimo = 3

    static func pendiente(_ s: SolicitudCompanero) -> Bool { s.status == "PENDING" }

    /// «1 por contestar · 2 enviadas esperando».
    static func resumen(recibidas: [SolicitudCompanero], enviadas: [SolicitudCompanero]) -> String {
        let mias = recibidas.filter(pendiente).count
        let esperando = enviadas.filter(pendiente).count
        var partes: [String] = []
        if mias > 0 { partes.append("\(mias) por contestar") }
        if esperando > 0 { partes.append("\(esperando) \(esperando == 1 ? "enviada" : "enviadas") esperando") }
        return partes.isEmpty ? "Todas contestadas" : partes.joined(separator: " · ")
    }

    static func estado(_ s: SolicitudCompanero) -> String {
        switch s.status {
        case "ACCEPTED": return "Aceptada"
        case "REJECTED": return "Rechazada"
        default: return "Pendiente"
        }
    }

    /// Ámbar solo si me toca contestarla.
    static func tono(_ s: SolicitudCompanero, recibida: Bool) -> NxTone {
        switch s.status {
        case "ACCEPTED": return .success
        case "REJECTED": return .danger
        default: return recibida ? .warning : .neutral
        }
    }

    static func faltaPedir(para: CompaneroDeSolicitud?, titulo: String) -> String? {
        if para == nil { return "Elige a quién se la pides" }
        return corto(titulo) ? "Escribe qué le pides" : nil
    }

    static func faltaRechazar(_ motivo: String) -> String? {
        corto(motivo) ? "Escribe por qué no puedes" : nil
    }

    /// Por nombre o puesto, sin importar acentos ni mayúsculas.
    static func buscar(_ lista: [CompaneroDeSolicitud], _ texto: String) -> [CompaneroDeSolicitud] {
        let q = plano(texto)
        return q.isEmpty ? lista : lista.filter { plano("\($0.nombre ?? "") \($0.puesto ?? "")").contains(q) }
    }

    private static func corto(_ s: String) -> Bool {
        s.trimmingCharacters(in: .whitespacesAndNewlines).count < minimo
    }

    private static func plano(_ s: String) -> String {
        s.trimmingCharacters(in: .whitespacesAndNewlines).folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
    }
}
