import Foundation

/// Alta de proyecto (`POST proyectos`) y lo que necesita: el cliente, activarlo en operación y sus cotizaciones. Nada se encola sin
/// conexión: hace falta la respuesta para seguir.
enum NuevoProyectoRepository {
    typealias Reglas = NuevoProyectoReglas

    struct Parecido: Decodable, Identifiable, Equatable {
        let id: Int
        var nombre: String?
    }

    enum Falla: LocalizedError {
        case sinActivar(String)

        var errorDescription: String? {
            switch self {
            case .sinActivar(let nombre):
                return "No se pudo activar a \(nombre) en operación. Pídelo a administración o elige otro cliente."
            }
        }
    }

    private struct AltaDeCliente: Encodable {
        let name: String
        let status = "Activo"
        let tipo = "PROYECTO"
        let altaProyecto = true
        var reutilizarId: Int?
        var confirmarNuevo: Bool?
    }

    static func clientes() async throws -> [Reglas.Cliente] {
        try await ClientesRepository.shared.list(sector: .proyecto)
            .map(cliente)
            .sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
    }

    /// ¿Puede crear un proyecto desde la actividad? Si no se pudo preguntar, o el servidor es anterior, se ofrece y él decide.
    static func puedeCrear() async -> Bool {
        struct Permisos: Decodable { var puedeCrearProyecto: Bool? }
        guard let data = try? await ApiClient.shared.get("ventas/clientes/permisos") else { return true }
        return (try? JSONDecoder().decode(Permisos.self, from: data))?.puedeCrearProyecto != false
    }

    static func parecidos(_ nombre: String) async throws -> [Parecido] {
        struct Respuesta: Decodable { var parecidos: [Parecido]? }
        let data = try await ApiClient.shared.postJSON("ventas/clientes/parecidos", body: ["nombre": nombre], soloEnLinea: true)
        return try JSONDecoder().decode(Respuesta.self, from: data).parecidos ?? []
    }

    /// Alta rápida con solo el nombre. `usar`: uno que ya existe; `esOtro`: se vieron los parecidos y es distinto.
    static func altaDeCliente(_ nombre: String, usar: Int? = nil, esOtro: Bool = false) async throws -> Reglas.Cliente {
        let cuerpo = AltaDeCliente(name: nombre, reutilizarId: usar, confirmarNuevo: esOtro ? true : nil)
        let data = try await ApiClient.shared.postJSON("ventas/clientes", body: cuerpo, soloEnLinea: true)
        return cliente(try JSONDecoder().decode(CoreSalesClient.self, from: data))
    }

    /// Activa al cliente en operación si hacía falta y crea el proyecto. Contesta su id.
    static func crear(_ b: Reglas.Borrador) async throws -> Int {
        guard let cliente = b.cliente else { throw Falla.sinActivar("ese cliente") }
        var servicio = cliente.servicioId
        if servicio == nil { servicio = try await ClientesRepository.shared.provisionServiceClient(id: cliente.id) }
        guard let servicio else { throw Falla.sinActivar(cliente.nombre) }
        let cuerpo = Reglas.cuerpo(b, clienteServicioId: servicio)
        struct Creado: Decodable { let id: Int }
        let data = try await ApiClient.shared.postJSON("proyectos", body: cuerpo, soloEnLinea: true)
        return try JSONDecoder().decode(Creado.self, from: data).id
    }

    /// Solo nombre y cliente, desde «Nueva actividad». Contesta el proyecto listo para elegirse.
    static func altaRapida(titulo: String, cliente: Reglas.Cliente) async throws -> CoreProjectOption {
        struct Cuerpo: Encodable { let title: String; let salesClientId: Int }
        let cuerpo = Cuerpo(title: titulo.trimmingCharacters(in: .whitespacesAndNewlines), salesClientId: cliente.id)
        let data = try await ApiClient.shared.postJSON("operational-projects/alta-rapida", body: cuerpo, soloEnLinea: true)
        guard let creado = CoreRepository.proyecto(ConsoleHelpers.decodeMap(data)) else {
            throw ApiError.http(502, "El proyecto se creó, pero no se pudo elegir. Vuelve a abrir la actividad.")
        }
        return creado
    }

    /// Lo que no era obra pasa a la parte comercial del mismo cliente, con lo suyo; el proyecto queda cancelado. Solo dirección general.
    static func pasarAComercial(_ id: Int) async throws -> PasadoAComercial {
        let data = try await ApiClient.shared.postJSON("operational-projects/\(id)/pasar-a-comercial", body: [String: String](), soloEnLinea: true)
        return try ApiClient.decodeOne(data)
    }

    private static func cliente(_ c: CoreSalesClient) -> Reglas.Cliente {
        let nombre = c.name.trimmingCharacters(in: .whitespacesAndNewlines)
        return Reglas.Cliente(
            id: c.id, nombre: nombre.isEmpty ? "Cliente \(c.id)" : nombre, servicioId: c.serviceClientId, razonSocial: c.legalName
        )
    }
}

struct PasadoAComercial: Decodable, Equatable {
    struct Cliente: Decodable, Equatable { var nombre: String? }
    struct Movidas: Decodable, Equatable {
        var actividades: Int?
        var cotizaciones: Int?
        var documentos: Int?
        var reuniones: Int?
    }

    var clienteFinal: Cliente?
    var movidas: Movidas?
}
