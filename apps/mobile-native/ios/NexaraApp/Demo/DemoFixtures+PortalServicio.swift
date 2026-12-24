import Foundation

// El portal de servicio de la demostración (`servicios/portal/**`, `NEXARA_DEMO_ROL=cliente`): una cadena de cafeterías
// inventada con dos sucursales, sus tickets, su conversación con NEXARA y una videollamada para hoy. Vive en memoria.

extension DemoData {
    /// La cuenta principal del cliente, como la deja `AuthRepository.servicioPortalLogin`.
    static var sesionPortalServicio: SessionUser {
        SessionUser(
            id: "71",
            nombre: "Café Altura",
            email: "administracion@cafealtura.example",
            role: ServicioPortalRules.rolCliente,
            department: nil,
            token: "demo-token",
            permissions: [],
            isSuperAdmin: false,
            isClient: true,
            isBranchUser: false,
            clientId: "71",
            branchId: nil
        )
    }
}

private final class DemoPortalServicio: @unchecked Sendable {
    static let shared = DemoPortalServicio()
    private let cerrojo = NSLock()
    private var escritos: [DemoJSON] = []

    func escribir(_ mensaje: (Int) -> DemoJSON) -> DemoJSON {
        cerrojo.lock()
        defer { cerrojo.unlock() }
        let nuevo = mensaje(9_500 + escritos.count)
        escritos.append(nuevo)
        return nuevo
    }

    var todos: [DemoJSON] {
        cerrojo.lock()
        defer { cerrojo.unlock() }
        return escritos
    }
}

extension DemoStore {
    /// `servicios/portal/{yo,tickets,sala,caja,llamadas}`.
    func routePortalServicio(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int) {
        let sub = parts.count > 2 ? parts[2] : ""
        let sucursales: [DemoJSON] = [
            dj(["id": 711, "nombre": "Sucursal Centro", "clave": "CA-CEN", "direccion": "Calle 5 de Mayo 210", "ciudad": "Puebla"]),
            dj(["id": 712, "nombre": "Sucursal Angelópolis", "clave": "CA-ANG", "direccion": "Blvd. del Niño 1200", "ciudad": "Puebla"]),
        ]
        switch sub {
        case "yo":
            return (dj([
                "tipo": "cliente", "cliente": dj(["id": 71, "nombre": "Café Altura"]), "sucursal": NSNull(),
                "sucursales": sucursales, "abiertos": 2, "proveedor": "NEXARA",
            ]), 200)
        case "tickets":
            if method == "POST" { return (dj(["id": 7201, "folio": "CA-0013"]), 201) }
            let tickets = fxTicketsDelPortal(sucursales)
            guard parts.count > 3, let id = Int(parts[3]) else { return (tickets, 200) }
            guard let t = tickets.first(where: { ($0["id"] as? Int) == id }) else { return (dj(["message": "No existe"]), 404) }
            return (t, 200)
        case "sala":
            if method == "POST" {
                let carril = (json["carrilId"] as? Int) ?? 81
                let nuevo = DemoPortalServicio.shared.escribir { id in
                    self.fxMensajeDelPortal(id, carril: carril, nexara: false, autor: "Laura", json["texto"] as? String ?? "", hace: 0)
                }
                return (nuevo, 201)
            }
            let carriles: [DemoJSON] = [
                dj(["id": 81, "clave": "cliente", "nombre": "Cliente directo"]),
                dj(["id": 82, "clave": "sucursal:711", "nombre": "Sucursal Centro"]),
                dj(["id": 83, "clave": "sucursal:712", "nombre": "Sucursal Angelópolis"]),
            ]
            let mensajes: [DemoJSON] = [
                fxMensajeDelPortal(9_401, carril: 81, nexara: true, autor: "Carla", "Buenos días. Ya quedó programada la visita a Sucursal Centro.", hace: 190),
                fxMensajeDelPortal(9_402, carril: 81, nexara: false, autor: "Laura", "Gracias. ¿A qué hora llega el técnico?", hace: 184),
                fxMensajeDelPortal(9_403, carril: 81, nexara: true, autor: "Carla", "Entre 11:00 y 12:00. Les aviso cuando vaya en camino.", hace: 181),
            ]
            return (dj(["carriles": carriles, "mensajes": mensajes + DemoPortalServicio.shared.todos]), 200)
        case "caja":
            return (dj([
                "tipo": "cliente", "configurada": true,
                "cliente": dj(["id": 71, "nombre": "Café Altura", "secretos": [
                    dj(["id": 601, "tipo": "PORTAL", "etiqueta": "Grabador de la oficina", "usuario": "administracion", "nota": NSNull()]),
                ]]),
                "sucursales": [DemoJSON](),
            ]), 200)
        case "llamadas":
            if method == "GET", parts.count == 4, parts[3] == "estado" {
                return (dj(["activas": true, "invitaciones": [
                    dj(["codigo": "demo-cliente", "titulo": "Revisión de sus cámaras", "hora": "17:00", "empezo": true, "termino": false]),
                ]]), 200)
            }
            return (dj(["message": "En la demostración no se marca a nadie."]), 409)
        default:
            return (DemoJSON(), 200)
        }
    }

    private func fxTicketsDelPortal(_ sucursales: [DemoJSON]) -> [DemoJSON] {
        [
            dj([
                "id": 7101, "folio": "CA-0011", "titulo": "La cámara 3 se queda sin imagen por las noches", "categoria": "CCTV",
                "prioridad": "ALTA", "estado": "ASIGNADO", "sucursal": sucursales[0], "atiende": dj(["id": 102, "nombre": "Diego"]),
                "creado": DemoClock.iso(DemoClock.now.addingTimeInterval(-26 * 3_600)), "descripcion": "Desde el lunes, a partir de las 10 de la noche.",
            ]),
            dj([
                "id": 7102, "folio": "CA-0012", "titulo": "Alta de dos personas en el lector de la entrada", "categoria": "ACCESO",
                "prioridad": "NORMAL", "estado": "ABIERTO", "sucursal": sucursales[1], "atiende": NSNull(),
                "creado": DemoClock.iso(DemoClock.now.addingTimeInterval(-3 * 3_600)), "descripcion": "Entran el viernes.",
            ]),
        ]
    }

    private func fxMensajeDelPortal(_ id: Int, carril: Int, nexara: Bool, autor: String, _ cuerpo: String, hace minutos: Int) -> DemoJSON {
        dj([
            "id": id, "carrilId": carril, "deNexara": nexara, "autor": autor, "cuerpo": cuerpo, "adjunto": NSNull(),
            "at": DemoClock.iso(DemoClock.now.addingTimeInterval(-Double(minutos) * 60)),
        ])
    }
}
