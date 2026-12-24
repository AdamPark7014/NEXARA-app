import Foundation

// Pedir compra (`apps/api/src/procurement/mis-pedidos-compra.controller.ts`), espejo de `PedidosCompraApi.kt`: solo lo propio, sin
// costos ni proveedores. Todo opcional: un campo que el servidor deje de mandar no tumba la pantalla.

struct MisPedidosCompra: Decodable {
    var puedePedir: Bool?
    var pedidos: [PedidoCompra]?
}

struct PedidoCompra: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var titulo: String?
    var detalle: String?
    var urgente: Bool?
    /// `SUBMITTED` · `APPROVED` · `REJECTED` · `ORDERED` · `CANCELLED`.
    var estado: String?
    var estadoTexto: String?
    /// `AAAA-MM-DD`.
    var paraCuando: String?
    var pedidoAt: String?
    var decidio: String?
    var motivoRechazo: String?
    var puedeCancelar: Bool?
    var materiales: [MaterialPedido]?
}

struct MaterialPedido: Decodable, Hashable {
    var id: Int?
    var descripcion: String?
    var cantidad: Double?
    var notas: String?
}

struct PedirCompraCuerpo: Encodable, Equatable {
    struct Material: Encodable, Equatable {
        let description: String
        let quantity: Double
    }

    let title: String
    /// `NORMAL` · `URGENTE`.
    let priority: String
    let description: String?
    let requiredDate: String?
    let items: [Material]
}

final class PedidosCompraRepository {
    static let shared = PedidosCompraRepository()
    private let api = ApiClient.shared
    private init() {}

    func mios() async throws -> MisPedidosCompra {
        try ApiClient.decodeOne(try await api.get("me/pedidos-compra"))
    }

    func pedir(_ cuerpo: PedirCompraCuerpo) async throws -> PedidoCompra {
        try ApiClient.decodeOne(try await api.postJSON("me/pedidos-compra", body: cuerpo, soloEnLinea: true))
    }

    func cancelar(id: Int) async throws {
        _ = try await api.postJSON("me/pedidos-compra/\(id)/cancelar", body: [String: String](), soloEnLinea: true)
    }
}
