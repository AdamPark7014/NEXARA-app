import Foundation

/// Motivos de los avisos insistentes (Adam, 03-12-2026). Espejo de `MotivosAvisoApi.kt` / `MotivosAvisoRepository.kt`
/// de Android y de `attendance/motivos-aviso.controller.ts`: la lista, el rechazo de excusas y quién decide viven en
/// la API; la app solo pinta y enseña el error tal cual. Sin cola sin conexión: el motivo se manda en el momento.

// MARK: - DTOs

struct CategoriaMotivo: Decodable, Identifiable, Equatable {
    var clave: String
    var etiqueta: String
    var pideAutorizo: Bool?
    var pausaMaxMin: Int?
    var detalleMinimo: Int?
    var id: String { clave }
}

struct MotivoAviso: Decodable, Identifiable, Equatable {
    var id: Int
    var userId: Int?
    var persona: String?
    var fecha: String?
    /// `sin_entrada` | `sin_actividad`
    var aviso: String
    var categoria: String?
    var etiqueta: String
    var detalle: String
    var hasta: String?
    /// `pendiente` | `aceptado` | `objetado`
    var estado: String
    var nota: String?
}

private struct NuevoMotivo: Encodable {
    let aviso: String
    let categoria: String
    let detalle: String
}

private struct DecisionMotivo: Encodable {
    let decision: String
    let nota: String?
}

// MARK: - Reglas de pantalla (Android `MotivosAvisoRules`)

enum MotivosAvisoRules {
    static let sinEntrada = "sin_entrada"
    static let sinActividad = "sin_actividad"
    static let detalleMinimo = 15

    /// Qué aviso aplica hoy según su jornada: sin entrada; en jornada, sin actividad; ya salió, ninguno.
    static func avisoDelDia(esHoy: Bool, jornadaAbierta: Bool, hayEntrada: Bool) -> String? {
        guard esHoy else { return nil }
        if jornadaAbierta { return sinActividad }
        if !hayEntrada { return sinEntrada }
        return nil
    }

    /// El motivo de hoy que sigue callando ese aviso: pendiente o aceptado y sin vencer.
    static func vigente(_ mios: [MotivoAviso], aviso: String, ahora: Date = Date()) -> MotivoAviso? {
        mios.first { m in
            guard m.aviso == aviso, m.estado == "pendiente" || m.estado == "aceptado" else { return false }
            guard let hasta = m.hasta else { return true }
            guard let fin = fecha(hasta) else { return true }
            return fin > ahora
        }
    }

    /// «No puedo iniciar una actividad» sobra mientras hay una corriendo.
    static func seOfrece(_ aviso: String, conActividadEnCurso: Bool) -> Bool { aviso != sinActividad || !conActividadEnCurso }

    static func boton(_ aviso: String) -> String {
        aviso == sinEntrada ? "Hoy no entro: dejar motivo" : "No puedo iniciar una actividad: dejar motivo"
    }

    static func titulo(_ aviso: String) -> String {
        aviso == sinEntrada ? "¿Por qué no registras entrada hoy?" : "¿Por qué no tienes una actividad en curso?"
    }

    static func textoVigente(_ m: MotivoAviso, hora: (String) -> String) -> String {
        let estado = m.estado == "aceptado" ? "aceptado por tu jefe" : "pendiente de que tu jefe lo revise"
        let pausa = m.hasta.map { " Los avisos se pausan hasta las \(hora($0))." } ?? " Los avisos de hoy se pausan."
        return "Motivo registrado: \(m.etiqueta) (\(estado)).\(pausa)"
    }

    static func minimo(_ c: CategoriaMotivo?) -> Int { c?.detalleMinimo ?? detalleMinimo }

    /// 16-12-2026: «no me asignan nada» con pendientes abiertos no justifica; la API responde 400 `SIN_ASIGNAR` con
    /// sus pendientes en el mensaje. La hoja lo enseña tal cual y ofrece ir a sus actividades.
    static let codigoSinAsignar = "SIN_ASIGNAR"

    static func esSinAsignar(_ error: Error) -> Bool {
        guard let api = error as? ApiError, case let .http(codigo, cuerpo) = api, codigo == 400 else { return false }
        return (cuerpo ?? "").contains(codigoSinAsignar)
    }

    static func fecha(_ iso: String) -> Date? {
        let conFraccion = ISO8601DateFormatter()
        conFraccion.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return conFraccion.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
    }
}

// MARK: - Repositorio

final class MotivosAvisoRepository {
    private let api = ApiClient.shared
    private let decoder = JSONDecoder()

    func catalogo() async throws -> [String: [CategoriaMotivo]] {
        try decoder.decode([String: [CategoriaMotivo]].self, from: try await api.get("attendance/motivos-aviso/catalogo"))
    }

    func mios() async throws -> [MotivoAviso] {
        try decoder.decode([MotivoAviso].self, from: try await api.get("attendance/motivos-aviso/mios"))
    }

    func registrar(aviso: String, categoria: String, detalle: String) async throws -> MotivoAviso {
        let data = try await api.postJSON(
            "attendance/motivos-aviso",
            body: NuevoMotivo(aviso: aviso, categoria: categoria, detalle: detalle)
        )
        return try decoder.decode(MotivoAviso.self, from: data)
    }

    func porDecidir() async throws -> [MotivoAviso] {
        try decoder.decode([MotivoAviso].self, from: try await api.get("attendance/motivos-aviso/por-decidir"))
    }

    func decidir(id: Int, decision: String, nota: String? = nil) async throws {
        _ = try await api.postJSON("attendance/motivos-aviso/\(id)/decidir", body: DecisionMotivo(decision: decision, nota: nota))
    }
}
