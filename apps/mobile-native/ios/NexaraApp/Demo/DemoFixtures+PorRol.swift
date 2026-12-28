import Foundation

// Lo que cada rol ve y hace además de lo suyo, en la sesión ficticia:
//  - Herramientas: préstamos de toda la empresa, inventario, kits de la gente, prórrogas por
//    decidir, búsqueda para pedir, pedir, reportar daño, aprobar, rechazar, entregar, recibir y
//    dar de alta (`tool-requests`, las formas de `HerramientasRepository.swift`).
//  - Almacén: movimientos con quién los hizo (`stock/movements`).
//  - Pagos a empleados: lista, registrar y marcar pagado (`employee-payments`).
//  - Vehículos: solicitudes por aprobar y dar de alta unidades (`vehicles`, `vehicles/inventory`).
//
// Cada pantalla trae sus estados para que se vea con datos en las capturas. Nada es real: los
// días van como el día de México + `T12:00:00.000Z` y los instantes son relativos a la entrada
// al demo, como el resto.

/// Un opcional para el JSON del demo: el valor o `null`.
private func porRolNulo(_ valor: Any?) -> Any {
    valor ?? NSNull()
}

/// Campos de texto de un `multipart/form-data` (las fotos se ignoran).
private func porRolCampos(_ body: Data?) -> [String: String] {
    guard let body, !body.isEmpty else { return [:] }
    let texto = String(decoding: body, as: UTF8.self)
    guard let regex = try? NSRegularExpression(pattern: "name=\"([^\"]+)\"\\r\\n\\r\\n([^\\r]*)\\r\\n") else {
        return [:]
    }
    var campos: [String: String] = [:]
    let rango = NSRange(texto.startIndex..<texto.endIndex, in: texto)
    regex.enumerateMatches(in: texto, options: [], range: rango) { coincidencia, _, _ in
        guard let coincidencia,
              let clave = Range(coincidencia.range(at: 1), in: texto),
              let valor = Range(coincidencia.range(at: 2), in: texto) else { return }
        campos[String(texto[clave])] = String(texto[valor])
    }
    return campos
}

/// Lo que el usuario «hace» en estas pantallas. Vive fuera de `DemoStore` para no tocar su
/// `seed()`: se vuelve a sembrar cuando cambia el epoch (cada entrada al demo) y solo se usa
/// con `DemoStore.lock` tomado.
private final class PorRolDemoEstado {
    static let shared = PorRolDemoEstado()
    var epoch: Date?
    var prestamos: [DemoJSON] = []
    var renovaciones: [DemoJSON] = []
    var inventario: [DemoJSON] = []
    var kits: [DemoJSON] = []
    var revisiones: [Int: [DemoJSON]] = [:]
    var misNuevos: [DemoJSON] = []
    var partes: [Int: [DemoJSON]] = [:]
    var pagos: [DemoJSON] = []
    var solicitudes: [DemoJSON] = []
    var unidades: [DemoJSON] = []
    var siguienteId = 9600
}

extension DemoStore {

    // MARK: Siembra

    private func porRolAsegurar() {
        let estado = PorRolDemoEstado.shared
        guard estado.epoch != epoch else { return }
        estado.epoch = epoch
        estado.inventario = porRolSembrarInventario()
        estado.prestamos = porRolSembrarPrestamos()
        estado.renovaciones = porRolSembrarRenovaciones()
        estado.kits = porRolSembrarKits()
        estado.revisiones = [:]
        estado.misNuevos = []
        estado.partes = [:]
        estado.pagos = fxPagosEmpleados()
        estado.solicitudes = porRolSembrarSolicitudes()
        estado.unidades = []
        estado.siguienteId = 9600
    }

    private func porRolSiguienteId() -> Int {
        let estado = PorRolDemoEstado.shared
        estado.siguienteId += 1
        return estado.siguienteId
    }

    private func porRolError(_ status: Int, _ mensaje: String) -> DemoRespuesta {
        (status, dj(["statusCode": status, "message": mensaje]))
    }

    /// `AAAA-MM-DDT12:00:00.000Z` del día de México que cae `dias` después de hoy.
    private func porRolDia(_ dias: Int) -> String {
        HerramientasReglas.fechaParaApi(HerramientasReglas.Dia.hoy(epoch).sumando(dias: dias))
    }

    private func porRolHace(dias: Int, horas: Int = 0) -> String {
        iso(-(dias * 24 * 60) - horas * 60)
    }

    private func porRolPersona(_ id: Int) -> DemoJSON {
        let persona = DemoData.person(id)
        return dj(["id": persona.id, "nombre": persona.nombre, "email": persona.email, "puesto": persona.puesto, "avatarUrl": NSNull()])
    }

    // MARK: Herramientas · inventario

    private func porRolPieza(_ id: Int, _ nombre: String, _ modelo: String, _ serie: String, _ codigo: String, _ estado: String) -> DemoJSON {
        dj([
            "id": id, "toolName": nombre, "model": modelo, "serialNumber": serie,
            "codigoInterno": codigo, "barcode": codigo, "status": estado,
            "panoramicPhotoUrl": "demo/panoramica.jpg", "serialPhotoUrl": "demo/serie.jpg",
        ])
    }

    private func porRolSembrarInventario() -> [DemoJSON] {
        [
            porRolPieza(5605, "Cámara termográfica", "FLIR E8-XT", "FLIR-E8-7731", "CAM-00005", "AVAILABLE"),
            porRolPieza(5603, "Escalera de tijera", "Fibra de vidrio 6 peldaños", "ES-6001", "ESC-00003", "AVAILABLE"),
            porRolPieza(5606, "Fusionadora de fibra óptica", "Fujikura 41S", "FJ41S-0093", "FUS-00006", "IN_REPAIR"),
            porRolPieza(5602, "Multímetro digital", "Fluke 117", "FK-30117", "MUL-00002", "AVAILABLE"),
            porRolPieza(5607, "Pinza amperimétrica", "Fluke 323", "FK323-55810", "PIN-00007", "ASSIGNED"),
            porRolPieza(5604, "Rotomartillo SDS Plus", "Bosch GBH 2-28 L", "BH-55120", "ROT-00004", "ASSIGNED"),
            porRolPieza(5601, "Taladro inalámbrico", "DeWalt DCD771 18 V", "TL-88213", "TAL-00001", "ASSIGNED"),
            porRolPieza(5609, "Taladro percutor", "Bosch GSB 13 RE", "GSB-20417", "TAL-00009", "AVAILABLE"),
            porRolPieza(5608, "Arnés de seguridad", "3M DBI-SALA Delta", "DS-1109872", "ARN-00008", "AVAILABLE"),
        ]
    }

    private func porRolInventarioOrdenado() -> [DemoJSON] {
        PorRolDemoEstado.shared.inventario.sorted {
            ($0["toolName"] as? String ?? "") < ($1["toolName"] as? String ?? "")
        }
    }

    private func porRolAjustarPieza(_ id: Any?, estado nuevo: String) {
        guard let id = id as? Int else { return }
        let estado = PorRolDemoEstado.shared
        guard let indice = estado.inventario.firstIndex(where: { ($0["id"] as? Int) == id }) else { return }
        estado.inventario[indice]["status"] = nuevo
    }

    // MARK: Herramientas · préstamos

    private func porRolPrestamo(
        id: Int,
        pieza: Int?,
        de persona: Int,
        estado: String,
        devolver: Int,
        pedidoHaceDias: Int,
        motivo: String,
        codigo: String? = nil,
        danio: String? = nil,
        notas: String? = nil
    ) -> DemoJSON {
        let datos = PorRolDemoEstado.shared.inventario.first { ($0["id"] as? Int) == pieza }
        return dj([
            "id": id,
            "usuarioId": persona,
            "inventoryItemId": porRolNulo(pieza),
            "toolName": porRolNulo(datos?["toolName"]),
            "model": porRolNulo(datos?["model"]),
            "serialNumber": porRolNulo(datos?["serialNumber"]),
            "reason": motivo,
            "status": estado,
            "startDate": porRolDia(-pedidoHaceDias),
            "expectedReturnDate": porRolDia(devolver),
            "requestDate": porRolHace(dias: pedidoHaceDias, horas: 3),
            "approvalDate": NSNull(),
            "deliveryDate": NSNull(),
            "returnDate": NSNull(),
            "damageDescription": porRolNulo(danio),
            "adminNotes": porRolNulo(notas),
            "renewalCount": 0,
            "activityId": NSNull(),
            "pickupCode": porRolNulo(codigo),
            // El código sirve 48 h desde que se aprueba (`PICKUP_VIGENCIA_HORAS`).
            "pickupExpiresAt": porRolNulo(codigo == nil ? nil : iso(36 * 60)),
            "pickedUpAt": NSNull(),
            "approver": NSNull(),
            "usuario": porRolPersona(persona),
        ])
    }

    private func porRolSembrarPrestamos() -> [DemoJSON] {
        [
            porRolPrestamo(
                id: 6301, pieza: 5605, de: 102, estado: "PENDING", devolver: 8, pedidoHaceDias: 1,
                motivo: "Revisión de tableros en Colegio Montebello antes del mantenimiento preventivo."
            ),
            porRolPrestamo(
                id: 6302, pieza: 5603, de: 106, estado: "PENDING", devolver: 3, pedidoHaceDias: 0,
                motivo: "Instalación de cámaras en la fachada de Hotel Casa Azul."
            ),
            porRolPrestamo(
                id: 6303, pieza: 5602, de: 104, estado: "APPROVED", devolver: 6, pedidoHaceDias: 2,
                motivo: "Pruebas del tablero de Corporativo Atlixco.", codigo: "KQ7M3H"
            ),
            porRolPrestamo(
                id: 6304, pieza: 5601, de: 101, estado: "IN_USE", devolver: -2, pedidoHaceDias: 9,
                motivo: "Anclajes del rack en el site de Corporativo Atlixco."
            ),
            porRolPrestamo(
                id: 6305, pieza: 5604, de: 103, estado: "IN_USE", devolver: 5, pedidoHaceDias: 12,
                motivo: "Perforación de losa para canalización en Grupo Textil."
            ),
            porRolPrestamo(
                id: 6306, pieza: 5608, de: 105, estado: "RETURNED", devolver: -12, pedidoHaceDias: 20,
                motivo: "Trabajo en altura en la nave de almacenaje."
            ),
            porRolPrestamo(
                id: 6307, pieza: 5606, de: 108, estado: "DAMAGED", devolver: -20, pedidoHaceDias: 30,
                motivo: "Empalmes del enlace de fibra entre edificios.",
                danio: "Regresó con la pantalla estrellada; queda en reparación."
            ),
            porRolPrestamo(
                id: 6308, pieza: nil, de: 109, estado: "REJECTED", devolver: 4, pedidoHaceDias: 5,
                motivo: "Respaldo de energía para la puesta en marcha.",
                notas: "No hay generador libre esta semana; pídelo de nuevo el lunes."
            ),
        ]
    }

    private func porRolSembrarRenovaciones() -> [DemoJSON] {
        let prestamo = PorRolDemoEstado.shared.prestamos.first { ($0["id"] as? Int) == 6305 } ?? DemoJSON()
        return [
            dj([
                "id": 8801,
                "toolRequestId": 6305,
                "previousReturnDate": porRolDia(5),
                "newReturnDate": porRolDia(15),
                "renewalReason": "La canalización se alargó una semana más.",
                "status": "PENDING",
                "requestDate": porRolHace(dias: 0, horas: 4),
                "toolRequest": prestamo,
            ]),
        ]
    }

    private func porRolKit(
        _ id: Int, pieza: Int, de persona: Int, hace dias: Int, revision: Int? = nil, cada: Int? = nil,
        eventos: [DemoJSON] = []
    ) -> DemoJSON {
        dj([
            "id": id,
            "inventoryItemId": pieza,
            "assignmentType": "KIT",
            "assignedAt": porRolHace(dias: dias),
            "isActive": true,
            "returnedAt": NSNull(),
            "inspeccionCadaDias": porRolNulo(cada),
            "proximaInspeccion": porRolNulo(revision.map { porRolDia($0) }),
            "events": eventos,
            "user": porRolPersona(persona),
        ])
    }

    private func porRolSembrarKits() -> [DemoJSON] {
        let danio = dj([
            "id": 7291, "description": "La pantalla se apaga al medir.", "resolution": "PENDING",
            "reportedAt": porRolHace(dias: 1), "resolvedAt": NSNull(),
        ])
        return [
            porRolKit(7201, pieza: 5607, de: 102, hace: 150, revision: -4, cada: 90),
            porRolKit(7202, pieza: 5606, de: 103, hace: 80, revision: 24, cada: 30, eventos: [danio]),
        ]
    }

    /// `GET tool-requests/kits/users`: cada asignación con su pieza dentro, como la manda el servidor.
    private func porRolKitsConPieza() -> [DemoJSON] {
        let estado = PorRolDemoEstado.shared
        return estado.kits.map { kit -> DemoJSON in
            var fila = kit
            fila["inventoryItem"] = porRolNulo(estado.inventario.first {
                ($0["id"] as? Int) == (kit["inventoryItemId"] as? Int)
            })
            return fila
        }
    }

    // MARK: Herramientas · kits por persona

    /// Asignar, regresar, revisar, programar y dictaminar. `nil` = no es de esta lista.
    private func porRolEscrituraDeKits(method: String, parts: [String], json: DemoJSON) -> DemoRespuesta? {
        let estado = PorRolDemoEstado.shared
        if method == "POST", parts.count == 3, parts[2] == "assign" { return porRolAsignarKit(json) }
        if method == "POST", parts.count >= 5, parts[2] == "events", parts[4] == "resolve", let id = Int(parts[3]) {
            return porRolResolverDanio(eventoId: id, json: json)
        }
        guard parts.count >= 4, let id = Int(parts[2]),
              let indice = estado.kits.firstIndex(where: { ($0["id"] as? Int) == id }) else { return nil }
        switch (method, parts[3]) {
        case ("POST", "regresar"):
            let kit = estado.kits.remove(at: indice)
            porRolAjustarPieza(kit["inventoryItemId"], estado: "AVAILABLE")
            return (201, dj(["ok": true]))
        case ("PUT", "inspeccion-programada"):
            let cada = json["inspeccionCadaDias"] as? Int ?? 0
            estado.kits[indice]["inspeccionCadaDias"] = cada > 0 ? cada as Any : NSNull()
            estado.kits[indice]["proximaInspeccion"] = cada > 0 ? porRolDia(cada) as Any : NSNull()
            return (200, estado.kits[indice])
        case ("POST", "inspeccion"):
            let revision = dj([
                "id": porRolSiguienteId(), "fecha": DemoClock.iso(DemoClock.now),
                "estado": json["estado"] as? String ?? "OK", "notas": porRolNulo(json["notas"]),
                "inspector": porRolPersona(DemoMode.meId),
            ])
            estado.revisiones[id, default: []].insert(revision, at: 0)
            if let cada = estado.kits[indice]["inspeccionCadaDias"] as? Int {
                estado.kits[indice]["proximaInspeccion"] = porRolDia(cada)
            }
            return (201, revision)
        default:
            return nil
        }
    }

    private func porRolAsignarKit(_ json: DemoJSON) -> DemoRespuesta {
        let estado = PorRolDemoEstado.shared
        guard let pieza = json["inventoryItemId"] as? Int, let persona = json["userId"] as? Int else {
            return porRolError(400, "Falta la herramienta o la persona")
        }
        let cada = json["inspeccionCadaDias"] as? Int
        let kit = porRolKit(porRolSiguienteId(), pieza: pieza, de: persona, hace: 0, revision: cada, cada: cada)
        estado.kits.append(kit)
        porRolAjustarPieza(pieza, estado: "ASSIGNED")
        return (201, kit)
    }

    private func porRolResolverDanio(eventoId: Int, json: DemoJSON) -> DemoRespuesta {
        let estado = PorRolDemoEstado.shared
        for indice in estado.kits.indices {
            var eventos = estado.kits[indice]["events"] as? [DemoJSON] ?? []
            guard let cual = eventos.firstIndex(where: { ($0["id"] as? Int) == eventoId }) else { continue }
            eventos[cual]["resolution"] = json["resolution"] as? String ?? "EQUIPMENT_FAILURE"
            eventos[cual]["resolvedAt"] = DemoClock.iso(DemoClock.now)
            estado.kits[indice]["events"] = eventos
            porRolAjustarPieza(estado.kits[indice]["inventoryItemId"], estado: "IN_REPAIR")
            return (200, eventos[cual])
        }
        return porRolError(404, "Reporte no encontrado")
    }

    /// `PUT inventory/:id` y `POST inventory/:id/replace`.
    private func porRolCambiarHerramienta(id: Int, reemplazo: Bool, campos: DemoJSON) -> DemoRespuesta {
        let estado = PorRolDemoEstado.shared
        guard let indice = estado.inventario.firstIndex(where: { ($0["id"] as? Int) == id }) else {
            return porRolError(404, "Herramienta no encontrada")
        }
        if reemplazo {
            estado.inventario[indice]["status"] = "RETIRED"
            return porRolAltaHerramienta(campos.compactMapValues { $0 as? String })
        }
        for clave in ["toolName", "model", "serialNumber", "status"] {
            if let valor = campos[clave] as? String { estado.inventario[indice][clave] = valor }
        }
        return (200, estado.inventario[indice])
    }

    // MARK: Herramientas · ruteo

    /// Lo que no es de `routeMisHerramientas` ni del escáner. `nil` = no es de aquí.
    func routeHerramientasPorRol(
        method: String,
        parts: [String],
        query: [String: String],
        json: DemoJSON,
        body: Data?
    ) -> DemoRespuesta? {
        porRolAsegurar()
        let sub = parts.count > 1 ? parts[1] : ""
        if method == "GET" {
            return porRolLecturaHerramientas(parts: parts, sub: sub, query: query)
        }
        if sub == "kits", let respuesta = porRolEscrituraDeKits(method: method, parts: parts, json: json) { return respuesta }
        if sub == "inventory", parts.count >= 3, let id = Int(parts[2]) {
            if method == "PUT" { return porRolCambiarHerramienta(id: id, reemplazo: false, campos: json) }
            if method == "POST", parts.last == "replace" { return porRolCambiarHerramienta(id: id, reemplazo: true, campos: json) }
        }
        guard method == "POST" else { return nil }
        if parts.count == 1 { return porRolPedir(json) }
        if sub == "asignar" { return porRolAsignar(json) }
        if sub == "inventory", parts.count == 2 { return porRolAltaHerramienta(porRolCampos(body)) }
        if sub == "kits", parts.count >= 4, parts[3] == "report", let id = Int(parts[2]) {
            return porRolReportar(asignacionId: id, json: json)
        }
        if sub == "renewals", parts.count >= 4, let id = Int(parts[2]) {
            return porRolDecidirRenovacion(id: id, accion: parts[3])
        }
        if parts.count >= 3, let id = Int(sub) {
            return porRolAccionDePrestamo(id: id, accion: parts[2], json: json)
        }
        return nil
    }

    private func porRolLecturaHerramientas(parts: [String], sub: String, query: [String: String]) -> DemoRespuesta? {
        let estado = PorRolDemoEstado.shared
        if parts.count == 1 { return (200, estado.prestamos) }
        switch sub {
        case "inventory" where parts.count == 2:
            return (200, porRolInventarioConPoseedor())
        case "resumen" where parts.count == 2:
            return (200, porRolResumenHerramientas())
        case "inventory" where parts.count >= 3 && parts[2] == "search":
            return (200, porRolBuscar(query["q"] ?? ""))
        case "renewals" where parts.count >= 3 && parts[2] == "pending":
            let pendientes = estado.renovaciones.filter { ($0["status"] as? String) == "PENDING" }
            return (200, pendientes)
        case "kits" where parts.count >= 3 && parts[2] == "users":
            return (200, porRolKitsConPieza())
        case "kits" where parts.count >= 3 && parts[2] == "personas":
            return (200, [102, 103, 104].map { porRolPersona($0) })
        case "kits" where parts.count >= 4 && parts[3] == "inspecciones":
            return (200, estado.revisiones[Int(parts[2]) ?? 0] ?? [])
        case "mis-actividades":
            return (200, porRolMisActividades())
        case "destinos":
            return (200, dj([
                "proyectos": [dj(["id": 31, "title": "CCTV Plaza Angelópolis"]), dj(["id": 32, "title": "Red de datos Hospital Ángeles"])],
                "servicios": [dj(["id": 41, "nombre": "Hotel Casa Azul"])],
            ]))
        default:
            return nil
        }
    }

    private func porRolPara(_ prestamo: DemoJSON) -> Any {
        (prestamo["id"] as? Int) == 6304
            ? dj(["tipo": "PROYECTO", "nombre": "Renovación de site"]) as Any
            : dj(["tipo": "OPERATIVO", "nombre": NSNull()]) as Any
    }

    private func porRolTarde(_ prestamo: DemoJSON) -> Int {
        guard let dia = HerramientasReglas.fecha(prestamo["expectedReturnDate"] as? String) else { return 0 }
        return max(0, HerramientasReglas.Dia.hoy(epoch).numero - dia.numero)
    }

    /// Como `conPoseedor` del servidor: cada pieza con quién la trae.
    private func porRolInventarioConPoseedor() -> [DemoJSON] {
        let estado = PorRolDemoEstado.shared
        return porRolInventarioOrdenado().map { pieza -> DemoJSON in
            var fila = pieza
            let id = pieza["id"] as? Int
            let suyo = { (estatus: String) in
                estado.prestamos.first { ($0["inventoryItemId"] as? Int) == id && ($0["status"] as? String) == estatus }
            }
            if let prestamo = suyo("IN_USE") ?? suyo("APPROVED") {
                let enUso = (prestamo["status"] as? String) == "IN_USE"
                fila["poseedor"] = dj([
                    "persona": porRolNulo(prestamo["usuario"]), "tipo": enUso ? "PRESTAMO" : "APARTADA",
                    "prestamoId": porRolNulo(prestamo["id"]),
                    "vuelve": String((prestamo["expectedReturnDate"] as? String ?? "").prefix(10)),
                    "tarde": enUso ? porRolTarde(prestamo) : 0, "para": porRolPara(prestamo),
                ])
            } else if let kit = estado.kits.first(where: { ($0["inventoryItemId"] as? Int) == id }) {
                fila["poseedor"] = dj(["persona": porRolNulo(kit["user"]), "tipo": "KIT", "tarde": 0])
            }
            return fila
        }
    }

    /// `GET tool-requests/resumen`.
    private func porRolResumenHerramientas() -> DemoJSON {
        let prestamos = PorRolDemoEstado.shared.prestamos
        let porAprobar = prestamos.filter { ($0["status"] as? String) == "PENDING" }.map { prestamo -> DemoJSON in
            dj(["id": porRolNulo(prestamo["id"]), "para": porRolPara(prestamo), "estorbo": NSNull()])
        }
        let tarde = prestamos.filter { ($0["status"] as? String) == "IN_USE" && porRolTarde($0) > 0 }.map { prestamo -> DemoJSON in
            dj([
                "id": porRolNulo(prestamo["id"]), "para": porRolPara(prestamo),
                "avisadoEl": porRolNulo(prestamo["avisadoEl"]),
            ])
        }
        return dj(["porAprobar": porAprobar, "tarde": tarde, "puede": dj(["administrar": true])])
    }

    /// Como `searchInventoryOptions`: solo lo libre, y sin nada escrito no contesta nada.
    private func porRolBuscar(_ consulta: String) -> [DemoJSON] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return [] }
        return porRolInventarioOrdenado().filter { pieza in
            guard (pieza["status"] as? String) == "AVAILABLE" else { return false }
            let textos = ["toolName", "model", "serialNumber", "codigoInterno", "barcode"]
                .compactMap { pieza[$0] as? String }
            return textos.contains { $0.lowercased().contains(q) }
        }.map { pieza -> DemoJSON in
            var fila = pieza
            fila["yaPedida"] = PorRolDemoEstado.shared.prestamos.contains { prestamo in
                (prestamo["inventoryItemId"] as? Int) == (pieza["id"] as? Int)
                    && ["PENDING", "APPROVED", "IN_USE"].contains(prestamo["status"] as? String ?? "")
            }
            return fila
        }
    }

    private func porRolMisActividades() -> [DemoJSON] {
        DemoData.myOpenIds.compactMap { id -> DemoJSON? in
            guard let actividad = activity(id) else { return nil }
            return dj(["id": actividad.id, "anNumber": actividad.folio, "titulo": actividad.titulo, "estatus": actividad.estatus])
        }
    }

    /// `POST tool-requests/asignar`: quedan aprobadas, apartadas y con un solo código.
    private func porRolAsignar(_ json: DemoJSON) -> DemoRespuesta {
        let estado = PorRolDemoEstado.shared
        let piezas = json["inventoryItemIds"] as? [Int] ?? []
        guard let persona = json["usuarioId"] as? Int, !piezas.isEmpty else { return porRolError(400, "Elige a la persona y la herramienta") }
        let nuevos = piezas.map { pieza -> DemoJSON in
            var x = porRolPrestamo(
                id: porRolSiguienteId(), pieza: pieza, de: persona, estado: "APPROVED",
                devolver: 1, pedidoHaceDias: 0, motivo: json["reason"] as? String ?? "Asignada", codigo: "AS7K2M"
            )
            x["startDate"] = json["startDate"] ?? NSNull()
            x["expectedReturnDate"] = json["expectedReturnDate"] ?? NSNull()
            x["asignadoPor"] = porRolPersona(DemoMode.meId)
            return x
        }
        estado.prestamos.insert(contentsOf: nuevos, at: 0)
        return (201, nuevos)
    }

    /// `POST tool-requests`, con las revisiones de `create`: dirección no pide y la pieza
    /// tiene que estar libre y sin otra solicitud activa.
    private func porRolPedir(_ json: DemoJSON) -> DemoRespuesta {
        guard DemoMode.rol != nil else {
            return porRolError(403, "Dirección no pide herramientas prestadas: las administra.")
        }
        guard let piezaId = json["inventoryItemId"] as? Int else {
            return porRolError(400, "Debes seleccionar una herramienta del inventario")
        }
        let estado = PorRolDemoEstado.shared
        guard let pieza = estado.inventario.first(where: { ($0["id"] as? Int) == piezaId }),
              (pieza["status"] as? String) == "AVAILABLE" else {
            return porRolError(400, "La herramienta seleccionada no está disponible en inventario")
        }
        let activa = estado.prestamos.contains { prestamo in
            (prestamo["inventoryItemId"] as? Int) == piezaId
                && ["PENDING", "APPROVED", "IN_USE"].contains(prestamo["status"] as? String ?? "")
        }
        guard !activa else {
            return porRolError(400, "La herramienta ya tiene una solicitud activa y no puede duplicarse")
        }
        var nuevo = porRolPrestamo(
            id: porRolSiguienteId(), pieza: piezaId, de: DemoMode.meId, estado: "PENDING",
            devolver: 7, pedidoHaceDias: 0, motivo: json["reason"] as? String ?? ""
        )
        nuevo["expectedReturnDate"] = json["expectedReturnDate"] as? String ?? porRolDia(7)
        nuevo["activityId"] = porRolNulo(json["activityId"])
        estado.prestamos.insert(nuevo, at: 0)
        estado.misNuevos.insert(nuevo, at: 0)
        return (201, nuevo)
    }

    /// `POST tool-requests/inventory`. Las fotos son obligatorias en el servidor; aquí basta
    /// con los datos, porque el demo las pone solas.
    private func porRolAltaHerramienta(_ campos: [String: String]) -> DemoRespuesta {
        let nombre = (campos["toolName"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !nombre.isEmpty else { return porRolError(400, "Escribe el nombre de la herramienta") }
        let id = porRolSiguienteId()
        let prefijo = String(nombre.prefix(3)).uppercased()
        let pieza = porRolPieza(
            id, nombre, campos["model"] ?? "", campos["serialNumber"] ?? "",
            String(format: "%@-%05d", prefijo, id), "AVAILABLE"
        )
        PorRolDemoEstado.shared.inventario.append(pieza)
        return (201, pieza)
    }

    private func porRolReportar(asignacionId: Int, json: DemoJSON) -> DemoRespuesta {
        let parte = dj([
            "id": porRolSiguienteId(),
            "description": json["description"] as? String ?? "",
            "resolution": "PENDING",
            "reportedAt": DemoClock.iso(DemoClock.now),
            "resolvedAt": NSNull(),
        ])
        let estado = PorRolDemoEstado.shared
        estado.partes[asignacionId, default: []].insert(parte, at: 0)
        return (201, parte)
    }

    private func porRolDecidirRenovacion(id: Int, accion: String) -> DemoRespuesta? {
        guard accion == "approve" || accion == "reject" else { return nil }
        let estado = PorRolDemoEstado.shared
        guard let indice = estado.renovaciones.firstIndex(where: { ($0["id"] as? Int) == id }) else {
            return porRolError(404, "Renovación no encontrada")
        }
        estado.renovaciones[indice]["status"] = accion == "approve" ? "APPROVED" : "REJECTED"
        return (200, estado.renovaciones[indice])
    }

    /// Aprobar, rechazar, entregar y recibir. `nil` si el préstamo no es de esta lista: los del
    /// escáner los atiende `routeHerramientas`.
    private func porRolAccionDePrestamo(id: Int, accion: String, json: DemoJSON) -> DemoRespuesta? {
        let estado = PorRolDemoEstado.shared
        guard ["approve", "reject", "cancelar", "deliver", "return", "mover-devolucion", "recordar", "comprobar"].contains(accion),
              let indice = estado.prestamos.firstIndex(where: { ($0["id"] as? Int) == id }) else { return nil }
        let pieza = estado.prestamos[indice]["inventoryItemId"]
        switch accion {
        case "mover-devolucion":
            let dia = json["dia"] as? String ?? ""
            guard let nueva = HerramientasReglas.fecha(dia), !(nueva < HerramientasReglas.Dia.hoy(epoch)) else {
                return porRolError(400, "Elige hoy o un día que venga")
            }
            estado.prestamos[indice]["expectedReturnDate"] = HerramientasReglas.fechaParaApi(nueva)
            return (200, dj(["id": id, "vuelve": nueva.iso]))
        case "recordar":
            estado.prestamos[indice]["avisadoEl"] = DemoClock.iso(DemoClock.now)
            return (200, dj(["ok": true]))
        case "comprobar":
            let previas = estado.prestamos[indice]["comprobacionFotos"] as? [String] ?? []
            estado.prestamos[indice]["comprobacionFotos"] = previas + ["demo/uso.jpg"]
            estado.prestamos[indice]["comprobacionNota"] = json["nota"] ?? NSNull()
        case "approve":
            estado.prestamos[indice]["status"] = "APPROVED"
            estado.prestamos[indice]["pickupCode"] = "PK\(id % 1000)"
            estado.prestamos[indice]["pickupExpiresAt"] = iso(48 * 60)
        case "reject":
            estado.prestamos[indice]["status"] = "REJECTED"
            estado.prestamos[indice]["adminNotes"] = json["adminNotes"] as? String ?? ""
        case "cancelar":
            estado.prestamos[indice]["status"] = "REJECTED"
            estado.prestamos[indice]["adminNotes"] = "La canceló quien la pidió."
        case "deliver":
            guard (estado.prestamos[indice]["status"] as? String) == "APPROVED" else {
                return porRolError(400, "Ese préstamo no está aprobado")
            }
            let esperado = (estado.prestamos[indice]["pickupCode"] as? String ?? "").uppercased()
            guard esperado.isEmpty || (json["pickupCode"] as? String ?? "").uppercased() == esperado else {
                return porRolError(400, "El código de recolección no coincide")
            }
            estado.prestamos[indice]["status"] = "IN_USE"
            porRolAjustarPieza(pieza, estado: "ASSIGNED")
        default:
            // Con `condicion` (evidencia, 21-11-2026) manda ella; sin ella, la regla de antes:
            // con descripción quedó dañada.
            let texto = (json["damageDescription"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let condicion = CondicionDeDevolucion.deApi(json["condicion"] as? String)
            let conDanio = condicion.map { $0.pideExplicacion } ?? !texto.isEmpty
            estado.prestamos[indice]["status"] = conDanio ? "DAMAGED" : "RETURNED"
            estado.prestamos[indice]["damageDescription"] = conDanio && !texto.isEmpty ? texto as Any : NSNull() as Any
            estado.prestamos[indice]["returnCondition"] = condicion.map { $0.rawValue as Any } ?? NSNull() as Any
            estado.prestamos[indice]["returnNotes"] = !conDanio && !texto.isEmpty ? texto as Any : NSNull() as Any
            let piezaQueda = condicion == .extraviada ? "RETIRED" : (conDanio ? "IN_REPAIR" : "AVAILABLE")
            porRolAjustarPieza(pieza, estado: piezaQueda)
        }
        return (200, estado.prestamos[indice])
    }

    // MARK: Herramientas · lo que suma a «Mi kit» y «Mis préstamos»

    /// Lo que se pidió en esta sesión. `fxMisPrestamos` lo pone primero.
    func porRolMisPrestamosNuevos() -> [DemoJSON] {
        porRolAsegurar()
        return PorRolDemoEstado.shared.misNuevos
    }

    /// El kit con los daños reportados en esta sesión.
    func porRolConPartesNuevos(_ kit: [DemoJSON]) -> [DemoJSON] {
        porRolAsegurar()
        let partes = PorRolDemoEstado.shared.partes
        return kit.map { asignacion -> DemoJSON in
            guard let id = asignacion["id"] as? Int, let nuevos = partes[id] else { return asignacion }
            var conPartes = asignacion
            conPartes["events"] = nuevos + (asignacion["events"] as? [DemoJSON] ?? [])
            return conPartes
        }
    }

    // MARK: Almacén

    /// `GET stock/movements`: lo último que se movió, con quién lo hizo.
    func fxMovimientosAlmacen() -> [DemoJSON] {
        func movimiento(
            _ id: Int, _ tipo: String, _ cantidad: String, producto indice: Int, de origen: Int?, a destino: Int?,
            quien: Int, hace minutos: Int, nota: String? = nil, recibe: Int? = nil, series: [String] = []
        ) -> DemoJSON {
            let semilla = DemoData.stock[indice]
            func almacen(_ almacenId: Int?) -> Any {
                guard let almacenId, let dato = DemoData.warehouses.first(where: { $0.id == almacenId }) else { return NSNull() }
                return dj(["id": dato.id, "code": dato.code, "name": dato.name])
            }
            let persona = DemoData.person(quien)
            let recibio: Any = recibe.map { clave -> Any in
                let quienRecibe = DemoData.person(clave)
                return dj(["id": quienRecibe.id, "nombre": quienRecibe.nombre])
            } ?? NSNull()
            let actividad: Any = recibe == nil
                ? NSNull()
                : dj(["id": 9101, "anNumber": "AN-0412", "titulo": "Instalación día 1: 10 cámaras"])
            return dj([
                "recibidoPor": recibio,
                "activity": actividad,
                "series": series,
                "fotos": [DemoJSON](),
                "id": id,
                "movementNumber": "MOV-2026-\(id)",
                "type": tipo,
                "quantity": cantidad,
                "notes": porRolNulo(nota),
                "createdAt": iso(-minutos),
                "product": dj(["id": 300 + semilla.id, "name": semilla.name, "sku": semilla.sku]),
                "fromWarehouse": almacen(origen),
                "toWarehouse": almacen(destino),
                "createdBy": dj(["id": persona.id, "nombre": persona.nombre]),
            ])
        }
        return [
            // Horas de oficina de hoy (09:41), ayer y los días de antes: nadie mueve almacén de madrugada.
            movimiento(4412, "DISPATCH", "2", producto: 0, de: 1, a: nil, quien: 109, hace: 95, nota: "Para el site de Corporativo Atlixco.", recibe: 107,
                       series: ["DS-2CD-0412", "DS-2CD-0413"]),
            movimiento(4411, "RECEIPT", "50", producto: 1, de: nil, a: 1, quien: 109, hace: 150),
            movimiento(4410, "TRANSFER", "6", producto: 7, de: 1, a: 2, quien: 107, hace: 21 * 60, nota: "Se van a la obra de Atlixco."),
            movimiento(4409, "DISPATCH", "12", producto: 3, de: 1, a: nil, quien: 109, hace: 25 * 60),
            movimiento(4408, "ADJUSTMENT", "3", producto: 5, de: nil, a: 1, quien: 109, hace: 3 * 24 * 60, nota: "Conteo físico de fin de mes."),
            movimiento(4407, "RECEIPT", "20", producto: 9, de: nil, a: 2, quien: 109, hace: 4 * 24 * 60),
            movimiento(4406, "DISPATCH", "4", producto: 4, de: 2, a: nil, quien: 107, hace: 5 * 24 * 60),
        ]
    }

    // MARK: Pagos a empleados

    /// `employee-payments`: la lista, `POST` (nace en borrador, como pide la app), `:id/pagado` y el
    /// control semanal (`control-semanal/pago`, `…/como-se-calculo`, `…/registrar-pago`). `query` trae la
    /// `semana` que se pide; sin ella se contesta la semana pasada, que es con la que abre la pantalla.
    func routePagosPorRol(method: String, parts: [String], query: [String: String] = [:], body: Data?) -> DemoRespuesta {
        porRolAsegurar()
        let estado = PorRolDemoEstado.shared
        if parts.count >= 2, parts[1] == "control-semanal", let r = routeControlSemana(method: method, parts: parts, query: query, body: body) {
            return r
        }
        if parts.count >= 3, parts[1] == "control-semanal" {
            return porRolPagoSemanal(method: method, subruta: parts[2], query: query, body: body)
        }
        if parts.count >= 2, parts[1] == "preview-period" { return (200, porRolPrenomina(query)) }
        if method == "POST", parts.count >= 3, parts[1] == "prenomina" { return (201, porRolCrearBorradores(body)) }
        if method == "GET", parts.count == 1 { return (200, estado.pagos) }
        if method == "POST", parts.count == 1 { return porRolRegistrarPago(porRolCampos(body)) }
        if method == "PATCH", parts.count >= 3, parts[2] == "pagado", let id = Int(parts[1]) {
            guard let indice = estado.pagos.firstIndex(where: { ($0["id"] as? Int) == id }) else {
                return porRolError(404, "Pago no encontrado")
            }
            guard (estado.pagos[indice]["status"] as? String) != "Anulado" else {
                return porRolError(400, "No se puede pagar un registro anulado")
            }
            estado.pagos[indice]["status"] = "Pagado"
            estado.pagos[indice]["paidAt"] = DemoClock.iso(DemoClock.now)
            // El siguiente folio de la serie: el mayor que ya hay, más uno.
            let folios = estado.pagos.compactMap { ($0["contabilidadRef"] as? String).flatMap { Int($0.suffix(4)) } }
            estado.pagos[indice]["contabilidadRef"] = String(format: "PAG-2026-%04d", (folios.max() ?? 193) + 1)
            estado.pagos[indice]["journalEntryId"] = 4000 + id % 1000
            return (200, estado.pagos[indice])
        }
        if parts.count == 2, method == "PATCH" || method == "DELETE", let id = Int(parts[1]) {
            guard let indice = estado.pagos.firstIndex(where: { ($0["id"] as? Int) == id }) else {
                return porRolError(404, "Pago no encontrado")
            }
            if method == "DELETE" {
                let anulado = estado.pagos.remove(at: indice)
                return (200, anulado)
            }
            for (campo, valor) in porRolCampos(body) where ["concepto", "note", "amount", "periodFrom", "periodTo"].contains(campo) {
                estado.pagos[indice][campo] = campo.hasPrefix("period") ? "\(valor)T00:00:00.000Z" : valor
            }
            return (200, estado.pagos[indice])
        }
        return (200, method == "GET" ? [DemoJSON]() as Any : DemoJSON() as Any)
    }

    /// Lo sugerido sale de la misma semana de muestra que el control semanal.
    private func porRolPrenomina(_ query: [String: String]) -> DemoJSON {
        let filas = porRolFilasSemana(lunes: porRolLunesTexto(porRolSemanaBase())).enumerated().map { entrada -> DemoJSON in
            let fila = entrada.element
            return dj([
                "userId": fila.userId,
                "nombre": DemoData.person(fila.userId).nombre,
                "totalMinutes": 2400,
                "daysWithAttendance": 5,
                "approvedOvertimeMinutes": fila.ajuste > 0 ? 120 : 0,
                "openDays": entrada.offset == 1 ? [query["from"] ?? ""] : [String](),
                "sueldoSemanal": Double(fila.sugerido) / 100,
                "suggestedAmount": Double(fila.final) / 100,
            ])
        }
        return dj(["from": query["from"] ?? "", "to": query["to"] ?? "", "count": filas.count, "rows": filas])
    }

    private func porRolCrearBorradores(_ body: Data?) -> DemoJSON {
        let json = body.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? DemoJSON } ?? [:]
        let personas = (json["userIds"] as? [Int]) ?? []
        return dj(["created": personas.count, "skipped": [DemoJSON]()])
    }

    private func porRolRegistrarPago(_ campos: [String: String]) -> DemoRespuesta {
        guard let userId = Int(campos["userId"] ?? ""), userId > 0 else { return porRolError(400, "Empleado no válido") }
        guard let desde = campos["periodFrom"], let hasta = campos["periodTo"], !desde.isEmpty, desde <= hasta else {
            return porRolError(400, "Rango de fechas no válido")
        }
        guard let monto = campos["amount"], (Double(monto) ?? 0) > 0 else { return porRolError(400, "Monto no válido") }
        let id = porRolSiguienteId()
        let concepto = (campos["concepto"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let pago = dj([
            "id": id,
            "userId": userId,
            "periodFrom": "\(desde)T00:00:00.000Z",
            "periodTo": "\(hasta)T00:00:00.000Z",
            "totalMinutes": 0,
            "amount": monto,
            "concepto": concepto.isEmpty ? "Pago a empleado" : concepto,
            "note": porRolNulo(campos["note"]),
            "status": campos["status"] ?? "Borrador",
            "paidAt": NSNull(),
            "contabilidadRef": NSNull(),
            "journalEntryId": NSNull(),
            "evidenceUrls": [String](),
            "createdAt": DemoClock.iso(DemoClock.now),
            "user": porRolPersona(userId),
            "createdBy": porRolPersona(DemoMode.meId),
        ])
        PorRolDemoEstado.shared.pagos.insert(pago, at: 0)
        return (201, pago)
    }

    // MARK: Pagos a empleados · control semanal

    /// Una persona con nómina en la semana. Todo en centavos enteros: filas y totales cuadran al centavo.
    private struct PagoSemanaDemo {
        let userId: Int
        /// Lo que sugiere el sistema por sus horas.
        let sugerido: Int
        /// Ajuste manual (horas extra aprobadas, por ejemplo).
        let ajuste: Int
        /// 0 = nada pagado, 1 = una parte, 2 = todo.
        let avance: Int
        /// Horas extra todavía sin aprobar (no se pagan hasta que su jefe decida).
        let extraPendienteMin: Int
        let motivoAjuste: String

        var final: Int { sugerido + ajuste }
    }

    /// Lo que se registró en esta sesión: «lunes#userId» → centavos pagados de más.
    private final class PagoSemanaEstado {
        static let shared = PagoSemanaEstado()
        var epoch: Date?
        var pagadoEnSesion: [String: Int] = [:]
    }

    private func porRolLunesTexto(_ dia: PagosRules.Dia) -> String {
        String(format: "%04d-%02d-%02d", dia.anio, dia.mes, dia.dia)
    }

    /// El lunes de la semana pasada, que es la semana con la que abre la pantalla.
    private func porRolSemanaBase() -> PagosRules.Dia {
        let hoy = PagosRules.dia(porRolDia(0)) ?? PagosRules.Dia(anio: 2026, mes: 12, dia: 2)
        return PagosRules.sumar(PagosRules.lunes(de: hoy), dias: -7)
    }

    /// Las seis personas de la semana. En la semana base (la pasada) hay de todo: pagados, una parte y por
    /// pagar. Las más viejas ya están pagadas y la que corre no se ha pagado: lo que se ve cambia con la
    /// semana, y ninguna cifra se repite entre personas.
    private func porRolFilasSemana(lunes: String) -> [PagoSemanaDemo] {
        let base = porRolSemanaBase()
        let semanas = PagosRules.dia(lunes).map { PagosRules.diasEntre(base, $0) / 7 } ?? 0
        let plantilla: [(id: Int, sugerido: Int, ajuste: Int, avance: Int, extra: Int, motivo: String)] = [
            (102, 385_000, 30_000, 2, 0, "Horas extra aprobadas: cierre del tablero del hotel"),
            (104, 321_000, 0, 1, 0, ""),
            (106, 345_000, 0, 0, 90, ""),
            (109, 307_550, 18_000, 0, 0, "Horas extra aprobadas: visita de obra en Atlixco"),
            (108, 298_000, 0, 2, 0, ""),
            (101, 312_000, 24_000, 0, 0, "Horas extra aprobadas: junta de seguimiento"),
        ]
        return plantilla.map { fila -> PagoSemanaDemo in
            // Otra semana, otras horas: un vaivén de hasta 100 pesos, distinto por persona.
            let vaiven = semanas == 0 ? 0 : (((semanas * 7 + fila.id) % 9 + 9) % 9 - 4) * 2_500
            let avance = semanas < 0 ? 2 : (semanas > 0 ? 0 : fila.avance)
            return PagoSemanaDemo(
                userId: fila.id,
                sugerido: fila.sugerido + vaiven,
                ajuste: fila.ajuste + controlSemanaAjuste(lunes: lunes, userId: fila.id),
                avance: avance,
                extraPendienteMin: semanas > 0 ? 0 : fila.extra,
                motivoAjuste: fila.motivo
            )
        }
    }

    /// Cuánto lleva pagado una persona esa semana: lo de la plantilla y lo que se registró en la sesión.
    private func porRolPagadoSemana(_ fila: PagoSemanaDemo, lunes: String) -> Int {
        let previo: Int
        switch fila.avance {
        case 2: previo = fila.final
        case 1: previo = (fila.final * 45) / 100 / 100 * 100
        default: previo = 0
        }
        let sesion = PagoSemanaEstado.shared.pagadoEnSesion["\(lunes)#\(fila.userId)"] ?? 0
        return min(fila.final, previo + sesion)
    }

    private func porRolPesos(_ centavos: Int) -> Double { Double(centavos) / 100 }

    private func porRolSaldoJSON(sugerido: Int, ajuste: Int, final: Int, pagado: Int) -> DemoJSON {
        dj([
            "sugerido": porRolPesos(sugerido),
            "ajustes": porRolPesos(ajuste),
            "final": porRolPesos(final),
            "pagado": porRolPesos(pagado),
            "saldo": porRolPesos(final - pagado),
        ])
    }

    private func porRolPagoSemanal(method: String, subruta: String, query: [String: String], body: Data?) -> DemoRespuesta {
        // Lo registrado en la sesión se borra al entrar de nuevo al demo.
        let sesionDelDemo = PagoSemanaEstado.shared
        if sesionDelDemo.epoch != epoch {
            sesionDelDemo.epoch = epoch
            sesionDelDemo.pagadoEnSesion = [:]
        }
        let semanaPedida = (query["semana"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let lunes = PagosRules.dia(semanaPedida).map { porRolLunesTexto(PagosRules.lunes(de: $0)) }
            ?? porRolLunesTexto(porRolSemanaBase())
        let filas = porRolFilasSemana(lunes: lunes)

        // GET control-semanal/pago?semana=… — quién falta por pagar y cuánto.
        if method == "GET", subruta == "pago" {
            var totalSugerido = 0, totalAjuste = 0, totalFinal = 0, totalPagado = 0
            var jsonFilas: [DemoJSON] = []
            for fila in filas {
                let pagado = porRolPagadoSemana(fila, lunes: lunes)
                totalSugerido += fila.sugerido
                totalAjuste += fila.ajuste
                totalFinal += fila.final
                totalPagado += pagado
                let estado = pagado >= fila.final ? "pagado" : (pagado > 0 ? "parcial" : "por_pagar")
                jsonFilas.append(dj([
                    "userId": fila.userId,
                    "nombre": DemoData.person(fila.userId).nombre,
                    "saldo": porRolSaldoJSON(sugerido: fila.sugerido, ajuste: fila.ajuste, final: fila.final, pagado: pagado),
                    "estado": estado,
                ]))
            }
            return (200, dj([
                "montosOcultos": false,
                "puedeRegistrar": true,
                "filas": jsonFilas,
                "totales": porRolSaldoJSON(sugerido: totalSugerido, ajuste: totalAjuste, final: totalFinal, pagado: totalPagado),
            ]))
        }

        // GET control-semanal/como-se-calculo?semana=…&userId=… — el desglose de una persona.
        if method == "GET", subruta == "como-se-calculo" {
            guard let userId = Int(query["userId"] ?? ""), let fila = filas.first(where: { $0.userId == userId }) else {
                return porRolError(404, "Esa persona no tiene nómina en la semana")
            }
            let pagado = porRolPagadoSemana(fila, lunes: lunes)
            let sesion = PagoSemanaEstado.shared.pagadoEnSesion["\(lunes)#\(userId)"] ?? 0
            let previo = min(fila.final, pagado) - min(pagado, sesion)
            let viernes = PagosRules.dia(lunes).map { porRolLunesTexto(PagosRules.sumar($0, dias: 4)) } ?? lunes
            var movimientos: [DemoJSON] = []
            if fila.ajuste != 0 {
                movimientos.append(dj([
                    "id": "ajuste-\(userId)",
                    "tipo": "ajuste",
                    "monto": porRolPesos(fila.ajuste),
                    "motivo": fila.motivoAjuste.isEmpty ? "Ajuste de la semana" : fila.motivoAjuste,
                    // Quien captura el ajuste no es quien cobra.
                    "autorNombre": DemoData.person(107).nombre,
                ]))
            }
            if previo > 0 {
                movimientos.append(dj([
                    "id": "pago-\(userId)-1",
                    "tipo": "pago",
                    "monto": porRolPesos(previo),
                    "forma": "transferencia",
                    "fecha": viernes,
                    "autorNombre": DemoData.me.nombre,
                ]))
            }
            if sesion > 0 {
                movimientos.append(dj([
                    "id": "pago-\(userId)-2",
                    "tipo": "pago",
                    "monto": porRolPesos(min(sesion, fila.final)),
                    "forma": "transferencia",
                    "fecha": String(porRolDia(0).prefix(10)),
                    "autorNombre": DemoData.me.nombre,
                ]))
            }
            // Las horas de la semana no son las mismas para todos (ninguna fila repite a otra).
            let minutos = 2_400 - (userId % 5) * 45
            return (200, dj([
                "puedeRegistrar": true,
                "saldo": porRolSaldoJSON(sugerido: fila.sugerido, ajuste: fila.ajuste, final: fila.final, pagado: pagado),
                "extraPendienteMin": fila.extraPendienteMin,
                "comoSeCalculo": [
                    dj([
                        "titulo": "Sueldo de la semana",
                        "monto": porRolPesos(fila.sugerido),
                        "detalle": "5 días trabajados · \(NxFormat.duracion(minutos: minutos))",
                    ]),
                ],
                "movimientos": movimientos,
            ]))
        }

        // POST control-semanal/registrar-pago — suma a lo pagado de esa persona (multipart).
        if method == "POST", subruta == "registrar-pago" {
            let campos = porRolCampos(body)
            let lunesPago = PagosRules.dia(campos["semana"]).map { porRolLunesTexto(PagosRules.lunes(de: $0)) } ?? lunes
            guard let userId = Int(campos["userId"] ?? ""),
                  let fila = porRolFilasSemana(lunes: lunesPago).first(where: { $0.userId == userId }) else {
                return porRolError(400, "Persona no válida")
            }
            guard let monto = Dinero.parsearCentavos(campos["monto"] ?? ""), monto > 0 else {
                return porRolError(400, "Monto no válido")
            }
            let pagado = porRolPagadoSemana(fila, lunes: lunesPago)
            let falta = fila.final - pagado
            guard falta > 0 else { return porRolError(400, "Esa semana ya está pagada") }
            guard monto <= falta else { return porRolError(400, "Solo faltan \(Dinero.pesos(falta)) por pagar") }
            let llave = "\(lunesPago)#\(userId)"
            PagoSemanaEstado.shared.pagadoEnSesion[llave, default: 0] += monto
            // Con el último pago de la semana el servidor emite solo el recibo y lo manda a firmar (`reciboId`).
            if pagado + monto >= fila.final,
               let reciboId = recibosDemoEmitirAlCompletar(
                   semana: lunesPago, userId: userId,
                   sueldoCentavos: fila.sugerido, ajusteCentavos: fila.ajuste, motivo: fila.motivoAjuste
               ) {
                return (200, dj(["ok": true, "reciboId": reciboId]))
            }
            return (200, dj(["ok": true]))
        }

        return (200, DemoJSON())
    }

    // MARK: Vehículos

    private func porRolSolicitud(
        _ id: Int, _ nombre: String, _ placas: String, _ vehiculoId: Int, de persona: Int,
        estatus: String, motivo: String, inicio: Int, fin: Int, actividad: String
    ) -> DemoJSON {
        let quien = DemoData.person(persona)
        return dj([
            "id": id,
            "nombreVehiculo": nombre,
            "placasVehiculo": placas,
            "motivoUso": motivo,
            "estatusAprobacion": estatus,
            "entregaEstatus": "",
            "fechaInicioSolicitada": iso(inicio),
            "fechaFinSolicitada": iso(fin),
            "solicitante": dj(["id": quien.id, "nombre": quien.nombre]),
            "vehiculo": dj(["id": vehiculoId, "nombre": nombre, "placas": placas]),
            "actividad": dj(["id": id + 1000, "anNumber": "AN-0\(id % 1000)", "titulo": actividad]),
        ])
    }

    /// Las solicitudes caen en horas de oficina de los próximos días hábiles (lunes 7 y martes 8 dic, con
    /// hoy viernes 09:41): nada de «5 dic, 01:23». Las horas son minutos después de la entrada al demo.
    private func porRolSembrarSolicitudes() -> [DemoJSON] {
        [
            porRolSolicitud(
                9501, "Nissan NP300", "DEM-456-B", 12, de: 102, estatus: "Pendiente",
                motivo: "Levantamiento y traslado de material a la obra.", inicio: 4260, fin: 4560,
                actividad: "Modernización eléctrica · Torre A"
            ),
            porRolSolicitud(
                9502, "Chevrolet Aveo", "DEM-789-C", 13, de: 105, estatus: "Pendiente",
                motivo: "Visita al cliente para revisar la propuesta.", inicio: 5700, fin: 5940,
                actividad: "Ampliación de aulas · Fase 2"
            ),
            porRolSolicitud(
                9503, "Ford Ranger", "DEM-123-A", 11, de: 101, estatus: "Aprobado",
                motivo: "Instalación de cámaras.", inicio: -180, fin: 300,
                actividad: "Instalación de cámaras"
            ),
        ]
    }

    /// Las unidades dadas de alta en esta sesión. `fxVehicles` las suma a las libres.
    func porRolUnidadesNuevas() -> [DemoJSON] {
        porRolAsegurar()
        return PorRolDemoEstado.shared.unidades
    }

    /// `GET vehicles`, `PATCH vehicles/:id/approve` y `POST vehicles/inventory`. `nil` = lo demás
    /// de `routeVehicles`.
    func routeVehiculosPorRol(method: String, parts: [String], json: DemoJSON) -> DemoRespuesta? {
        porRolAsegurar()
        let estado = PorRolDemoEstado.shared
        if method == "GET", parts.count == 1 { return (200, estado.solicitudes) }
        if method == "POST", parts.count == 2, parts[1] == "inventory" {
            let nombre = (json["nombre"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !nombre.isEmpty else { return porRolError(400, "Nombre requerido") }
            let unidad = dj([
                "id": porRolSiguienteId(),
                "nombre": nombre,
                "placas": porRolNulo(json["placas"]),
                "estatus": "Disponible",
                "activo": true,
                "disponible": true,
                "tieneRastreador": false,
            ])
            estado.unidades.append(unidad)
            return (201, unidad)
        }
        if method == "PATCH", parts.count >= 3, parts[2] == "approve", let id = Int(parts[1]) {
            guard let indice = estado.solicitudes.firstIndex(where: { ($0["id"] as? Int) == id }) else {
                return porRolError(404, "Solicitud no encontrada")
            }
            guard (estado.solicitudes[indice]["estatusAprobacion"] as? String) == "Pendiente" else {
                return porRolError(400, "Esta solicitud ya fue cerrada")
            }
            let aprobar = (json["action"] as? String ?? "approve") != "reject"
            estado.solicitudes[indice]["estatusAprobacion"] = aprobar ? "Aprobado" : "Rechazado"
            return (200, estado.solicitudes[indice])
        }
        return nil
    }
}
