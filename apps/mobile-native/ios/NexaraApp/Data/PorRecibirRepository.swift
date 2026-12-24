import Foundation

// «Por recibir» en Almacén (`apps/api/src/procurement/por-recibir.controller.ts`), espejo de `PorRecibirApi.kt`: órdenes aprobadas que
// esperan mercancía, sin precios.

struct PorRecibirRespuesta: Decodable {
    var puedeRecibir: Bool?
    var ordenes: [OrdenPorRecibir]?
    var almacenes: [AlmacenDestino]?
    var recibidas: [RecepcionReciente]?
}

struct OrdenPorRecibir: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var proveedor: String?
    /// `AAAA-MM-DD`.
    var esperada: String?
    var atrasada: Bool?
    var enParte: Bool?
    var partidas: [PartidaPorRecibir]?
}

struct PartidaPorRecibir: Decodable, Hashable, Identifiable {
    var id: Int
    var descripcion: String?
    var sku: String?
    var unidad: String?
    /// Sin producto del catálogo se da por recibida, pero no suma existencias.
    var enCatalogo: Bool?
    var pedido: Double?
    var recibido: Double?
    var falta: Double?
}

/// Lo que se recibió hace poco: de aquí se deshace una recepción equivocada.
struct RecepcionReciente: Decodable, Hashable, Identifiable {
    struct Articulo: Decodable, Hashable {
        var descripcion: String?
        var cantidad: Double?
    }

    var id: Int
    var folio: String?
    var orden: String?
    var proveedor: String?
    /// `AAAA-MM-DD`.
    var dia: String?
    var quien: String?
    var articulos: [Articulo]?
}

struct AlmacenDestino: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
}

struct RecibirOrdenCuerpo: Encodable, Equatable {
    struct Partida: Encodable, Equatable {
        let id: Int
        let cantidad: Double
    }

    let partidas: [Partida]
    let almacenId: Int?
    let nota: String?
}

struct OrdenRecibida: Decodable {
    var id: Int?
    var folio: String?
    var orden: String?
    var completa: Bool?
}

final class PorRecibirRepository {
    static let shared = PorRecibirRepository()
    private let api = ApiClient.shared
    private init() {}

    func listar() async throws -> PorRecibirRespuesta {
        try ApiClient.decodeOne(try await api.get("stock/por-recibir"))
    }

    func recibir(ordenId: Int, _ cuerpo: RecibirOrdenCuerpo) async throws -> OrdenRecibida {
        try ApiClient.decodeOne(try await api.postJSON("stock/por-recibir/\(ordenId)", body: cuerpo, soloEnLinea: true))
    }
}
