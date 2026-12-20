import Foundation

/// Reuniones en el iPhone (Adam, 12-12-2026: «el tema de reuniones no existe en la app»). Mismo contrato que
/// `ReunionesApi` en Android y `meetings/meetings.controller.ts`:
///
/// | Pantalla     | Endpoint                                              |
/// |--------------|-------------------------------------------------------|
/// | Reuniones    | `GET reuniones`                                       |
/// | Detalle      | `GET reuniones/:id` · `GET reuniones/:id/pdf`         |
/// | Mis acuerdos | `GET reuniones/mis-acuerdos` · `PATCH reuniones/mis-acuerdos/:id` |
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
}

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
}

struct ReunionBreve: Decodable, Hashable {
    var id: Int?
    var titulo: String?
    var tipo: String?
    var fecha: String?
}

struct AcuerdoReunion: Decodable, Hashable, Identifiable {
    var id: Int
    var meetingId: Int?
    var tipo: String?
    var descripcion: String?
    var estado: String?
    var responsable: PersonaBreve?
    var fechaCompromiso: String?
    var vencido: Bool?
    var diasVencido: Int?
    var meeting: ReunionBreve?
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

    func reuniones() async throws -> [ReunionFila] {
        try ApiClient.decodeList(try await api.get("reuniones"))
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
        return try ApiClient.decodeOne(try await api.patchJSON("reuniones/mis-acuerdos/\(id)", body: Cuerpo(estado: estado)))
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
