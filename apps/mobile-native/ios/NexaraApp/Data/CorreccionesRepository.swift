import Foundation

// «Corregir»: deshacer un error, o pedir que lo deshagan, igual en cada módulo (Adam, 24-12-2026). Mismo contrato que la web
// (`lib/correcciones-api.ts`) y Android (`data/correcciones/Correcciones.kt`): qué se puede, quién y hasta cuándo lo decide
// la API; la app solo lo pinta.

/// Módulos que aceptan «Corregir» (los de la API).
enum ModuloCorreccion: String {
    case asistencia, comida, actividad, vehiculo, herramienta, kit, ticket, reunion, permiso, extra, documento, recepcion
}

struct CampoCorreccion: Decodable, Hashable {
    /// `hora`, `fecha` o `regreso` (la segunda hora): también es el nombre con el que viaja.
    var clave: String?
    var tipo: String?
    var etiqueta: String?
    var obligatorio: Bool?
    var valor: String?
}

struct OpcionCorreccion: Decodable, Hashable {
    var clave: String?
    var titulo: String?
    var detalle: String?
    var boton: String?
    var destructiva: Bool?
    /// `directo` se aplica al momento; `pedir` se manda a quien puede hacerlo.
    var modo: String?
    var aQuien: String?
    var pideMotivo: Bool?
    var campos: [CampoCorreccion]?
}

struct SolicitudCorreccion: Decodable, Hashable {
    var id: Int?
    var titulo: String?
    /// `pendiente`, `aplicada`, `rechazada`, `cancelada` o `vencida`.
    var estado: String?
    var motivo: String?
    var respuesta: String?
}

struct Correcciones: Decodable, Hashable {
    var titulo: String?
    var motivoMinimo: Int?
    var opciones: [OpcionCorreccion]?
    var solicitudes: [SolicitudCorreccion]?
}

struct CorregirCuerpo: Encodable, Equatable {
    let clave: String
    var motivo: String?
    var hora: String?
    var fecha: String?
    var regreso: String?
}

struct ResultadoCorreccion: Decodable {
    var estado: String?
    var mensaje: String?
}

/// Todas las escrituras son SOLO EN LÍNEA (`ApiClient.isOnlineOnly`): encoladas caerían sobre un registro que ya cambió.
final class CorreccionesRepository {
    static let shared = CorreccionesRepository()
    private let api = ApiClient.shared
    private init() {}

    func ver(_ modulo: ModuloCorreccion, registro: String) async throws -> Correcciones {
        let data = try await api.get("correcciones/\(modulo.rawValue)/\(registro)")
        return try JSONDecoder().decode(Correcciones.self, from: data)
    }

    /// 400 = falta motivo u hora; 409 = alguien ya lo cambió; 404 = no es suyo. Devuelve lo que dijo el servidor.
    func corregir(_ modulo: ModuloCorreccion, registro: String, cuerpo: CorregirCuerpo) async throws -> String {
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON("correcciones/\(modulo.rawValue)/\(registro)", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        let mensaje = (try? JSONDecoder().decode(ResultadoCorreccion.self, from: data))?.mensaje ?? ""
        return mensaje.isEmpty ? "Listo" : mensaje
    }

    func cancelar(_ id: Int) async throws {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON("correcciones/solicitudes/\(id)/cancelar", body: Vacio())
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
