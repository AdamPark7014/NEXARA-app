import Foundation

/// Proyecto operativo para el selector del formulario (`GET operational-projects`).
struct CoreProjectOption: Identifiable, Hashable {
    let id: Int
    let title: String
    let status: String
    let clientId: Int?
    let clientName: String
    var startDate: String? = nil
    var endDate: String? = nil
}

/// Cliente del padrón por sector (`GET ventas/clientes?sector=`). La actividad
/// guarda el cliente de servicio ligado (`serviceClientId`).
struct CoreSectorClientOption: Identifiable, Hashable {
    let salesClientId: Int
    let serviceClientId: Int
    let name: String

    var id: Int { salesClientId }
}

/// Alta de actividad con los mismos campos que `buildActivityPayload` de la web.
struct CoreActivityCreateBody: Encodable {
    let titulo: String
    let indicaciones: String?
    let prioridad: String
    let activityType: String
    let ticketType: String
    let ticketTypeCustom: String?
    let workType: String
    var projectId: Int?
    var clientId: Int?
    let responsableId: Int
    let tiempoEstimadoMin: Int?
    let tiempoMaximoMin: Int?
    let fechaInicio: String?
    /// Día + «Entregar a más tardar» si es válida; si no, día + hora de inicio (fin del día).
    let fechaEntregaEsperada: String?
    let fechaMaxima: String?
    let evidencePhotoRequired: Int
    let coreKind: String
    let assignmentCharge: String?
    /// `BASICA`…`CRITICA`. Al crear solo viajan si hay valor (los nil no se codifican).
    let complejidad: String?
    let complejidadSugerida: String?
    let estatus: String
    let creadoPorId: Int
    /// Tiempo estándar al asignar a otro (`CoreTiempoEstandar.Envio`). Cada uno viaja solo si se
    /// calculó (los nil no se codifican); sin total, la API completa el estándar.
    var unidades: CoreTiempoEstandar.Unidades? = nil
    var tiempoEstandarMin: Int? = nil
    var estandarDesglose: [CoreTiempoEstandar.Concepto]? = nil
    /// Solo si quien asigna puso otro tiempo con un motivo válido.
    var estandarCambiadoMotivo: String? = nil
    /// «INTERNO»: traslado de oficina, sin proyecto ni cliente (API 4207f56). nil en todo lo demás.
    var trasladoDe: String? = nil
    /// Tipo del modelo único (`proyectos.levantamiento`…, 18-12-2026); la API vieja lo ignora.
    var tipoClave: String? = nil
    /// Sistema de la actividad (API 96ec38a97): uno de los ocho o `Otro: <texto>`. Solo viaja si el tipo lo pide y se
    /// eligió uno; nil no se codifica.
    var sistema: String? = nil
    /// A qué sucursal va un trabajo de campo sin proyecto (ff58df40a); los nil no se codifican.
    var branchName: String? = nil
    var branchNumber: String? = nil
    var branchCity: String? = nil
    var branchState: String? = nil
    var branchAddress: String? = nil
    /// Cotización que respalda el trabajo; la API valida que sea de la misma empresa.
    var cotizacionId: Int? = nil
    /// Cliente final de una actividad comercial, elegido por quien no ve el padrón; va en vez de `clientId`.
    var clienteFinalId: Int? = nil
    /// Fotos con nombre que propuso la IA (21-12-2026): la API las guarda como campos de evidencia al crear.
    var camposEvidencia: [CoreCampoSugerido]? = nil
}

/// Un campo de evidencia con nombre («Inicio del curso») y en qué momentos se pide la foto.
struct CoreCampoSugerido: Codable, Equatable, Hashable {
    var nombre: String
    var momentos: [String]
    var notas: String?
}

/// Lo que responde `POST ai/evidencia/sugerir`.
struct CoreEvidenciaSugerida: Equatable {
    var suficiente: Bool
    var faltan: [String]
    var campos: [CoreCampoSugerido]
    var archivo: String?
    /// `ia` o `regla` (sin IA o descripción corta).
    var origen: String?
}

/// La tabla del tiempo estándar ya leída (una vez por arranque de la app).
@MainActor
enum CoreTablaEstandarCache {
    static var tabla: CoreTiempoEstandar.Tabla?
}

/// `POST me/activities/tiempo-calculado` (29-10): lo que lee el sistema para fijar el tiempo y la
/// entrega de una autoasignación. Es también la «pregunta» de la vista previa: el mismo cuerpo da
/// lo mismo (la API guarda la lectura 30 min), así que no se vuelve a pedir.
struct CoreTiempoCalculadoBody: Encodable, Hashable {
    let titulo: String
    let indicaciones: String?
    let coreKind: String
    let ticketType: String?
    let ticketTypeCustom: String?
    /// ISO del inicio; sin agenda no se manda y la API no calcula la entrega.
    let fechaInicio: String?
}

extension CoreTiempoCalculado {
    /// Respuesta de `POST me/activities/tiempo-calculado`; lo que falte queda vacío.
    init(map: [String: Any]) {
        let filas = map["desglose"] as? [[String: Any]] ?? []
        let complejidad = ActivityParse.str(map["complejidad"])
        let entrega = ActivityParse.str(map["fechaEntregaEsperada"])
        self.init(
            tiempoEstandarMin: ActivityParse.double(map["tiempoEstandarMin"]),
            desglose: filas.map { fila in
                Concepto(concepto: ActivityParse.str(fila["concepto"]), minutos: ActivityParse.double(fila["minutos"]))
            },
            supuestos: (map["supuestos"] as? [Any] ?? []).compactMap { $0 as? String },
            complejidad: complejidad.isEmpty ? nil : complejidad,
            fechaEntregaEsperada: entrega.isEmpty ? nil : entrega
        )
    }
}

extension CoreTiemposTipicos {
    /// Respuesta de `GET ai/complejidad/tiempos`; lo que falte cuenta como «sin anteriores».
    init(map: [String: Any]) {
        func tipico(_ value: Any?) -> CoreTipico {
            let row = value as? [String: Any] ?? [:]
            let mediana: Int? = ActivityParse.double(row["medianaMin"]).flatMap { $0.isFinite && $0 >= 0 ? Int($0.rounded()) : nil }
            return CoreTipico(muestras: ActivityParse.int(row["muestras"]) ?? 0, medianaMin: mediana)
        }
        let niveles = map["porComplejidad"] as? [String: Any] ?? [:]
        var porComplejidad: [CoreComplejidad: CoreTipico] = [:]
        for nivel in CoreComplejidad.allCases {
            porComplejidad[nivel] = tipico(niveles[nivel.rawValue])
        }
        let clave = ActivityParse.str(map["clave"])
        self.init(clave: clave.isEmpty ? nil : clave, total: tipico(map["total"]), porComplejidad: porComplejidad)
    }
}

extension CoreRepository {
    /// AN sugerido; vacío si no se pudo calcular (el API lo asigna al guardar).
    func nextActivityNumber() async -> String {
        guard let data = try? await ApiClient.shared.get("activities/next-an") else { return "" }
        return ConsoleHelpers.mapStr(ConsoleHelpers.decodeMap(data), "next")
    }

    func operationalProjects() async throws -> [CoreProjectOption] {
        let rows = ApiClient.decodeMapList(try await ApiClient.shared.get("operational-projects"))
        return rows.compactMap(Self.proyecto)
    }

    static func proyecto(_ row: [String: Any]) -> CoreProjectOption? {
        guard let id = ActivityParse.int(row["id"]) else { return nil }
        let client = row["client"] as? [String: Any] ?? [:]
        return CoreProjectOption(
            id: id,
            title: ActivityParse.str(row["title"]),
            status: ActivityParse.str(row["status"]),
            clientId: ActivityParse.int(client["id"]),
            clientName: ActivityParse.str(client["name"]),
            startDate: row["startDate"] as? String,
            endDate: row["endDate"] as? String
        )
    }

    /// Clientes de los sectores dados, sin repetir y solo los que ya tienen cliente de servicio.
    func sectorClients(_ sectors: [ClientSector]) async -> [CoreSectorClientOption] {
        var byId: [Int: CoreSectorClientOption] = [:]
        var order: [Int] = []
        for sector in sectors {
            var leidos = try? await ApiClient.shared.get("ventas/clientes", query: ["sector": sector.rawValue])
            // Quien no ve el padrón (un técnico) elige los de Servicios de la lista corta, como en la web (24-12-2026).
            if leidos == nil && sector == .corporativo {
                leidos = try? await ApiClient.shared.get("activities/clientes-de-servicio")
            }
            guard let data = leidos else { continue }
            for row in ApiClient.decodeMapList(data) {
                guard let salesId = ActivityParse.int(row["id"]),
                      let serviceId = ActivityParse.int(row["serviceClientId"]), serviceId > 0 else { continue }
                let legal = ActivityParse.str(row["legalName"])
                let option = CoreSectorClientOption(
                    salesClientId: salesId,
                    serviceClientId: serviceId,
                    name: legal.isEmpty ? ActivityParse.str(row["name"]) : legal
                )
                if byId[salesId] == nil { order.append(salesId) }
                byId[salesId] = option
            }
        }
        return order.compactMap { byId[$0] }
    }

    /// Los clientes de «Nueva actividad», también los que falta activar; quien no ve el padrón (403), los de la lista corta.
    /// Si una sección falla, lo que sí se leyó y qué pasó.
    func clientesDeActividad(_ sectors: [ClientSector]) async -> (opciones: [ClienteActividadReglas.Opcion], error: String?) {
        var leidos: [ClienteActividadReglas.Opcion] = []
        var falla: String?
        for sector in sectors {
            do {
                leidos += try await clientesDe(sector)
            } catch {
                falla = error.toUserMessage(fallback: "No se pudieron cargar los clientes")
            }
        }
        return (ClienteActividadReglas.ordenar(leidos), falla)
    }

    private func clientesDe(_ sector: ClientSector) async throws -> [ClienteActividadReglas.Opcion] {
        let data: Data
        do {
            data = try await ApiClient.shared.get("ventas/clientes", query: ["sector": sector.rawValue])
        } catch let ApiError.http(code, detalle) where code == 403 {
            switch sector {
            case .corporativo:
                data = try await ApiClient.shared.get("activities/clientes-de-servicio")
            case .comercial:
                let cortos = try await ApiClient.shared.get("activities/clientes-comerciales")
                return ApiClient.decodeMapList(cortos).compactMap { row in
                    ActivityParse.int(row["clienteFinalId"]).map { .init(nombre: ActivityParse.str(row["name"]), finalId: $0) }
                }
            default:
                throw ApiError.http(code, detalle)
            }
        }
        return ApiClient.decodeMapList(data).compactMap { row in
            guard let padronId = ActivityParse.int(row["id"]) else { return nil }
            let legal = ActivityParse.str(row["legalName"])
            let servicioId = ActivityParse.int(row["serviceClientId"]).flatMap { $0 > 0 ? $0 : nil }
            return .init(nombre: legal.isEmpty ? ActivityParse.str(row["name"]) : legal, servicioId: servicioId, padronId: padronId)
        }
    }

    /// `POST me/activities` (auto-asignación de encargados) o `POST activities`.
    func createCoreActivity(_ body: CoreActivityCreateBody, selfAssign: Bool) async throws -> Int {
        let data: Data
        if selfAssign {
            data = try await ApiClient.shared.postJSON("me/activities", body: body)
        } else {
            data = try await ApiClient.shared.postJSON("activities", body: body)
        }
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        let id = ConsoleHelpers.mapInt(ConsoleHelpers.decodeMap(data), "id")
        guard id > 0 else { throw CoreError.message("El servidor no devolvió la actividad creada") }
        return id
    }

    /// `GET ai/complejidad/tiempos?coreKind=&tipo=`: lo típico de ese tipo de trabajo.
    func tiemposTipicos(coreKind: String, tipo: String?) async throws -> CoreTiemposTipicos {
        var query = ["coreKind": coreKind]
        if let tipo, !tipo.isEmpty { query["tipo"] = tipo }
        let data = try await ApiClient.shared.get("ai/complejidad/tiempos", query: query)
        return CoreTiemposTipicos(map: ConsoleHelpers.decodeMap(data))
    }

    /// `POST ai/complejidad/sugerir`: la complejidad que sugiere la IA, o nil si no hay
    /// sugerencia (sin IA, título corto o sin conexión: elegir nunca depende de que responda).
    func sugerirComplejidad(
        coreKind: String,
        tipo: String?,
        titulo: String,
        indicaciones: String?
    ) async throws -> CoreSugerenciaComplejidad? {
        struct Body: Encodable {
            let coreKind: String
            let tipo: String?
            let titulo: String
            let indicaciones: String?
        }
        let notas = (indicaciones ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.postJSON(
            "ai/complejidad/sugerir",
            body: Body(
                coreKind: coreKind,
                tipo: (tipo ?? "").isEmpty ? nil : tipo,
                titulo: titulo,
                indicaciones: notas.isEmpty ? nil : notas
            )
        )
        if CoreRepository.isQueuedOffline(data) { return nil }
        guard let row = ConsoleHelpers.decodeMap(data)["sugerencia"] as? [String: Any],
              let nivel = CoreComplejidad.de(ActivityParse.str(row["complejidad"])) else { return nil }
        let cantidad = ActivityParse.int(row["cantidad"]).flatMap { $0 > 0 ? $0 : nil }
        let destino = ActivityParse.str(row["destino"]).trimmingCharacters(in: .whitespacesAndNewlines)
        return CoreSugerenciaComplejidad(
            complejidad: nivel,
            motivo: ActivityParse.str(row["motivo"]),
            cantidad: cantidad,
            destino: destino.isEmpty ? nil : destino,
            porTrabajos: CorePorTrabajos.de(row["porTrabajos"])
        )
    }

    /// `POST ai/evidencia/sugerir`: la evidencia a la medida (nombre de cada foto y qué falta en la descripción).
    /// nil sin conexión: nunca frena el formulario más allá del largo mínimo de la descripción.
    func sugerirEvidencia(tipoClave: String?, titulo: String, descripcion: String) async throws -> CoreEvidenciaSugerida? {
        struct Body: Encodable {
            let tipoClave: String?
            let titulo: String
            let descripcion: String
        }
        let data = try await ApiClient.shared.postJSON(
            "ai/evidencia/sugerir",
            body: Body(tipoClave: (tipoClave ?? "").isEmpty ? nil : tipoClave, titulo: titulo, descripcion: descripcion)
        )
        if CoreRepository.isQueuedOffline(data) { return nil }
        let map = ConsoleHelpers.decodeMap(data)
        guard !map.isEmpty else { return nil }
        let campos: [CoreCampoSugerido] = ((map["campos"] as? [[String: Any]]) ?? []).compactMap { row in
            let nombre = ActivityParse.str(row["nombre"]).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !nombre.isEmpty else { return nil }
            let momentos = (row["momentos"] as? [Any])?.map { ActivityParse.str($0) }.filter { !$0.isEmpty } ?? []
            let notas = ActivityParse.str(row["notas"]).trimmingCharacters(in: .whitespacesAndNewlines)
            return CoreCampoSugerido(nombre: nombre, momentos: momentos, notas: notas.isEmpty ? nil : notas)
        }
        let archivo = ActivityParse.str(map["archivo"]).trimmingCharacters(in: .whitespacesAndNewlines)
        return CoreEvidenciaSugerida(
            suficiente: (map["suficiente"] as? Bool) ?? false,
            faltan: ((map["faltan"] as? [Any]) ?? []).map { ActivityParse.str($0) }.filter { !$0.isEmpty },
            campos: campos,
            archivo: archivo.isEmpty ? nil : archivo,
            origen: map["origen"] as? String
        )
    }

    /// `GET ai/estandar/tabla`: la tabla del tiempo estándar. Cambia solo cuando Adam mueve
    /// tarifas: se pide una vez por arranque de la app (si falla, se vuelve a pedir la siguiente vez).
    @MainActor
    func tablaEstandar() async throws -> CoreTiempoEstandar.Tabla? {
        if let guardada = CoreTablaEstandarCache.tabla { return guardada }
        let data = try await ApiClient.shared.get("ai/estandar/tabla")
        let tabla = CoreTiempoEstandar.tabla(map: ConsoleHelpers.decodeMap(data))
        CoreTablaEstandarCache.tabla = tabla
        return tabla
    }

    /// `POST me/activities/tiempo-calculado`: vista previa de lo que el sistema fija al
    /// autoasignarse (tiempo estándar con su desglose, complejidad y entrega). Nunca entra a la
    /// cola sin conexión (`ApiClient.isNeverQueued`): sin red falla y el alta dice que se
    /// calculan al guardar.
    func tiempoCalculado(_ body: CoreTiempoCalculadoBody) async throws -> CoreTiempoCalculado? {
        let data = try await ApiClient.shared.postJSON("me/activities/tiempo-calculado", body: body)
        if CoreRepository.isQueuedOffline(data) { return nil }
        return CoreTiempoCalculado(map: ConsoleHelpers.decodeMap(data))
    }

    /// `GET users/assignable`: la hora de entrada («HH:MM») de quien va a ejecutar; nil si no tiene
    /// horario o no se pudo leer (entonces se queda la de la oficina).
    func horaEntrada(userId: Int) async -> String? {
        guard userId > 0, let data = try? await ApiClient.shared.get("users/assignable") else { return nil }
        let fila = ApiClient.decodeMapList(data).first { ActivityParse.int($0["id"]) == userId }
        let hora = ActivityParse.str(fila?["horaEntrada"])
        return hora.isEmpty ? nil : hora
    }

    /// `POST activities/:id/team` — suma a alguien al equipo con su rol e indicaciones.
    /// `horasPlan` (contrato B): el «tiempo estimado» del alta, en horas; sin valor no se manda.
    func addTeamMember(
        activityId: Int,
        userId: Int,
        rol: String,
        indicaciones: String?,
        horasPlan: Double? = nil
    ) async throws {
        struct Body: Encodable {
            let userId: Int
            let rol: String
            let indicaciones: String?
            let horasPlan: Double?
        }
        let notes = (indicaciones ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.postJSON(
            "activities/\(activityId)/team",
            body: Body(userId: userId, rol: rol, indicaciones: notes.isEmpty ? nil : notes, horasPlan: horasPlan)
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
