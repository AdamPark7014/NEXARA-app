import Foundation

/// Un artículo del almacén (`catalog/products/:id`). `packagings` llega con el empaque de compra primero.
struct ArticuloDeAlmacen: Decodable, Equatable {
    struct Empaque: Decodable, Equatable {
        var nombre: String?
        var piezasPorUnidad: FlexDouble?
    }

    var id: Int?
    var sku: String?
    var name: String?
    var category: String?
    var tipoArticulo: String?
    var packagings: [Empaque]?
}

/// Lo nulo no viaja: la API deja como estaba lo que no se manda.
struct ArticuloCuerpo: Encodable, Equatable {
    struct Empaque: Encodable, Equatable {
        let nombre: String
        let capacidad: Double
    }

    let name: String
    let tipoArticulo: String
    var sku: String?
    var category: String?
    var unitName: String?
    var empaque: Empaque?
}

/// Alta y corrección de artículos (`catalog.manage`). Nada se encola: corregir encima de una copia vieja borraría lo de otro.
final class ArticulosRepository {
    static let shared = ArticulosRepository()

    func articulo(_ id: Int) async throws -> ArticuloDeAlmacen {
        try await CoreRepository.requireOnline()
        return try JSONDecoder().decode(ArticuloDeAlmacen.self, from: try await ApiClient.shared.get("catalog/products/\(id)"))
    }

    func categorias() async throws -> [String] {
        try JSONDecoder().decode([String].self, from: try await ApiClient.shared.get("catalog/categories"))
    }

    /// Sin `id` es un alta.
    func guardar(id: Int?, _ cuerpo: ArticuloCuerpo) async throws -> ArticuloDeAlmacen {
        let data: Data
        if let id {
            data = try await ApiClient.shared.patchJSON("catalog/products/\(id)", body: cuerpo, soloEnLinea: true)
        } else {
            data = try await ApiClient.shared.postJSON("catalog/products", body: cuerpo, soloEnLinea: true)
        }
        return try JSONDecoder().decode(ArticuloDeAlmacen.self, from: data)
    }
}
