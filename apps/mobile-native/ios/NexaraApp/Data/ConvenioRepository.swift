import Foundation

// Lo pactado con un proveedor: crédito, descuento y precios por volumen (`apps/api/src/procurement/wholesale.controller.ts`), espejo de
// `ConvenioApi.kt`. Todo opcional: un campo que el servidor deje de mandar no tumba la pantalla.

struct CreditoProveedor: Decodable, Hashable {
    /// `nil` = sin límite pactado.
    var limite: Double?
    var saldo: Double?
    var disponible: Double?
}

struct ConvenioResumen: Decodable, Hashable, Identifiable {
    var id: Int
    var creditoDias: Int?
    var credito: CreditoProveedor?
}

struct Convenio: Decodable, Hashable {
    var supplierId: Int?
    var nombre: String?
    var esMayorista: Bool?
    var creditoDias: Int?
    var limiteCredito: Double?
    var descuentoBase: Double?
    var leadTimeDias: Int?
    var pedidoMinimo: Double?
    var credito: CreditoProveedor?
}

struct PrecioVolumen: Decodable, Hashable, Identifiable {
    struct Producto: Decodable, Hashable {
        var sku: String?
        var name: String?
    }

    var id: Int
    var productId: Int?
    /// Los decimales viajan como texto.
    var cantidadMinima: FlexDouble?
    var unitPrice: FlexDouble?
    var currency: String?
    var vigenteDesde: String?
    var vigenteHasta: String?
    var activo: Bool?
    var product: Producto?
}

/// Un campo vacío viaja como `null`: así se quita una condición que ya no aplica.
struct ConvenioCuerpo: Encodable, Equatable {
    let esMayorista: Bool
    let creditoDias: Int?
    let limiteCredito: Double?
    let descuentoBase: Double?
    let leadTimeDias: Int?
    let pedidoMinimo: Double?

    enum CodingKeys: String, CodingKey {
        case esMayorista, creditoDias, limiteCredito, descuentoBase, leadTimeDias, pedidoMinimo
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(esMayorista, forKey: .esMayorista)
        try c.encode(creditoDias, forKey: .creditoDias)
        try c.encode(limiteCredito, forKey: .limiteCredito)
        try c.encode(descuentoBase, forKey: .descuentoBase)
        try c.encode(leadTimeDias, forKey: .leadTimeDias)
        try c.encode(pedidoMinimo, forKey: .pedidoMinimo)
    }
}

struct PrecioVolumenCuerpo: Encodable, Equatable {
    let productId: Int
    let cantidadMinima: Double
    let unitPrice: Double
    let currency: String
    let vigenteDesde: String?
    let vigenteHasta: String?
}

struct CalcularCompraCuerpo: Encodable, Equatable {
    /// Sin `listPrice` el servidor usa el del catálogo.
    struct Partida: Encodable, Equatable {
        let productId: Int
        let quantity: Double
        let listPrice: Double?
    }

    let items: [Partida]
}

struct CompraCalculada: Decodable, Hashable {
    struct Partida: Decodable, Hashable {
        var nombre: String?
        var sku: String?
        var cantidad: Double?
        var unitPrice: Double?
        /// `ESCALON` · `DESCUENTO_BASE` · `LISTA`.
        var origen: String?
        var importe: Double?
    }

    var lineas: [Partida]?
    var importe: Double?
    var ahorro: Double?
    var leadTimeDias: Int?
    var avisos: [String]?
}

final class ConvenioRepository {
    static let shared = ConvenioRepository()
    private let api = ApiClient.shared
    private let base = "procurement/mayoristas"
    private init() {}

    func convenios() async throws -> [ConvenioResumen] {
        try ApiClient.decodeOne(try await api.get(base))
    }

    func convenio(_ proveedor: Int) async throws -> Convenio {
        try ApiClient.decodeOne(try await api.get("\(base)/\(proveedor)"))
    }

    func guardar(_ proveedor: Int, _ cuerpo: ConvenioCuerpo) async throws -> Convenio {
        try ApiClient.decodeOne(try await api.patchJSON("\(base)/\(proveedor)", body: cuerpo, soloEnLinea: true))
    }

    func precios(_ proveedor: Int) async throws -> [PrecioVolumen] {
        try ApiClient.decodeOne(try await api.get("\(base)/\(proveedor)/escalones"))
    }

    /// Con el mismo producto y la misma cantidad corrige ese precio; no lo duplica.
    func ponerPrecio(_ proveedor: Int, _ cuerpo: PrecioVolumenCuerpo) async throws {
        _ = try await api.putJSON("\(base)/\(proveedor)/escalones", body: cuerpo, soloEnLinea: true)
    }

    /// No lo borra: lo retira.
    func retirarPrecio(_ proveedor: Int, precio: Int) async throws {
        try await api.delete("\(base)/\(proveedor)/escalones/\(precio)")
    }

    /// Solo calcula: no crea nada.
    func calcular(_ proveedor: Int, _ cuerpo: CalcularCompraCuerpo) async throws -> CompraCalculada {
        try ApiClient.decodeOne(try await api.postJSON("\(base)/\(proveedor)/cotizar", body: cuerpo, soloEnLinea: true))
    }
}
