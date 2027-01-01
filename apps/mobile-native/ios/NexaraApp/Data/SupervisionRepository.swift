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
    /// `HH:MM`. Los planes de antes pueden traer texto («en la mañana»).
    var horarioEstimado: String?
    var horarioFin: String?
    /// `alta` · `media` · `baja`.
    var prioridad: String?
    /// La actividad que salió de este renglón; nil = falta programarlo.
    var actividadCreadaId: Int?
    /// Solo en el teléfono: ya se dijo que no es de ningún proyecto ni cliente.
    var interna: Bool?
    // Lo que agrega el servidor al enseñarlo.
    var personaAvatar: String?
    /// Se programó y luego se canceló su actividad.
    var seCancelo: Bool?
    /// Tiene permiso, vacaciones o falta justificada ese día.
    var ausente: Bool?
    var choque: ChoqueDePlan?
}

/// La persona ya está ese día en otro proyecto: solo la mueven los responsables de los dos.
struct ChoqueDePlan: Codable, Hashable {
    var proyecto: String?
    var titulo: String?
    var deciden: [PersonaSupervision]?
    var resuelto: Bool?
    var negado: Bool?
    var decidio: String?
    var puedoDecidir: Bool?
}

struct PersonaSupervision: Codable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
}

struct PlanDiario: Decodable, Hashable, Identifiable {
    var id: Int
    var texto: String?
    /// `ENVIADO` · `PROGRAMADO` · `DEVUELTO`.
    var estado: String?
    var notaSupervisor: String?
    var renglones: [PlanRenglon]?
    var autorId: Int?
    var autor: PersonaSupervision?
    var supervisor: PersonaSupervision?
    var createdAt: String?
    var updatedAt: String?
    var acceso: AccesoAlPlan?
}

/// Lo que quien mira puede hacer: los botones salen de aquí, nunca del nombre del rol.
struct AccesoAlPlan: Decodable, Hashable {
    var programar: Bool?
    var devolver: Bool?
    var retomar: Bool?
    var editar: Bool?
}

struct Coordinador: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var avatarUrl: String?
    /// El estado de su plan, o `FALTA`.
    var estado: String?
    var recordadoAt: String?
}

struct PorDecidir: Decodable, Hashable {
    var planId: Int
    var autor: String?
    var renglon: PlanRenglon
}

struct PlanesSupervision: Decodable {
    /// `supervisor` recibe planes; `autor` solo ve los suyos.
    var rol: String?
    var puedeEnviar: Bool?
    var puedeCerrar: Bool?
    /// `false`: lo puede mandar, pero nadie se lo espera (reporta a dirección). API vieja = nil.
    var seEspera: Bool?
    var fecha: String?
    /// «17:00»: cuándo se le avisa a quien no ha mandado su plan.
    var horaPlan: String?
    var planes: [PlanDiario]?
    var coordinadores: [Coordinador]?
    var porDecidir: [PorDecidir]?
    var propios: [PlanDiario]?
}

struct ProyectoDePlan: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var cliente: String?
}

/// Lo que alguien ya tiene programado ese día.
struct YaTiene: Decodable, Hashable {
    var personaId: Int?
    var id: Int?
    var titulo: String?
    var inicio: String?
}

struct EquipoSupervision: Decodable {
    var equipo: [PersonaSupervision]?
    /// De otras áreas, a quienes también se les puede asignar.
    var otros: [PersonaSupervision]?
    var proyectos: [ProyectoDePlan]?
    var clientes: [PersonaSupervision]?
    var yaTienen: [YaTiene]?
}

struct ActividadDelCierre: Decodable, Hashable, Identifiable {
    var id: Int
    var titulo: String?
    var estatus: String?
    var bucket: String?
    /// Salió ese mismo día, sin venir de un plan.
    var fuera: Bool?
}

struct PersonaCierre: Decodable, Hashable, Identifiable {
    var userId: Int
    var nombre: String?
    var avatarUrl: String?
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
    var justificado: Bool?
    var actividades: [ActividadDelCierre]?

    var id: Int { userId }

    private enum CodingKeys: String, CodingKey {
        case userId, nombre, avatarUrl, programadas, terminadas, checo, retardo, minutosTarde, falta, justificado, actividades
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
    var createdAt: String?
    var supervisor: PersonaSupervision?
    var resumenJson: ResumenCierre?
}

/// Un cierre que no se ha entregado, como va en este momento.
struct CierrePendiente: Decodable, Hashable {
    var supervisor: PersonaSupervision?
    var personas: [PersonaCierre]?
    var totales: [String: Int]?
}

struct CierreSupervision: Decodable {
    /// `supervisor` entrega el suyo; `direccion` ve los recibidos.
    var rol: String?
    var horaCierre: String?
    var personas: [PersonaCierre]?
    var totales: [String: Int]?
    var planVsReal: PlanVsReal?
    var cierre: CierreEntregado?
    /// Un encargado ve cómo cerró su gente; el cierre lo entrega el supervisor general.
    var soloLectura: Bool?
    var puedeEntregar: Bool?
    var puedeCorregir: Bool?
    var cierres: [CierreEntregado]?
    var pendientes: [CierrePendiente]?
}

struct ResultadoProgramar: Decodable, Hashable {
    var renglonId: String?
    var actividadId: Int?
    var error: String?
}

struct TextoSeparado: Decodable {
    var conIa: Bool?
    var renglones: [PlanRenglon]?
}

struct Recordatorio: Decodable {
    var recordadoAt: String?
    var yaEstaba: Bool?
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
        /// Lo anota quien lo recibe, a nombre de su coordinador.
        let autorId: Int?
    }

    private struct Separar: Encodable {
        let texto: String
        let autorId: Int?
    }

    private struct Recordar: Encodable {
        let autorId: Int
        let fecha: String
    }

    private struct GuardarRenglon: Encodable { let renglon: PlanRenglon }

    private struct Mover: Encodable { let mover: Bool }

    private struct Programar: Encodable { let renglonId: String }

    private struct Devolver: Encodable { let nota: String? }

    private struct Entregar: Encodable {
        let fecha: String
        let comentario: String?
    }

    private struct Programadas: Decodable { var resultados: [ResultadoProgramar]? }

    /// Sin fecha, el siguiente día de trabajo: el servidor sabe de festivos.
    func planes(fecha: String?) async throws -> PlanesSupervision {
        try JSONDecoder().decode(
            PlanesSupervision.self,
            from: try await ApiClient.shared.get("supervision/planes", query: fecha.map { ["fecha": $0] } ?? [:])
        )
    }

    func equipo(fecha: String) async throws -> EquipoSupervision {
        try JSONDecoder().decode(EquipoSupervision.self, from: try await ApiClient.shared.get("supervision/equipo", query: ["fecha": fecha]))
    }

    func cierre(fecha: String) async throws -> CierreSupervision {
        try JSONDecoder().decode(CierreSupervision.self, from: try await ApiClient.shared.get("supervision/cierre", query: ["fecha": fecha]))
    }

    func enviarPlan(fecha: String, renglones: [PlanRenglon], autorId: Int?) async throws -> PlanDiario? {
        let data = try await enviar("plan", EnviarPlan(fecha: fecha, renglones: renglones, autorId: autorId))
        // Ya quedó mandado: si la respuesta no se entiende, no se dice que falló.
        return try? JSONDecoder().decode(PlanDiario.self, from: data)
    }

    /// Parte un texto pegado o dictado en renglones. Propone; no guarda nada.
    func separar(_ texto: String, autorId: Int?) async throws -> TextoSeparado {
        try JSONDecoder().decode(TextoSeparado.self, from: try await enviar("separar", Separar(texto: texto, autorId: autorId)))
    }

    func recordar(autorId: Int, fecha: String) async throws -> Recordatorio {
        try JSONDecoder().decode(Recordatorio.self, from: try await enviar("recordar", Recordar(autorId: autorId, fecha: fecha)))
    }

    /// Agrega el renglón al plan ya mandado, o lo corrige si su id ya está.
    func guardarRenglon(planId: Int, _ r: PlanRenglon) async throws {
        _ = try await enviar("plan/\(planId)/renglon", GuardarRenglon(renglon: r))
    }

    func quitarRenglon(planId: Int, renglonId: String) async throws {
        _ = try await enviar("plan/\(planId)/renglon/\(renglonId)/quitar", Vacio())
    }

    func mover(planId: Int, renglonId: String, si: Bool) async throws {
        _ = try await enviar("plan/\(planId)/renglon/\(renglonId)/mover", Mover(mover: si))
    }

    func retomar(planId: Int) async throws {
        _ = try await enviar("plan/\(planId)/retomar", Vacio())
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
