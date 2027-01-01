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
        /// Sin IVA.
        let unitPrice: Double
        /// El porcentaje: 16 o 0.
        let taxRate: Double
    }

    let supplierName: String
    let orderDate: String
    let expectedDate: String?
    /// Para qué se compra: sale en el PDF de la orden.
    let notes: String?
    let items: [Partida]
}

struct ProveedorCuerpo: Encodable, Equatable {
    let name: String
    let rfc: String?
    let description: String?
}

struct RequisicionesPagina: Decodable {
    var data: [RequisicionCompra]?
}

/// Lo pedido, que se puede cotizar (`requisitions.controller.ts`).
struct RequisicionCompra: Decodable, Hashable, Identifiable {
    var id: Int
    var reqNumber: String?
    var title: String?
    var status: String?
    var items: [OrdenCompra.Partida]?
}

/// Una comparación de precios entre proveedores (`rfq.controller.ts`).
struct ComparacionPrecios: Decodable, Hashable, Identifiable {
    struct Orden: Decodable, Hashable {
        var id: Int
        var poNumber: String?
    }

    var id: Int
    var rfqNumber: String?
    /// `DRAFT` · `SENT` · `QUOTED` · `AWARDED` · `CANCELLED`.
    var status: String?
    var dueDate: String?
    var notes: String?
    var requisition: RequisicionCompra?
    var awardedPurchaseOrder: Orden?
}

struct ComparacionDetalle: Decodable, Hashable {
    var rfq: ComparacionPrecios?
    var suppliers: [PreciosDeProveedor]?
    var bestPriceSupplierId: Int?
    var bestLeadTimeSupplierId: Int?
}

struct PreciosDeProveedor: Decodable, Hashable, Identifiable {
    var supplierId: Int
    var supplierName: String?
    var lines: [RenglonDePrecio]?
    var totalPrice: Double?
    var quotedLines: Int?
    var totalLines: Int?
    var id: Int { supplierId }
}

struct RenglonDePrecio: Decodable, Hashable, Identifiable {
    var id: Int
    var description: String?
    var quantity: FlexDouble?
    var unitPrice: FlexDouble?
    var leadTimeDays: Int?
    var notes: String?
}

struct CrearComparacionCuerpo: Encodable, Equatable {
    let requisitionId: Int
    let supplierIds: [Int]
    let dueDate: String?
    let notes: String?
}

/// `notes` va siempre con la que ya tenía: sin ella, el servidor la borra.
struct PrecioCuerpo: Encodable, Equatable {
    let unitPrice: Double
    let leadTimeDays: Int?
    let notes: String?
}

struct ComprarACuerpo: Encodable, Equatable {
    let supplierId: Int
}

final class OrdenesCompraRepository {
    static let shared = OrdenesCompraRepository()
    private let api = ApiClient.shared
    private init() {}

    func ordenes() async throws -> [OrdenCompra] {
        let pagina: OrdenesCompraPagina = try ApiClient.decodeOne(
            try await api.get("procurement/purchase-orders", query: ["page": "1", "limit": "100"])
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

    func requisiciones() async throws -> [RequisicionCompra] {
        let pagina: RequisicionesPagina = try ApiClient.decodeOne(
            try await api.get("procurement/requisitions", query: ["page": "1", "limit": "100"])
        )
        return pagina.data ?? []
    }

    func comparaciones() async throws -> [ComparacionPrecios] {
        try ApiClient.decodeOne(try await api.get("procurement/rfq"))
    }

    func crearComparacion(_ cuerpo: CrearComparacionCuerpo) async throws -> ComparacionPrecios {
        try ApiClient.decodeOne(try await api.postJSON("procurement/rfq", body: cuerpo, soloEnLinea: true))
    }

    func comparar(_ id: Int) async throws -> ComparacionDetalle {
        try ApiClient.decodeOne(try await api.get("procurement/rfq/\(id)/compare"))
    }

    func ponerPrecio(_ id: Int, linea: Int, _ cuerpo: PrecioCuerpo) async throws {
        _ = try await api.postJSON("procurement/rfq/\(id)/lines/\(linea)/quote", body: cuerpo, soloEnLinea: true)
    }

    /// Crea la orden de compra con los precios de ese proveedor. Pide `procurement.approve`.
    func comprarA(_ id: Int, proveedor: Int) async throws -> OrdenCompra {
        try ApiClient.decodeOne(
            try await api.postJSON("procurement/rfq/\(id)/award", body: ComprarACuerpo(supplierId: proveedor), soloEnLinea: true)
        )
    }

    func cancelarComparacion(_ id: Int) async throws {
        _ = try await api.patchJSON("procurement/rfq/\(id)/cancel", body: [String: String](), soloEnLinea: true)
    }
}
