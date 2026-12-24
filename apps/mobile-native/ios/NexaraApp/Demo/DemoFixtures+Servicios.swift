import Foundation

// Servicios de la demostración (`servicios/**`, reestructura 14-12): tres tickets de SE y TASK US asignados a quien
// entra, uno urgente. Guarda la entrada, la salida, las fotos y el resuelto para que el recorrido funcione completo.

final class DemoServicios: @unchecked Sendable {
    static let shared = DemoServicios()
    struct Ticket {
        var id: Int
        var folio: String
        var titulo: String
        var descripcion: String
        var prioridad: String
        var estado: String
        var cliente: (Int, String)
        var sucursal: (Int, String, String, String, String)
        var antes = 0
        var despues = 0
        var visitaAbierta: Int?
        var minutos = 0
        var resolucion: String?
    }

    var tickets: [Ticket] = [
        Ticket(
            id: 501, folio: "SE-0014", titulo: "Cámara del acceso principal sin imagen",
            descripcion: "Desde ayer en la noche la cámara 3 no da imagen en el grabador. Ya la reiniciamos.",
            prioridad: "URGENTE", estado: "ASIGNADO",
            cliente: (61, "SE"), sucursal: (611, "Sucursal Centro", "SE-CEN", "Av. Reforma 1520, Centro", "Puebla")
        ),
        Ticket(
            id: 502, folio: "TUS-0007", titulo: "Revisión preventiva del rack",
            descripcion: "Mantenimiento mensual del rack de comunicaciones y ordenar el cableado.",
            prioridad: "NORMAL", estado: "ASIGNADO",
            cliente: (62, "TASK US"), sucursal: (621, "Piso 3", "TUS-P3", "Blvd. Atlixcáyotl 5208", "San Andrés Cholula")
        ),
        Ticket(
            id: 503, folio: "SE-0012", titulo: "Lector de huella de la entrada de personal",
            descripcion: "Marca error al registrar a dos personas.",
            prioridad: "ALTA", estado: "ASIGNADO",
            cliente: (61, "SE"), sucursal: (612, "Sucursal Angelópolis", "SE-ANG", "Blvd. del Niño Poblano 2510", "Puebla")
        ),
    ]
}

extension DemoStore {
    private func filaServicio(_ t: DemoServicios.Ticket) -> DemoJSON {
        [
            "id": t.id, "folio": t.folio, "titulo": t.titulo, "prioridad": t.prioridad, "estado": t.estado,
            "cliente": ["id": t.cliente.0, "nombre": t.cliente.1],
            "sucursal": ["id": t.sucursal.0, "nombre": t.sucursal.1, "clave": t.sucursal.2, "ciudad": t.sucursal.4],
            "atiende": ["id": DemoData.me.id, "nombre": DemoData.me.nombre],
            "fotos": t.antes + t.despues,
        ]
    }

    private func detalleServicio(_ t: DemoServicios.Ticket) -> DemoJSON {
        var d = filaServicio(t)
        d["descripcion"] = t.descripcion
        d["sucursal"] = ["id": t.sucursal.0, "nombre": t.sucursal.1, "clave": t.sucursal.2, "direccion": t.sucursal.3, "ciudad": t.sucursal.4]
        d["minutosEnSitio"] = t.minutos
        d["puedeGestionar"] = false
        if let v = t.visitaAbierta { d["miVisitaAbierta"] = v }
        if let r = t.resolucion { d["resolucion"] = r }
        // Fotos dibujadas en código (sin red), como el resto del demo.
        let antes = DemoImages.dataURL(.work1)
        let despues = DemoImages.dataURL(.work2)
        d["evidencias"] = (0..<t.antes).map { ["id": t.id * 10 + $0, "momento": "ANTES", "url": antes] }
            + (0..<t.despues).map { ["id": t.id * 10 + 5 + $0, "momento": "DESPUES", "url": despues] }
        var visitas: [DemoJSON] = []
        if t.minutos > 0 || t.visitaAbierta != nil {
            var v: DemoJSON = ["id": 1, "persona": DemoData.me.nombre, "minutos": t.minutos, "entrada": "2026-12-04T15:10:00.000Z"]
            if t.visitaAbierta == nil { v["salida"] = "2026-12-04T16:05:00.000Z" }
            visitas.append(v)
        }
        d["visitas"] = visitas
        return d
    }

    /// `servicios/panel`, `servicios/tickets[/:id[/entrada|salida|resolver|evidencias]]`.
    func routeServicios(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int) {
        let sub = parts.count > 1 ? parts[1] : ""
        if sub == "portal" { return routePortalServicio(method: method, parts: parts, json: json) }
        if sub == "panel" {
            let abiertos = DemoServicios.shared.tickets.filter { ["ABIERTO", "ASIGNADO", "EN_SITIO"].contains($0.estado) }
            return (dj(["nivel": "tecnico", "misTickets": abiertos.map(filaServicio)]), 200)
        }
        if sub == "opciones" {
            return (dj(["clientes": [dj(["id": 1, "nombre": "SE"]), dj(["id": 2, "nombre": "TASK US"])], "tickets": []]), 200)
        }
        guard sub == "tickets" else { return (DemoJSON(), 200) }
        guard parts.count > 2, let id = Int(parts[2]), let i = DemoServicios.shared.tickets.firstIndex(where: { $0.id == id }) else {
            return (DemoServicios.shared.tickets.map(filaServicio), 200)
        }
        let accion = parts.count > 3 ? parts[3] : ""
        var t = DemoServicios.shared.tickets[i]
        switch (method, accion) {
        case ("GET", _):
            return (detalleServicio(t), 200)
        case ("POST", "entrada"):
            t.estado = "EN_SITIO"
            t.visitaAbierta = 1
        case ("POST", "salida"):
            let resuelto = (json["resuelto"] as? Bool) ?? false
            if resuelto, t.antes < 1 || t.despues < 1 {
                return (dj(["statusCode": 400, "message": "Sube al menos una foto de antes y una de después."]), 400)
            }
            t.visitaAbierta = nil
            t.minutos += 55
            t.estado = resuelto ? "RESUELTO" : "ASIGNADO"
            if resuelto { t.resolucion = json["nota"] as? String }
        case ("POST", "resolver"):
            if t.antes < 1 || t.despues < 1 {
                return (dj(["statusCode": 400, "message": "Sube al menos una foto de antes y una de después."]), 400)
            }
            t.visitaAbierta = nil
            t.estado = "RESUELTO"
            t.resolucion = json["nota"] as? String
        case ("POST", "evidencias"):
            if (json["momento"] as? String) == "DESPUES" { t.despues += 1 } else { t.antes += 1 }
        default:
            return (DemoJSON(), 200)
        }
        DemoServicios.shared.tickets[i] = t
        return (dj(["ok": true]), 200)
    }
}
