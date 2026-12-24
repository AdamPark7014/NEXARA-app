import Foundation

// Órdenes de compra y proveedores (`apps/api/src/procurement/purchase-orders.controller.ts`), espejo de `OrdenesCompraApi.kt`: solo
// `procurement.manage`. Todo opcional: un campo que el servidor deje de mandar no tumba la pantalla.

struct OrdenesCompraPagina: Decodable {
    var data: [OrdenCompra]?
}

struct OrdenCompra: Decodable, Hashable, Identifiable {
    struct Partida: Decodable, Hashable {
        var description: String?
        var quantity: FlexDouble?
        var unitPrice: FlexDouble?
    }

    var id: Int
    var poNumber: String?
    /// `DRAFT` (por aprobar) · `CONFIRMED` · `PARTIALLY_RECEIVED` · `RECEIVED` · `CANCELLED`.
    var status: String?
    var orderDate: String?
    var expectedDate: String?
    var totalAmount: FlexDouble?
    var currency: String?
    var supplier: ProveedorCompra?
    var items: [Partida]?
}

struct ProveedorCompra: Decodable, Hashable, Identifiable {
    var id: Int
    var name: String?
    var rfc: String?
    var description: String?
}

struct CrearOrdenCompraCuerpo: Encodable, Equatable {
    struct Partida: Encodable, Equatable {
        let description: String
        let quantity: Double
        let unitPrice: Double
    }

    let supplierName: String
    let orderDate: String
    let expectedDate: String?
    let items: [Partida]
}

struct ProveedorCuerpo: Encodable, Equatable {
    let name: String
    let rfc: String?
    let description: String?
}

final class OrdenesCompraRepository {
    static let shared = OrdenesCompraRepository()
    private let api = ApiClient.shared
    private init() {}

    func ordenes() async throws -> [OrdenCompra] {
        let pagina: OrdenesCompraPagina = try ApiClient.decodeOne(
            try await api.get("procurement/purchase-orders", query: ["page": "1", "limit": "50"])
        )
        return pagina.data ?? []
    }

    func crear(_ cuerpo: CrearOrdenCompraCuerpo) async throws -> OrdenCompra {
        try ApiClient.decodeOne(try await api.postJSON("procurement/purchase-orders", body: cuerpo, soloEnLinea: true))
    }

    func proveedores() async throws -> [ProveedorCompra] {
        try ApiClient.decodeOne(try await api.get("procurement/purchase-orders/suppliers"))
    }

    /// Con un nombre que ya existe corrige ese proveedor; no lo duplica.
    func guardarProveedor(_ cuerpo: ProveedorCuerpo) async throws {
        _ = try await api.postJSON("procurement/purchase-orders/suppliers", body: cuerpo, soloEnLinea: true)
    }
}
