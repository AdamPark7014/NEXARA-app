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
}

struct ServiciosPanel: Decodable {
    /// gestion · tecnico
    var nivel: String?
    var misTickets: [ServicioTicketFila]?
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
}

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
}
