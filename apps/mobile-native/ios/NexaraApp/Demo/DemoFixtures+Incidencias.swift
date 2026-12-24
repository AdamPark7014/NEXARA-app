import Foundation

// Incidencias y recomendaciones de la demostración (`activities/:id/incidencias|recomendaciones`): se registran, se resuelven
// y se reabren en memoria para que el recorrido funcione completo.

final class DemoIncidencias: @unchecked Sendable {
    static let shared = DemoIncidencias()
    var siguiente = 9401
    var porActividad: [String: [DemoJSON]] = [:]
}

extension DemoStore {
    func routeIncidencias(method: String, parts: [String], activityId: Int, json: DemoJSON) -> (payload: Any, status: Int) {
        let demo = DemoIncidencias.shared
        let recurso = parts.count > 2 ? parts[2] : ""
        let clave = "\(recurso)-\(activityId)"
        var lista = demo.porActividad[clave] ?? []
        switch method {
        case "GET":
            return (lista, 200)
        case "POST":
            var nueva = json
            nueva["id"] = demo.siguiente
            demo.siguiente += 1
            nueva["createdAt"] = DemoClock.iso(DemoClock.now)
            let yo = dj(["id": DemoMode.meId, "nombre": "Tú"])
            if recurso == "recomendaciones" {
                nueva["estado"] = "ABIERTA"
                nueva["creadoPor"] = yo
            } else {
                nueva["reportadoPor"] = yo
            }
            lista.insert(nueva, at: 0)
            demo.porActividad[clave] = lista
            return (nueva, 201)
        default:
            guard parts.count > 3, let id = Int(parts[3]), let n = lista.firstIndex(where: { $0["id"] as? Int == id }) else {
                return (dj(["message": "No encontrada"]), 404)
            }
            switch parts.count > 4 ? parts[4] : "" {
            case "resolver":
                lista[n]["resueltoAt"] = DemoClock.iso(DemoClock.now)
                lista[n]["resueltoPor"] = dj(["id": DemoMode.meId, "nombre": "Tú"])
                if let hecho = json["accionTomada"] as? String { lista[n]["accionTomada"] = hecho }
            case "reabrir":
                lista[n]["resueltoAt"] = nil
                lista[n]["resueltoPor"] = nil
            default:
                if let estado = json["estado"] as? String { lista[n]["estado"] = estado }
            }
            demo.porActividad[clave] = lista
            return (lista[n], 200)
        }
    }
}
