import Foundation

// Solicitudes entre compañeros de la demostración (`me/activity-requests`): una por contestar; pedir, cancelar, aceptar y
// rechazar cambian la lista en memoria.

final class DemoSolicitudes: @unchecked Sendable {
    static let shared = DemoSolicitudes()
    var siguiente = 9502
    var enviadas: [DemoJSON] = []
    let companeros: [DemoJSON] = [
        dj(["id": 21, "nombre": "Marina Solís", "puesto": "Técnica de campo"]),
        dj(["id": 22, "nombre": "Raúl Peña", "puesto": "Soporte técnico"]),
    ]
    lazy var recibidas: [DemoJSON] = [
        dj(["id": 9501, "title": "Prestarme la escalera de 6 metros", "description": "La ocupo mañana temprano en el sitio.", "status": "PENDING",
            "createdAt": DemoClock.iso(DemoClock.now.addingTimeInterval(-7_200)), "fromUser": companeros[0]]),
    ]
}

extension DemoStore {
    func routeSolicitudesCompaneros(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int) {
        let demo = DemoSolicitudes.shared
        if method == "GET" {
            if parts.last == "candidates" { return (demo.companeros, 200) }
            return (dj(["sent": demo.enviadas, "received": demo.recibidas]), 200)
        }
        guard parts.count > 3, let id = Int(parts[2]) else {
            let para = demo.companeros.first { $0["id"] as? Int == json["toUserId"] as? Int }
            var nueva = json
            nueva["id"] = demo.siguiente
            demo.siguiente += 1
            nueva["status"] = "PENDING"
            nueva["createdAt"] = DemoClock.iso(DemoClock.now)
            if let para { nueva["toUser"] = para }
            demo.enviadas.insert(nueva, at: 0)
            return (nueva, 201)
        }
        if parts[3] == "cancelar" {
            demo.enviadas.removeAll { $0["id"] as? Int == id }
            return (dj(["ok": true]), 201)
        }
        guard let n = demo.recibidas.firstIndex(where: { $0["id"] as? Int == id }) else {
            return (dj(["message": "Solicitud no encontrada o ya resuelta"]), 404)
        }
        demo.recibidas[n]["status"] = parts[3] == "accept" ? "ACCEPTED" : "REJECTED"
        if let motivo = json["reason"] as? String { demo.recibidas[n]["rejectReason"] = motivo }
        return (demo.recibidas[n], 200)
    }
}
