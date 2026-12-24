import Foundation

// Lotes, presentaciones y almacenes (`apps/api/src/warehouse`), espejo de `AlmacenExtrasApi.kt`.
// Ver: `stock.view`; registrar: `stock.manage` y `warehouse.manage`. Nada se encola: saldría repetido o rechazado sin que nadie lo vea.

struct LoteDeAlmacen: Decodable, Hashable, Identifiable {
    struct Producto: Decodable, Hashable {
        var id: Int?
        var sku: String?
        var name: String?
    }

    var id: Int
    var lotNumber: String?
    var expirationDate: String?
    var manufacturingDate: String?
    var notes: String?
    var product: Producto?
}

struct LoteCuerpo: Encodable, Equatable {
    let lotNumber: String
    let productId: Int
    /// AAAA-MM-DD. Al corregir, un texto vacío quita lo que había.
    var expirationDate: String?
    var manufacturingDate: String?
    var notes: String?
}

struct AlmacenFicha: Decodable, Hashable {
    var id: Int?
    var code: String?
    var name: String?
    var address: String?
    var city: String?
}

/// Vacío viaja como texto vacío: así se quita una dirección que ya no es.
struct AlmacenCuerpo: Encodable, Equatable {
    let name: String
    let code: String
    let address: String
    let city: String
}

/// Con presentación, el servidor convierte a piezas y guarda lo que se tecleó.
struct MovimientoEnPresentacionBody: Encodable {
    let type: String
    let productId: Int
    let quantity: Double
    let packagingId: Int
    let cantidadCapturada: Double
    var fromWarehouseId: Int?
    var toWarehouseId: Int?
    var notes: String?
    var activityId: Int?
    var series: [String]?
    var recibidoPorId: Int?
}

final class AlmacenExtrasRepository {
    static let shared = AlmacenExtrasRepository()
    private let api = ApiClient.shared
    private init() {}

    func lotes() async throws -> [LoteDeAlmacen] {
        try ApiClient.decodeList(try await api.get("stock/lots"))
    }

    /// Sin `id` es un alta.
    func guardarLote(_ id: Int?, _ cuerpo: LoteCuerpo) async throws {
        if let id {
            _ = try await api.patchJSON("stock/lots/\(id)", body: cuerpo, soloEnLinea: true)
        } else {
            _ = try await api.postJSON("stock/lots", body: cuerpo, soloEnLinea: true)
        }
    }

    func borrarLote(_ id: Int) async throws {
        try await api.delete("stock/lots/\(id)")
    }

    func almacenes() async throws -> [AlmacenFicha] {
        try ApiClient.decodeList(try await api.get("warehouse"))
    }

    /// Sin `id` es un alta.
    func guardarAlmacen(_ id: Int?, _ cuerpo: AlmacenCuerpo) async throws {
        if let id {
            _ = try await api.patchJSON("warehouse/\(id)", body: cuerpo, soloEnLinea: true)
        } else {
            _ = try await api.postJSON("warehouse", body: cuerpo, soloEnLinea: true)
        }
    }

    func presentaciones(productId: Int) async throws -> [EmpaqueCodigo] {
        try ApiClient.decodeList(try await api.get("stock/products/\(productId)/empaques"))
    }

    func nuevaPresentacion(productId: Int, nombre: String, piezas: Double) async throws -> EmpaqueCodigo {
        struct Cuerpo: Encodable { let nombre: String; let piezasPorUnidad: Double }
        let cuerpo = Cuerpo(nombre: nombre, piezasPorUnidad: piezas)
        let data = try await api.postJSON("stock/products/\(productId)/empaques", body: cuerpo, soloEnLinea: true)
        return try ApiClient.decodeOne(data)
    }

    /// Devuelve el id del movimiento creado, para colgarle las fotos de lo que salió.
    func mover(_ cuerpo: MovimientoEnPresentacionBody) async throws -> Int? {
        struct Creado: Decodable { let id: Int? }
        let data = try await api.postJSON("stock/movements", body: cuerpo, soloEnLinea: true)
        return (try? JSONDecoder().decode(Creado.self, from: data))?.id
    }
}
