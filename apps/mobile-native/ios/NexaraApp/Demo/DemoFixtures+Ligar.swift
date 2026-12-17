import Foundation

// «¿De qué es?» de la demostración (`activities/:id/ligar`, API 0f4d2ef): dos proyectos, dos clientes de servicio y
// los dos clientes comerciales del Operativo. Lo que se guarda se recuerda por actividad mientras dura la demo.

final class DemoLigar: @unchecked Sendable {
    static let shared = DemoLigar()
    var porActividad: [Int: DemoJSON] = [:]

    let proyectos: [DemoJSON] = [
        dj(["id": 7001, "nombre": "Videovigilancia Clínica Santa Elena", "cliente": "Clínica Santa Elena", "estado": "IN_PROGRESS"]),
        dj(["id": 7002, "nombre": "Control de acceso Parque Industrial San José", "cliente": "Parque Industrial San José", "estado": "IN_PROGRESS"]),
    ]
    let clientesServicio: [DemoJSON] = [
        dj(["id": 61, "nombre": "Clínica Santa Elena"]),
        dj(["id": 62, "nombre": "Parque Industrial San José"]),
    ]
    let clientesComerciales: [DemoJSON] = [
        dj(["id": 71, "nombre": "Ferretería Juárez"]),
        dj(["id": 72, "nombre": "Hotel Real de Cholula"]),
    ]
    let clientesDelPadron: [DemoJSON] = [
        dj(["salesClientId": 501, "nombre": "Colegio Angelópolis"]),
    ]
}

extension DemoStore {
    /// GET y POST `activities/:id/ligar`, con las mismas reglas que la API (campo solo con proyecto o servicio).
    func routeLigar(method: String, activityId: Int, json: DemoJSON) -> (payload: Any, status: Int) {
        let l = DemoLigar.shared
        if method == "POST" {
            let destino = ((json["destino"] as? String) ?? "INTERNO").uppercased()
            let clase = ((json["clase"] as? String) ?? "administrativa").lowercased()
            if clase == "campo", destino != "PROYECTO", destino != "SERVICIO" {
                return (dj(["message": "De campo solo con un proyecto o un servicio."]), 400)
            }
            var actual = dj(["destino": destino == "NINGUNO" ? "INTERNO" : destino, "clase": clase])
            if destino == "PROYECTO", let p = json["projectId"] as? Int { actual["projectId"] = p }
            if destino == "SERVICIO", let c = json["clientId"] as? Int { actual["clientId"] = c }
            if destino == "COMERCIAL", let c = json["clienteFinalId"] as? Int { actual["clienteFinalId"] = c }
            // Un comercial del padrón: la API le crea su cliente final (aquí, el 73).
            if destino == "COMERCIAL", json["salesClientId"] is Int { actual["clienteFinalId"] = 73 }
            l.porActividad[activityId] = actual
            return (dj(["ok": true]), 200)
        }
        let actual = l.porActividad[activityId]
            ?? dj(["destino": "PROYECTO", "projectId": 7001, "clase": "campo"])
        return (dj([
            "actual": actual,
            "soloAdministrativa": false,
            "proyectos": l.proyectos,
            "clientesServicio": l.clientesServicio,
            "clientesComerciales": l.clientesComerciales + (l.porActividad.values.contains { $0["clienteFinalId"] as? Int == 73 }
                ? [dj(["id": 73, "nombre": "Colegio Angelópolis"])] : []),
            "clientesDelPadron": l.porActividad.values.contains { $0["clienteFinalId"] as? Int == 73 } ? [] : l.clientesDelPadron,
            "soloProyectosPropios": false,
        ]), 200)
    }
}
