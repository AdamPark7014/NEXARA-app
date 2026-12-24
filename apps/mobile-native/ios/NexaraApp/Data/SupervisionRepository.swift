import Foundation

// Supervisión (`apps/api/src/supervision`) — espejo de `SupervisionApi.kt` y `SupervisionRepository.kt`. Quién manda plan, quién
// lo programa y quién cierra lo decide el servidor (`rol`, `puedeEnviar`, `puedeCerrar`). Todo opcional: un campo que el
// servidor deje de mandar no tumba la pantalla.

struct PlanRenglon: Codable, Hashable, Identifiable {
    var id: String
    var personaId: Int?
    var personaNombre: String?
    var actividad: String?
    var como: String?
    var porque: String?
    var clienteId: Int?
    var clienteNombre: String?
    var proyectoId: Int?
    var proyectoNombre: String?
    /// `HH:MM`, o vacío.
    var horarioEstimado: String?
    /// `alta` · `media` · `baja`.
    var prioridad: String?
    /// La actividad que salió de este renglón; nil = falta programarlo.
    var actividadCreadaId: Int?
}

struct PersonaSupervision: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
}

struct PlanDiario: Decodable, Hashable, Identifiable {
    var id: Int
    /// `ENVIADO` · `PROGRAMADO` · `DEVUELTO`.
    var estado: String?
    var notaSupervisor: String?
    var renglones: [PlanRenglon]?
    /// Los planes propios de un supervisor llegan con sus renglones aquí.
    var renglonesJson: [PlanRenglon]?
    var autor: PersonaSupervision?
}

struct ChoqueDeHorario: Decodable, Hashable {
    var personaNombre: String?
    var horario: String?
    var count: Int?
}

struct IndicadoresPlan: Decodable, Hashable {
    var personasSinAsignacion: Int?
    var actividadesProgramadas: Int?
    var conflictosHorario: [ChoqueDeHorario]?
}

struct PlanesSupervision: Decodable {
    /// `supervisor` recibe planes; `autor` solo ve los suyos.
    var rol: String?
    var puedeEnviar: Bool?
    var puedeCerrar: Bool?
    var planes: [PlanDiario]?
    var faltantes: [PersonaSupervision]?
    var indicadores: IndicadoresPlan?
    var propios: [PlanDiario]?
}

struct ActividadDelCierre: Decodable, Hashable, Identifiable {
    var id: Int
    var titulo: String?
    var estatus: String?
}

struct PersonaCierre: Decodable, Hashable, Identifiable {
    var userId: Int
    var nombre: String?
    var programadas: Int?
    var terminadas: Int?
    var enRevision: Int?
    var noCumplidas: Int?
    var sinEmpezar: Int?
    var enCurso: Int?
    var checo: Bool?
    var retardo: Bool?
    var minutosTarde: Int?
    var falta: Bool?
    var actividades: [ActividadDelCierre]?

    var id: Int { userId }

    private enum CodingKeys: String, CodingKey {
        case userId, nombre, programadas, terminadas, checo, retardo, minutosTarde, falta, actividades
        case enRevision = "en_revision"
        case noCumplidas = "no_cumplidas"
        case sinEmpezar = "sin_empezar"
        case enCurso = "en_curso"
    }
}

struct PlanVsReal: Decodable, Hashable {
    var planificados: Int?
    var cumplidos: Int?
    var sinProgramar: Int?
}

struct ResumenCierre: Decodable, Hashable {
    var personas: [PersonaCierre]?
    var totales: [String: Int]?
}

struct CierreEntregado: Decodable, Hashable, Identifiable {
    var id: Int
    var comentario: String?
    var supervisor: PersonaSupervision?
    var resumenJson: ResumenCierre?
}

struct CierreSupervision: Decodable {
    /// `supervisor` entrega el suyo; `direccion` ve los recibidos.
    var rol: String?
    var personas: [PersonaCierre]?
    var totales: [String: Int]?
    var planVsReal: PlanVsReal?
    var cierre: CierreEntregado?
    var puedeEntregar: Bool?
    var cierres: [CierreEntregado]?
}

struct ResultadoProgramar: Decodable, Hashable {
    var renglonId: String?
    var actividadId: Int?
    var error: String?
}

/// Un proyecto o un cliente de Servicios al que se liga un renglón.
struct LigaDePlan: Hashable, Identifiable {
    var proyectoId: Int?
    var clienteId: Int?
    var nombre: String
    var detalle: String

    var id: String { proyectoId.map { "p\($0)" } ?? "c\(clienteId ?? 0)" }
}

/// Leer usa lo último guardado sin señal; mandar, programar, devolver o entregar **no se encola** (`ApiClient.isOnlineOnly`).
/// El plan que se está armando se guarda en el teléfono, por cuenta y por día, para que una llamada no lo borre.
final class SupervisionRepository {
    static let shared = SupervisionRepository()

    private init() {}

    private struct Vacio: Encodable {}

    private struct EnviarPlan: Encodable {
        let fecha: String
        let renglones: [PlanRenglon]
    }

    private struct Programar: Encodable { let renglonId: String }

    private struct Devolver: Encodable { let nota: String? }

    private struct Entregar: Encodable {
        let fecha: String
        let comentario: String?
    }

    private struct Equipo: Decodable { var equipo: [PersonaSupervision]? }

    private struct Programadas: Decodable { var resultados: [ResultadoProgramar]? }

    func planes(fecha: String) async throws -> PlanesSupervision {
        try JSONDecoder().decode(PlanesSupervision.self, from: try await ApiClient.shared.get("supervision/planes", query: ["fecha": fecha]))
    }

    func equipo() async throws -> [PersonaSupervision] {
        try JSONDecoder().decode(Equipo.self, from: try await ApiClient.shared.get("supervision/equipo")).equipo ?? []
    }

    func cierre(fecha: String) async throws -> CierreSupervision {
        try JSONDecoder().decode(CierreSupervision.self, from: try await ApiClient.shared.get("supervision/cierre", query: ["fecha": fecha]))
    }

    /// Proyectos abiertos y clientes de Servicios. El renglón lleva el cliente de Servicios, no el id del padrón de ventas.
    func ligas() async throws -> [LigaDePlan] {
        let proyectos = try await CoreRepository.shared.operationalProjects()
            .filter { $0.status != "COMPLETED" && $0.status != "CANCELLED" }
            .map { p in
                LigaDePlan(proyectoId: p.id, clienteId: nil, nombre: p.title, detalle: p.clientName.isEmpty ? "Proyecto" : "Proyecto · \(p.clientName)")
            }
        let filas = ApiClient.decodeMapList(try await ApiClient.shared.get("activities/clientes-de-servicio"))
        let clientes = filas.compactMap { fila -> LigaDePlan? in
            guard let id = ActivityParse.int(fila["serviceClientId"]), id > 0 else { return nil }
            return LigaDePlan(proyectoId: nil, clienteId: id, nombre: ActivityParse.str(fila["name"]), detalle: "Cliente de Servicios")
        }
        return proyectos + clientes
    }

    func enviarPlan(fecha: String, renglones: [PlanRenglon]) async throws {
        _ = try await enviar("plan", EnviarPlan(fecha: fecha, renglones: renglones))
    }

    func programar(planId: Int, renglonId: String) async throws {
        _ = try await enviar("plan/\(planId)/programar-renglon", Programar(renglonId: renglonId))
    }

    func programarTodo(planId: Int) async throws -> [ResultadoProgramar] {
        let data = try await enviar("plan/\(planId)/programar-todo", Vacio())
        return try JSONDecoder().decode(Programadas.self, from: data).resultados ?? []
    }

    func devolver(planId: Int, nota: String?) async throws {
        _ = try await enviar("plan/\(planId)/devolver", Devolver(nota: nota))
    }

    func entregarCierre(fecha: String, comentario: String?) async throws {
        _ = try await enviar("cierre", Entregar(fecha: fecha, comentario: comentario))
    }

    private func enviar<T: Encodable>(_ ruta: String, _ cuerpo: T) async throws -> Data {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("supervision/" + ruta, body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return data
    }

    // MARK: Borrador del plan

    private static let prefijo = "nexara.supervision.plan-"

    private func clave(_ cuenta: String, _ fecha: String) -> String { Self.prefijo + cuenta + "-" + fecha }

    func borrador(cuenta: String, fecha: String) -> [PlanRenglon]? {
        UserDefaults.standard.data(forKey: clave(cuenta, fecha)).flatMap { try? JSONDecoder().decode([PlanRenglon].self, from: $0) }
    }

    /// nil = ya no hay borrador. Los de días que ya pasaron se borran aquí mismo.
    func guardarBorrador(cuenta: String, fecha: String, renglones: [PlanRenglon]?, hoy: String) {
        let guardado = UserDefaults.standard
        for vieja in guardado.dictionaryRepresentation().keys where vieja.hasPrefix(Self.prefijo) && String(vieja.suffix(10)) < hoy {
            guardado.removeObject(forKey: vieja)
        }
        if let renglones, let data = try? JSONEncoder().encode(renglones) {
            guardado.set(data, forKey: clave(cuenta, fecha))
        } else {
            guardado.removeObject(forKey: clave(cuenta, fecha))
        }
    }
}
