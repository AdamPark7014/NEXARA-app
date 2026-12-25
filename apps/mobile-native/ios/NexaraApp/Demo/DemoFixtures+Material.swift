import Foundation

// Material del almacén en la demostración (`stock/material/*`): pedir, asignar ya apartado, entregar, comprobar y recibir.
// Guarda cada paso para que la lista cambie igual que con el servidor. Nada es real.

private final class MaterialDemoEstado {
    static let shared = MaterialDemoEstado()
    var epoch: Date?
    var solicitudes: [DemoJSON] = []
    var siguienteId = 7100
}

extension DemoStore {
    /// `nil` = la ruta no es de material.
    func routeMaterial(method: String, parts: [String], query: [String: String], json: DemoJSON, body: Data?) -> DemoRespuesta? {
        guard parts.count >= 2, parts[0] == "stock", parts[1] == "material" else { return nil }
        let estado = MaterialDemoEstado.shared
        if estado.epoch != epoch {
            estado.epoch = epoch
            estado.solicitudes = matSembrar()
        }
        let sub = parts.count > 2 ? parts[2] : ""
        if method == "GET" {
            switch sub {
            case "catalogo": return (200, matCatalogo(query["q"] ?? ""))
            case "mio": return (200, estado.solicitudes.filter { matPersona($0) == DemoMode.meId })
            default:
                let cerradas = ["CERRADO", "RECHAZADO", "CANCELADO"]
                let soloAbiertas = query["ver"] != "todas"
                return (200, estado.solicitudes.filter { !soloAbiertas || !cerradas.contains($0["estatus"] as? String ?? "") })
            }
        }
        guard method == "POST" else { return nil }
        if sub.isEmpty { return matCrear(json, de: DemoMode.meId, asigna: false) }
        if sub == "asignar" { return matCrear(json, de: json["usuarioId"] as? Int ?? 102, asigna: true) }
        guard parts.count > 3, let id = Int(sub), let i = estado.solicitudes.firstIndex(where: { ($0["id"] as? Int) == id }) else { return nil }
        return matPaso(parts[3], en: i, json: json, campos: json.isEmpty ? multipartFields(body) : [:])
    }

    // MARK: Datos

    private func matPersona(_ x: DemoJSON) -> Int? { (x["usuario"] as? DemoJSON)?["id"] as? Int }

    private func matQuien(_ id: Int) -> DemoJSON { dj(["id": id, "nombre": DemoData.person(id).nombre]) }

    private func matCatalogo(_ consulta: String) -> [DemoJSON] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines)
        return DemoData.stock
            .filter { q.isEmpty || $0.name.localizedCaseInsensitiveContains(q) || $0.sku.localizedCaseInsensitiveContains(q) }
            .map { dj(["productId": $0.id, "nombre": $0.name, "sku": $0.sku, "unidad": "pz", "disponible": max(0, $0.qty - $0.reserved)]) }
    }

    private func matRenglon(_ id: Int, _ productId: Int, pedida: Double, apartada: Double? = nil, usada: Double? = nil) -> DemoJSON {
        let articulo = DemoData.stock.first { $0.id == productId }
        var fila = dj(["id": id, "productId": productId, "nombre": articulo?.name ?? "Artículo", "sku": articulo?.sku ?? "", "unidad": "pz", "pedida": pedida])
        if let apartada { fila["apartada"] = apartada }
        if let usada { fila["usada"] = usada }
        return fila
    }

    private func matSolicitud(_ id: Int, _ estatus: String, de persona: Int, para: String, actividad: String? = nil, asigno: Int? = nil, items: [DemoJSON]) -> DemoJSON {
        var x = dj(["id": id, "estatus": estatus, "usuario": matQuien(persona), "para": para, "creadoAt": iso(-id % 7 * 90 - 60), "paraCuando": iso(1440), "items": items])
        if let actividad { x["actividad"] = dj(["id": 9001, "folio": "NEX-AN-5154", "titulo": actividad]) }
        if let asigno { x["asignadoPor"] = matQuien(asigno) }
        if estatus == "PENDIENTE" { x["disponibles"] = matDisponibles(items) }
        return x
    }

    private func matDisponibles(_ items: [DemoJSON]) -> DemoJSON {
        var libres: DemoJSON = [:]
        for fila in items {
            guard let id = fila["productId"] as? Int, let articulo = DemoData.stock.first(where: { $0.id == id }) else { continue }
            libres[String(id)] = max(0, articulo.qty - articulo.reserved)
        }
        return libres
    }

    private func matSembrar() -> [DemoJSON] {
        [
            matSolicitud(7001, "PENDIENTE", de: 102, para: "Servicio · Hotel Casa Azul", actividad: "Revisión de cámaras", items: [
                matRenglon(1, 6, pedida: 14), matRenglon(2, 9, pedida: 4),
            ]),
            matSolicitud(7002, "APARTADO", de: 101, para: "Proyecto · Renovación de site", actividad: "Peinar el rack principal", asigno: 104, items: [
                matRenglon(3, 7, pedida: 2, apartada: 2), matRenglon(4, 1, pedida: 1, apartada: 1),
            ]),
            matSolicitud(7003, "ENTREGADO", de: 101, para: "Operativo", items: [matRenglon(5, 2, pedida: 20, apartada: 20)]),
            matSolicitud(7004, "POR_DEVOLVER", de: 103, para: "Proyecto · Alumbrado perimetral", items: [matRenglon(6, 5, pedida: 12, apartada: 12, usada: 9)]),
            matSolicitud(7005, "CERRADO", de: 104, para: "Operativo", items: [matRenglon(7, 4, pedida: 6, apartada: 6, usada: 6)]),
        ]
    }

    // MARK: Pasos

    private func matCrear(_ json: DemoJSON, de persona: Int, asigna: Bool) -> DemoRespuesta {
        let estado = MaterialDemoEstado.shared
        let pedidos = json["items"] as? [DemoJSON] ?? []
        estado.siguienteId += 1
        let id = estado.siguienteId
        let items = pedidos.enumerated().map { indice, fila -> DemoJSON in
            let cantidad = matNumero(fila["cantidad"])
            return matRenglon(id * 10 + indice, fila["productId"] as? Int ?? 0, pedida: cantidad, apartada: asigna ? cantidad : nil)
        }
        var nueva = matSolicitud(id, asigna ? "APARTADO" : "PENDIENTE", de: persona, para: "Operativo", asigno: asigna ? DemoMode.meId : nil, items: items)
        if json["actividadId"] is Int { nueva["actividad"] = dj(["id": 9001, "folio": "NEX-AN-5154", "titulo": "Revisión de cámaras"]) }
        nueva["creadoAt"] = iso(0)
        nueva["nota"] = json["nota"] ?? NSNull()
        estado.solicitudes.insert(nueva, at: 0)
        return (201, nueva)
    }

    private func matNumero(_ valor: Any?) -> Double { (valor as? NSNumber)?.doubleValue ?? 0 }

    private func matPaso(_ accion: String, en i: Int, json: DemoJSON, campos: [String: String]) -> DemoRespuesta? {
        let estado = MaterialDemoEstado.shared
        var x = estado.solicitudes[i]
        var items = x["items"] as? [DemoJSON] ?? []
        var mandadas = json["items"] as? [DemoJSON] ?? []
        if let texto = campos["items"], let lista = try? JSONSerialization.jsonObject(with: Data(texto.utf8)) as? [DemoJSON] { mandadas = lista }
        func anotar(_ campo: String) {
            for fila in mandadas {
                guard let j = items.firstIndex(where: { ($0["id"] as? Int) == (fila["id"] as? Int) }) else { continue }
                items[j][campo] = matNumero(fila["cantidad"])
            }
        }
        switch accion {
        case "aprobar":
            anotar("apartada")
            x["estatus"] = "APARTADO"
        case "rechazar":
            x["estatus"] = "RECHAZADO"
            x["motivoRechazo"] = json["motivo"] as? String ?? ""
        case "cancelar": x["estatus"] = "CANCELADO"
        case "entregar": x["estatus"] = "ENTREGADO"
        case "comprobar":
            anotar("usada")
            let sobra = items.contains { matNumero($0["apartada"]) > matNumero($0["usada"]) }
            x["estatus"] = sobra ? "POR_DEVOLVER" : "CERRADO"
            x["comprobacionNota"] = campos["nota"].map { $0 as Any } ?? NSNull()
        case "recibir":
            anotar("devuelta")
            x["estatus"] = "CERRADO"
        default: return nil
        }
        x["items"] = items
        x["disponibles"] = nil
        estado.solicitudes[i] = x
        return (200, x)
    }
}
