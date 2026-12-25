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
}

struct OpcionesAsignar: Decodable {
    var puede: PuedeAsignar?
    var personas: [PersonaParaAsignar]?
}

final class AsignacionesRepository {
    static let shared = AsignacionesRepository()

    private init() {}

    func opciones() async throws -> OpcionesAsignar {
        try await leer(OpcionesAsignar.self, "asignaciones/opciones")
    }

    func actividades(de usuarioId: Int) async throws -> [ActividadAsignable] {
        try await leer([ActividadAsignable].self, "asignaciones/personas/\(usuarioId)/actividades")
    }

    private func leer<T: Decodable>(_ tipo: T.Type, _ ruta: String) async throws -> T {
        let data = try await ApiClient.shared.get(ruta)
        do {
            return try JSONDecoder().decode(tipo, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
