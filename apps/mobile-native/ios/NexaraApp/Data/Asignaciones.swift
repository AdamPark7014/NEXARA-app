import Foundation

/// Asignar sin que lo pidan: qué puede asignar quien mira, a quién y a qué actividad. La regla vive en `apps/api/src/asignaciones`.
/// Espejo de `AsignacionesApi.kt` y `AsignacionesRepository.kt`.

struct PuedeAsignar: Decodable, Hashable {
    var vehiculo: Bool?
    var viatico: Bool?
    var herramienta: Bool?
    var material: Bool?
}

struct PersonaParaAsignar: Decodable, Identifiable, Hashable {
    var id: Int
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
}

/// Una actividad abierta de la persona. `de` es el proyecto o el cliente.
struct ActividadAsignable: Decodable, Identifiable, Hashable {
    var id: Int
    var folio: String?
    var titulo: String?
    var fecha: String?
    var de: String?
    var proyectoId: Int?
    /// Quién la hace y si ya terminó: solo al buscar para ligar un gasto.
    var responsable: String?
    var terminada: Bool?
}

/// Lo que ya tiene asignado una actividad. Los textos llegan listos de la API; `tipo` es `viatico`, `herramienta` o `material`.
struct RecursoAsignado: Decodable, Hashable {
    var tipo: String?
    var id: Int
    var titulo: String?
    var detalle: String?
    var estado: String?
    var tono: String?
}

struct OpcionesAsignar: Decodable {
    var puede: PuedeAsignar?
    var personas: [PersonaParaAsignar]?
    /// A quién se le pide la actividad que falta.
    var solicitarA: PersonaParaAsignar?
}

final class AsignacionesRepository {
    static let shared = AsignacionesRepository()

    private init() {}

    func opciones() async throws -> OpcionesAsignar {
        try await leer(OpcionesAsignar.self, "asignaciones/opciones")
    }

    func recursos(de actividadId: Int) async throws -> [RecursoAsignado] {
        try await leer([RecursoAsignado].self, "asignaciones/actividades/\(actividadId)/recursos")
    }

    func actividades(de usuarioId: Int) async throws -> [ActividadAsignable] {
        try await leer([ActividadAsignable].self, "asignaciones/personas/\(usuarioId)/actividades")
    }

    /// Para ligar un viático o un vehículo: entre todas o solo entre las mías, lo decide la API. `terminadas` suma lo que cerró hace poco.
    func buscarActividades(_ texto: String, terminadas: Bool) async throws -> [ActividadAsignable] {
        var query: [String: String] = [:]
        let buscado = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        if !buscado.isEmpty { query["buscar"] = buscado }
        if terminadas { query["terminadas"] = "1" }
        return try await leer([ActividadAsignable].self, "asignaciones/actividades", query: query)
    }

    /// La actividad que falta se le pide a quien la crea; llega como cualquier solicitud del equipo.
    func solicitarActividad(a id: Int, trabajo: String, nota: String) async throws {
        let detalle = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        try await SolicitudesCompanerosRepository.shared.pedir(
            a: id,
            titulo: String("Crear actividad: \(trabajo.trimmingCharacters(in: .whitespacesAndNewlines))".prefix(200)),
            detalle: detalle.isEmpty ? "La necesito para ligar un viático o un vehículo." : detalle
        )
    }

    private func leer<T: Decodable>(_ tipo: T.Type, _ ruta: String, query: [String: String] = [:]) async throws -> T {
        let data = try await ApiClient.shared.get(ruta, query: query)
        do {
            return try JSONDecoder().decode(tipo, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
