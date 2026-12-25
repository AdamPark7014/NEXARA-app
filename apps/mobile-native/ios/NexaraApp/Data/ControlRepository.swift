import Foundation

/// Centro de control de Nexara Piloto (`GET control/resumen`, `apps/api/src/common/control`). Espejo de
/// `ControlApi.kt` / `ControlRepository.kt` de Android.
///
/// Solo la plataforma lo puede abrir: la API contesta 403 a cualquier otro. Cada bloque llega como
/// `{ ok: true, datos }` o `{ ok: false, error }`; uno caído no tumba a los demás. Todos los campos son
/// opcionales a propósito: una versión vieja de la app contra una API nueva (o al revés) enseña lo que
/// entiende y no se cae.
///
/// **Solo lectura en el teléfono.** Mover una función, activar una regla o el botón rojo se hace en la web:
/// rigen para todas las empresas y llevan un aviso largo de qué cambia. No hay cola sin conexión: no hay
/// nada que escribir.

// MARK: - DTOs

struct SeccionControl<T: Decodable>: Decodable {
    var ok: Bool?
    var datos: T?
    var error: String?

    private enum CodingKeys: String, CodingKey { case ok, datos, error }

    init(ok: Bool? = nil, datos: T? = nil, error: String? = nil) {
        self.ok = ok
        self.datos = datos
        self.error = error
    }

    /// Un bloque con forma rara se lee como caído, sin tumbar el resumen.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try? c.decode(Bool.self, forKey: .ok)
        datos = try? c.decode(T.self, forKey: .datos)
        error = try? c.decode(String.self, forKey: .error)
    }
}

struct ResumenControl: Decodable {
    var generadoAt: String?
    var hallazgos: SeccionControl<RevisionVigilante>?
    var reglas: SeccionControl<ResumenReglas>?
    var escalacion: SeccionControl<ResumenEscalacion>?
    var salud: SeccionControl<[String: CheckSalud]>?
    var funciones: SeccionControl<FuncionesPiloto>?
    var pendientes: SeccionControl<[DecisionPendiente]>?
}

struct ReglaVigilante: Decodable {
    var id: String?
    var area: String?
    var debe: String?
    /// Lo que pasa, con su número («9 personas con un rol que no coincide con su puesto»).
    var pasa: String?
    var importante: Bool?
    var estado: String?
    var rotos: Int?
    var hayMas: Bool?
    var abiertos: Int?
    var desde: String?
    /// Hasta diez registros rotos, para abrirlos aquí mismo.
    var muestra: [RegistroRoto]?
}

struct RegistroRoto: Decodable {
    var id: Int?
    var ruta: String?
}

struct RevisionVigilante: Decodable {
    var modo: String?
    var revisadoAt: String?
    var reglas: [ReglaVigilante]?
    var rotas: Int?
    var importantesRotas: Int?
    var sinDato: Int?
}

struct ConteoRegla: Decodable {
    var evaluadas: Int?
    var choques: Int?
    var aplicadas: Int?
}

struct ReglaNueva: Decodable {
    var clave: String?
    var descripcion: String?
    var modo: String?
    var dias: Int?
    var desde: String?
    var listoParaDecidir: Bool?
    var total: ConteoRegla?
}

struct ResumenReglas: Decodable {
    var todasApagadas: Bool?
    var reglas: [ReglaNueva]?
}

struct CosaAtorada: Decodable {
    var fuente: String?
    var id: Int?
    var titulo: String?
    var ruta: String?
    var horasHabiles: Double?
    var alertas: [String]?
}

struct ConfigEscalacion: Decodable {
    var horasAviso: Double?
    var horasSuperior: Double?
}

struct FuenteEscalacion: Decodable {
    var fuente: String?
    var avisa: Bool?
}

struct ResumenEscalacion: Decodable {
    var modo: String?
    var config: ConfigEscalacion?
    var fuentes: [FuenteEscalacion]?
    var atoradas: [CosaAtorada]?
}

struct CheckSalud: Decodable {
    var estado: String?
    var detalle: String?
}

struct FuncionPiloto: Decodable {
    var clave: String?
    var titulo: String?
    var descripcion: String?
    var posicion: String?
    var ilegible: Bool?
}

struct FuncionesPiloto: Decodable {
    var botonRojo: Bool?
    var funciones: [FuncionPiloto]?
}

struct DecisionPendiente: Decodable {
    var clave: String?
    var titulo: String?
    var detalle: String?
    var nota: String?
    var desde: String?
}

extension ResumenControl {
    static func leer(_ data: Data) throws -> ResumenControl {
        do {
            return try JSONDecoder().decode(ResumenControl.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}

// MARK: - Repositorio

final class ControlRepository {
    static let shared = ControlRepository()
    private let api = ApiClient.shared
    private init() {}

    func resumen() async throws -> ResumenControl {
        try ResumenControl.leer(try await api.get("control/resumen"))
    }
}
