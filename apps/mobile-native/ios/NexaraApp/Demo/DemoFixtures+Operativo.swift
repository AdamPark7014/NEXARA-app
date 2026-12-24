import Foundation

// Operativo de la demostración (`operativo/**`, reestructura 14-12): dos tareas de la oficina, una actividad comercial
// y dos clientes finales. «Nueva tarea» se agrega a la lista para que el recorrido funcione completo.

final class DemoOperativo: @unchecked Sendable {
    static let shared = DemoOperativo()
    var siguiente = 9103
    var tareas: [DemoJSON] = [
        dj(["id": 9101, "folio": "AN-9101", "titulo": "Mandar el reporte de asistencia a contabilidad", "tipo": "tarea",
            "abierta": true, "entrega": DemoOperativo.dia(0), "responsable": dj(["id": 1, "nombre": "Tú"])]),
        dj(["id": 9102, "folio": "AN-9102", "titulo": "Renovar la póliza del Hilux", "tipo": "tarea",
            "abierta": true, "entrega": DemoOperativo.dia(-1), "responsable": dj(["id": 1, "nombre": "Tú"])]),
    ]
    let comercial: [DemoJSON] = [
        dj(["id": 9201, "folio": "AN-9201", "titulo": "Visita para cotizar 16 cámaras", "tipo": "comercial", "abierta": true,
            "entrega": DemoOperativo.dia(2), "clienteFinal": dj(["id": 71, "nombre": "Ferretería Juárez"])]),
    ]
    let clientes: [DemoJSON] = [
        dj(["id": 71, "nombre": "Ferretería Juárez", "contacto": "Rosa Juárez", "telefono": "2221234567", "ventas": 2, "cotizaciones": 1,
            "createdAt": DemoClock.iso(DemoClock.now.addingTimeInterval(-90 * 86_400)),
            "ultimo": dj(["que": "venta", "fecha": DemoClock.iso(DemoClock.now), "estado": "En progreso"])]),
        dj(["id": 72, "nombre": "Hotel Real de Cholula", "contacto": "Gerencia", "telefono": "2229876543", "ventas": 1, "cotizaciones": 0]),
    ]

    static func dia(_ desde: Int) -> String {
        OperativoRules.iso(dia: (OperativoRules.dia(de: OperativoRules.hoyMexico()) ?? 0) + desde)
    }
}

extension DemoStore {
    /// `operativo/resumen`, `operativo/actividades`, `operativo/clientes[/:id]`.
    func routeOperativo(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int) {
        let o = DemoOperativo.shared
        let sub = parts.count > 1 ? parts[1] : ""
        switch (method, sub) {
        case ("GET", "resumen"):
            return (dj(["tareasAbiertas": o.tareas.count, "comercialAbiertas": o.comercial.count, "clientesFinales": o.clientes.count, "prospectos": 3]), 200)
        case ("POST", "actividades"):
            let titulo = (json["titulo"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard titulo.count >= 4 else { return (dj(["message": "Escribe qué hay que hacer (al menos 4 letras)."]), 400) }
            let id = o.siguiente
            o.siguiente += 1
            var nueva = dj(["id": id, "folio": "AN-\(id)", "titulo": titulo, "tipo": "tarea", "abierta": true, "responsable": dj(["id": 1, "nombre": "Tú"])])
            if let f = json["fecha"] as? String { nueva["entrega"] = f }
            o.tareas.append(nueva)
            return (dj(["id": id, "folio": "AN-\(id)"]), 201)
        case ("GET", "actividades"):
            return (o.tareas + o.comercial, 200)
        case ("GET", "prospectos"):
            return (fxProspectosDeOperativo(), 200)
        case ("POST", "prospectos"):
            return (dj(["destino": json["destino"] ?? "servicio", "id": 0, "folio": "SV-0042"]), 201)
        case ("POST", "clientes"), ("PATCH", "clientes"):
            return (dj(["id": parts.count > 2 ? (Int(parts[2]) ?? 72) : 72, "nombre": json["nombre"] ?? "Hotel Real de Cholula"]), 200)
        case ("GET", "clientes") where parts.count > 2 && parts[2] == "parecidos":
            return ([DemoJSON](), 200)
        case ("GET", "clientes"):
            guard parts.count > 2, let id = Int(parts[2]), var c = o.clientes.first(where: { $0["id"] as? Int == id }) else {
                return (o.clientes, 200)
            }
            c["actividades"] = o.comercial
                .filter { (($0["clienteFinal"] as? DemoJSON)?["id"] as? Int) == id }
                .map { a in dj(["id": a["id"] ?? 0, "anNumber": a["folio"] ?? "", "titulo": a["titulo"] ?? "", "abierta": true]) }
            c["cotizaciones"] = id == 71
                ? [dj(["id": 801, "quoteNumber": "COT-0801", "projectName": "Videovigilancia de bodega", "status": "SENT", "total": 48_720.5])]
                : []
            return (c, 200)
        default:
            return (DemoJSON(), 200)
        }
    }
}
