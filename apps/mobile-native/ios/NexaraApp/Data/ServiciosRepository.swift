import Foundation

/// Servicios en el iPhone (reestructura 14-12) — Android `ServiciosRepository`. Lee y escribe `servicios/**`
/// (`apps/api/src/servicios`): los tickets de los clientes de servicio para quien va al sitio. Quién ve qué y qué falta
/// lo decide la API; aquí solo se llama. Todo opcional: un campo que falte no tumba la pantalla.
struct ServicioRef: Decodable, Hashable {
    var id: Int?
    var nombre: String?
}

struct ServicioSucursal: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var clave: String?
    var direccion: String?
    var ciudad: String?
}

struct ServicioTicketFila: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var titulo: String?
    /// URGENTE · ALTA · NORMAL · BAJA
    var prioridad: String?
    /// ABIERTO · ASIGNADO · EN_SITIO · RESUELTO · CERRADO · CANCELADO
    var estado: String?
    var cliente: ServicioRef?
    var sucursal: ServicioSucursal?
    var atiende: ServicioRef?
    var fotos: Int?
    var creado: String?
    /// Tiempo límite por prioridad (17e2c6337) y si ya pasó sin resolverse: «Va tarde».
    var limite: String?
    var vencido: Bool?
}

struct ServiciosPanel: Decodable {
    /// gestion · tecnico
    var nivel: String?
    var misTickets: [ServicioTicketFila]?
    /// Cifras del cuadro Servicios en «Módulos» (1.3): clientes vigentes con sus tickets abiertos (solo `gestion`) y
    /// cuántos están archivados. nil con una API vieja o para el técnico: sin dato no hay número.
    var archivados: Int?
    var clientes: [ClienteDelPanel]?

    struct ClienteDelPanel: Decodable, Hashable {
        var abiertos: Int?
        var id: Int?
        var nombre: String?
        var prefijo: String?
        var sucursales: Int?
        var urgentes: Int?
    }
}

struct ServicioVisita: Decodable, Hashable, Identifiable {
    var id: Int
    var persona: String?
    var entrada: String?
    var salida: String?
    var minutos: Int?
    var nota: String?
}

struct ServicioEvidencia: Decodable, Hashable, Identifiable {
    var id: Int
    /// ANTES · DESPUES
    var momento: String?
    var url: String?
}

struct ServicioTicket: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var titulo: String?
    var descripcion: String?
    var prioridad: String?
    var estado: String?
    var cliente: ServicioRef?
    var sucursal: ServicioSucursal?
    var atiende: ServicioRef?
    var minutosEnSitio: Int?
    var visitas: [ServicioVisita]?
    var evidencias: [ServicioEvidencia]?
    var puedeGestionar: Bool?
    /// La visita que tú tienes abierta en este ticket (entraste y no has salido).
    var miVisitaAbierta: Int?
    /// Tiempo límite por prioridad (17e2c6337) y si ya pasó sin resolverse: «Va tarde».
    var limite: String?
    var vencido: Bool?
    // Para quien gestiona (24-12-2026).
    /// Falso para quien lo atendió: el visto bueno lo da otra persona o el cliente.
    var puedeCerrar: Bool?
    var resolucion: String?
    var resueltoEn: String?
    var calificacion: Int?
    var comentarioCliente: String?
    var canceladoMotivo: String?
    var eventos: [ServicioEvento]?
    var viaticos: [ServicioTicketViatico]?
}

struct ServicioEvento: Decodable, Hashable {
    var tipo: String?
    var detalle: String?
    var autor: String?
    var fecha: String?
}

struct ServicioTicketViatico: Decodable, Hashable {
    var id: Int?
    var monto: Double?
    var estatus: String?
    var categoria: String?
    var persona: String?
}

// MARK: - Caja fuerte del cliente (16-12-2026)

struct CajaSecreto: Decodable, Hashable, Identifiable {
    var id: Int
    /// PORTAL · EQUIPO
    var tipo: String?
    var etiqueta: String?
    var usuario: String?
    var nota: String?
}

struct CajaCliente: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var secretos: [CajaSecreto]?
}

struct CajaSucursal: Decodable, Hashable {
    var id: Int?
    var clave: String?
    var nombre: String?
    var ciudad: String?
    var activa: Bool?
    var secretos: [CajaSecreto]?
}

struct CajaVista: Decodable, Hashable {
    var puedeAbrir: Bool?
    var llaveLista: Bool?
    var cliente: CajaCliente?
    var sucursales: [CajaSucursal]?
}

struct CajaCodigo: Decodable {
    var enviadoA: String?
    var desarrollo: Bool?
}

struct CajaFicha: Decodable {
    var ficha: String
    var venceEn: Double?
}

struct CajaSecretoVisto: Decodable {
    var id: Int
    var etiqueta: String?
    var usuario: String?
    var contrasena: String
}

private struct CajaContrasenaBody: Encodable { var contrasena: String }
private struct CajaCodigoBody: Encodable { var codigo: String }
private struct CajaFichaBody: Encodable { var ficha: String }

private struct UbicacionBody: Encodable {
    var lat: Double?
    var lng: Double?
}

private struct SalidaBody: Encodable {
    var lat: Double?
    var lng: Double?
    var nota: String?
    var resuelto: Bool
}

private struct NotaBody: Encodable {
    var nota: String
}

final class ServiciosRepository {
    static let shared = ServiciosRepository()
    private let api = ApiClient.shared
    private init() {}

    func panel() async throws -> ServiciosPanel {
        try ApiClient.decodeOne(try await api.get("servicios/panel"))
    }

    func abiertos() async throws -> [ServicioTicketFila] {
        try ApiClient.decodeList(try await api.get("servicios/tickets", query: ["vista": "abiertos"]))
    }

    func ticket(_ id: Int) async throws -> ServicioTicket {
        try ApiClient.decodeOne(try await api.get("servicios/tickets/\(id)"))
    }

    /// La ubicación va si se tiene; sin GPS la API registra la entrada igual.
    private func ubicacion() async -> DeviceCoords? {
        await DeviceLocation.shared.current()
    }

    func entrada(_ id: Int) async throws {
        let u = await ubicacion()
        _ = try await api.postJSON("servicios/tickets/\(id)/entrada", body: UbicacionBody(lat: u?.latitude, lng: u?.longitude))
    }

    func salida(_ id: Int, nota: String?, resuelto: Bool) async throws {
        let u = await ubicacion()
        let limpia = nota?.trimmingCharacters(in: .whitespacesAndNewlines)
        _ = try await api.postJSON(
            "servicios/tickets/\(id)/salida",
            body: SalidaBody(lat: u?.latitude, lng: u?.longitude, nota: limpia?.isEmpty == false ? limpia : nil, resuelto: resuelto)
        )
    }

    func resolver(_ id: Int, nota: String) async throws {
        _ = try await api.postJSON("servicios/tickets/\(id)/resolver", body: NotaBody(nota: nota.trimmingCharacters(in: .whitespacesAndNewlines)))
    }

    func foto(_ id: Int, momento: String, jpeg: Data) async throws {
        _ = try await api.uploadMultipart(
            "servicios/tickets/\(id)/evidencias",
            fields: ["momento": momento],
            fileField: "foto",
            fileData: jpeg,
            fileName: "servicio-\(momento.lowercased()).jpg"
        )
    }

    // MARK: Caja fuerte: la ficha de 5 minutos viaja en el cuerpo, nunca en la URL.

    /// Sin contraseñas: etiquetas y usuarios. 403 a quien no gestiona Servicios ni abre la caja.
    func caja(clienteId: Int) async throws -> CajaVista {
        try ApiClient.decodeOne(try await api.get("servicios/clientes/\(clienteId)/caja"))
    }

    /// Paso 1: tu contraseña de entrada; llega un código a tu correo.
    func cajaCodigo(contrasena: String) async throws -> CajaCodigo {
        try ApiClient.decodeOne(try await api.postJSON("servicios/caja/codigo", body: CajaContrasenaBody(contrasena: contrasena)))
    }

    /// Paso 2: el código abre la caja 5 minutos.
    func cajaAbrir(codigo: String) async throws -> CajaFicha {
        let limpio = codigo.trimmingCharacters(in: .whitespacesAndNewlines)
        return try ApiClient.decodeOne(try await api.postJSON("servicios/caja/abrir", body: CajaCodigoBody(codigo: limpio)))
    }

    func cajaVer(id: Int, ficha: String) async throws -> CajaSecretoVisto {
        try ApiClient.decodeOne(try await api.postJSON("servicios/caja/secretos/\(id)/ver", body: CajaFichaBody(ficha: ficha)))
    }
}
