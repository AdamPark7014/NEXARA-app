import Foundation

/// Centro de control de Nexara Piloto (`GET control/resumen`, `apps/api/src/common/control`). Espejo de
/// `ControlApi.kt` / `ControlRepository.kt` de Android.
///
/// Solo la plataforma lo puede abrir: la API contesta 403 a cualquier otro. Cada bloque llega como
/// `{ ok: true, datos }` o `{ ok: false, error }`; uno caído no tumba a los demás. Todos los campos son
/// opcionales a propósito: una versión vieja de la app contra una API nueva (o al revés) enseña lo que
/// entiende y no se cae.
///
/// También mueve las reglas y guarda lo que en la web es «Reglas de la empresa» (parámetros, quién firma y llamadas). Nada de eso
/// se encola sin señal (`ApiClient.isOnlineOnly`): una regla que se mueve horas después cambiaría cómo trabaja la empresa sin que se note.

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
    var interruptores: SeccionControl<[InterruptorControl]>?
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
    /// Solo personas.
    var nombre: String?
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

/// Una regla de la empresa que se prende o se apaga; `fija` siempre está activa.
struct InterruptorControl: Decodable {
    var clave: String?
    var tipo: String?
    var titulo: String?
    var descripcion: String?
    var alSubir: String?
    var alBajar: String?
    var aviso: String?
    var posicion: String?
    var desde: String?
}

struct FuncionPiloto: Decodable {
    var clave: String?
    var titulo: String?
    var descripcion: String?
    var alSubir: String?
    var alBajar: String?
    var aviso: String?
    var desde: String?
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

struct AjusteControlBody: Encodable {
    let clave: String
    let posicion: String
}

/// Un valor que llega como texto (hora, lista) o como número: «15», «0.05», «10:00».
struct ValorDeParametro: Decodable, Equatable {
    let texto: String

    init(_ texto: String) { self.texto = texto }

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let n = try? c.decode(Double.self) {
            texto = ReglasControlRules.numero(n)
        } else {
            texto = (try? c.decode(String.self)) ?? ""
        }
    }
}

struct OpcionDeParametro: Decodable {
    var valor: String?
    var etiqueta: String?
}

struct ParametroEmpresa: Decodable {
    var clave: String?
    var etiqueta: String?
    var ayuda: String?
    var grupo: String?
    var tipo: String?
    var opciones: [OpcionDeParametro]?
    var porOmision: ValorDeParametro?
    var min: Double?
    var max: Double?
    var unidad: String?
    var valor: ValorDeParametro?
    var esPorOmision: Bool?
    var activo: Bool?
}

struct ValorParametroBody: Encodable { let valor: String }

struct ParametroGuardado: Decodable {
    var clave: String?
    var valor: ValorDeParametro?
    var esPorOmision: Bool?
}

struct PasoFirma: Decodable {
    var paso: Int?
    var rolKey: String?
    var etiqueta: String?
    var montoDesde: Double?
}

struct FlujoFirma: Decodable {
    var flujo: String?
    var etiqueta: String?
    var esPorOmision: Bool?
    var pasos: [PasoFirma]?
}

struct PasoFirmaBody: Encodable, Equatable {
    let rolKey: String
    let etiqueta: String
    let montoDesde: Double?
}

struct PasosFirmaBody: Encodable { let pasos: [PasoFirmaBody] }

struct TandaLlamadas: Codable, Equatable { var userIds: [Int]? }

/// Se guarda entera: lo que no se cambia viaja como llegó.
struct ConfigLlamadas: Codable, Equatable {
    var activo: Bool?
    var iaRecepcion: Bool?
    var minuta: Bool?
    var invitadosPorLink: Bool?
    var timbreSeg: Int?
    var carriles: [String: [TandaLlamadas]]?
}

struct PersonaDeLlamadas: Decodable, Equatable {
    var id: Int?
    var nombre: String?
    var isActive: Bool?
}

/// `personas`: quienes ya están en un área, también si se dieron de baja. `equipo`: a quién se puede agregar.
struct VistaConfigLlamadas: Decodable {
    var config: ConfigLlamadas?
    var puedeEditar: Bool?
    var personas: [PersonaDeLlamadas]?
    var equipo: [PersonaDeLlamadas]?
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

    private func leer<T: Decodable>(_ tipo: T.Type, _ data: Data) throws -> T {
        do { return try JSONDecoder().decode(tipo, from: data) } catch { throw ApiError.decoding(error) }
    }

    func mover(clave: String, posicion: String) async throws {
        _ = try await api.putJSON("control/ajuste", body: AjusteControlBody(clave: clave, posicion: posicion), soloEnLinea: true)
    }

    func parametros() async throws -> [ParametroEmpresa] {
        try leer([ParametroEmpresa].self, try await api.get("parametros"))
    }

    /// Vacío = valor de fábrica.
    func guardarParametro(clave: String, valor: String) async throws -> ParametroGuardado {
        try leer(ParametroGuardado.self, try await api.putJSON("parametros/\(clave)", body: ValorParametroBody(valor: valor), soloEnLinea: true))
    }

    func firmas() async throws -> [FlujoFirma] {
        try leer([FlujoFirma].self, try await api.get("reglas-aprobacion"))
    }

    /// Sin pasos = la cadena de fábrica.
    func guardarFirma(flujo: String, pasos: [PasoFirmaBody]) async throws -> FlujoFirma {
        try leer(FlujoFirma.self, try await api.putJSON("reglas-aprobacion/\(flujo)", body: PasosFirmaBody(pasos: pasos), soloEnLinea: true))
    }

    func llamadas() async throws -> VistaConfigLlamadas {
        try leer(VistaConfigLlamadas.self, try await api.get("llamadas/config"))
    }

    /// Se cambia sobre lo que hay AHORA en el servidor: así no se pisa lo que alguien ajustó mientras tanto en la web.
    func cambiarLlamadas(_ cambio: (ConfigLlamadas) -> ConfigLlamadas) async throws -> VistaConfigLlamadas {
        guard let actual = try await llamadas().config else { throw ApiError.decoding(URLError(.cannotParseResponse)) }
        return try leer(VistaConfigLlamadas.self, try await api.putJSON("llamadas/config", body: cambio(actual), soloEnLinea: true))
    }
}
