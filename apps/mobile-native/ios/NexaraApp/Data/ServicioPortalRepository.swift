import Foundation

// MARK: - Portal de servicio (18-12-2026): modelos y llamadas
//
// Paridad con Android `ServicioPortalApi.kt` y con la web `/servicio`. El cliente de servicio, o una de sus sucursales,
// entra con su correo y ve Tickets, Mensajes (la sala del cliente) y Caja fuerte. Token propio, audiencia
// `nexara-servicio-portal` (12 h, sin renovación): solo vale en `servicios/portal/*`.
//
// Todo opcional: un campo que falte no tumba la pantalla. Quién ve qué lo decide la API (apps/api/src/servicios).
// Se reusan los tipos de `ServiciosRepository` (`ServicioRef`, `ServicioSucursal`, `Caja*`) para no repetirlos.

// MARK: Cuenta

/// Respuesta de `POST servicios/portal/entrar` (con `token`) y de `GET servicios/portal/yo` (sin él).
struct ServicioPortalYo: Decodable, Hashable {
    var token: String?
    /// `cliente` o `sucursal`.
    var tipo: String?
    var cliente: ServicioRef?
    var sucursal: ServicioSucursal?
    var sucursales: [ServicioSucursal]?
    var abiertos: Int?
    var proveedor: String?
}

// MARK: Tickets

struct ServicioPortalEvidencia: Decodable, Hashable {
    var id: Int?
    /// ANTES · DESPUES
    var momento: String?
    var url: String?
}

struct ServicioPortalEvento: Decodable, Hashable {
    var tipo: String?
    var detalle: String?
    var fecha: String?
}

/// Fila de la lista y, con los campos de detalle, la ficha del ticket.
struct ServicioPortalTicket: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var titulo: String?
    var categoria: String?
    var prioridad: String?
    /// ABIERTO · ASIGNADO · EN_SITIO · RESUELTO · CERRADO · CANCELADO
    var estado: String?
    var sucursal: ServicioSucursal?
    var atiende: ServicioRef?
    var creado: String?
    var descripcion: String?
    var resolucion: String?
    var resueltoEn: String?
    var calificacion: Int?
    var comentarioCliente: String?
    var evidencias: [ServicioPortalEvidencia]?
    var eventos: [ServicioPortalEvento]?
}

struct ServicioPortalCreado: Decodable {
    var id: Int
    var folio: String?
}

// MARK: Mensajes (la sala del cliente)

struct ServicioPortalCarril: Decodable, Hashable, Identifiable {
    var id: Int
    /// `cliente` o `sucursal:<id>`.
    var clave: String?
    var nombre: String?
}

struct ServicioPortalAdjunto: Decodable, Hashable {
    var url: String?
    var nombre: String?
}

struct ServicioPortalMensaje: Decodable, Hashable, Identifiable {
    var id: Int
    var carrilId: Int?
    var deNexara: Bool?
    var autor: String?
    var cuerpo: String?
    var adjunto: ServicioPortalAdjunto?
    var at: String?
}

struct ServicioPortalSala: Decodable {
    var carriles: [ServicioPortalCarril]?
    var mensajes: [ServicioPortalMensaje]?
}

// MARK: Caja fuerte

/// La caja vista desde el portal: lo de `CajaVista` más si la cuenta ya puso la contraseña de su caja. Sin contraseñas:
/// etiquetas y usuarios.
struct ServicioPortalCaja: Decodable {
    var tipo: String?
    var configurada: Bool?
    var cliente: CajaCliente?
    var sucursales: [CajaSucursal]?
}

// MARK: Cuerpos que se mandan

private struct ServicioPortalEntrarBody: Encodable {
    var correo: String
    var contrasena: String
}

private struct ServicioPortalNuevoBody: Encodable {
    var titulo: String
    var descripcion: String?
    var quien: String?
    var sucursalId: Int?
}

private struct ServicioPortalConformidadBody: Encodable {
    var conforme: Bool
    var calificacion: Int?
    var comentario: String?
}

private struct ServicioPortalEscribirBody: Encodable {
    var carrilId: Int
    var texto: String
}

private struct ProyectoEscribirBody: Encodable {
    var texto: String
}

private struct ServicioPortalCajaContrasenaBody: Encodable {
    var contrasena: String
}

private struct ServicioPortalCajaFichaBody: Encodable {
    var ficha: String
}

private struct ServicioPortalCajaConfigurarBody: Encodable {
    var contrasenaPortal: String
    var nueva: String
    var correo: String
}

private struct ServicioPortalCajaEquipoBody: Encodable {
    var sucursalId: Int?
    var etiqueta: String
    var usuario: String?
    var contrasena: String?
    var generar: Bool
    var ficha: String
}

// MARK: Repositorio

final class ServicioPortalRepository {
    static let shared = ServicioPortalRepository()
    private let api = ApiClient.shared
    private init() {}

    /// Decodifica a propósito sin `ApiClient.decodeList`: esa devuelve una lista vacía si algo no cuadra, y una lista de
    /// tickets «vacía» por un fallo de lectura le diría al cliente que no tiene nada abierto.
    private func decodificar<T: Decodable>(_ data: Data) throws -> T {
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Entrada del portal. La llama `AuthRepository` (todavía sin sesión); 401 = correo o contraseña que no son de aquí.
    func entrar(correo: String, contrasena: String) async throws -> ServicioPortalYo {
        let data = try await api.postJSON("servicios/portal/entrar", body: ServicioPortalEntrarBody(correo: correo, contrasena: contrasena))
        return try decodificar(data)
    }

    func yo() async throws -> ServicioPortalYo {
        try decodificar(try await api.get("servicios/portal/yo"))
    }

    /// «abiertos» incluye lo resuelto (le falta el visto bueno al cliente); «terminados», lo cerrado y cancelado.
    func tickets(cerrados: Bool) async throws -> [ServicioPortalTicket] {
        try decodificar(try await api.get("servicios/portal/tickets", query: ["vista": cerrados ? "terminados" : "abiertos"]))
    }

    func ticket(_ id: Int) async throws -> ServicioPortalTicket {
        try decodificar(try await api.get("servicios/portal/tickets/\(id)"))
    }

    func levantar(titulo: String, descripcion: String?, quien: String?, sucursalId: Int?) async throws -> ServicioPortalCreado {
        let cuerpo = ServicioPortalNuevoBody(titulo: titulo, descripcion: descripcion, quien: quien, sucursalId: sucursalId)
        return try decodificar(try await api.postJSON("servicios/portal/tickets", body: cuerpo))
    }

    func conformidad(id: Int, conforme: Bool, calificacion: Int?, comentario: String?) async throws {
        let cuerpo = ServicioPortalConformidadBody(conforme: conforme, calificacion: calificacion, comentario: comentario)
        _ = try await api.postJSON("servicios/portal/tickets/\(id)/conformidad", body: cuerpo)
    }

    /// Con `desde`, solo lo que llegó después de ese mensaje (el sondeo de cada 6 s).
    func sala(desde: Int?) async throws -> ServicioPortalSala {
        var consulta: [String: String] = [:]
        if let desde { consulta["desde"] = String(desde) }
        return try decodificar(try await api.get("servicios/portal/sala", query: consulta))
    }

    func escribir(carrilId: Int, texto: String) async throws -> ServicioPortalMensaje {
        try decodificar(try await api.postJSON("servicios/portal/sala", body: ServicioPortalEscribirBody(carrilId: carrilId, texto: texto)))
    }

    /// Sala de un proyecto del cliente (portal de proyectos, 24-12-2026): misma forma, con un solo carril.
    func salaProyecto(_ id: Int64, desde: Int?) async throws -> ServicioPortalSala {
        var consulta: [String: String] = [:]
        if let desde { consulta["desde"] = String(desde) }
        return try decodificar(try await api.get("client-portal/projects/\(id)/sala", query: consulta))
    }

    func escribirProyecto(_ id: Int64, texto: String) async throws -> ServicioPortalMensaje {
        try decodificar(try await api.postJSON("client-portal/projects/\(id)/sala", body: ProyectoEscribirBody(texto: texto)))
    }

    // MARK: Caja fuerte: la contraseña y la ficha de 5 minutos viajan en el cuerpo, nunca en la URL, y nada de
    // `/caja` se guarda en el teléfono (`ApiClient.esCajaFuerte`).

    /// Sin contraseñas: etiquetas y usuarios.
    func caja() async throws -> ServicioPortalCaja {
        try decodificar(try await api.get("servicios/portal/caja"))
    }

    /// Un solo paso: la cuenta del cliente abre con la contraseña de su caja; la sucursal, con la de su entrada.
    func abrirCaja(contrasena: String) async throws -> CajaFicha {
        try decodificar(try await api.postJSON("servicios/portal/caja/abrir", body: ServicioPortalCajaContrasenaBody(contrasena: contrasena)))
    }

    func verSecreto(id: Int, ficha: String) async throws -> CajaSecretoVisto {
        try decodificar(try await api.postJSON("servicios/portal/caja/secretos/\(id)/ver", body: ServicioPortalCajaFichaBody(ficha: ficha)))
    }

    /// La primera contraseña de la caja: la pone la cuenta del cliente, con la de su entrada como prueba.
    func configurarCaja(entrada: String, nueva: String, correo: String) async throws {
        _ = try await api.postJSON(
            "servicios/portal/caja/configurar",
            body: ServicioPortalCajaConfigurarBody(contrasenaPortal: entrada, nueva: nueva, correo: correo)
        )
    }

    /// Guarda la contraseña de un equipo; sin contraseña, la genera el servidor. Pide la caja abierta.
    func guardarEquipo(sucursalId: Int?, etiqueta: String, usuario: String?, contrasena: String?, ficha: String) async throws {
        _ = try await api.postJSON(
            "servicios/portal/caja/equipos",
            body: ServicioPortalCajaEquipoBody(
                sucursalId: sucursalId, etiqueta: etiqueta, usuario: usuario, contrasena: contrasena, generar: contrasena == nil, ficha: ficha
            )
        )
    }
}
