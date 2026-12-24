import Foundation

/// Servicios en el iPhone (reestructura 14-12) — Android `ServiciosRules`. Espejo de `servicios-reglas.ts` solo en lo
/// que se pinta (etiquetas, qué botón toca); quién puede y qué falta lo sigue diciendo la API con su mensaje.
enum ServiciosRules {
    /// Pestañas de quien gestiona; el técnico solo ve los suyos.
    enum Vista: String, CaseIterable, Identifiable {
        case mios = "Míos"
        case abiertos = "Abiertos"
        case terminados = "Terminados"
        case clientes = "Clientes"
        var id: String { rawValue }
    }

    static func etiquetaEstado(_ estado: String?) -> String {
        switch estado {
        case "ABIERTO": return "Sin asignar"
        case "ASIGNADO": return "Asignado"
        case "EN_SITIO": return "En sitio"
        case "RESUELTO": return "Resuelto"
        case "CERRADO": return "Cerrado"
        case "CANCELADO": return "Cancelado"
        default: return "Sin estado"
        }
    }

    static func tonoEstado(_ estado: String?) -> NxTone {
        switch estado {
        case "ABIERTO": return .warning
        case "EN_SITIO": return .info
        case "RESUELTO": return .success
        case "CANCELADO": return .danger
        default: return .neutral
        }
    }

    /// Solo se marca lo que pide prisa; «Normal» y «Baja» no ensucian la fila.
    static func marcaPrioridad(_ prioridad: String?) -> (texto: String, tono: NxTone)? {
        switch prioridad {
        case "URGENTE": return ("Urgente", .danger)
        case "ALTA": return ("Alta", .warning)
        default: return nil
        }
    }

    /// «SE · Centro (SE-014)»
    static func lugar(cliente: String?, sucursal: String?, clave: String?) -> String {
        func limpio(_ s: String?) -> String? {
            guard let t = s?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
            return t
        }
        let suc = [limpio(sucursal), limpio(clave).map { "(\($0))" }].compactMap { $0 }.joined(separator: " ")
        return [limpio(cliente), suc.isEmpty ? nil : suc].compactMap { $0 }.joined(separator: " · ")
    }

    static func lugar(_ t: ServicioTicketFila) -> String {
        lugar(cliente: t.cliente?.nombre, sucursal: t.sucursal?.nombre, clave: t.sucursal?.clave)
    }

    /// Urgentes primero, luego en sitio, luego el resto en el orden de la API.
    static func ordenar(_ lista: [ServicioTicketFila]) -> [ServicioTicketFila] {
        lista.enumerated().sorted { a, b in
            let ka = (a.element.prioridad == "URGENTE" ? 0 : 1, a.element.estado == "EN_SITIO" ? 0 : 1, a.offset)
            let kb = (b.element.prioridad == "URGENTE" ? 0 : 1, b.element.estado == "EN_SITIO" ? 0 : 1, b.offset)
            return ka < kb
        }.map { $0.element }
    }

    enum Accion: Equatable { case entrada, salida, ninguna }

    /// El botón grande del ticket: entrar si te toca y no has entrado, salir si estás dentro.
    static func accion(_ t: ServicioTicket, miId: Int?) -> Accion {
        if t.miVisitaAbierta != nil { return .salida }
        if t.estado == "ASIGNADO", let miId, t.atiende?.id == miId { return .entrada }
        return .ninguna
    }

    struct Fotos: Equatable {
        let antes: Int
        let despues: Int
    }

    static func fotos(_ t: ServicioTicket) -> Fotos {
        let e = t.evidencias ?? []
        return Fotos(antes: e.filter { $0.momento == "ANTES" }.count, despues: e.filter { $0.momento == "DESPUES" }.count)
    }

    /// El mismo texto que `faltaParaResolver` de la API.
    static func faltaParaResolver(_ f: Fotos) -> String? {
        if f.antes < 1 && f.despues < 1 { return "Sube al menos una foto de antes y una de después." }
        if f.antes < 1 { return "Falta la foto de antes." }
        if f.despues < 1 { return "Falta la foto de después." }
        return nil
    }

    static func puedeResolver(_ t: ServicioTicket) -> Bool { t.estado == "ASIGNADO" || t.estado == "EN_SITIO" }

    static func puedeSubirFotos(_ t: ServicioTicket) -> Bool { t.estado != "CERRADO" && t.estado != "CANCELADO" }

    /// «1 h 25 min», «40 min».
    static func duracion(_ minutos: Int?) -> String? {
        guard let m = minutos, m > 0 else { return nil }
        let h = m / 60, r = m % 60
        if h == 0 { return "\(r) min" }
        return r == 0 ? "\(h) h" : "\(h) h \(r) min"
    }

    static func cuantas(_ n: Int) -> String {
        switch n {
        case 0: return "Sin foto"
        case 1: return "1 foto"
        default: return "\(n) fotos"
        }
    }
}
