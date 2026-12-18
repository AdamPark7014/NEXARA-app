import Foundation

/// Operativo en el iPhone (reestructura 14-12) — Android `OperativoRepository`. Lee `operativo/**`
/// (`apps/api/src/operativo`): tareas de la oficina, actividades comerciales y clientes finales. La API filtra y valida.
struct OperativoResumen: Decodable {
    var comercialAbiertas: Int?
    var tareasAbiertas: Int?
    var clientesFinales: Int?
    var prospectos: Int?
}

struct OperativoRef: Decodable, Hashable {
    var id: Int?
    var nombre: String?
}

struct OperativoActividad: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var titulo: String?
    var estatus: String?
    var abierta: Bool?
    /// comercial · tarea
    var tipo: String?
    var entrega: String?
    var responsable: OperativoRef?
    var clienteFinal: OperativoRef?
}

struct ClienteFinalFila: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var contacto: String?
    var telefono: String?
    var correo: String?
    var ventas: Int?
    var cotizaciones: Int?
}

struct ClienteFinalActividad: Decodable, Hashable, Identifiable {
    var id: Int
    var anNumber: String?
    var titulo: String?
    var estatus: String?
    var abierta: Bool?
}

struct ClienteFinalCotizacion: Decodable, Hashable, Identifiable {
    var id: Int
    var quoteNumber: String?
    var projectName: String?
    var status: String?
    var total: Double?
}

struct ClienteFinal: Decodable, Hashable {
    var id: Int
    var nombre: String?
    var contacto: String?
    var telefono: String?
    var correo: String?
    var direccion: String?
    var actividades: [ClienteFinalActividad]?
    var cotizaciones: [ClienteFinalCotizacion]?
}

private struct NuevaTareaBody: Encodable {
    var tipo = "tarea"
    var titulo: String
    var fecha: String?
}

final class OperativoRepository {
    static let shared = OperativoRepository()
    private let api = ApiClient.shared
    private init() {}

    func resumen() async throws -> OperativoResumen {
        try ApiClient.decodeOne(try await api.get("operativo/resumen"))
    }

    func actividades(tipo: String) async throws -> [OperativoActividad] {
        // La API ya filtra por tipo; el filtro de aquí solo cuida a la demostración, que no lee la consulta.
        let lista: [OperativoActividad] = try ApiClient.decodeList(try await api.get("operativo/actividades", query: ["tipo": tipo]))
        return lista.filter { $0.tipo == nil || $0.tipo == tipo }
    }

    func clientes() async throws -> [ClienteFinalFila] {
        try ApiClient.decodeList(try await api.get("operativo/clientes"))
    }

    func cliente(_ id: Int) async throws -> ClienteFinal {
        try ApiClient.decodeOne(try await api.get("operativo/clientes/\(id)"))
    }

    /// Una tarea para uno mismo: la API pone a quien la crea como responsable.
    func nuevaTarea(titulo: String, fecha: String?) async throws {
        _ = try await api.postJSON(
            "operativo/actividades",
            body: NuevaTareaBody(titulo: titulo.trimmingCharacters(in: .whitespacesAndNewlines), fecha: fecha)
        )
    }
}
