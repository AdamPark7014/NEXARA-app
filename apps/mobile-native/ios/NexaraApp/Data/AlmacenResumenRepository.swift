import Foundation

// Lo primero de Almacén (`GET stock/resumen`) y sus conteos físicos, espejo de `AlmacenResumenApi.kt`. Ver: `stock.view`;
// contar: `stock.manage`. Todo opcional: un campo que el servidor deje de mandar no tumba la pantalla.

struct ResumenAlmacen: Decodable, Equatable {
    struct Puede: Decodable, Equatable { var mover: Bool? }

    /// Solo llega a quien ve precios. `sinCosto`: existencias con piezas y sin costo capturado, que el total no suma.
    struct Valor: Decodable, Equatable {
        var total: Double?
        var sinCosto: Int?
    }

    /// Día de México, `AAAA-MM-DD`.
    var hoy: String?
    var articulos: Int?
    var bajoMinimo: [FaltanteAlmacen]?
    var conteo: ResumenDeConteo?
    var valor: Valor?
    var puede: Puede?
}

struct FaltanteAlmacen: Decodable, Equatable, Identifiable {
    struct Pedido: Decodable, Equatable {
        var folio: String?
        /// `PEDIDO` · `APROBADO` · `EN_CAMINO`.
        var estado: String?
    }

    var stockLevelId: Int
    var sku: String?
    var producto: String?
    var unidad: String?
    var lugar: String?
    var existencia: Double?
    var minimo: Double?
    var sugerido: Double?
    var agotado: Bool?
    var pedido: Pedido?

    var id: Int { stockLevelId }
}

struct ResumenDeConteo: Decodable, Equatable {
    struct Toca: Decodable, Equatable {
        var id: Int
        var folio: String?
        var almacen: String?
        var para: String?
        var articulos: Int?
        var empezado: Bool?
    }

    var abiertos: Int?
    /// `nil` si nunca se ha contado.
    var diasDesdeElUltimo: Int?
    var toca: Toca?
}

struct ConteoFisico: Decodable, Equatable {
    struct Almacen: Decodable, Equatable { var name: String? }

    var id: Int
    var warehouse: Almacen?
    var items: [RenglonConteo]?
}

struct RenglonConteo: Decodable, Equatable, Identifiable {
    struct Producto: Decodable, Equatable {
        var name: String?
        var sku: String?
    }

    var id: Int
    var productId: Int
    /// Las cantidades son `Decimal` de Prisma: viajan como texto o como número.
    var esperado: Double?
    var contado: Double?
    var product: Producto?

    init(id: Int, productId: Int, esperado: Double?, contado: Double? = nil, product: Producto? = nil) {
        self.id = id
        self.productId = productId
        self.esperado = esperado
        self.contado = contado
        self.product = product
    }

    private enum CodingKeys: String, CodingKey { case id, productId, expectedQty, countedQty, product }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        productId = try c.decode(Int.self, forKey: .productId)
        esperado = Self.numero(c, .expectedQty)
        contado = Self.numero(c, .countedQty)
        product = try? c.decode(Producto.self, forKey: .product)
    }

    private static func numero(_ c: KeyedDecodingContainer<CodingKeys>, _ clave: CodingKeys) -> Double? {
        if let d = try? c.decode(Double.self, forKey: clave) { return d }
        if let s = try? c.decode(String.self, forKey: clave) { return Double(s) }
        return nil
    }
}

struct CantidadContada: Encodable, Equatable {
    let productId: Int
    let countedQty: Double
}

final class AlmacenResumenRepository {
    static let shared = AlmacenResumenRepository()
    private let api = ApiClient.shared
    private init() {}

    private struct Programar: Encodable {
        let warehouseId: Int
        let scheduledFor: String
        let notes: String?
    }

    private struct Captura: Encodable { let items: [CantidadContada] }

    func resumen() async throws -> ResumenAlmacen {
        try ApiClient.decodeOne(try await api.get("stock/resumen"))
    }

    func conteo(id: Int) async throws -> ConteoFisico {
        try ApiClient.decodeOne(try await api.get("stock/cycle-counts/\(id)"))
    }

    // Nada de esto espera en la cola sin conexión: el conteo compara contra lo que hay al momento de contar.

    func programar(almacenId: Int, dia: String, notas: String?) async throws {
        let cuerpo = Programar(warehouseId: almacenId, scheduledFor: dia, notes: notas)
        _ = try await api.postJSON("stock/cycle-counts", body: cuerpo, soloEnLinea: true)
    }

    func capturar(id: Int, items: [CantidadContada]) async throws -> ConteoFisico {
        try ApiClient.decodeOne(try await api.postJSON("stock/cycle-counts/\(id)/items", body: Captura(items: items), soloEnLinea: true))
    }

    /// Ajusta en el stock la diferencia de lo contado; lo que no se contó se queda como está.
    func cerrar(id: Int) async throws {
        _ = try await api.postJSON("stock/cycle-counts/\(id)/close", body: [String: String](), soloEnLinea: true)
    }

    func cancelar(id: Int) async throws {
        _ = try await api.postJSON("stock/cycle-counts/\(id)/cancel", body: [String: String](), soloEnLinea: true)
    }
}
