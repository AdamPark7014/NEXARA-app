import Foundation

// Servicios de la demostración para quien gestiona (dirección, sin `NEXARA_DEMO_ROL`): clientes con sus sucursales, cifras, viáticos,
// personas y los pasos del ticket. Lo que se guarda en una hoja queda en memoria, así que la ficha enseña lo recién escrito.

final class DemoServiciosGestion: @unchecked Sendable {
    static let shared = DemoServiciosGestion()

    var clientes: [DemoJSON] = [
        [
            "id": 61, "nombre": "SE", "prefijo": "SE", "razonSocial": "Servicios Ejemplo S.A. de C.V.", "contactoNombre": "Mariana Solís",
            "contactoTelefono": "222 555 0141", "contactoCorreo": "mariana@ejemplo.mx", "encargado": dj(["id": 103, "nombre": DemoData.person(103).nombre]),
            "ultimoFolio": 14, "administraAccesos": true, "tickets": ["ASIGNADO": 2, "RESUELTO": 1],
            "acceso": dj(["correo": "portal@ejemplo.mx", "activo": true]),
            "sucursales": [
                [
                    "id": 611, "clave": "SE-CEN", "nombre": "Sucursal Centro", "direccion": "Av. Reforma 1520, Centro", "ciudad": "Puebla",
                    "activa": true, "abiertos": 1, "tickets": 6,
                ] as DemoJSON,
                [
                    "id": 612, "clave": "SE-ANG", "nombre": "Sucursal Angelópolis", "direccion": "Blvd. del Niño Poblano 2510", "ciudad": "Puebla",
                    "activa": true, "abiertos": 1, "tickets": 4,
                ] as DemoJSON,
            ],
        ],
        [
            "id": 62, "nombre": "TASK US", "prefijo": "TUS", "ultimoFolio": 8, "administraAccesos": true, "tickets": ["ASIGNADO": 1, "ABIERTO": 1],
            "sucursales": [
                [
                    "id": 621, "clave": "TUS-P3", "nombre": "Piso 3", "direccion": "Blvd. Atlixcáyotl 5208", "ciudad": "San Andrés Cholula",
                    "activa": true, "abiertos": 2, "tickets": 3,
                ] as DemoJSON,
            ],
        ],
        [
            "id": 63, "nombre": "Tiendas Ejemplo", "prefijo": "TEJ", "ultimoFolio": 0, "administraAccesos": true, "tickets": DemoJSON(),
            "sucursales": DemoServiciosGestion.cadena(cuantas: 48),
        ],
    ]
    var viaticos: [DemoJSON] = [
        ["id": 1, "persona": DemoData.person(108).nombre, "categoria": "COMBUSTIBLE", "monto": 650, "estatus": "Pendiente", "ticket": dj(["id": 501, "folio": "SE-0014"])],
        ["id": 2, "persona": DemoData.person(103).nombre, "categoria": "CASETA", "monto": 280, "aprobado": 280, "estatus": "Aprobado"],
    ]
    var siguiente = 900

    /// Una cadena con muchas sucursales inventadas: ahí se ve el buscador por número o nombre y el «Ver más».
    private static func cadena(cuantas: Int) -> [DemoJSON] {
        let lugares = ["Estación Sur", "Mercado Norte", "Plaza Álamo", "Avenida Central", "Barrio Nuevo", "Colonia Jardín"]
        var filas: [DemoJSON] = []
        for i in 0..<cuantas {
            var fila = DemoJSON()
            fila["id"] = 6300 + i
            fila["clave"] = String(1000 + i * 7)
            fila["nombre"] = "\(lugares[i % lugares.count]) \(i + 1)"
            fila["direccion"] = "Calle \(i + 1) núm. \(i * 3 + 10)"
            fila["ciudad"] = i % 2 == 0 ? "Tlaxcala" : "Puebla"
            fila["estado"] = i % 2 == 0 ? "Tlaxcala" : "Puebla"
            fila["activa"] = i != 7
            fila["abiertos"] = 0
            fila["tickets"] = 0
            if i == 9 {
                fila["contactoNombre"] = "Laura Ríos"
                fila["contactoTelefono"] = "222 555 0163"
            }
            filas.append(fila)
        }
        return filas
    }
}

extension DemoStore {
    private var gestionDeServicios: DemoServiciosGestion { .shared }

    var demoGestionaServicios: Bool { DemoMode.rol == nil }

    func panelDeServicios(mios: [DemoJSON]) -> DemoJSON {
        guard demoGestionaServicios else { return dj(["nivel": "tecnico", "misTickets": mios]) }
        let clientes = gestionDeServicios.clientes.filter { $0["archivadoEn"] == nil }.map { c -> DemoJSON in
            let id = c["id"] as? Int ?? 0
            let suyos = DemoServicios.shared.tickets.filter { $0.cliente.0 == id && ["ABIERTO", "ASIGNADO", "EN_SITIO"].contains($0.estado) }
            return [
                "id": id, "nombre": c["nombre"] ?? "", "prefijo": c["prefijo"] ?? "", "sucursales": (c["sucursales"] as? [DemoJSON])?.count ?? 0,
                "abiertos": suyos.count, "urgentes": suyos.filter { $0.prioridad == "URGENTE" }.count,
            ]
        }
        return dj([
            "nivel": "gestion", "misTickets": mios, "clientes": clientes,
            "archivados": gestionDeServicios.clientes.filter { $0["archivadoEn"] != nil }.count,
        ])
    }

    func resumenDeServicios() -> DemoJSON {
        let t = DemoServicios.shared.tickets
        func cuantos(_ estado: String) -> Int { t.filter { $0.estado == estado }.count }
        return dj([
            "abiertos": t.filter { ["ABIERTO", "ASIGNADO", "EN_SITIO"].contains($0.estado) }.count, "vencenHoy": 0, "vencidos": 0,
            "sinAsignar": cuantos("ABIERTO"), "enSitio": cuantos("EN_SITIO"), "porCerrar": cuantos("RESUELTO"),
        ])
    }

    /// `servicios/personas|archivados|clientes…|sucursales…|viaticos`. `nil` = no es de aquí.
    func routeServiciosGestion(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int)? {
        let sub = parts.count > 1 ? parts[1] : "", accion = parts.count > 3 ? parts[3] : ""
        let id = parts.count > 2 ? Int(parts[2]) : nil
        let g = gestionDeServicios
        let hecho: (Any, Int) = (dj(["ok": true]), 200)
        switch sub {
        case "personas":
            return (DemoData.people.map { dj(["id": $0.id, "nombre": $0.nombre, "atiende": true]) }, 200)
        case "archivados":
            return (g.clientes.filter { $0["archivadoEn"] != nil }.map { dj(["id": $0["id"] ?? 0, "nombre": $0["nombre"] ?? "", "tickets": 0]) }, 200)
        case "viaticos" where method == "POST":
            g.siguiente += 1
            let persona = (json["usuarioId"] as? Int).map(DemoData.person) ?? DemoData.me
            g.viaticos.insert(
                ["id": g.siguiente, "persona": persona.nombre, "categoria": json["categoria"] ?? "OTROS", "monto": json["monto"] ?? 0, "estatus": "Pendiente", "motivo": json["motivo"] ?? ""],
                at: 0
            )
            return (dj(["id": g.siguiente]), 201)
        case "sucursales":
            guard let id else { return nil }
            for i in g.clientes.indices {
                var lista = g.clientes[i]["sucursales"] as? [DemoJSON] ?? []
                guard let j = lista.firstIndex(where: { $0["id"] as? Int == id }) else { continue }
                if accion == "acceso" {
                    lista[j]["acceso"] = json["quitar"] as? Bool == true ? nil : dj(["correo": json["correo"] ?? "", "activo": true])
                } else {
                    lista[j].merge(json) { _, nuevo in nuevo }
                }
                g.clientes[i]["sucursales"] = lista
            }
            return hecho
        case "clientes":
            return routeClientesDeServicio(method: method, id: id, accion: accion, json: json)
        default:
            return nil
        }
    }

    private func routeClientesDeServicio(method: String, id: Int?, accion: String, json: DemoJSON) -> (payload: Any, status: Int)? {
        let g = gestionDeServicios
        guard let id else {
            guard method == "POST" else { return nil }
            g.siguiente += 1
            var nuevo = json
            nuevo["id"] = g.siguiente
            nuevo["encargado"] = nil
            nuevo["encargadoId"] = nil
            nuevo["administraAccesos"] = true
            nuevo["sucursales"] = [DemoJSON]()
            g.clientes.append(nuevo)
            return (dj(["id": g.siguiente]), 201)
        }
        guard let i = g.clientes.firstIndex(where: { $0["id"] as? Int == id }) else { return (dj(["message": "Cliente no encontrado"]), 404) }
        switch (method, accion) {
        case ("GET", ""): return (g.clientes[i], 200)
        case ("GET", "viaticos"): return (dj(["viaticos": id == 61 ? g.viaticos : [DemoJSON](), "estancias": [DemoJSON]()]), 200)
        case ("DELETE", ""): g.clientes.remove(at: i)
        case ("PATCH", ""): g.clientes[i].merge(json) { _, nuevo in nuevo }
        case ("POST", "archivar"): g.clientes[i]["archivadoEn"] = "2026-12-04T16:05:00.000Z"
        case ("POST", "reactivar"): g.clientes[i]["archivadoEn"] = nil
        case ("PUT", "acceso"):
            g.clientes[i]["acceso"] = json["quitar"] as? Bool == true ? nil : dj(["correo": json["correo"] ?? "", "activo": true])
        case ("POST", "sucursales"):
            g.siguiente += 1
            var nueva = json
            nueva["id"] = g.siguiente
            nueva["activa"] = true
            g.clientes[i]["sucursales"] = (g.clientes[i]["sucursales"] as? [DemoJSON] ?? []) + [nueva]
        default: return nil
        }
        return (dj(["ok": true]), 200)
    }
}
