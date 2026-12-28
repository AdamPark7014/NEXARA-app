import Foundation

/// «Servidor» de la demostración. `ApiClient` le pasa cada petición mientras
/// `DemoMode.isActive`, antes de tocar la red, la caché sin conexión o la cola de
/// mutaciones. Contesta JSON válido para los GET de las pantallas principales y simula en
/// memoria lo que se ve al usar la app (checar, escribir en el chat, iniciar una actividad,
/// autorizar un viático, marcar una notificación como leída…).
///
/// Reglas:
///  - NUNCA devuelve 401 ni `{"queued":true}`.
///  - Un POST/PUT/PATCH/DELETE sin ruta conocida contesta 200 con `{}`.
///  - Un GET sin ruta conocida contesta `{}` (las pantallas lo leen como «sin datos»).
///  - Las horas son relativas al momento de entrar al demo (`DemoStore.epoch`).
enum DemoBackend {
    static func handle(
        method: String,
        path: String,
        query: [String: String],
        body: Data?
    ) async -> (status: Int, data: Data)? {
        // Capturas de estados (`NEXARA_DEMO_LENTO` / `NEXARA_DEMO_VACIO`): solo lecturas de unas pocas listas.
        if method.uppercased() == "GET" {
            let ruta = path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if DemoMode.lento, listasDeEstados.contains(ruta) {
                try? await Task.sleep(nanoseconds: 40_000_000_000)
            }
            if DemoMode.vacio, let cuerpo = cuerpoVacio(ruta) {
                return (200, Data(cuerpo.utf8))
            }
        }
        let reply = DemoStore.shared.route(method: method, path: path, query: query, body: body)
        return (reply.status, reply.data)
    }

    /// Las lecturas que se atrasan o se vacían en los modos de captura de estados.
    private static let listasDeEstados: Set<String> = [
        "me/activities", "notifications", "workflow/my-pending", "ventas/clientes",
    ]

    /// Lo que contesta cada una cuando no hay nada.
    private static func cuerpoVacio(_ ruta: String) -> String? {
        switch ruta {
        case "me/activities":
            return #"{"canReorder":true,"canSelfAssign":false,"open":[],"seguimiento":[],"doneToday":[]}"#
        case "notifications", "workflow/my-pending", "ventas/clientes":
            return "[]"
        case "notifications/count":
            return #"{"unreadCount":0}"#
        case "me/decisiones":
            // No va en `listasDeEstados`: en `NEXARA_DEMO_LENTO` la bandeja no debe esperar 40 s por un extra.
            return #"{"grupos":[],"total":0}"#
        default:
            return nil
        }
    }
}

/// Respuesta ya serializada.
struct DemoReply {
    let status: Int
    let data: Data
}

extension DemoStore {
    // MARK: Entrada

    func route(method rawMethod: String, path: String, query: [String: String], body: Data?) -> DemoReply {
        lock.lock()
        defer { lock.unlock() }
        let method = rawMethod.uppercased()
        let parts = path
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            .split(separator: "/")
            .map { String($0) }
        let now = DemoClock.now
        let json = parseJSON(body)
        let payload = dispatch(method: method, parts: parts, query: query, json: json, body: body, now: now)
        return payload
    }

    private func parseJSON(_ body: Data?) -> DemoJSON {
        guard let body, !body.isEmpty else { return [:] }
        return (try? JSONSerialization.jsonObject(with: body)) as? DemoJSON ?? [:]
    }

    private func reply(_ payload: Any, status: Int = 200) -> DemoReply {
        if JSONSerialization.isValidJSONObject(payload),
           let data = try? JSONSerialization.data(withJSONObject: payload, options: []) {
            return DemoReply(status: status, data: data)
        }
        return DemoReply(status: status, data: Data("{}".utf8))
    }

    private func failure(_ status: Int, _ message: String) -> DemoReply {
        reply(dj(["statusCode": status, "message": message]), status: status)
    }

    private func empty() -> DemoReply { reply(DemoJSON()) }

    private func intAt(_ parts: [String], _ index: Int) -> Int? {
        parts.indices.contains(index) ? Int(parts[index]) : nil
    }

    // MARK: Ruteo

    private func dispatch(
        method: String,
        parts: [String],
        query: [String: String],
        json: DemoJSON,
        body: Data?,
        now: Date
    ) -> DemoReply {
        let head = parts.first ?? ""
        let isGet = method == "GET"
        // Catálogos de «Asignar actividad» (`DemoFixtures+TiposActividad`): Área → Tipo y equipos.
        if let data = routeTiposYEquipos(method: method, parts: parts, query: query) { return DemoReply(status: 200, data: data) }
        // Inicio de dirección v2 (`DemoFixtures+InicioDirector`): dinero, y con `NEXARA_DEMO_CEO=1` las firmas y el tablero.
        if let director = routeInicioDirector(method: method, parts: parts, json: json) { return reply(director.payload, status: director.status) }
        // «Cuando no esté» y «Tus aprobaciones» del Perfil (`DemoFixtures+Delegaciones`): delegar y lo decidido por semana.
        if let delegaciones = routeDelegaciones(method: method, parts: parts, json: json) { return reply(delegaciones.payload, status: delegaciones.status) }
        // «Lo que me toca decidir» de la bandeja de Aprobaciones (`DemoFixtures+Decisiones`): gastos, vehículos, herramienta
        // y cotizaciones, armado con lo que ya tienen esas pantallas; decidir uno lo contestan ellas.
        if let decisiones = routeDecisiones(method: method, parts: parts) { return reply(decisiones.payload, status: decisiones.status) }
        // Recibos de nómina firmados (`DemoFixtures+Recibos`): los propios, el PDF, la firma y lo de dirección por semana.
        if let recibos = routeRecibosNomina(method: method, parts: parts, query: query, json: json) { return recibos }
        // El Perfil premium (`DemoFixtures+MiPerfil`): Mis números, Avisos, Dispositivos con sesión, foto y contraseña.
        if let miPerfil = routeMiPerfil(method: method, parts: parts, query: query, json: json) { return miPerfil }
        switch head {
        case "me":
            return routeMe(method: method, parts: parts, query: query, json: json, now: now)
        case "activities":
            // activities/:id/adjuntos/* (multipart y binarios: `DemoFixtures+Adjuntos`).
            if parts.count >= 3, parts[2] == "adjuntos", let id = intAt(parts, 1) {
                return routeAdjuntos(method: method, activityId: id, parts: parts, body: body, now: now)
            }
            return routeActivities(method: method, parts: parts, json: json)
        case "documentos":
            let r = routeDocumentos(method: method, parts: parts)
            return reply(r.payload, status: r.status)
        case "desempeno":
            let r = routeDesempeno(parts: parts, query: query)
            return reply(r.payload, status: r.status)
        case "activity-evidence":
            if !isGet, let id = intAt(parts, 1) { reanudarPorEvidencia(id, now: now) }
            return routeEvidence(method: method, parts: parts, json: json, now: now)
        case "attendance":
            return routeAttendance(method: method, parts: parts, query: query, json: json, now: now)
        case "lunch-breaks":
            return routeLunch(method: method, parts: parts, query: query, json: json, now: now)
        case "gps":
            return routeGps(method: method, parts: parts, query: query, json: json, now: now)
        case "chat":
            // Tarjetas de ligas (cotización accionable) y notas de voz: `DemoFixtures+ChatV2`.
            if let v2 = routeChatV2(method: method, parts: parts, json: json, body: body) { return reply(v2) }
            return routeChat(method: method, parts: parts, query: query, json: json, now: now)
        case "notifications":
            return routeNotifications(method: method, parts: parts)
        case "viatics":
            return routeViatics(method: method, parts: parts, json: json, body: body, now: now)
        case "gestion-viaticos":
            // Los tickets aprobados que esperan factura (`DemoFixtures+PorFacturar`).
            return isGet && parts.count == 2 && parts[1] == "por-facturar" ? reply(fxPorFacturar()) : empty()
        case "vehicles":
            return routeVehicles(method: method, parts: parts, json: json, body: body, now: now)
        case "asignaciones":
            return isGet ? reply(fxAsignaciones(parts)) : empty()
        case "ventas":
            return routeClients(method: method, parts: parts, query: query, json: json)
        case "formatos-actividad":
            // Asignar con formato (`DemoFixtures+Formatos`).
            let respuesta = routeFormatos(method: method, parts: parts, json: json, now: now)
            return reply(respuesta.payload, status: respuesta.status)
        case "proceso-tiempos":
            // Medir nunca estorba: en el demo no se guarda.
            return reply(dj(["ok": true]))
        case "activity-feed":
            return reply(fxActivityFeed())
        case "operational-projects":
            if isGet { return reply(fxOperationalProjects()) }
            if parts.count == 2, parts[1] == "alta-rapida" {
                return reply(dj([
                    "id": 7101, "title": json["title"] ?? "Proyecto", "status": "ACTIVE", "client": dj(["id": 1, "name": "Cliente"]),
                ]))
            }
            return reply(dj(["id": 7100, "ok": true]))
        case "llamadas":
            // Llamadas (16-12-2026): el módulo prendido y el equipo por área para «Agregar» y «Pasar». La llamada de muestra
            // la pinta `LlamadasCentro.arrancarDemoSiToca()`; aquí no se marca a nadie.
            if isGet, parts.count == 2, parts[1] == "estado" { return reply(dj(["activo": true, "video": true, "minuta": true])) }
            if isGet, parts.count == 2, parts[1] == "colegas" {
                let gente: [(Int, String, String, String?, String?, Bool)] = [
                    (21, "Alberto Gómez", "Ingeniero de Campo", "SOPORTE", "Soporte", false),
                    (22, "Jorge Andrade", "Encargado de Soporte", "SOPORTE", "Soporte", true),
                    (23, "Diana Guerrero", "Líder de Área Creativa", "COMERCIAL", "Clientes y cotizaciones", false),
                    (24, "Marisol Gil", "Ejecutiva Administrativa", "COMERCIAL", "Clientes y cotizaciones", false),
                    (25, "César Domínguez", "Director General", "DIRECCION", "Dirección", false),
                    (26, "Lorenzo Acosta", "Supervisor General", nil, nil, false),
                ]
                return reply(gente.map { g -> DemoJSON in
                    ["id": g.0, "nombre": g.1, "puesto": g.2, "avatarUrl": NSNull(), "area": g.3 ?? NSNull(), "areaNombre": g.4 ?? NSNull(), "enLlamada": g.5]
                })
            }
            if isGet, parts.count == 2, parts[1] == "activas" { return reply([DemoJSON]()) }
            // El historial y lo que toca a una reunión (`DemoFixtures+Reuniones`).
            if let r = routeLlamadasDeReuniones(method: method, parts: parts, json: json) { return reply(r.payload, status: r.status) }
            // La llamada de muestra ya trae sus notas; aquí no se graba nada.
            if isGet, parts.count == 3, parts[2] == "grabacion" { return reply(dj(["notas": [DemoJSON]()])) }
            return reply(dj(["message": "En la demostración no se marca a nadie."]), status: 409)
        case "reuniones":
            // Reuniones, sus acuerdos y sus lecciones (`DemoFixtures+Reuniones`); la minuta en PDF llega como binario.
            let r = routeReuniones(method: method, parts: parts, query: query, json: json)
            if let binario = r.binario { return DemoReply(status: r.status, data: binario) }
            return reply(r.payload, status: r.status)
        case "grabaciones-reuniones":
            // La grabación y la minuta con IA de una reunión (`DemoFixtures+Reuniones`).
            let g = routeGrabacionesReuniones(method: method, parts: parts, json: json)
            return reply(g.payload, status: g.status)
        case "proyectos":
            if isGet, parts.count == 3, parts[1] == "clientes", parts[2] == "situacion" {
                // Todos los clientes de la demo tienen algo abierto: actuales, como diría la API.
                return reply([4101, 4102, 4103, 4104, 4105].map { id -> DemoJSON in
                    ["salesClientId": id - 4000, "serviceClientId": id, "grupo": "ACTUAL", "motivo": NSNull(), "texto": NSNull()]
                })
            }
            if isGet, parts.count == 3, parts[2] == "planeacion", let id = intAt(parts, 1) {
                return reply([
                    "tienePlan": id == 7001,
                    "partidas": id == 7001 ? fxPartidasDelPlan() : [DemoJSON](),
                    "sugeridas": [["concepto": "Cámaras", "cantidad": 0, "horasPorUnidad": 1.5] as DemoJSON],
                    "personas": 2, "jornada": 8, "jornadaMaxima": 12, "diasPorSemana": 6, "turno": "DIA", "foraneo": false,
                    "horasPersona": 78, "horasReales": 31.5,
                    "reparto": id == 7001 ? fxRepartoDelPlan() as Any : NSNull() as Any,
                    "fechaEsperada": id == 7001
                        ? (["estado": "SE_ALARGA", "fecha": "2026-12-29", "diferenciaDias": 3, "personas": 2, "personasDelPlan": 3] as DemoJSON) as Any
                        : NSNull() as Any,
                ] as DemoJSON)
            }
            if isGet, parts.count == 3, parts[2] == "programacion" {
                let dia = DemoClock.day(now)
                return reply(dj([
                    "proyecto": dj(["inicio": dia, "fin": dia, "siteCount": 1, "hoy": dia]),
                    "etapas": [dj(["hitoId": 1, "nombre": "Pruebas y entrega", "inicio": dia, "fin": dia, "programadas": [DemoJSON]()])],
                ]))
            }
            if method == "POST", parts.count == 3, parts[2] == "programar-actividades", let id = intAt(parts, 1) {
                // La demostración no guarda el cambio: contesta el proyecto y una actividad creada.
                return reply(dj([
                    "creadas": [dj(["id": 5903, "anNumber": "AN-0175", "titulo": "Pruebas y entrega"])],
                    "omitidas": [DemoJSON](),
                    "proyecto": fxProyectoDetalle(id: id),
                ]))
            }
            if isGet, parts.count == 3, parts[2] == "actividades-sin-proyecto" {
                let cuando = DemoClock.iso(now)
                return reply([
                    dj(["id": 5901, "anNumber": "AN-0171", "titulo": "Levantamiento de canalización", "fechaInicio": cuando]),
                    dj(["id": 5902, "anNumber": "AN-0174", "titulo": "Entrega de material en sitio", "fechaInicio": cuando]),
                ])
            }
            if isGet, parts.count == 4, parts[2] == "ocupacion" {
                return reply(["puedesTraerla": true, "proyectos": [DemoJSON]()] as DemoJSON)
            }
            // El alta contesta un proyecto que ya existe en la demostración: así se abre su ficha.
            if method == "POST", parts.count == 1 { return reply(fxProyectoDetalle(id: 7001)) }
            // Editar el plan o el estado contesta el proyecto, como la API; la demostración no guarda el cambio.
            if let id = intAt(parts, 1) { return reply(fxProyectoDetalle(id: id)) }
            return reply(fxProyectos())
        case "stock":
            if let material = routeMaterial(method: method, parts: parts, query: query, json: json, body: body) {
                return reply(material.payload, status: material.status)
            }
            if isGet, parts.count >= 2, parts[1] == "levels" { return reply(fxStockLevels()) }
            if isGet, parts.count == 2, parts[1] == "resumen" { return reply(fxResumenAlmacen()) }
            if parts.count >= 2, parts[1] == "por-recibir" { return reply(routePorRecibir(method: method, parts: parts, json: json)) }
            if parts.count >= 2, parts[1] == "cycle-counts" { return reply(routeConteo(method: method, parts: parts, json: json)) }
            if isGet, parts.count >= 3, parts[1] == "alerts" { return reply(fxLowStock()) }
            if isGet, parts.count == 2, parts[1] == "movements" { return reply(fxMovimientosAlmacen()) }
            if let lotes = routeLotes(method: method, parts: parts) { return reply(lotes) }
            if let escaneo = routeStockEscaneo(method: method, parts: parts, query: query, json: json) {
                return reply(escaneo.payload, status: escaneo.status)
            }
            return isGet ? reply([DemoJSON]()) : empty()
        case "procurement" where parts.count >= 2 && parts[1] == "purchase-orders":
            return reply(routeOrdenesCompra(method: method, parts: parts))
        case "procurement" where parts.count >= 2 && parts[1] == "mayoristas":
            return reply(routeConvenio(method: method, parts: parts))
        case "procurement" where parts.count >= 2 && (parts[1] == "rfq" || parts[1] == "requisitions"):
            return reply(routeCompararPrecios(method: method, parts: parts))
        case "catalog" where isGet && parts.count == 2 && parts[1] == "products":
            return reply(fxBuscarProductos(query["q"] ?? ""))
        case "catalog":
            return reply(routeArticulos(method: method, parts: parts, json: json))
        case "warehouse":
            return isGet ? reply(fxAlmacenes()) : empty()
        case "tool-requests":
            // Entregar y recibir viajan como multipart desde la evidencia (21-11-2026): sus campos
            // de texto (`pickupCode`, `condicion`, `damageDescription`) se leen como el JSON de antes.
            var cuerpo = json
            if cuerpo.isEmpty {
                for (clave, valor) in multipartFields(body) { cuerpo[clave] = valor }
            }
            // Lo de toda la empresa, pedir y dar de alta (`DemoFixtures+PorRol`).
            if let porRol = routeHerramientasPorRol(method: method, parts: parts, query: query, json: cuerpo, body: body) {
                return reply(porRol.payload, status: porRol.status)
            }
            // Mi kit, mis préstamos y prórrogas (`DemoFixtures+Herramientas`); lo demás, el escáner.
            if let mio = routeMisHerramientas(method: method, parts: parts, json: cuerpo) {
                return reply(mio.payload, status: mio.status)
            }
            let respuesta = routeHerramientas(method: method, parts: parts, query: query, json: cuerpo)
            return reply(respuesta.payload, status: respuesta.status)
        case "users":
            return routeUsers(method: method, parts: parts, json: json, now: now)
        case "hr" where parts.count > 2 && parts[1] == "incidencias" && (parts[2] == "tablero" || parts.count > 3):
            return reply(fxIncidenciasRh(method: method, parts: parts, now: now))
        case "hr" where parts.count > 1 && ["archivos", "expediente", "incidencias", "medidas-disciplinarias", "cargos-perdida", "reviews"].contains(parts[1]):
            return reply(fxRegistrosPersonal(method: method, parts: parts, now: now))
        case "servicios":
            // Tickets de servicio (`DemoFixtures+Servicios`); las fotos llegan en multipart con su `momento`.
            var cuerpo = json
            if cuerpo.isEmpty { for (clave, valor) in multipartFields(body) { cuerpo[clave] = valor } }
            let r = routeServicios(method: method, parts: parts, query: query, json: cuerpo)
            return reply(r.payload, status: r.status)
        case "correcciones":
            // «Corregir» de cada módulo (`DemoFixtures+Correcciones`).
            return reply(routeCorrecciones(method: method, parts: parts))
        case "operativo":
            let r = routeOperativo(method: method, parts: parts, json: json)
            return reply(r.payload, status: r.status)
        case "integra":
            return reply(fxIdentity())
        case "auth":
            if isGet, parts.count >= 2, parts[1] == "profile" { return reply(fxAuthProfile()) }
            return empty()
        case "company":
            return reply(fxCompanyMine())
        case "ai":
            // Complejidad al asignar (`DemoFixtures+Activities`): tiempo típico y sugerencia.
            if parts.count >= 3, parts[1] == "complejidad" {
                if isGet, parts[2] == "tiempos" {
                    return reply(fxTiemposTipicos(coreKind: query["coreKind"] ?? "", tipo: query["tipo"]))
                }
                if method == "POST", parts[2] == "sugerir" { return reply(fxSugerirComplejidad(json)) }
            }
            // Alta por voz o texto («un arquitecto, pero sin diseño de cámaras»).
            if method == "POST", parts.count >= 3, parts[1] == "perfil" {
                return reply(["origen": "ia", "roleKey": "arquitecto", "puesto": "Arquitecto", "departmentId": 20, "ocultas": ["erp-videovigilancia"],
                              "resumen": "Ve todo lo de Arquitecto (encargado de obra), menos Diseños de cámaras.", "avisos": [String]()] as DemoJSON)
            }
            // Asignar con IA y por voz (`DemoFixtures+Asistente`): estado, interpretar y dictado.
            if let asistente = routeAsistente(method: method, parts: parts, json: json) { return reply(asistente.payload, status: asistente.status) }
            return empty()
        case "festivos":
            // `festivos/mio` (`DemoFixtures+Festivos`): `null` salvo con `NEXARA_DEMO_FESTIVO`.
            if isGet, parts.count >= 2, parts[1] == "mio" {
                if let festivos = fxFestivosMio() { return reply(festivos) }
                return DemoReply(status: 200, data: Data("null".utf8))
            }
            return reply(routeCalendarioFestivos(method: method, fecha: parts.count > 1 ? parts[1] : nil, json: json))
        case "crm":
            let r = routeVentas(method: method, parts: parts, query: query, json: json)
            return reply(r.payload, status: r.status)
        case "accounting":
            // Facturación (`DemoFixtures+Facturas`); `accounting/dinero` se contesta antes.
            return routeFacturas(method: method, parts: parts)
        case "supervision":
            let r = routeSupervision(method: method, parts: parts)
            return reply(r.payload, status: r.status)
        case "ausencias":
            // Vacaciones y permisos (`DemoFixtures+Ausencias`).
            let respuesta = routeAusencias(method: method, parts: parts, query: query)
            return reply(respuesta.payload, status: respuesta.status)
        case "employee-payments":
            // Pagar un periodo (`DemoFixtures+Ausencias`).
            if parts.count >= 2, parts[1] == "periodos" {
                let respuesta = routePagosPeriodo(method: method, parts: parts, query: query)
                return reply(respuesta.payload, status: respuesta.status)
            }
            // Lista, registrar y marcar pagado (`DemoFixtures+PorRol`).
            let respuesta = routePagosPorRol(method: method, parts: parts, query: query, body: body)
            return reply(respuesta.payload, status: respuesta.status)
        case "cotizaciones", "expenses", "workflow":
            // Cotizaciones, Gastos y Aprobaciones (`DemoFixtures+Finanzas`).
            return routeFinanzas(method: method, parts: parts, query: query, json: json, body: body) ?? empty()
        default:
            return empty()
        }
    }

    // MARK: me/*

    private func routeMe(method: String, parts: [String], query: [String: String], json: DemoJSON, now: Date) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        let isGet = method == "GET"
        switch sub {
        case "navigation":
            return reply(fxNavigation())
        case "persona":
            return reply(fxPersona(intAt(parts, 2) ?? DemoMode.meId))
        case "board":
            if parts.count >= 3, parts[2] == "asignadas-por-mi" { return reply(fxAsignadasPorMi(now: now)) }
            if let id = intAt(parts, 2) {
                if parts.count >= 4, parts[3] == "history" { return reply(fxBoardHistory(personId: id)) }
                // me/board/:userId/activities/:id/pausar
                if method == "POST", parts.count >= 6, parts[3] == "activities", parts[5] == "pausar",
                   let activityId = intAt(parts, 4) {
                    let respuesta = routePausaDeEquipo(activityId: activityId, json: json, now: now)
                    return reply(respuesta.payload, status: respuesta.status)
                }
                return reply(boardUserJSON(DemoData.person(id), now: now))
            }
            return reply(fxBoard(now: now))
        case "celebraciones":
            return reply(fxCelebraciones(now: now))
        case "revisiones":
            return reply(fxRevisiones(now: now))
        case "que-sigue":
            return reply(fxQueSigue())
        case "pendientes":
            return reply(fxPendientes())
        case "incidencias":
            return reply(fxIncidenciasRh(method: method, parts: parts, now: now))
        case "pedidos-compra":
            return reply(routePedidosCompra(method: method))
        case "activity-requests":
            let r = routeSolicitudesCompaneros(method: method, parts: parts, json: json)
            return reply(r.payload, status: r.status)
        case "obra":
            return reply(routeObra(method: method, json: json))
        case "kpis":
            if method == "POST" { return empty() }
            if parts.count >= 3, parts[2] == "horarios" { return reply([DemoJSON]()) }
            let range = ConsoleHelpersFallback.range(query)
            return reply(fxKpis(desde: range.desde, hasta: range.hasta))
        case "activities":
            return routeMyActivities(method: method, parts: parts, query: query, json: json, now: now, isGet: isGet)
        default:
            return empty()
        }
    }

    private func routeMyActivities(method: String, parts: [String], query: [String: String], json: DemoJSON, now: Date, isGet: Bool) -> DemoReply {
        // me/activities
        if parts.count == 2 {
            if isGet { return reply(fxMyActivities()) }
            if method == "POST" { return createActivity(json, selfAssign: true, now: now) }
            return empty()
        }
        // me/activities/order
        if parts[2] == "order" {
            if let ids = json["activityIds"] as? [Int] {
                let kept = openOrder.filter { !ids.contains($0) }
                openOrder = ids.filter { DemoData.myOpenIds.contains($0) || openOrder.contains($0) } + kept
                if let moved = json["movedActivityId"] as? Int, let why = json["justificacion"] as? String {
                    reorderNote[moved] = why
                }
            }
            return reply(fxMyActivities())
        }
        // me/activities/tiempo-calculado: vista previa de la autoasignación (`DemoFixtures+Activities`).
        if parts[2] == "tiempo-calculado" { return reply(fxTiempoCalculado(json)) }
        guard let id = Int(parts[2]) else { return empty() }
        let action = parts.count > 3 ? parts[3] : ""
        switch action {
        case "iniciar":
            startedAt[id] = now
            // Como el API: al iniciar, la ida al sitio se cierra sola.
            cerrarTrayectos(motivo: "INICIO", now: now, activityId: id, tipo: "IDA")
            return reply(dj(["ok": true, "inicioRealAt": DemoClock.iso(now)]))
        case "trayectos":
            // me/activities/:id/trayectos y …/trayectos/terminar (`DemoFixtures+Trayectos`).
            let respuesta = routeTrayectos(method: method, parts: parts, activityId: id, json: json, now: now, query: query)
            return reply(respuesta.payload, status: respuesta.status)
        case "pausar", "reanudar":
            let respuesta = routeSesionPropia(action: action, activityId: id, json: json, now: now)
            return reply(respuesta.payload, status: respuesta.status)
        case "herramientas":
            return reply(checklistHerramientas(method: method, parts: parts, activityId: id, json: json, now: now))
        case "evidencias":
            if parts.count >= 6, parts[5] == "revision", let userId = Int(parts[4]) {
                applyReview(activityId: id, userId: userId, json: json, now: now)
            }
            return reply(fxTeamEvidence(id))
        case "despacho":
            let users = json["userIds"] as? [Int] ?? []
            return reply(dj(["asignados": max(1, users.count)]))
        default:
            return empty()
        }
    }

    private func applyReview(activityId: Int, userId: Int, json: DemoJSON, now: Date) {
        let wants = (json["decision"] as? String ?? "aprobar").lowercased()
        let all = (json["todo"] as? Bool) == true
        let steps = json["pasos"] as? [String] ?? []
        var decision = "APROBADA"
        if wants != "aprobar" { decision = all ? "DEVUELTA_TODO" : "DEVUELTA_PASOS" }
        reviews[reviewKey(activityId, userId)] = DemoReview(
            decision: decision,
            notes: json["observaciones"] as? String ?? "",
            rating: json["calificacion"] as? Int ?? 5,
            at: now,
            steps: steps
        )
    }

    // MARK: activities/*

    private func routeActivities(method: String, parts: [String], json: DemoJSON) -> DemoReply {
        let isGet = method == "GET"
        if parts.count == 1 {
            if method == "POST" { return createActivity(json, selfAssign: false, now: DemoClock.now) }
            return isGet ? reply([DemoJSON]()) : empty()
        }
        if parts[1] == "next-an" {
            return reply(dj(["next": "AN-0\(160 + extraActivities.count)"]))
        }
        guard let id = Int(parts[1]) else { return empty() }
        let action = parts.count > 2 ? parts[2] : ""
        switch action {
        case "":
            return reply(fxActivityDetail(id))
        case "timeline":
            return reply(fxTimeline(id))
        case "ligar":
            let r = routeLigar(method: method, activityId: id, json: json)
            return reply(r.payload, status: r.status)
        case "incidencias", "recomendaciones":
            let r = routeIncidencias(method: method, parts: parts, activityId: id, json: json)
            return reply(r.payload, status: r.status)
        case "acciones":
            return reply(dj([
                "puedeCancelar": false, "puedePasar": false, "personas": [DemoJSON](),
                "cerrada": false, "motivoMinimo": 10,
            ]))
        case "herramientas":
            return reply(checklistHerramientas(method: method, parts: parts, activityId: id, json: json, now: DemoClock.now))
        case "team", "evidencia-campos":
            // Lo que «Asignar con IA» guarda al crear (`DemoFixtures+Asistente`): equipo, herramientas y puntos de foto.
            if parts.count == 3, let guardado = routeCompletarAsistente(method: method, accion: action, activityId: id, json: json) {
                return reply(guardado.payload, status: guardado.status)
            }
            return empty()
        default:
            return empty()
        }
    }

    private func createActivity(_ json: DemoJSON, selfAssign: Bool, now: Date) -> DemoReply {
        // Sistema (API 96ec38a97): «Otro» sin texto es 400, como la API; el resto se guarda tal cual.
        let sistemaTexto = ((json["sistema"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let sistema: String? = sistemaTexto.isEmpty ? nil : sistemaTexto
        if let sistema, let aviso = SistemasActividadRules.validar(sistema) { return failure(400, aviso) }
        nextActivityId += 1
        let id = nextActivityId
        let owner = selfAssign ? DemoMode.meId : (json["responsableId"] as? Int ?? DemoMode.meId)
        let title = (json["titulo"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let start = minutesFromEpoch(json["fechaInicio"] as? String) ?? 30
        // Como la API desde el 29-10: a sí mismo, el tiempo y la entrega los fija el sistema con el
        // título y el tipo (lo que mande el cliente se ignora), igual que la vista previa.
        let fijo: DemoJSON? = owner == DemoMode.meId ? fxTiempoCalculado(json) : nil
        let limit = minutesFromEpoch(fijo?["fechaEntregaEsperada"] as? String)
            ?? minutesFromEpoch(json["fechaMaxima"] as? String)
            ?? (start + 240)
        let estimado = (fijo?["tiempoEstandarMin"] as? Int) ?? (json["tiempoEstimadoMin"] as? Int) ?? 60
        let activity = DemoActivity(
            id: id,
            folio: "AN-0\(160 + extraActivities.count)",
            titulo: title.isEmpty ? "Actividad nueva" : title,
            kind: json["coreKind"] as? String ?? "tarea",
            clientServiceId: json["clientId"] as? Int ?? 0,
            projectId: json["projectId"] as? Int,
            ownerId: owner,
            creatorId: DemoMode.meId,
            prioridad: (json["prioridad"] as? String ?? "media").lowercased(),
            estatus: "Asignada",
            startMin: start,
            maxMin: limit,
            finMin: nil,
            avance: 0,
            evidencia: "",
            indicaciones: json["indicaciones"] as? String ?? "",
            estimadoMin: estimado,
            descripcion: ""
        )
        extraActivities.append(activity)
        if let sistema { sistemaCreado[id] = sistema }
        let complejidad = DemoComplejidad(
            elegida: (fijo?["complejidad"] as? String) ?? (json["complejidad"] as? String),
            sugerida: fijo == nil ? json["complejidadSugerida"] as? String : nil
        )
        if complejidad.elegida != nil || complejidad.sugerida != nil { complejidadCreada[id] = complejidad }
        if owner == DemoMode.meId { openOrder.append(id) }
        return reply(dj(["id": id, "anNumber": activity.folio]))
    }

    private func minutesFromEpoch(_ iso: String?) -> Int? {
        guard let iso, let date = ActivityParse.isoDate(iso) else { return nil }
        return Int(date.timeIntervalSince(epoch) / 60)
    }

    // MARK: activity-evidence/*

    private func routeEvidence(method: String, parts: [String], json: DemoJSON, now: Date) -> DemoReply {
        guard let id = intAt(parts, 1), let a = activity(id) else { return failure(404, "Sin evidencia") }
        let action = parts.count > 2 ? parts[2] : ""
        if method == "GET" {
            if action == "geocerca" { return reply(fxGeofence(id)) }
            if let flow = fxEvidenceFlow(id) { return reply(flow) }
            return failure(404, "Sin evidencia todavía")
        }

        var state = evidence[id] ?? seededEvidence(a) ?? DemoEvidenceState()
        switch action {
        case "entry-photo":
            state.entryPhoto = json["photoUrl"] as? String ?? DemoImages.dataURL(.entry)
            state.entryAt = now
            state.status = nextEvidenceStep(after: "ENTRY_PHOTO", kind: a.kind)
            startedAt[id] = startedAt[id] ?? now
        case "evidence-photos":
            // `evidence-photos/draft`: una foto en cuanto se toma; se suma a las que hay y el paso no avanza.
            if parts.count > 3, parts[3] == "draft" {
                if let url = json["photoUrl"] as? String, !url.isEmpty { state.photos.append(url) }
                state.photosAt = now
                break
            }
            let urls = json["photoUrls"] as? [String] ?? []
            state.photos = urls
            state.photosAt = now
            state.status = nextEvidenceStep(after: "EVIDENCE_PHOTOS", kind: a.kind)
        case "evidence-photo":
            // `evidence-photo/:index/remove`: quita una foto en borrador.
            if parts.count > 4, parts[4] == "remove", let index = Int(parts[3]), state.photos.indices.contains(index) {
                state.photos.remove(at: index)
            }
        case "volver-paso":
            // «Regresar a fotos»: nada se borra, solo cambia el paso.
            state.status = json["paso"] as? String ?? "EVIDENCE_PHOTOS"
        case "service-sheet-pdf":
            state.status = nextEvidenceStep(after: "SERVICE_SHEET_PDF", kind: a.kind)
        case "service-sheet-data":
            var sheet: [String: String] = [:]
            for (key, value) in json {
                if let text = value as? String { sheet[key] = text }
            }
            state.sheet = sheet.isEmpty ? sampleSheet(a) : sheet
            state.sheetAt = now
            state.status = nextEvidenceStep(after: "SERVICE_SHEET_DATA", kind: a.kind)
        case "exit-photo":
            state.exitPhoto = json["photoUrl"] as? String ?? DemoImages.dataURL(.exit)
            state.exitAt = now
            state.status = "COMPLETED"
            state.reviewStatus = ""
        case "resubmit":
            // Corrección de un paso devuelto: vuelve a quedar en revisión.
            state.status = "COMPLETED"
            state.reviewStatus = ""
            state.rejectedSteps = []
            reviews.removeValue(forKey: reviewKey(id, DemoMode.meId))
        default:
            break
        }
        evidence[id] = state
        return reply(evidenceFlowJSON(a, state: state))
    }

    private func fxGeofence(_ id: Int) -> DemoJSON {
        var json = dj([
            "activityId": id,
            "radioM": 500,
            "seguimientoActivo": false,
            "puntos": [DemoJSON](),
            "alertas": [DemoJSON](),
        ])
        if let state = evidence[id], !state.entryPhoto.isEmpty {
            let coords = DemoImages.coords
            json["seguimientoActivo"] = state.exitPhoto.isEmpty
            json["origen"] = dj([
                "latitude": coords.latitude,
                "longitude": coords.longitude,
                "at": isoOrNull(state.entryAt),
            ])
            json["dentro"] = true
            json["ultimo"] = dj([
                "latitude": coords.latitude,
                "longitude": coords.longitude,
                "at": isoOrNull(state.entryAt),
                "distanciaM": 8,
            ])
        }
        return json
    }

    // MARK: attendance/*

    private func routeAttendance(method: String, parts: [String], query: [String: String], json: DemoJSON, now: Date) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        // Corregir la asistencia de alguien del equipo (20-12-2026): permisos, bitácora del día, `registro-asistido` y
        // `:id/correccion|deshacer-salida|quitar-entrada`. No son MI checada (no abren ni cierran mi jornada demo) y el equipo
        // de la demo se arma de nuevo en cada lectura, así que solo contestan que quedó hecho.
        if let respuesta = correccionDelEquipo(method: method, parts: parts, json: json) { return respuesta }
        if method == "POST" {
            // `attendance/salida/deshacer`: la jornada vuelve a quedar abierta; no es una checada nueva.
            if sub == "salida" {
                let respuesta = deshacerSalidaDemo(now: now)
                return reply(respuesta.payload, status: respuesta.status)
            }
            // El estado de la ubicación no es una checada: no debe abrir ni cerrar la jornada demo. Cambiar el
            // horario de alguien (`attendance/horarios/extender|recortar`) tampoco.
            if sub == "justificaciones" || sub == "estado-ubicacion" || sub == "horarios" { return empty() }
            return checkIn(json: json, now: now)
        }
        let today = DemoClock.day(now)
        switch sub {
        case "current":
            return reply(fxAttendanceCurrent(now: now))
        case "day":
            return reply(fxAttendanceDay(date: query["date"] ?? today, now: now))
        case "history":
            return reply(fxAttendanceHistory(date: query["date"] ?? today, now: now))
        case "hierarchy":
            let from = query["from"] ?? today
            return reply(fxHierarchyRange(from: from, to: query["to"] ?? from, now: now))
        case "range":
            let from = query["from"] ?? today
            // Con las horas de la semana para «Tu semana» del Perfil (`DemoFixtures+PerfilV2`).
            return reply(fxPerfilRangoPropio(from: from, to: query["to"] ?? from, now: now))
        case "hybrid":
            return reply(fxAttendanceHybrid(now: now))
        case "horarios":
            // `attendance/horarios/mio` y `attendance/horarios` (`DemoFixtures+Horarios`).
            let desde = query["from"] ?? today
            if parts.count > 2, parts[2] == "mio" {
                return reply(fxHorariosMio(desde: desde, hasta: query["to"] ?? desde))
            }
            return reply(fxHorariosEquipo(dia: desde))
        case "salida":
            // `attendance/salida/riesgo` (`DemoFixtures+Formatos`).
            return reply(fxRiesgoSalida(now: now))
        default:
            return empty()
        }
    }

    /// Correcciones de asistencia del equipo (Adam, 20-12-2026). `nil` = esa ruta no es de las correcciones.
    ///  - `GET attendance/correccion/permisos`: la demo es de dirección, puede todo.
    ///  - `GET attendance/correccion/bitacora`: sin cambios que contar.
    ///  - `POST attendance/registro-asistido`, `PATCH attendance/:id/correccion`, `POST attendance/:id/deshacer-salida` y
    ///    `POST attendance/:id/quitar-entrada`: contestan lo que contestaría el API, sin tocar nada (el equipo de la demo se
    ///    arma de nuevo en cada lectura y ninguna de estas es MI checada).
    private func correccionDelEquipo(method: String, parts: [String], json: DemoJSON) -> DemoReply? {
        let sub = parts.count > 1 ? parts[1] : ""
        let tercera = parts.count > 2 ? parts[2] : ""
        if method == "GET", sub == "correccion" {
            if tercera == "permisos" {
                return reply(dj([
                    "registrar": true,
                    "deshacerSalida": true,
                    "corregirHora": true,
                    "quitarEntrada": true,
                    "diasAtras": 62,
                ]))
            }
            return reply([DemoJSON]())
        }
        if method == "POST", sub == "registro-asistido" {
            let tipo = (json["type"] as? String ?? "entrada").lowercased()
            return reply(dj(["message": tipo == "salida" ? "Salida registrada" : "Entrada registrada"]))
        }
        guard let id = Int(sub) else { return nil }
        switch (method, tercera) {
        case ("PATCH", "uniforme"):
            let ok = json["ok"] as? Bool
            uniformes[id] = ok
            return reply(dj(["message": ok == nil ? "Uniforme sin revisar" : ok == true ? "Con uniforme" : "Sin uniforme"]))
        case ("PATCH", "correccion"):
            return reply(dj(["message": "Checada corregida"]))
        case ("POST", "deshacer-salida"):
            return reply(dj(["message": "Salida deshecha"]))
        case ("POST", "quitar-entrada"):
            let conSalida = (json["conSalida"] as? Bool) == true
            return reply(dj([
                "message": conSalida ? "Entrada y salida quitadas" : "Entrada quitada",
                "salidaQuitada": conSalida,
            ]))
        default:
            return nil
        }
    }

    private func checkIn(json: DemoJSON, now: Date) -> DemoReply {
        let type = (json["type"] as? String ?? "entrada").lowercased()
        let photo = json["photoBase64"] as? String ?? ""
        if type.hasPrefix("entrada") {
            if myEntry != nil {
                return failure(400, "Ya registraste tu entrada de hoy.")
            }
            myEntry = now
            myExit = nil
            myEntryPhoto = photo.isEmpty ? DemoImages.dataURL(.entry) : photo
            return reply(dj(["id": 1, "type": "entrada", "timestamp": DemoClock.iso(now), "message": "Entrada registrada"]))
        }
        guard myEntry != nil, myExit == nil else {
            return failure(400, "No tienes una jornada abierta.")
        }
        myExit = now
        myExitPhoto = photo.isEmpty ? DemoImages.dataURL(.exit) : photo
        // Al checar salida se cierra todo lo que siguiera en camino (como el API).
        cerrarTrayectos(motivo: "SALIDA", now: now)
        // Y se detienen los relojes que corrían: quedan en pausa «por la salida» hasta que se deshaga.
        for actividad in openActivities(for: DemoMode.meId)
        where effectiveStatus(actividad) == "En Proceso" && pausas[actividad.id] == nil {
            pausas[actividad.id] = DemoPausa(at: now, motivo: "Salida de la jornada", porId: DemoMode.meId)
            pausadasPorSalida.append(actividad.id)
        }
        return reply(dj(["id": 1, "type": "salida", "timestamp": DemoClock.iso(now), "message": "Salida registrada"]))
    }

    // MARK: lunch-breaks/*

    private func routeLunch(method: String, parts: [String], query: [String: String], json: DemoJSON, now: Date) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        switch (method, sub) {
        case ("GET", "mi-dia"):
            return reply(fxLunchMyDay(now: now))
        case ("GET", "equipo"):
            return reply(fxLunchTeam(date: query["fecha"] ?? DemoClock.day(now), now: now))
        case ("POST", "checkin"):
            lunchOut = now
            lunchIn = nil
            lunchOutPhoto = json["checkinPhotoUrl"] as? String ?? ""
            return reply(dj(["id": 88001, "ok": true]))
        case ("PUT", "checkout"):
            lunchIn = now
            lunchInPhoto = json["checkoutPhotoUrl"] as? String ?? ""
            return reply(dj(["id": 88001, "ok": true]))
        case ("PATCH", _):
            // lunch-breaks/:id/revision
            if let id = Int(sub) {
                let approve = (json["decision"] as? String ?? "aprobar").lowercased() == "aprobar"
                lunchReviews[id] = approve ? "APROBADA" : "RECHAZADA"
            }
            return empty()
        default:
            return empty()
        }
    }

    // MARK: gps/*

    private func routeGps(method: String, parts: [String], query: [String: String], json: DemoJSON, now: Date) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        switch (method, sub) {
        case ("GET", "me"):
            return reply(fxGpsMe())
        case ("GET", "team"):
            return reply(fxGpsTeam(now: now))
        case ("GET", "trajectory"):
            // El recorrido de alguien del equipo (el mapa grande de Inicio).
            if let persona = query["userId"].flatMap({ Int($0) }) { return reply(fxGpsRecorridoDe(persona, now: now)) }
            return reply(fxGpsTrajectory(date: query["date"] ?? DemoClock.day(now), now: now))
        case ("PATCH", "consent"):
            gpsConsent = (json["enabled"] as? Bool) ?? false
            return reply(dj(["consent": gpsConsent]))
        default:
            return empty()
        }
    }

    // MARK: chat/*

    private func routeChat(method: String, parts: [String], query: [String: String], json: DemoJSON, now: Date) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        switch sub {
        case "channels":
            return routeChatChannels(method: method, parts: parts, query: query, json: json, now: now)
        case "messages":
            return routeChatMessages(method: method, parts: parts, json: json, now: now)
        case "asistente" where method == "GET" && parts.last == "estado":
            return reply(dj(["privado": true, "grupos": true, "ia": true, "tope": 30, "restantes": 30]))
        case "colleagues":
            return reply(fxColleagues(query: query["q"] ?? ""))
        case "mentions":
            return reply(fxMentions(query: query["q"] ?? ""))
        case "mis-menciones":
            return reply(fxMisMenciones())
        case "search":
            let channel = query["channelId"].flatMap { Int($0) }
            return reply(fxChatSearch(query: query["q"] ?? "", channelId: channel))
        case "dm":
            let userId = (json["userId"] as? Int) ?? 101
            return reply(openDirectChannel(with: userId))
        case "upload":
            return reply(dj(["url": "demo/documento.pdf", "name": "documento.pdf"]))
        default:
            return empty()
        }
    }

    private func routeChatChannels(method: String, parts: [String], query: [String: String], json: DemoJSON, now: Date) -> DemoReply {
        if parts.count == 2 {
            if method == "GET" { return reply(fxChatChannels()) }
            if method == "POST" {
                return reply(createChannel(
                    name: json["name"] as? String ?? "",
                    kind: json["kind"] as? String ?? "PUBLIC",
                    topic: json["topic"] as? String ?? ""
                ))
            }
            return empty()
        }
        guard let id = Int(parts[2]) else { return empty() }
        let action = parts.count > 3 ? parts[3] : ""
        switch (method, action) {
        case ("GET", ""):
            return reply(fxChannelDetail(id))
        case ("GET", "messages"):
            let parent = query["parentId"].flatMap { Int($0) }
            return reply(fxChatMessages(channelId: id, parentId: parent))
        case ("GET", "mencionables"):
            return reply(fxMencionables(id))
        case ("GET", "compartido"):
            return reply(fxCompartido(tipo: query["tipo"] ?? "fotos"))
        case ("POST", "members"):
            return reply(cambiarMiembro(channelId: id, userId: (json["userId"] as? NSNumber)?.intValue ?? 0, agregar: true, now: now))
        case ("DELETE", "members"):
            return reply(cambiarMiembro(channelId: id, userId: intAt(parts, 4) ?? 0, agregar: false, now: now))
        case ("GET", "pins"):
            return reply(fxChatPins(channelId: id))
        case ("POST", "messages"):
            let text = (json["body"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let attachment = json["attachmentUrl"] as? String
            guard !text.isEmpty || attachment != nil else { return failure(400, "Escribe un mensaje.") }
            let message = addMessage(
                channelId: id,
                body: text,
                parentId: json["parentId"] as? Int,
                attachmentUrl: attachment,
                attachmentName: json["attachmentName"] as? String,
                duracionMs: (json["duracionMs"] as? NSNumber)?.intValue,
                now: now
            )
            return reply(message)
        case ("PATCH", "read"):
            channelUnread[id] = 0
            return empty()
        case ("PATCH", "mute"):
            if (json["muted"] as? Bool) == true { channelMuted.insert(id) } else { channelMuted.remove(id) }
            return reply(fxChannelDetail(id))
        case ("PATCH", "topic"):
            channelTopic[id] = json["topic"] as? String ?? ""
            return reply(fxChannelDetail(id))
        case ("DELETE", "leave"):
            removedChannels.insert(id)
            return empty()
        default:
            return empty()
        }
    }

    private func routeChatMessages(method: String, parts: [String], json: DemoJSON, now: Date) -> DemoReply {
        guard let id = intAt(parts, 2) else { return empty() }
        let action = parts.count > 3 ? parts[3] : ""
        switch (method, action) {
        case ("GET", "reads"):
            return reply(fxLecturas(messageId: id))
        case ("POST", "reactions"):
            let emoji = json["emoji"] as? String ?? "👍"
            applyReaction(messageId: id, emoji: emoji, userId: DemoMode.meId, minutesAgo: 0)
            return empty()
        case ("POST", "pin"):
            return reply(togglePin(messageId: id, now: now))
        case ("PATCH", ""):
            return reply(editMessage(messageId: id, body: json["body"] as? String ?? "", now: now))
        default:
            return empty()
        }
    }

    // MARK: notifications/*

    private func routeNotifications(method: String, parts: [String]) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        switch (method, sub) {
        case ("GET", ""):
            return reply(fxNotifications())
        case ("GET", "count"):
            return reply(fxUnreadCount())
        case ("PATCH", "read"):
            // notifications/read/all
            for notice in DemoStore.notices { notifRead.insert(notice.id) }
            return empty()
        case ("PATCH", _):
            if let id = Int(sub) { notifRead.insert(id) }
            return empty()
        case ("DELETE", _):
            if let id = Int(sub) { notifRemoved.insert(id) }
            return empty()
        default:
            return empty()
        }
    }

    // MARK: viatics/*

    private func routeViatics(method: String, parts: [String], json: DemoJSON, body: Data?, now: Date) -> DemoReply {
        if parts.count == 1 {
            if method == "GET" { return reply(fxViaticos()) }
            if method == "POST" { return createViatico(fields: multipartFields(body), now: now) }
            return empty()
        }
        if parts[1] == "panel", method == "GET" {
            // Reestructura 14-12: a qué se carga el gasto y los rubros (hospedaje y casetas solo foráneo).
            switch parts.count > 2 ? parts[2] : "" {
            case "mio":
                // Reestructura 7.3: el saldo del técnico (en pesos).
                return reply(dj(["saldo": dj([
                    "paraGastar": 1850.0, "porComprobar": 2,
                    "porRecibir": 600.0, "porRecibirCuantos": 1,
                    "porAprobar": 420.0, "porAprobarCuantos": 1,
                ])]))
            case "destinos":
                return reply(dj(["proyectos": [
                    dj(["id": 31, "title": "CCTV Plaza Angelópolis"]),
                    dj(["id": 32, "title": "Red de datos Hospital Ángeles"]),
                ], "personas": DemoData.team.map { dj(["id": $0.id, "nombre": $0.nombre]) }]))
            default:
                // Los rubros los pone la app con la misma regla de foráneo (`DestinoGastoRules`).
                return empty()
            }
        }
        if parts == ["viatics", "assign", "lote"], method == "POST" { return asignarViaticosEnLote(json, now: now) }
        guard let id = Int(parts[1]) else { return empty() }
        let action = parts.count > 2 ? parts[2] : ""
        switch (method, action) {
        case ("GET", ""):
            return reply(fxViatico(id))
        case ("PUT", "reparto"):
            let partes = json["partes"] as? [DemoJSON] ?? []
            updateViatico(id) { viatico in
                var repartos: [DemoJSON] = []
                for (index, parte) in partes.enumerated() {
                    var row = dj([
                        "id": id * 10 + index,
                        "actividadId": parte["actividadId"] as? Int ?? 0,
                        "monto": parte["monto"] as? Double ?? 0,
                    ])
                    if let note = parte["nota"] as? String, !note.isEmpty { row["nota"] = note }
                    repartos.append(row)
                }
                viatico["repartos"] = repartos
            }
            return empty()
        case ("PATCH", "comprobar"):
            let fields = multipartFields(body)
            let spent = Double(fields["montoComprobado"] ?? "") ?? 0
            let stamp = DemoClock.iso(now)
            updateViatico(id) { viatico in
                viatico["montoComprobado"] = spent
                viatico["fechaComprobacion"] = stamp
                let delivered = (viatico["montoAprobado"] as? Double) ?? (viatico["montoSolicitado"] as? Double) ?? 0
                viatico["liquidacion"] = self.liquidacionJSON(entregado: delivered, comprobado: spent)
            }
            return empty()
        case ("PATCH", "approve"):
            let approve = (json["action"] as? String ?? "approve") == "approve"
            let note = json["note"] as? String
            let cut = json["montoAprobado"] as? Double
            updateViatico(id) { viatico in
                if approve {
                    let asked = viatico["montoSolicitado"] as? Double ?? 0
                    let granted = cut ?? asked
                    viatico["estatus"] = "Aprobado"
                    viatico["montoAprobado"] = granted
                    viatico["liquidacion"] = self.liquidacionJSON(entregado: granted, comprobado: nil)
                } else {
                    viatico["estatus"] = "Rechazado"
                }
                if let note, !note.isEmpty { viatico["motivoDecision"] = note }
            }
            return empty()
        case ("PATCH", "pagado"):
            updateViatico(id) { viatico in
                viatico["estatus"] = "Pagado"
                viatico["contabilidadRef"] = "POL-2026-0499"
            }
            return empty()
        default:
            return empty()
        }
    }

    private func createViatico(fields: [String: String], now: Date) -> DemoReply {
        nextViaticoId += 1
        let id = nextViaticoId
        let amount = Double(fields["montoSolicitado"] ?? "") ?? 0
        let motivo = (fields["motivo"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        var viatico = makeViatico(
            id: id,
            userId: DemoMode.meId,
            estatus: "Pendiente",
            categoria: fields["categoria"] ?? "OTROS",
            motivo: motivo,
            solicitado: amount,
            aprobado: nil,
            comprobado: nil,
            daysAgo: 0,
            actividadId: fields["actividadId"].flatMap { Int($0) }
        )
        viatico["fechaSolicitud"] = DemoClock.iso(now)
        viaticos.insert(viatico, at: 0)
        return reply(dj(["id": id]))
    }

    /// Un viático ya asignado por persona, como contesta `viatics/assign/lote`.
    private func asignarViaticosEnLote(_ json: DemoJSON, now: Date) -> DemoReply {
        let personas = json["usuarioIds"] as? [Int] ?? []
        let monto = json["montoPorPersona"] as? Double ?? 0
        let creados = personas.map { persona -> DemoJSON in
            nextViaticoId += 1
            var viatico = makeViatico(
                id: nextViaticoId,
                userId: persona,
                estatus: "Aprobado",
                categoria: json["categoria"] as? String ?? "OTROS",
                motivo: json["motivo"] as? String ?? "",
                solicitado: monto,
                aprobado: monto,
                comprobado: nil,
                daysAgo: 0,
                actividadId: (json["actividadIds"] as? [Int])?.first
            )
            viatico["fechaSolicitud"] = DemoClock.iso(now)
            viaticos.insert(viatico, at: 0)
            return dj(["id": nextViaticoId, "estatus": "Aprobado"])
        }
        return reply(dj(["montoTotal": monto * Double(personas.count), "viaticos": creados]))
    }

    /// Campos de texto de un `multipart/form-data` (las fotos se ignoran).
    func multipartFields(_ body: Data?) -> [String: String] {
        guard let body, !body.isEmpty else { return [:] }
        let text = String(decoding: body, as: UTF8.self)
        guard let regex = try? NSRegularExpression(
            pattern: "name=\"([^\"]+)\"\\r\\n\\r\\n([^\\r]*)\\r\\n",
            options: []
        ) else { return [:] }
        let range = NSRange(text.startIndex..<text.endIndex, in: text)
        var fields: [String: String] = [:]
        regex.enumerateMatches(in: text, options: [], range: range) { match, _, _ in
            guard let match,
                  let keyRange = Range(match.range(at: 1), in: text),
                  let valueRange = Range(match.range(at: 2), in: text) else { return }
            fields[String(text[keyRange])] = String(text[valueRange])
        }
        return fields
    }

    // MARK: vehicles/*

    private func routeVehicles(method: String, parts: [String], json: DemoJSON, body: Data?, now: Date) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        // Solicitudes por aprobar y dar de alta unidades (`DemoFixtures+PorRol`).
        if let porRol = routeVehiculosPorRol(method: method, parts: parts, json: json) {
            return reply(porRol.payload, status: porRol.status)
        }
        // Captura guiada, bloque «Vehículo» y bandeja «Revisión» (`DemoFixtures+VehiculosRevision`).
        if let revision = routeVehiculosRevision(method: method, parts: parts, json: json) {
            return reply(revision.payload, status: revision.status)
        }
        if method == "GET", sub == "mis-vehiculos" { return reply(fxVehicles()) }
        // Quién trae cada unidad y lo que se mueve entre pedir y devolver (`DemoFixtures+Prestamos`).
        if let prestamo = routePrestamos(method: method, parts: parts) {
            return reply(prestamo.payload, status: prestamo.status)
        }
        if method == "GET", sub == "flotilla" { return reply(fxFlotilla()) }
        if sub == "ficha" {
            if method == "GET", parts.count > 2, parts[2] == "flotilla" { return reply(fxFlotillaMes()) }
            if method == "GET" { return reply(fxFichaVehiculo()) }
            if parts.count > 2, parts[2] == "leer-foto" {
                return reply(multipartFields(body)["tipo"] == "TICKET" ? fxTicketLeido() : fxTableroLeido())
            }
            if parts.count > 3, parts[3] == "servicios" || parts[3] == "documentos" {
                return reply(fxMantenimiento(parts: parts, json: json, campos: multipartFields(body)))
            }
            // La carga guardada: el demo no lleva historial de cargas.
            return empty()
        }
        if method == "POST" {
            if parts.count == 1 {
                // Solicitud nueva.
                vehicleRequests.append(dj([
                    "id": 90 + vehicleRequests.count,
                    "nombreVehiculo": "Vehículo solicitado",
                    "placasVehiculo": "DEM-000-Z",
                    "estatusAprobacion": "Pendiente",
                    "entregaEstatus": "",
                    "fechaInicioSolicitada": json["fechaInicioSolicitada"] as? String ?? DemoClock.iso(now),
                    "fechaFinSolicitada": json["fechaFinSolicitada"] as? String ?? DemoClock.iso(now),
                ]))
                return empty()
            }
            // Salida o regreso con check list.
            let last = parts.last ?? ""
            if last == "end-use" || last == "return" { vehicleAssigned = false }
            return empty()
        }
        return empty()
    }

    // MARK: ventas/*

    private func routeClients(method: String, parts: [String], query: [String: String], json: DemoJSON) -> DemoReply {
        guard parts.count >= 2, parts[1] == "clientes" else { return empty() }
        if parts.count == 2 {
            if method == "GET" { return reply(fxClients(sector: query["sector"])) }
            if method == "POST" { return createClient(json) }
            return empty()
        }
        let sub = parts[2]
        if method == "GET", sub == "permisos" { return reply(fxClientPermissions()) }
        if method == "GET", sub == "fiscal-lookup" {
            return reply(dj([
                "validation": dj(["rfc": query["rfc"] ?? "", "valid": true, "type": "MORAL", "errors": [String]()]),
                "regimes": [dj(["code": "601", "name": "General de Ley Personas Morales"])],
                "suggestedRegime": "601",
                "message": "Datos de ejemplo.",
            ]))
        }
        guard let id = Int(sub) else { return empty() }
        if method == "GET" { return reply(fxClient(id)) }
        if method == "POST", parts.count >= 4, parts[3] == "sectors" {
            // No se guarda el sector nuevo: se devuelve la ficha tal cual.
            return reply(fxClient(id))
        }
        if method == "POST", parts.count >= 4, parts[3] == "provision-service-client" {
            let servicio = allClients.first(where: { $0.id == id })?.serviceId ?? id + 1000
            return reply(dj(["serviceClient": dj(["id": servicio])]))
        }
        return reply(fxClient(id))
    }

    private func createClient(_ json: DemoJSON) -> DemoReply {
        nextClientId += 1
        let id = nextClientId
        let name = (json["name"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let sectors = (json["sectors"] as? [String]) ?? ["PROYECTO"]
        let client = DemoClient(
            id: id,
            serviceId: id + 1000,
            name: name.isEmpty ? "Cliente nuevo" : name,
            legalName: json["legalName"] as? String ?? name,
            taxId: json["taxId"] as? String ?? "",
            sectors: sectors.isEmpty ? ["PROYECTO"] : sectors,
            ownerId: DemoMode.meId,
            city: "Puebla, Pue."
        )
        extraClients.append(client)
        return reply(clientJSON(client))
    }

    // MARK: users/*

    private func routeUsers(method: String, parts: [String], json: DemoJSON, now: Date) -> DemoReply {
        let sub = parts.count > 1 ? parts[1] : ""
        // Altas, bajas y accesos (`DemoFixtures+Personal`).
        if let personal = fxPersonal(method: method, parts: parts) { return reply(personal) }
        // Las cuentas (`DemoFixtures+Usuarios`).
        if sub.isEmpty, method == "GET" { return reply(fxCuentas(now: now)) }
        // A quién se le puede asignar (`DemoFixtures+Formatos`).
        if sub == "assignable" { return reply(fxUsuariosAsignables()) }
        if sub == "profile" {
            if method == "PATCH" {
                for (key, value) in json {
                    if let text = value as? String { profileFields[key] = text }
                }
                return reply(dj(["ok": true]))
            }
            return reply(fxProfileMe())
        }
        return empty()
    }
}

/// Rango `desde`/`hasta` de los KPIs (7 días si no vienen).
private enum ConsoleHelpersFallback {
    static func range(_ query: [String: String]) -> (desde: String, hasta: String) {
        if let desde = query["desde"], let hasta = query["hasta"] { return (desde, hasta) }
        let fallback = CoreExtrasFormato.rango(dias: 7)
        return (query["desde"] ?? fallback.desde, query["hasta"] ?? fallback.hasta)
    }
}
