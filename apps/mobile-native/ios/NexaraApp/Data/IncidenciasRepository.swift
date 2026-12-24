import Foundation

/// `activities/:id/incidencias` y `activities/:id/recomendaciones`. Todo sale en el momento o falla: registrar avisa por el
/// chat, y encolado saldría repetido o ya resuelto por otro (Android `INCIDENCIA_DE_ACTIVIDAD`).
final class IncidenciasRepository {
    static let shared = IncidenciasRepository()
    private let api = ApiClient.shared
    private init() {}

    private struct AltaIncidencia: Encodable {
        let tipo: String
        let severidad: String
        let descripcion: String
        let accionTomada: String?
        let horasPerdidas: Double?
    }

    private struct AltaRecomendacion: Encodable {
        let tipo: String
        let prioridad: String
        let descripcion: String
        let costoEstimado: Double?
    }

    private struct Resolver: Encodable { let accionTomada: String? }
    private struct Estado: Encodable { let estado: String }

    func incidencias(_ actividad: Int) async throws -> [IncidenciaActividad] {
        try ApiClient.decodeOne(try await api.get("activities/\(actividad)/incidencias"))
    }

    func recomendaciones(_ actividad: Int) async throws -> [RecomendacionActividad] {
        try ApiClient.decodeOne(try await api.get("activities/\(actividad)/recomendaciones"))
    }

    func registrarIncidencia(_ actividad: Int, tipo: String, severidad: String, descripcion: String, accion: String?, horas: Double?) async throws {
        let cuerpo = AltaIncidencia(tipo: tipo, severidad: severidad, descripcion: descripcion, accionTomada: accion, horasPerdidas: horas)
        _ = try await api.postJSON("activities/\(actividad)/incidencias", body: cuerpo, soloEnLinea: true)
    }

    func registrarRecomendacion(_ actividad: Int, tipo: String, prioridad: String, descripcion: String, costo: Double?) async throws {
        let cuerpo = AltaRecomendacion(tipo: tipo, prioridad: prioridad, descripcion: descripcion, costoEstimado: costo)
        _ = try await api.postJSON("activities/\(actividad)/recomendaciones", body: cuerpo, soloEnLinea: true)
    }

    func resolver(_ actividad: Int, incidencia: Int, accion: String?) async throws {
        _ = try await api.patchJSON("activities/\(actividad)/incidencias/\(incidencia)/resolver", body: Resolver(accionTomada: accion), soloEnLinea: true)
    }

    func reabrir(_ actividad: Int, incidencia: Int) async throws {
        _ = try await api.patchJSON("activities/\(actividad)/incidencias/\(incidencia)/reabrir", body: Resolver(accionTomada: nil), soloEnLinea: true)
    }

    func cambiarEstado(_ actividad: Int, recomendacion: Int, estado: String) async throws {
        _ = try await api.patchJSON("activities/\(actividad)/recomendaciones/\(recomendacion)", body: Estado(estado: estado), soloEnLinea: true)
    }
}
