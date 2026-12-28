import Foundation

/// Servicios para quien gestiona (24-12-2026) — Android `ServiciosGestionApi`: clientes, sucursales, accesos al portal, viáticos,
/// estancias y los pasos del ticket que no son del técnico. Las mismas rutas que la web; quién puede lo decide la API. En los formularios
/// lo vacío va como "" y la API lo guarda como «sin dato». Nada de esto se encola sin señal (`ApiClient.isOnlineOnly`).
struct ServiciosResumen: Decodable, Hashable {
    var abiertos: Int?
    var vencenHoy: Int?
    var vencidos: Int?
    var sinAsignar: Int?
    var enSitio: Int?
    /// Resueltos que esperan su visto bueno.
    var porCerrar: Int?
}

/// `atiende`: su puesto le deja abrir Servicios, así que se le puede asignar un ticket.
struct ServicioPersona: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var atiende: Bool?
}

struct ServicioArchivado: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var prefijo: String?
    var tickets: Int?
}

struct ServicioAcceso: Decodable, Hashable {
    var correo: String?
    var activo: Bool?
    var ultimoAcceso: String?
}

struct ServicioSucursalFicha: Decodable, Hashable, Identifiable {
    var id: Int
    var clave: String?
    var nombre: String?
    var direccion: String?
    var ciudad: String?
    var estado: String?
    var contactoNombre: String?
    var contactoTelefono: String?
    var activa: Bool?
    var acceso: ServicioAcceso?
    var abiertos: Int?
    var tickets: Int?
}

struct ServicioClienteFicha: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var prefijo: String?
    var razonSocial: String?
    var rfc: String?
    var contactoNombre: String?
    var contactoCorreo: String?
    var contactoTelefono: String?
    var encargado: ServicioRef?
    var archivadoEn: String?
    var ultimoFolio: Int?
    var acceso: ServicioAcceso?
    var administraAccesos: Bool?
    /// Cuántos tickets hay en cada estado.
    var tickets: [String: Int]?
    var sucursales: [ServicioSucursalFicha]?
}

struct ServicioFolio: Decodable, Hashable {
    var id: Int?
    var folio: String?
}

struct ServicioViatico: Decodable, Hashable, Identifiable {
    var id: Int
    var persona: String?
    var categoria: String?
    var monto: Double?
    var aprobado: Double?
    var estatus: String?
    var motivo: String?
    var ticket: ServicioFolio?
}

struct ServicioEstancia: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var ciudad: String?
    var desde: String?
    var hasta: String?
    var personas: [ServicioRef]?
    var porPersona: Double?
}

struct ServicioViaticos: Decodable, Hashable {
    var viaticos: [ServicioViatico]?
    var estancias: [ServicioEstancia]?
}

struct ServicioTicketNuevo: Encodable {
    var clienteId: Int
    var sucursalId: Int?
    var titulo: String
    var descripcion: String
    /// Sin tipo ni prioridad los pone el sistema según lo que se escribió.
    var categoria: String?
    var prioridad: String?
    var atiendeId: Int?
}

struct ServicioClienteBody: Encodable, Equatable {
    var nombre: String
    var prefijo: String
    /// "" = sin encargado.
    var encargadoId: String
    var razonSocial: String
    var rfc: String
    var contactoNombre: String
    var contactoCorreo: String
    var contactoTelefono: String
}

struct ServicioSucursalBody: Encodable, Equatable {
    var clave = ""
    var nombre = ""
    var direccion = ""
    var ciudad = ""
    var estado = ""
    var contactoNombre = ""
    var contactoTelefono = ""
    var activa: Bool?
}

struct ServicioViaticoBody: Encodable {
    var clienteId: Int?
    var ticketId: Int?
    /// Sin persona es para quien lo pide.
    var usuarioId: Int?
    var categoria: String
    var monto: Double
    var motivo: String
    /// La actividad a la que se carga.
    var actividadId: Int?
}

struct ServicioEstanciaBody: Encodable {
    var nombre: String
    var ciudad: String
    var desde: String
    var hasta: String
    /// DIARIO · SEMANAL
    var periodicidad: String
    var montoPorPeriodo: Double
    var personas: [Int]
    var actividadId: Int?
}

private struct AsignarBody: Encodable { var atiendeId: Int }
private struct MotivoBody: Encodable { var motivo: String? }
private struct AccesoBody: Encodable {
    var correo: String?
    var contrasena: String?
    var quitar: Bool?
}
private struct SinCuerpo: Encodable {}
private struct Creado: Decodable { var id: Int? }
private struct Sala: Decodable { var channelId: Int64? }

extension ServiciosRepository {
    private var red: ApiClient { ApiClient.shared }

    func resumen() async throws -> ServiciosResumen { try ApiClient.decodeOne(try await red.get("servicios/tickets/resumen")) }

    func terminados() async throws -> [ServicioTicketFila] {
        try ApiClient.decodeList(try await red.get("servicios/tickets", query: ["vista": "terminados"]))
    }

    func ticketsDe(cliente id: Int) async throws -> [ServicioTicketFila] {
        try ApiClient.decodeList(try await red.get("servicios/tickets", query: ["vista": "todos", "clienteId": String(id)]))
    }

    func personas() async throws -> [ServicioPersona] { try ApiClient.decodeList(try await red.get("servicios/personas")) }

    func archivados() async throws -> [ServicioArchivado] { try ApiClient.decodeList(try await red.get("servicios/archivados")) }

    func crearTicket(_ body: ServicioTicketNuevo) async throws -> Int? {
        let r: Creado = try ApiClient.decodeOne(try await red.postJSON("servicios/tickets", body: body, soloEnLinea: true))
        return r.id
    }

    func asignar(_ id: Int, a persona: Int) async throws {
        _ = try await red.postJSON("servicios/tickets/\(id)/asignar", body: AsignarBody(atiendeId: persona), soloEnLinea: true)
    }

    func cerrarTicket(_ id: Int) async throws {
        _ = try await red.postJSON("servicios/tickets/\(id)/cerrar", body: MotivoBody(), soloEnLinea: true)
    }

    func reabrir(_ id: Int, motivo: String) async throws {
        _ = try await red.postJSON("servicios/tickets/\(id)/reabrir", body: MotivoBody(motivo: motivo), soloEnLinea: true)
    }

    func cancelar(_ id: Int, motivo: String) async throws {
        _ = try await red.postJSON("servicios/tickets/\(id)/cancelar", body: MotivoBody(motivo: motivo), soloEnLinea: true)
    }

    func cliente(_ id: Int) async throws -> ServicioClienteFicha { try ApiClient.decodeOne(try await red.get("servicios/clientes/\(id)")) }

    func crearCliente(_ body: ServicioClienteBody) async throws -> Int? {
        let r: Creado = try ApiClient.decodeOne(try await red.postJSON("servicios/clientes", body: body, soloEnLinea: true))
        return r.id
    }

    func editarCliente(_ id: Int, _ body: ServicioClienteBody) async throws {
        _ = try await red.patchJSON("servicios/clientes/\(id)", body: body, soloEnLinea: true)
    }

    /// Solo un alta equivocada: con tickets o viáticos la API pide archivarlo.
    func borrarCliente(_ id: Int) async throws { try await red.delete("servicios/clientes/\(id)") }

    func archivar(_ id: Int) async throws {
        _ = try await red.postJSON("servicios/clientes/\(id)/archivar", body: SinCuerpo(), soloEnLinea: true)
    }

    func reactivar(_ id: Int) async throws {
        _ = try await red.postJSON("servicios/clientes/\(id)/reactivar", body: SinCuerpo(), soloEnLinea: true)
    }

    /// Sin `sucursalId`, el acceso de todo el cliente.
    func darAcceso(cliente id: Int, sucursalId: Int?, correo: String, contrasena: String) async throws {
        _ = try await red.putJSON(rutaDeAcceso(id, sucursalId), body: AccesoBody(correo: correo, contrasena: contrasena))
    }

    func quitarAcceso(cliente id: Int, sucursalId: Int?) async throws {
        _ = try await red.putJSON(rutaDeAcceso(id, sucursalId), body: AccesoBody(quitar: true))
    }

    private func rutaDeAcceso(_ cliente: Int, _ sucursal: Int?) -> String {
        sucursal.map { "servicios/sucursales/\($0)/acceso" } ?? "servicios/clientes/\(cliente)/acceso"
    }

    /// Sin `sucursalId`, sucursal nueva.
    func guardarSucursal(cliente id: Int, sucursalId: Int?, _ body: ServicioSucursalBody) async throws {
        if let sucursalId {
            _ = try await red.patchJSON("servicios/sucursales/\(sucursalId)", body: body, soloEnLinea: true)
        } else {
            _ = try await red.postJSON("servicios/clientes/\(id)/sucursales", body: body, soloEnLinea: true)
        }
    }

    func viaticos(cliente id: Int) async throws -> ServicioViaticos {
        try ApiClient.decodeOne(try await red.get("servicios/clientes/\(id)/viaticos"))
    }

    func crearViatico(_ body: ServicioViaticoBody) async throws { _ = try await red.postJSON("servicios/viaticos", body: body, soloEnLinea: true) }

    func crearEstancia(cliente id: Int, _ body: ServicioEstanciaBody) async throws {
        _ = try await red.postJSON("servicios/clientes/\(id)/estancias", body: body, soloEnLinea: true)
    }

    /// Sala del cliente en el Chat: la crea o la pone al día.
    func sala(cliente id: Int) async throws -> Int64? {
        let s: Sala = try ApiClient.decodeOne(try await red.get("servicios/clientes/\(id)/sala"))
        return s.channelId
    }
}
