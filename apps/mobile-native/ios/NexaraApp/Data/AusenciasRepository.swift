import Foundation

// Vacaciones y permisos (`apps/api/src/hr/ausencias`) — espejo de `AusenciasApi.kt`. Quién ve a quién y quién autoriza lo
// decide el servidor (`puedeAsignar`, `puedeDecidir`); la app solo ofrece lo que él dice. Todo opcional: un campo que el
// servidor deje de mandar no tumba la pantalla.

struct Ausencia: Decodable, Hashable, Identifiable {
    var id: Int
    var userId: Int?
    /// `VACATION` · `PERSONAL` · `UNPAID` · `SICK` · `BEREAVEMENT` · `MATERNITY` · `PATERNITY`.
    var tipo: String?
    var etiqueta: String?
    /// `PENDING` · `APPROVED` · `REJECTED` · `CANCELLED`.
    var estado: String?
    /// `AAAA-MM-DD`.
    var desde: String?
    var hasta: String?
    var dias: Int?
    /// Con horas es un permiso de una parte del día; sin ellas, el día completo.
    var horaDesde: String?
    var horaHasta: String?
    var motivo: String?
    var motivoRechazo: String?
    var decidio: String?
    var puedeDecidir: Bool?
}

struct MisAusencias: Decodable {
    var hoy: String?
    var vacacionesDelAnio: Int?
    var proximas: [Ausencia]?
    var anteriores: [Ausencia]?
}

struct PersonaAusencias: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
    var puedeAsignar: Bool?
}

struct CalendarioAusencias: Decodable {
    var hoy: String?
    var administra: Bool?
    var personas: [PersonaAusencias]?
    var ausencias: [Ausencia]?
    /// Lo contestado hace poco que quien mira todavía puede regresar a pendiente.
    var decididas: [Ausencia]?
    var pendientes: Int?
}

struct DiaOmitido: Decodable, Hashable {
    var nombre: String?
    var fecha: String?
    var motivo: String?
}

struct DiasDePersona: Encodable {
    let userId: Int
    let fechas: [String]
}

/// Leer usa lo último guardado sin señal; pedir, dar o decidir **no se encola** (`ApiClient.isOnlineOnly`): una solicitud que
/// sale horas después, o dos veces, es peor que saber en el momento que no se pudo.
final class AusenciasRepository {
    static let shared = AusenciasRepository()

    private init() {}

    private struct Vacio: Encodable {}

    private struct Solicitar: Encodable {
        let tipo: String
        let desde: String
        let hasta: String
        let motivo: String
        let horaDesde: String?
        let horaHasta: String?
    }

    private struct Asignar: Encodable {
        let tipo: String
        let asignaciones: [DiasDePersona]
        let motivo: String?
        let horaDesde: String?
        let horaHasta: String?
    }

    private struct Decidir: Encodable {
        let aprobar: Bool
        let motivo: String?
    }

    private struct Asignadas: Decodable {
        var omitidos: [DiaOmitido]?
    }

    func mias() async throws -> MisAusencias {
        let data = try await ApiClient.shared.get("ausencias/mias")
        return try JSONDecoder().decode(MisAusencias.self, from: data)
    }

    /// 403 si quien mira no tiene equipo ni administra.
    func calendario(desde: String, hasta: String) async throws -> CalendarioAusencias {
        let data = try await ApiClient.shared.get("ausencias/calendario", query: ["desde": desde, "hasta": hasta])
        return try JSONDecoder().decode(CalendarioAusencias.self, from: data)
    }

    func solicitar(tipo: String, desde: String, hasta: String, motivo: String, horas: HorasDePermiso?) async throws {
        _ = try await enviar("solicitar", Solicitar(
            tipo: tipo, desde: desde, hasta: hasta, motivo: motivo, horaDesde: horas?.desde, horaHasta: horas?.hasta
        ))
    }

    /// Devuelve los días que no se dieron y por qué.
    func asignar(tipo: String, asignaciones: [DiasDePersona], motivo: String?, horas: HorasDePermiso?) async throws -> [DiaOmitido] {
        let data = try await enviar("asignar", Asignar(
            tipo: tipo, asignaciones: asignaciones, motivo: motivo, horaDesde: horas?.desde, horaHasta: horas?.hasta
        ))
        return (try? JSONDecoder().decode(Asignadas.self, from: data))?.omitidos ?? []
    }

    func quitar(userId: Int, fechas: [String]) async throws {
        _ = try await enviar("quitar", DiasDePersona(userId: userId, fechas: fechas))
    }

    func decidir(id: Int, aprobar: Bool, motivo: String?) async throws {
        _ = try await enviar("\(id)/decidir", Decidir(aprobar: aprobar, motivo: motivo))
    }

    func cancelar(id: Int) async throws {
        _ = try await enviar("\(id)/cancelar", Vacio())
    }

    private func enviar<T: Encodable>(_ ruta: String, _ cuerpo: T) async throws -> Data {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("ausencias/" + ruta, body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return data
    }
}

/// De qué hora a qué hora falta (`HH:MM`).
struct HorasDePermiso: Hashable {
    var desde: String
    var hasta: String
}
