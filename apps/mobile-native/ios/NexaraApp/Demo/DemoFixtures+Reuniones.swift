import Foundation

/// Reuniones del modo demo (capturas de tienda y pruebas de UI): dos próximas, una realizada con acta y
/// acuerdos, y «Mis acuerdos» con uno vencido.
extension DemoStore {
    private static let actaDemo: Data = {
        // PDF mínimo válido de una página: basta para que el visor lo abra.
        let texto = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
        return Data(texto.utf8)
    }()

    private func fxDia(_ dias: Int) -> String {
        let f = ISO8601DateFormatter()
        return f.string(from: Date().addingTimeInterval(Double(dias) * 86_400))
    }

    func fxReuniones() -> [DemoJSON] {
        [
            dj(["id": 9003, "tipo": "PLANEACION_SEMANAL", "titulo": "Planeación de la semana", "fecha": fxDia(2), "horaInicio": "09:00",
             "estado": "PROGRAMADA", "facilitador": dj(["id": 101, "nombre": "Luis Hernández"]), "asistentes": 7, "acuerdos": 0, "videollamada": true]),
            dj(["id": 9002, "tipo": "DIARIA", "titulo": "", "fecha": fxDia(0), "horaInicio": "18:30",
             "estado": "PROGRAMADA", "facilitador": dj(["id": 101, "nombre": "Luis Hernández"]), "asistentes": 5, "acuerdos": 0]),
            dj(["id": 9001, "tipo": "CIERRE_SEMANAL", "titulo": "Junta de cierre · semana 49", "fecha": fxDia(-3), "horaInicio": "17:00",
             "estado": "REALIZADA", "facilitador": dj(["id": 101, "nombre": "Luis Hernández"]), "asistentes": 6, "acuerdos": 3]),
        ]
    }

    private func fxAcuerdos() -> [DemoJSON] {
        let reunion: DemoJSON = dj(["id": 9001, "titulo": "Junta de cierre · semana 49", "tipo": "CIERRE_SEMANAL", "fecha": fxDia(-3)])
        return [
            dj(["id": 501, "meetingId": 9001, "tipo": "ACUERDO", "descripcion": "Entregar la memoria fotográfica de la Torre A al cliente.",
             "estado": "PENDIENTE", "responsable": dj(["id": 1, "nombre": "Ana López"]), "fechaCompromiso": fxDia(-1), "vencido": true, "diasVencido": 1, "meeting": reunion]),
            dj(["id": 502, "meetingId": 9001, "tipo": "ACUERDO", "descripcion": "Revisar el cableado del piso 3 con el supervisor.",
             "estado": "EN_PROCESO", "responsable": dj(["id": 1, "nombre": "Ana López"]), "fechaCompromiso": fxDia(4), "vencido": false, "meeting": reunion]),
            dj(["id": 503, "meetingId": 9001, "tipo": "ACUERDO", "descripcion": "Pedir la cotización de cámaras para el vestíbulo.",
             "estado": "CUMPLIDO", "responsable": dj(["id": 1, "nombre": "Ana López"]), "fechaCompromiso": fxDia(-2), "vencido": false, "meeting": reunion]),
        ]
    }

    /// `reuniones`, `reuniones/:id`, `reuniones/:id/pdf` y `reuniones/mis-acuerdos[/:id]`.
    func routeReuniones(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int, binario: Data?) {
        if parts.count >= 2, parts[1] == "mis-acuerdos" {
            if method == "PATCH", parts.count >= 3, let id = Int(parts[2]) {
                var a = fxAcuerdos().first { ($0["id"] as? Int) == id } ?? dj(["id": id])
                a["estado"] = json["estado"] ?? a["estado"]
                a["vencido"] = false
                return (a, 200, nil)
            }
            return (dj(["total": 3, "vencidos": 1, "acuerdos": fxAcuerdos()]), 200, nil)
        }
        if parts.count >= 3, parts[2] == "pdf" { return ([:] as DemoJSON, 200, Self.actaDemo) }
        if parts.count >= 2, let id = Int(parts[1]) {
            guard var r = fxReuniones().first(where: { ($0["id"] as? Int) == id }) else { return (dj(["message": "No existe"]), 404, nil) }
            r["agenda"] = "1. Avance por proyecto\n2. Pendientes con clientes\n3. Acuerdos de la semana"
            r["asistentes"] = [
                dj(["id": 1, "userId": 101, "asistio": true, "user": dj(["id": 101, "nombre": "Luis Hernández"])]),
                dj(["id": 2, "userId": 1, "asistio": true, "user": dj(["id": 1, "nombre": "Ana López"])]),
                dj(["id": 3, "userId": 7, "asistio": false, "user": dj(["id": 7, "nombre": "Carlos Ruiz"])]),
            ]
            r["invitadosExternos"] = [dj(["nombre": "Ing. Marta Salas", "empresa": "Constructora Torre A", "puesto": "Residente"])]
            r["acuerdos"] = id == 9001 ? fxAcuerdos() : [DemoJSON]()
            return (r, 200, nil)
        }
        return (fxReuniones(), 200, nil)
    }
}
