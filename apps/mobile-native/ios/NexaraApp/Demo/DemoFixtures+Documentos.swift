import Foundation

// Documentos de la demostración (`documentos`, `documentos/:id`): un borrador y uno emitido, sin datos reales.

extension DemoStore {
    func routeDocumentos(method: String, parts: [String]) -> (payload: Any, status: Int) {
        let docs: [DemoJSON] = [
            dj(["id": 9501, "folio": "DOC-0012", "tipo": "INFORME", "titulo": "Informe de mantenimiento de 8 cámaras",
                "destinatario": "Clínica Santa Elena", "estado": "EMITIDO", "destino": "PROYECTO",
                "proyecto": dj(["id": 7001, "title": "Videovigilancia Clínica Santa Elena"]),
                "autor": dj(["id": 101, "nombre": "Mariana López Herrera", "puesto": "Ingeniera de Soporte"]),
                "emitidoAt": DemoClock.iso(NxClock.now.addingTimeInterval(-2 * 86_400)),
                "acceso": dj(["editar": false, "emitir": false, "eliminar": false, "corregir": false]),
                "cuerpo": "## Alcance\nSe revisaron y limpiaron las 8 cámaras del estacionamiento.\n\n## Resultado\n- Las 8 graban en el NVR\n- Se cambió un conector en la cámara 3"]),
            dj(["id": 9502, "folio": "", "tipo": "CARTA", "titulo": "Carta de presentación del equipo",
                "destinatario": "Hotel Real de Cholula", "estado": "BORRADOR", "destino": "OPERATIVO",
                "clienteFinal": dj(["id": 72, "nombre": "Hotel Real de Cholula"]),
                "autor": dj(["id": 108, "nombre": "Luis Fernando Torres", "puesto": "Ingeniero de Campo"]),
                "updatedAt": DemoClock.iso(NxClock.now),
                "acceso": dj(["editar": true, "emitir": true, "eliminar": true, "corregir": false]),
                "cuerpo": "Les presentamos al equipo que atenderá la instalación de su control de acceso."]),
        ]
        if parts.count > 1 && parts[1] == "resumen" {
            return (dj(["todos": 2, "mios": 1, "destinos": dj(["PROYECTO": 1, "SERVICIO": 0, "OPERATIVO": 1, "INTERNO": 0])]), 200)
        }
        if parts.count > 1, let id = Int(parts[1]) {
            if parts.count > 2 && parts[2] == "pdf" { return (DemoJSON(), 404) }
            if method == "GET" { return (docs.first { $0["id"] as? Int == id } ?? DemoJSON(), 200) }
            return (dj(["ok": true]), 200)
        }
        if method == "POST" { return (dj(["id": 9503, "folio": ""]), 201) }
        if parts.count > 1 && parts[1] == "opciones" {
            return (dj(["proyectos": [dj(["id": 7001, "titulo": "Videovigilancia Clínica Santa Elena", "cliente": "Clínica Santa Elena"])],
                        "clientesFinales": [dj(["id": 72, "nombre": "Hotel Real de Cholula"])]]), 200)
        }
        return (docs, 200)
    }
}
