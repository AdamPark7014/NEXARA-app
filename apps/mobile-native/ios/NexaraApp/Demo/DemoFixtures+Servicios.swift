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
        /// `nil` = quien entra al demo; 0 = nadie todavía.
        var atiende: Int?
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
        Ticket(
            id: 504, folio: "TUS-0008", titulo: "Punto de red sin señal en recepción",
            descripcion: "La computadora de recepción no tiene red desde la mañana.",
            prioridad: "NORMAL", estado: "ABIERTO",
            cliente: (62, "TASK US"), sucursal: (621, "Piso 3", "TUS-P3", "Blvd. Atlixcáyotl 5208", "San Andrés Cholula"), atiende: 0
        ),
        Ticket(
            id: 505, folio: "SE-0011", titulo: "Cambio de disco en el grabador",
            descripcion: "El grabador avisa que el disco 2 está dañado.",
            prioridad: "ALTA", estado: "RESUELTO",
            cliente: (61, "SE"), sucursal: (611, "Sucursal Centro", "SE-CEN", "Av. Reforma 1520, Centro", "Puebla"),
            antes: 1, despues: 1, minutos: 80, resolucion: "Se cambió el disco 2 y se comprobó que graba.", atiende: 108
        ),
    ]
}

extension DemoStore {
    private func filaServicio(_ t: DemoServicios.Ticket) -> DemoJSON {
        [
            "id": t.id, "folio": t.folio, "titulo": t.titulo, "prioridad": t.prioridad, "estado": t.estado,
            "cliente": ["id": t.cliente.0, "nombre": t.cliente.1],
            "sucursal": ["id": t.sucursal.0, "nombre": t.sucursal.1, "clave": t.sucursal.2, "ciudad": t.sucursal.4],
            "atiende": t.atiende == 0 ? NSNull() : quienAtiende(t),
            "fotos": t.antes + t.despues,
        ]
    }

    private func quienAtiende(_ t: DemoServicios.Ticket) -> DemoJSON {
        let p = t.atiende.map(DemoData.person) ?? DemoData.me
        return ["id": p.id, "nombre": p.nombre]
    }

    private func detalleServicio(_ t: DemoServicios.Ticket) -> DemoJSON {
        var d = filaServicio(t)
        d["descripcion"] = t.descripcion
        d["sucursal"] = ["id": t.sucursal.0, "nombre": t.sucursal.1, "clave": t.sucursal.2, "direccion": t.sucursal.3, "ciudad": t.sucursal.4]
        d["minutosEnSitio"] = t.minutos
        d["puedeGestionar"] = demoGestionaServicios
        d["puedeCerrar"] = demoGestionaServicios && t.atiende != nil
        d["eventos"] = [
            ["tipo": "LEVANTADO", "autor": "Mariana Solís", "fecha": "2026-12-04T14:20:00.000Z"] as DemoJSON,
        ] + (t.atiende == 0 ? [] : [["tipo": "ASIGNADO", "detalle": quienAtiende(t)["nombre"] ?? "", "autor": DemoData.me.nombre, "fecha": "2026-12-04T14:35:00.000Z"] as DemoJSON])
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
    func routeServicios(method: String, parts: [String], query: [String: String], json: DemoJSON) -> (payload: Any, status: Int) {
        let sub = parts.count > 1 ? parts[1] : ""
        if sub == "portal" { return routePortalServicio(method: method, parts: parts, json: json) }
        if sub == "panel" {
            let mios = DemoServicios.shared.tickets.filter { $0.atiende == nil && ["ASIGNADO", "EN_SITIO"].contains($0.estado) }
            return (panelDeServicios(mios: mios.map(filaServicio)), 200)
        }
        if let r = routeServiciosGestion(method: method, parts: parts, json: json) { return r }
        if sub == "opciones" {
            return (dj(["clientes": [dj(["id": 1, "nombre": "SE"]), dj(["id": 2, "nombre": "TASK US"])], "tickets": []]), 200)
        }
        guard sub == "tickets" else { return (DemoJSON(), 200) }
        if parts.count == 3, parts[2] == "resumen" { return (resumenDeServicios(), 200) }
        if method == "POST", parts.count == 2 { return (crearTicketDeServicio(json), 201) }
        guard parts.count > 2, let id = Int(parts[2]), let i = DemoServicios.shared.tickets.firstIndex(where: { $0.id == id }) else {
            let estados = [
                "abiertos": ["ABIERTO", "ASIGNADO", "EN_SITIO"], "terminados": ["RESUELTO", "CERRADO", "CANCELADO"],
            ][query["vista"] ?? ""]
            let cliente = query["clienteId"].flatMap(Int.init)
            let lista = DemoServicios.shared.tickets.filter { t in
                (estados?.contains(t.estado) ?? true) && (cliente == nil || cliente == t.cliente.0)
            }
            return (lista.map(filaServicio), 200)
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
        case ("POST", "asignar"):
            let quien = json["atiendeId"] as? Int
            t.atiende = quien == DemoData.me.id ? nil : quien
            t.estado = "ASIGNADO"
        case ("POST", "cerrar"): t.estado = "CERRADO"
        case ("POST", "reabrir"): t.estado = "ASIGNADO"
        case ("POST", "cancelar"): t.estado = "CANCELADO"
        default:
            return (DemoJSON(), 200)
        }
        DemoServicios.shared.tickets[i] = t
        return (dj(["ok": true]), 200)
    }
    private func crearTicketDeServicio(_ json: DemoJSON) -> DemoJSON {
        let id = (DemoServicios.shared.tickets.map(\.id).max() ?? 500) + 1
        let clienteId = json["clienteId"] as? Int ?? 61
        let cliente = DemoServiciosGestion.shared.clientes.first { $0["id"] as? Int == clienteId }
        let sucursal = (cliente?["sucursales"] as? [DemoJSON])?.first { $0["id"] as? Int == json["sucursalId"] as? Int }
        func texto(_ d: DemoJSON?, _ k: String) -> String { d?[k] as? String ?? "" }
        let folio = "\(texto(cliente, "prefijo"))-\(String(id).suffix(4))"
        DemoServicios.shared.tickets.append(DemoServicios.Ticket(
            id: id, folio: folio, titulo: texto(json, "titulo"), descripcion: texto(json, "descripcion"),
            prioridad: json["prioridad"] as? String ?? "NORMAL", estado: json["atiendeId"] == nil ? "ABIERTO" : "ASIGNADO",
            cliente: (clienteId, texto(cliente, "nombre")),
            sucursal: (sucursal?["id"] as? Int ?? 0, texto(sucursal, "nombre"), texto(sucursal, "clave"), texto(sucursal, "direccion"), texto(sucursal, "ciudad")),
            atiende: json["atiendeId"] as? Int ?? 0
        ))
        return dj(["id": id, "folio": folio])
    }
}
