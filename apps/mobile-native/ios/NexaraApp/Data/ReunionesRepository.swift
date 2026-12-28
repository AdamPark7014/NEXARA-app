import Foundation

/// Reuniones en el iPhone (Adam, 12-12-2026: «el tema de reuniones no existe en la app»). Mismo contrato que
/// `ReunionesApi` en Android y `meetings/meetings.controller.ts`:
///
/// | Pantalla          | Endpoint                                                          |
/// |-------------------|-------------------------------------------------------------------|
/// | Agenda y «Ahora»  | `GET reuniones/tablero`                                           |
/// | Minutas           | `GET reuniones?hasta=AAAA-MM-DD`                                  |
/// | Detalle           | `GET reuniones/:id` · `GET reuniones/:id/minuta` · `GET reuniones/:id/pdf` |
/// | Acuerdos abiertos | `GET reuniones/acuerdos/abiertos` · `PATCH reuniones/mis-acuerdos/:id` |
/// | Lecciones         | `GET reuniones/lecciones?q=`                                      |
///
/// Todo opcional: un campo que el API deje de mandar no tumba la pantalla.

/// De qué es la reunión (10.2, 18-12-2026): PROYECTO · SERVICIO · COMERCIAL · INTERNA, con la etiqueta de la API.
struct DeQueEsReunion: Decodable, Hashable {
    var destino: String?
    var id: Int?
    var nombre: String?
    var etiqueta: String?
}

struct PersonaBreve: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var avatarUrl: String? = nil
}

/// Una fila de reunión. Lo de la minuta, el medio y las personas llega desde el 24-12-2026.
struct ReunionFila: Decodable, Hashable, Identifiable {
    var id: Int
    var tipo: String?
    var titulo: String?
    var fecha: String?
    var horaInicio: String?
    var estado: String?
    var agenda: String?
    var facilitador: PersonaBreve?
    var asistentes: Int?
    var acuerdos: Int?
    var deQueEs: DeQueEsReunion? = nil
    /// GRABANDO · SIN_CONCLUIR · ESCRIBIENDO · POR_APROBAR · REPARTIENDO · APROBADA · ERROR · A_MANO, o nada.
    var minuta: String? = nil
    /// VIDEO · LLAMADA · PERSONA
    var medio: String? = nil
    var duracionMin: Int? = nil
    var enCurso: Bool? = nil
    var llamadaId: Int? = nil
    /// Hasta seis, para las caras.
    var personas: [PersonaBreve]? = nil
    /// Cuántos invitados de fuera hay.
    var deFuera: Int? = nil
}

struct ReunionBreve: Decodable, Hashable {
    var id: Int?
    var titulo: String?
    var tipo: String?
    var fecha: String?
}

/// La actividad que se creó para el responsable de un acuerdo.
struct ActividadDeAcuerdo: Decodable, Hashable {
    var id: Int?
    var anNumber: String? = nil
    var titulo: String? = nil
    var estatus: String? = nil
}

/// Lo que se le deja hacer a quien mira un acuerdo abierto.
struct PuedeAcuerdo: Decodable, Hashable {
    var mover: Bool? = nil
    var abrirReunion: Bool? = nil
    var crearActividad: Bool? = nil
}

struct AcuerdoReunion: Decodable, Hashable, Identifiable {
    var id: Int
    var meetingId: Int?
    var tipo: String?
    var descripcion: String?
    var estado: String?
    var responsableId: Int? = nil
    var responsable: PersonaBreve?
    var fechaCompromiso: String?
    var vencido: Bool?
    var diasVencido: Int?
    var meeting: ReunionBreve?
    var activity: ActividadDeAcuerdo? = nil
    /// El acuerdo se guardó pero su actividad no se pudo crear.
    var avisoActividad: String? = nil
    /// No falló: se le pidió al superior de quien solo agrega sus tareas.
    var solicitada: Bool? = nil
    /// Su actividad ya se terminó, aunque nadie marcó el acuerdo.
    var cumplidoPorActividad: Bool? = nil
    /// Solo en `acuerdos/abiertos`.
    var mio: Bool? = nil
    var puede: PuedeAcuerdo? = nil
}

struct AsistenteReunion: Decodable, Hashable {
    var id: Int?
    var userId: Int?
    var asistio: Bool?
    var user: PersonaBreve?
}

struct InvitadoExterno: Decodable, Hashable {
    var nombre: String?
    var empresa: String?
    var puesto: String?
    /// Para mandarle la minuta (el servidor lo valida).
    var correo: String? = nil
    /// Cliente invitado con su cuenta (lo pone el servidor): no se quita ni se inventa desde aquí.
    var clienteId: Int? = nil
}

/// Lo que de verdad le toca a quien mira la reunión (lo dice el servidor, no el nombre de su rol).
struct AccesoReunion: Decodable, Hashable {
    var conducir: Bool? = nil
    var videollamada: Bool? = nil
    var entrar: Bool? = nil
}

struct ReunionDetalle: Decodable, Hashable {
    var id: Int
    var tipo: String?
    var titulo: String?
    var fecha: String?
    var horaInicio: String?
    var estado: String?
    var agenda: String?
    var facilitador: PersonaBreve?
    var asistentes: [AsistenteReunion]?
    var invitadosExternos: [InvitadoExterno]?
    var acuerdos: [AcuerdoReunion]?
    /// Reunión con videollamada (llamadas, 16-12-2026): se entra desde aquí.
    var videollamada: Bool?
    var deQueEs: DeQueEsReunion? = nil
    /// Minuta a mano de la persona que condujo (se guarda al cerrar la reunión).
    var notas: String? = nil
    /// Código de la sala; con él se arma el enlace que se comparte.
    var salaCodigo: String? = nil
    /// Solo lo manda un servidor del 24-12-2026 o más nuevo; sin él se le cree al rol.
    var acceso: AccesoReunion? = nil
    /// Lo mismo que en la lista: en qué va la minuta, por dónde fue y cuánto duró.
    var minuta: String? = nil
    var medio: String? = nil
    var duracionMin: Int? = nil
    var enCurso: Bool? = nil
    var llamadaId: Int? = nil
}

struct MisAcuerdos: Decodable, Hashable {
    var total: Int?
    var vencidos: Int?
    var acuerdos: [AcuerdoReunion]?
}

final class ReunionesRepository {
    static let shared = ReunionesRepository()
    private let api = ApiClient.shared
    private init() {}

    /// Las que ya pasaron, de la más nueva a la más vieja; `hasta` un día (AAAA-MM-DD), ese incluido.
    func reuniones(hasta: String? = nil) async throws -> [ReunionFila] {
        try ApiClient.decodeList(try await api.get("reuniones", query: hasta.map { ["hasta": $0] } ?? [:]))
    }

    func reunion(id: Int) async throws -> ReunionDetalle {
        try ApiClient.decodeOne(try await api.get("reuniones/\(id)"))
    }

    func misAcuerdos() async throws -> MisAcuerdos {
        try ApiClient.decodeOne(try await api.get("reuniones/mis-acuerdos"))
    }

    /// Solo el responsable: PENDIENTE → EN_PROCESO → CUMPLIDO.
    func cambiarMiAcuerdo(id: Int, estado: String) async throws -> AcuerdoReunion {
        struct Cuerpo: Encodable { let estado: String }
        let data = try await api.patchJSON("reuniones/mis-acuerdos/\(id)", body: Cuerpo(estado: estado))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return try ApiClient.decodeOne(data)
    }

    /// Con `asunto`, solo la parte de esa empresa o proyecto (una junta que tocó varios temas).
    func acta(id: Int, asunto: String? = nil) async throws -> Data {
        var consulta: [String: String] = [:]
        if let asunto = asunto?.trimmingCharacters(in: .whitespacesAndNewlines), !asunto.isEmpty {
            consulta["asunto"] = String(asunto.prefix(80))
        }
        return try await api.getBinary("reuniones/\(id)/pdf", query: consulta)
    }
}
