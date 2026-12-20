import Foundation

// «Lo que me toca decidir» en la demostración (Aprobaciones de dirección, 20-12-2026). Nada es real.
//
//  · `GET me/decisiones` — los cuatro grupos del API (`apps/api/src/me/decisiones.service.ts`): gastos por autorizar,
//    préstamos de vehículo, herramienta por aprobar y cotizaciones por revisar. NO tiene datos propios: se arma con lo
//    que ya tienen las pantallas de Gastos, Vehículos y Herramientas del demo (los mismos ids y personas), así que al
//    decidir uno (`PATCH expenses/:id/approve`, `PATCH vehicles/:id/approve`, `POST tool-requests/:id/approve|reject`,
//    que ya contestan esas pantallas y mueven su estado) la siguiente lectura ya no lo trae, igual que el servidor real.
//  · Las cotizaciones por revisar (id 7309, la de «Alumbrado perimetral LED») no se aprueban aquí: `aprobable: false`.
//  · Con `NEXARA_DEMO_ROL` (alguien que no decide) contesta 403 y la bandeja no pinta el bloque.
//
// Con `NEXARA_DEMO_VACIO=1` lo contesta vacío `DemoBackend.cuerpoVacio`, sin pasar por aquí.

extension DemoStore {

    // MARK: Ruteo

    /// `GET me/decisiones`. `nil` = esta ruta no es de aquí.
    func routeDecisiones(method: String, parts: [String]) -> DemoRespuesta? {
        guard method == "GET", parts.count == 2, parts[0] == "me", parts[1] == "decisiones" else { return nil }
        if DemoMode.rol != nil {
            return (403, dj(["statusCode": 403, "message": "Tu rol no decide aprobaciones.", "error": "Forbidden"]))
        }
        let grupos = [decGastos(), decVehiculos(), decHerramientas(), decCotizaciones()].compactMap { $0 }
        let total = grupos.reduce(0) { $0 + ($1["cantidad"] as? Int ?? 0) }
        return (200, dj(["grupos": grupos, "total": total]))
    }

    // MARK: Gastos

    private func decGastos() -> DemoJSON? {
        let respuesta = routeFinanzas(method: "GET", parts: ["expenses"], json: [:], body: nil)
        let pendientes = decLista(respuesta?.data).filter {
            ($0["estatusPago"] as? String) == "Pendiente" && ($0["usuarioId"] as? Int) != DemoMode.meId
        }
        guard !pendientes.isEmpty else { return nil }
        let elementos: [DemoJSON] = pendientes.map { gasto in
            let id = gasto["id"] as? Int ?? 0
            let monto = Double(gasto["montoSolicitado"] as? String ?? "") ?? 0
            let persona = (gasto["usuario"] as? DemoJSON)?["nombre"] as? String ?? ""
            return dj([
                "id": id,
                "titulo": gasto["concepto"] as? String ?? "Gasto",
                "detalle": gasto["categoria"] as? String ?? "",
                "persona": persona,
                "monto": monto,
                "fecha": gasto["fechaSolicitud"] ?? NSNull(),
                "href": "/erp/gastos?id=\(id)",
                "aprobable": true,
            ])
        }
        let importe = elementos.reduce(0.0) { $0 + ($1["monto"] as? Double ?? 0) }
        return dj([
            "clave": "gastos",
            "titulo": "Gastos por autorizar",
            "cantidad": elementos.count,
            "importe": importe,
            "href": "/erp/gastos",
            "elementos": elementos,
        ])
    }

    // MARK: Préstamos de vehículo

    private func decVehiculos() -> DemoJSON? {
        let respuesta = routeVehiculosPorRol(method: "GET", parts: ["vehicles"], json: [:])
        let pendientes = decLista(respuesta?.payload).filter { ($0["estatusAprobacion"] as? String) == "Pendiente" }
        guard !pendientes.isEmpty else { return nil }
        let elementos: [DemoJSON] = pendientes.map { solicitud in
            let id = solicitud["id"] as? Int ?? 0
            let nombre = solicitud["nombreVehiculo"] as? String ?? "Vehículo"
            let placas = solicitud["placasVehiculo"] as? String ?? ""
            return dj([
                "id": id,
                "titulo": placas.isEmpty ? nombre : "\(nombre) · \(placas)",
                "detalle": solicitud["motivoUso"] as? String ?? "",
                "persona": (solicitud["solicitante"] as? DemoJSON)?["nombre"] as? String ?? "",
                "monto": NSNull(),
                "fecha": solicitud["fechaInicioSolicitada"] ?? NSNull(),
                "href": "/erp/vehiculos?solicitud=\(id)",
                "aprobable": true,
            ])
        }
        return dj([
            "clave": "vehiculos",
            "titulo": "Préstamos de vehículo",
            "cantidad": elementos.count,
            "importe": NSNull(),
            "href": "/erp/vehiculos",
            "elementos": elementos,
        ])
    }

    // MARK: Herramienta

    private func decHerramientas() -> DemoJSON? {
        let respuesta = routeHerramientasPorRol(method: "GET", parts: ["tool-requests"], query: [:], json: [:], body: nil)
        let pendientes = decLista(respuesta?.payload).filter { ($0["status"] as? String) == "PENDING" }
        guard !pendientes.isEmpty else { return nil }
        let elementos: [DemoJSON] = pendientes.map { prestamo in
            let id = prestamo["id"] as? Int ?? 0
            return dj([
                "id": id,
                "titulo": prestamo["toolName"] as? String ?? "Herramienta",
                "detalle": prestamo["reason"] as? String ?? "",
                "persona": (prestamo["usuario"] as? DemoJSON)?["nombre"] as? String ?? "",
                "monto": NSNull(),
                "fecha": prestamo["requestDate"] ?? NSNull(),
                "href": "/erp/herramientas?solicitud=\(id)",
                "aprobable": true,
            ])
        }
        return dj([
            "clave": "herramientas",
            "titulo": "Herramienta por aprobar",
            "cantidad": elementos.count,
            "importe": NSNull(),
            "href": "/erp/herramientas",
            "elementos": elementos,
        ])
    }

    // MARK: Cotizaciones por revisar

    /// Una sola, fija: la cotización 7309 del demo (la que ya está en «Aprobaciones» por monto). Se revisa abriéndola.
    private func decCotizaciones() -> DemoJSON? {
        let persona = DemoData.person(103)
        let elemento = dj([
            "id": 7309,
            "titulo": "Alumbrado perimetral LED",
            "detalle": "Parque Industrial San José · borrador",
            "persona": persona.nombre,
            "monto": 247_312.0,
            "fecha": DemoClock.iso(DemoClock.now),
            "href": "/erp/cotizaciones/7309",
            "aprobable": false,
            "motivoNo": "Se revisa abriéndola, antes de enviarla al cliente.",
        ])
        return dj([
            "clave": "cotizaciones",
            "titulo": "Cotizaciones por revisar",
            "cantidad": 1,
            "importe": NSNull(),
            "href": "/erp/cotizaciones",
            "elementos": [elemento],
        ])
    }

    // MARK: Utilidades

    /// Una lista de objetos del demo, venga ya armada (`payload`) o serializada (`data` de una `DemoReply`).
    private func decLista(_ origen: Any?) -> [DemoJSON] {
        if let lista = origen as? [DemoJSON] { return lista }
        if let datos = origen as? Data,
           let objeto = try? JSONSerialization.jsonObject(with: datos) as? [DemoJSON] {
            return objeto
        }
        return []
    }
}
