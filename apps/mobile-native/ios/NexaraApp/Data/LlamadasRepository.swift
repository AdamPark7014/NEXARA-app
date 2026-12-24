import Foundation

// Llamadas y videollamadas (16-12-2026). Espejo de `apps/api/src/llamadas/llamadas.controller.ts`, de
// `apps/web/lib/llamadas-api.ts` y de `LlamadasApi.kt`. La regla de quién entra, a quién le suena y qué se graba
// vive en el servidor; la app solo la consume. Todo opcional: un campo que el servidor deje de mandar no tumba la
// pantalla. Sin cola sin conexión: contestar o colgar tarde sería un error.

struct LlamadasEstadoDto: Decodable {
    let activo: Bool?
    let video: Bool?
    let minuta: Bool?
}

struct LlamadaPaseDto: Decodable, Equatable {
    let url: String?
    let token: String?
}

struct LlamadaYoDto: Decodable, Equatable {
    let estado: String?
    let rol: String?
    let nota: String?
}

struct LlamadaParticipanteDto: Decodable, Equatable, Identifiable {
    let id: Int64?
    let userId: Int64?
    let nombre: String?
    let puesto: String?
    let foto: String?
    let rol: String?
    let estado: String?
    /// La empresa de quien entró con el enlace de invitados.
    var empresa: String? = nil

    var idEstable: String { "\(id ?? -1)" }
}

/// Un turno de lo que el cliente habló con el asistente antes de que se la pasaran a una persona.
struct LlamadaTurnoDto: Decodable, Equatable {
    /// `cliente` o el asistente.
    let rol: String?
    let texto: String?
}

struct LlamadaDto: Decodable, Equatable, Identifiable {
    let id: Int64?
    /// INTERNA · CLIENTE · REUNION
    let origen: String?
    /// SOPORTE · COMERCIAL · DIRECCION
    let carril: String?
    /// RECEPCION · SONANDO · EN_CURSO · TERMINADA · PERDIDA
    let estado: String?
    let video: Bool?
    let motivo: String?
    let ticketFolio: String?
    let cliente: String?
    let meetingId: Int64?
    let contestadaAt: String?
    let yo: LlamadaYoDto?
    let participantes: [LlamadaParticipanteDto]?
    let pase: LlamadaPaseDto?
    /// Lo que el cliente le dijo a la IA (solo en llamadas de cliente).
    var recepcion: [LlamadaTurnoDto]? = nil
}

/// Alguien del equipo para «Agregar» o «Pasar». `GET /llamadas/colegas` (16-12-2026) trae también el área de llamadas
/// donde está y si ya está en otra llamada; con un API anterior se usa `chat/colleagues` y esos campos llegan vacíos.
struct LlamadaColegaDto: Decodable, Identifiable, Equatable {
    let id: Int64?
    let nombre: String?
    let avatarUrl: String?
    var puesto: String? = nil
    /// SOPORTE · COMERCIAL · DIRECCION, o nada si no está en ninguna fila de Parámetros › Llamadas.
    var area: String? = nil
    var areaNombre: String? = nil
    var enLlamada: Bool? = nil
}

/// Un cliente que quien llama puede invitar (`GET /llamadas/clientes-invitables`, 18-12-2026): su cuenta principal.
struct ClienteInvitableDto: Decodable, Identifiable, Equatable {
    let clienteId: Int64
    let nombre: String?
    let contacto: String?
    let conPortal: Bool?
    let conCorreo: Bool?
    var id: Int64 { clienteId }
}

/// Lo que contesta «Invitar cliente»: por dónde le llegó el enlace.
struct ClienteInvitadoDto: Decodable, Equatable {
    let cliente: String?
    let link: String?
    let enSala: Bool?
    let porCorreo: Bool?
    /// El código de la sala: al invitar desde una reunión, la vuelve videollamada.
    var codigo: String? = nil
}

/// Las notas que la IA va tomando mientras hablan (`GET /llamadas/:id/grabacion`).
struct LlamadaGrabacionDto: Decodable {
    struct Nota: Decodable { let notas: Tramo? }
    struct Tramo: Decodable {
        let decisiones: [String]?
        let acuerdos: [Acuerdo]?
        let temas: [Tema]?
        let pendientes: [String]?
    }
    struct Acuerdo: Decodable { let que: String?; let responsable: String? }
    struct Tema: Decodable { let titulo: String?; let puntos: [String]? }
    let notas: [Nota]?
}

/// Resumen corto para el cliente: el borrador que sale de la minuta, y si ya se le mandó.
struct ResumenClienteDto: Decodable, Equatable {
    let llamadaId: Int64?
    let meetingId: Int64?
    let terminada: Bool?
    /// GRABANDO · CONCLUYENDO · LISTA · ERROR, o nada si no hubo grabación.
    let minuta: String?
    var enviadoAt: String?
    let borrador: String?
}

struct ResumenEnviadoDto: Decodable, Equatable {
    let enviadoAt: String?
    let carril: String?
}

struct PersonaHistorial: Decodable, Hashable {
    var userId: Int? = nil
    var foto: String? = nil
    var nombre: String? = nil
    /// CLIENTE si es el cliente que llamó.
    var rol: String? = nil
    var estado: String? = nil
}

/// Una llamada del historial, con quién estuvo y en qué va su minuta.
struct LlamadaHistorial: Decodable, Hashable, Identifiable {
    var id: Int
    /// INTERNA · CLIENTE · REUNION
    var origen: String? = nil
    var carril: String? = nil
    var estado: String? = nil
    var video: Bool? = nil
    var motivo: String? = nil
    var ticketFolio: String? = nil
    var cliente: String? = nil
    var meetingId: Int? = nil
    var inicio: String? = nil
    var contestadaAt: String? = nil
    var duracionSeg: Int? = nil
    /// Si fue la videollamada de una reunión, su título.
    var reunion: String? = nil
    var minuta: String? = nil
    /// Quien mira estuvo en ella (o le sonó).
    var yo: Bool? = nil
    var personas: [PersonaHistorial]? = nil
}

final class LlamadasRepository {
    static let shared = LlamadasRepository()
    private let api = ApiClient.shared
    private init() {}

    private struct Vacio: Encodable {}

    /// ¿Está encendido el módulo? Cualquier fallo = no (no se muestran botones de llamar).
    func activo() async -> Bool { await encendidas() == true }

    /// Igual, pero `nil` si no se pudo saber (sin señal): así no se dice que están apagadas.
    func encendidas() async -> Bool? {
        guard let data = try? await api.get("llamadas/estado"),
              let e = try? JSONDecoder().decode(LlamadasEstadoDto.self, from: data) else { return nil }
        return e.activo == true
    }

    /// ¿Las llamadas llevan minuta? (Parámetros › Llamadas). Cualquier fallo = no se anuncia.
    func minuta() async -> Bool {
        guard let data = try? await api.get("llamadas/estado"),
              let e = try? JSONDecoder().decode(LlamadasEstadoDto.self, from: data) else { return false }
        return e.minuta == true
    }

    func activas() async throws -> [LlamadaDto] {
        try JSONDecoder().decode([LlamadaDto].self, from: try await api.get("llamadas/activas"))
    }

    func llamar(_ userIds: [Int64], video: Bool) async throws -> LlamadaDto {
        struct Cuerpo: Encodable { let userIds: [Int64]; let video: Bool }
        return try JSONDecoder().decode(LlamadaDto.self, from: try await api.postJSON("llamadas", body: Cuerpo(userIds: userIds, video: video)))
    }

    func contestar(_ id: Int64) async throws -> LlamadaDto { try await accion(id, "contestar") }
    func rechazar(_ id: Int64) async throws -> LlamadaDto { try await accion(id, "rechazar") }
    func colgar(_ id: Int64) async throws -> LlamadaDto { try await accion(id, "colgar") }

    private func accion(_ id: Int64, _ que: String) async throws -> LlamadaDto {
        try JSONDecoder().decode(LlamadaDto.self, from: try await api.postJSON("llamadas/\(id)/\(que)", body: Vacio()))
    }

    func sumar(_ id: Int64, userId: Int64) async throws -> LlamadaDto {
        struct Cuerpo: Encodable { let userId: Int64 }
        return try JSONDecoder().decode(LlamadaDto.self, from: try await api.postJSON("llamadas/\(id)/sumar", body: Cuerpo(userId: userId)))
    }

    /// `directo`: sales cuando contesta. Si no, «Presentar primero»: sigues hasta despedirte.
    func pasar(_ id: Int64, userId: Int64, directo: Bool, nota: String?) async throws -> LlamadaDto {
        struct Cuerpo: Encodable { let userId: Int64; let modo: String; let nota: String? }
        let limpia = nota?.trimmingCharacters(in: .whitespacesAndNewlines)
        let cuerpo = Cuerpo(userId: userId, modo: directo ? "directo" : "presentar", nota: (limpia?.isEmpty ?? true) ? nil : limpia)
        return try JSONDecoder().decode(LlamadaDto.self, from: try await api.postJSON("llamadas/\(id)/pasar", body: cuerpo))
    }

    func pase(_ id: Int64) async throws -> LlamadaPaseDto {
        try JSONDecoder().decode(LlamadaPaseDto.self, from: try await api.get("llamadas/\(id)/pase"))
    }

    func entrarReunion(_ meetingId: Int64) async throws -> LlamadaDto {
        try JSONDecoder().decode(LlamadaDto.self, from: try await api.postJSON("llamadas/reuniones/\(meetingId)/entrar", body: Vacio()))
    }

    /// Solo los clientes que puede invitar quien pregunta (dirección, quien lleva la cuenta o quien ya lo atiende en su
    /// sala). Con un API anterior que no lo tiene, ninguno: no se ofrece la sección.
    func clientesInvitables() async -> [ClienteInvitableDto] {
        guard let data = try? await api.get("llamadas/clientes-invitables"),
              let lista = try? JSONDecoder().decode([ClienteInvitableDto].self, from: data) else { return [] }
        return lista
    }

    /// Invita a la cuenta principal del cliente a la llamada en curso: le llega el enlace a su portal y a su correo.
    func invitarCliente(_ id: Int64, clienteId: Int64) async throws -> ClienteInvitadoDto {
        struct Cuerpo: Encodable { let clienteId: Int64 }
        return try JSONDecoder().decode(ClienteInvitadoDto.self, from: try await api.postJSON("llamadas/\(id)/clientes", body: Cuerpo(clienteId: clienteId)))
    }

    /// Lo mismo desde Reuniones: además la vuelve videollamada (sin sala no hay enlace que mandar).
    func invitarClienteAReunion(_ meetingId: Int64, clienteId: Int64) async throws -> ClienteInvitadoDto {
        struct Cuerpo: Encodable { let clienteId: Int64 }
        return try JSONDecoder().decode(ClienteInvitadoDto.self, from: try await api.postJSON("llamadas/reuniones/\(meetingId)/clientes", body: Cuerpo(clienteId: clienteId)))
    }

    /// Sala de espera: deja pasar (o no) a quien llegó con el enlace.
    func admitir(_ id: Int64, participanteId: Int64, pasa: Bool) async throws -> LlamadaDto {
        struct Cuerpo: Encodable { let pasa: Bool }
        return try JSONDecoder().decode(LlamadaDto.self, from: try await api.postJSON("llamadas/\(id)/invitados/\(participanteId)", body: Cuerpo(pasa: pasa)))
    }

    /// Las que ya fueron, de la más nueva a la más vieja; `antesDe` es el id de la última que se tiene.
    func historial(antesDe: Int? = nil) async throws -> [LlamadaHistorial] {
        try ApiClient.decodeList(try await api.get("llamadas/historial", query: antesDe.map { ["antesDe": String($0)] } ?? [:]))
    }

    /// «Timbrarle otra vez» a un convocado que no ha entrado a la videollamada de su reunión.
    func timbrar(reunionId: Int, userId: Int) async throws {
        struct Cuerpo: Encodable { let userId: Int }
        _ = try await api.postJSON("llamadas/reuniones/\(reunionId)/timbrar", body: Cuerpo(userId: userId))
    }

    /// Una parte (~1 min) del audio de la llamada, para su minuta.
    func subirParte(_ id: Int64, _ parte: ParteLlamada) async throws {
        _ = try await api.uploadMultipart(
            "llamadas/\(id)/grabacion/partes",
            fields: ["parte": String(parte.numero), "inicioMs": String(parte.inicioMs), "duracionMs": String(parte.duracionMs)],
            fileField: "audio",
            fileData: parte.audio,
            fileName: "parte-\(parte.numero).m4a",
            mimeType: "audio/mp4"
        )
    }

    func notas(_ id: Int64) async throws -> [String] {
        LlamadaMinuta.notasEnVivo(try JSONDecoder().decode(LlamadaGrabacionDto.self, from: try await api.get("llamadas/\(id)/grabacion")).notas)
    }

    /// `nil` si no toca: la reunión no es una llamada de cliente, o quien mira no la atendió.
    func resumenDeReunion(_ meetingId: Int64) async -> ResumenClienteDto? {
        guard let data = try? await api.get("llamadas/reuniones/\(meetingId)/resumen-cliente") else { return nil }
        return try? JSONDecoder().decode(ResumenClienteDto.self, from: data)
    }

    func enviarResumen(_ llamadaId: Int64, texto: String, confirmarGuardia: Bool) async throws -> ResumenEnviadoDto {
        struct Cuerpo: Encodable { let texto: String; let confirmarGuardia: Bool }
        return try JSONDecoder().decode(ResumenEnviadoDto.self, from: try await api.postJSON("llamadas/\(llamadaId)/resumen-cliente", body: Cuerpo(texto: texto, confirmarGuardia: confirmarGuardia)))
    }

    /// El equipo por área y con quién está libre. Si el API todavía no tiene `llamadas/colegas`, la lista de siempre.
    func colegas() async throws -> [LlamadaColegaDto] {
        if let data = try? await api.get("llamadas/colegas"),
           let lista = try? JSONDecoder().decode([LlamadaColegaDto].self, from: data) {
            return lista
        }
        return try JSONDecoder().decode([LlamadaColegaDto].self, from: try await api.get("chat/colleagues", query: ["todos": "1"]))
    }
}
