import Foundation

enum IncidenciasRhRepository {
    private static let api = ApiClient.shared
    private struct Vacio: Encodable {}

    /// Un servidor anterior no tiene la ruta (404) o no la abre a este rol (403).
    static func noDisponible(_ error: Error) -> Bool {
        guard case ApiError.http(let codigo, _) = error else { return false }
        return codigo == 404 || codigo == 403
    }

    static func tablero(mes: String) async throws -> TableroIncidencias {
        try ApiClient.decodeOne(try await api.get("hr/incidencias/tablero", query: ["mes": mes]))
    }

    /// Las propias y, a quien lleva gente, las de su gente.
    static func mias(mes: String) async throws -> MisIncidencias {
        try ApiClient.decodeOne(try await api.get("me/incidencias", query: ["mes": mes]))
    }

    /// Sirve a la persona, a su jefe, a RH y a dirección: `puede` cambia según quién la abre.
    static func detalle(_ id: Int) async throws -> IncidenciaDetalle {
        try ApiClient.decodeOne(try await api.get("me/incidencias/\(id)"))
    }

    static func escribirVersion(_ id: Int, _ texto: String) async throws -> IncidenciaDetalle {
        try ApiClient.decodeOne(try await api.postJSON("me/incidencias/\(id)/version", body: ["texto": texto]))
    }

    static func decidir(_ id: Int, _ cuerpo: DecidirIncidenciaBody) async throws -> IncidenciaDetalle {
        try ApiClient.decodeOne(try await api.postJSON("hr/incidencias/\(id)/decidir", body: cuerpo))
    }

    /// `autorizar` o `rechazar` (con motivo).
    static func responder(_ id: Int, _ accion: String, motivo: String? = nil) async throws -> IncidenciaDetalle {
        var cuerpo = ["accion": accion]
        if let motivo { cuerpo["motivo"] = motivo }
        return try ApiClient.decodeOne(try await api.postJSON("hr/incidencias/\(id)/direccion", body: cuerpo))
    }

    static func pedirVersion(_ id: Int) async throws -> IncidenciaDetalle {
        try ApiClient.decodeOne(try await api.postJSON("hr/incidencias/\(id)/pedir-version", body: Vacio()))
    }

    static func reabrir(_ id: Int) async throws -> IncidenciaDetalle {
        try ApiClient.decodeOne(try await api.postJSON("hr/incidencias/\(id)/reabrir", body: Vacio()))
    }
}
