import Foundation

// Llamadas desde el portal del cliente (24-12-2026). Paridad con `LlamadaClienteApi.kt` y con la web
// (`LlamadaCliente.tsx`, `InvitacionesPortal.tsx`): «Llamar a NEXARA» (contesta el asistente y lo pasa al área) y las
// videollamadas a las que invitaron a su cuenta. Va con la sesión del portal de servicio, no con la del personal.
// Nada de esto se encola sin señal (`ApiClient.isNeverQueued`): una llamada no se guarda para después.

struct EstadoLlamadasPortalDto: Decodable {
    let activas: Bool?
    let invitaciones: [InvitacionPortalDto]?
}

struct InvitacionPortalDto: Decodable, Equatable {
    let codigo: String?
    let titulo: String?
    /// «09:30»
    let hora: String?
    let empezo: Bool?
    let termino: Bool?
}

struct LlamadaAtiendeDto: Decodable, Equatable {
    let nombre: String?
    let puesto: String?
    let foto: String?
}

struct LlamadaClienteDto: Decodable, Equatable {
    var id: Int64? = nil
    /// RECEPCION · SONANDO · EN_CURSO · TERMINADA · PERDIDA
    var estado: String? = nil
    var carril: String? = nil
    var area: String? = nil
    var video: Bool? = nil
    var atiende: [LlamadaAtiendeDto]? = nil
    var pase: LlamadaPaseDto? = nil
    /// Lo que dice el asistente (solo al contestar un turno).
    var respuesta: String? = nil
    /// Ofrecer los botones de área.
    var botones: Bool? = nil
}

struct EntradaPortalDto: Decodable {
    let participanteId: Int64?
    let clave: String?
    let codigo: String?
}

struct EstadoInvitadoDto: Decodable {
    let estado: String?
    let terminada: Bool?
    let url: String?
    let token: String?
}

final class LlamadaClienteRepository {
    static let shared = LlamadaClienteRepository()
    private let api = ApiClient.shared
    private init() {}

    private struct Vacio: Encodable {}

    private func leer<T: Decodable>(_ data: Data) throws -> T { try JSONDecoder().decode(T.self, from: data) }

    func estadoPortal() async throws -> EstadoLlamadasPortalDto { try leer(try await api.get("servicios/portal/llamadas/estado")) }

    func iniciar() async throws -> LlamadaClienteDto { try leer(try await api.postJSON("servicios/portal/llamadas", body: Vacio())) }

    func estado(_ id: Int64) async throws -> LlamadaClienteDto { try leer(try await api.get("servicios/portal/llamadas/\(id)")) }

    func decir(_ id: Int64, texto: String) async throws -> LlamadaClienteDto {
        struct Cuerpo: Encodable { let texto: String }
        return try leer(try await api.postJSON("servicios/portal/llamadas/\(id)/turno", body: Cuerpo(texto: texto)))
    }

    /// Lo que dijo, en audio: se pasa a texto en nuestro servidor. El archivo se borra del teléfono, salga bien o no.
    func decir(_ id: Int64, audio: URL) async throws -> LlamadaClienteDto {
        defer { Self.borrar(audio) }
        return try leer(try await api.uploadMultipart(
            "servicios/portal/llamadas/\(id)/turno",
            fields: [:],
            fileField: "audio",
            fileData: try Data(contentsOf: audio),
            fileName: "turno.m4a",
            mimeType: "audio/mp4"
        ))
    }

    func carril(_ id: Int64, _ carril: String) async throws -> LlamadaClienteDto {
        struct Cuerpo: Encodable { let carril: String }
        return try leer(try await api.postJSON("servicios/portal/llamadas/\(id)/carril", body: Cuerpo(carril: carril)))
    }

    func colgar(_ id: Int64) async throws { _ = try await api.postJSON("servicios/portal/llamadas/\(id)/colgar", body: Vacio()) }

    /// «Entrar a la videollamada»: pasa directo, sin sala de espera. Con lo que contesta se pide el pase de la sala.
    func entrarInvitacion(_ codigo: String) async throws -> EntradaPortalDto {
        try leer(try await api.postJSON("servicios/portal/llamadas/invitaciones/\(Self.segura(codigo))/entrar", body: Vacio()))
    }

    func estadoSala(_ codigo: String, participanteId: Int64, clave: String) async throws -> EstadoInvitadoDto {
        try leer(try await api.get("sala/\(Self.segura(codigo))/estado", query: ["p": String(participanteId), "k": clave]))
    }

    func salirDeSala(_ codigo: String, participanteId: Int64, clave: String) async throws {
        struct Cuerpo: Encodable { let p: Int64; let k: String }
        _ = try await api.postJSON("sala/\(Self.segura(codigo))/salir", body: Cuerpo(p: participanteId, k: clave))
    }

    static func borrar(_ audio: URL) { try? FileManager.default.removeItem(at: audio) }

    private static func segura(_ codigo: String) -> String {
        codigo.addingPercentEncoding(withAllowedCharacters: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))) ?? ""
    }
}
