import Foundation

/// Qué ve el cliente: el asistente que contesta, «le estamos comunicando», la plática o cómo terminó.
enum FaseCliente: Equatable { case asistente, comunicando, hablando, fin }

/// La llamada vista desde el portal del cliente: mismos textos que la web (`LlamadaCliente.tsx`,
/// `InvitacionesPortal.tsx`) y Android (`LlamadaClienteRules.kt`).
enum LlamadaClienteRules {
    static let maxHablaSegundos: UInt64 = 20
    static let textoMax = 600

    /// Los botones de área, por si no quiere explicarlo.
    static let areas: [(carril: String, texto: String)] = [
        ("SOPORTE", "Falla de un equipo"),
        ("COMERCIAL", "Cotización o compra"),
        ("DIRECCION", "Hablar con la gerencia"),
    ]

    static func fase(_ l: LlamadaClienteDto?) -> FaseCliente {
        switch l?.estado {
        case "TERMINADA", "PERDIDA": return .fin
        case "SONANDO": return l?.pase == nil ? .asistente : .comunicando
        case "EN_CURSO": return l?.pase == nil ? .asistente : .hablando
        default: return .asistente
        }
    }

    /// Todavía hay algo que colgar en el servidor.
    static func sigue(_ l: LlamadaClienteDto?) -> Bool { ["RECEPCION", "SONANDO", "EN_CURSO"].contains(l?.estado ?? "") }

    static func texto(_ l: LlamadaClienteDto?, dice: String) -> String {
        switch l?.estado {
        case "PERDIDA": return "Ahora nadie pudo contestar. Ya avisamos al área y le devolvemos la llamada en cuanto se libere alguien."
        case "TERMINADA": return "La llamada terminó."
        default: return dice.nilSiVacio ?? "Conectando…"
        }
    }

    static func comunicando(_ area: String?) -> String { "Le estamos comunicando con \(area?.nilSiVacio ?? "el área")…" }

    static func nombre(_ l: LlamadaClienteDto?) -> String {
        let quien = l?.estado == "EN_CURSO" ? l?.atiende?.first : nil
        guard let nombre = quien?.nombre?.nilSiVacio else { return "Asistente NEXARA" }
        return [nombre, quien?.puesto?.nilSiVacio].compactMap { $0 }.joined(separator: " · ")
    }

    // MARK: Invitaciones

    static func vigentes(_ lista: [InvitacionPortalDto]?) -> [InvitacionPortalDto] {
        (lista ?? []).filter { $0.termino != true && $0.codigo?.nilSiVacio != nil }
    }

    /// Con una que aún no empieza se revisa cada 15 s para que se abra sola; si no, cada minuto.
    static func cadaSegundos(_ lista: [InvitacionPortalDto]) -> UInt64 { lista.contains { $0.empezo != true } ? 15 : 60 }

    static func detalle(_ i: InvitacionPortalDto) -> String {
        if i.empezo == true { return "Ya empezó · te están esperando" }
        guard let hora = i.hora?.nilSiVacio else { return "Videollamada con NEXARA · hoy" }
        return "Videollamada con NEXARA · hoy a las \(hora.hasPrefix("0") ? String(hora.dropFirst()) : hora)"
    }

    static func boton(_ i: InvitacionPortalDto, entrando: Bool) -> String {
        if entrando { return "Entrando…" }
        return i.empezo == true ? "Entrar a la videollamada" : "Se abre al empezar"
    }
}
