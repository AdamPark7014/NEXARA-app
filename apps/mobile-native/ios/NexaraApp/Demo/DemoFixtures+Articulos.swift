import Foundation

/// Alta y corrección de artículos de la demostración (`catalog/products`, `catalog/categories`).
extension DemoStore {
    func routeArticulos(method: String, parts: [String], json: DemoJSON) -> Any {
        if parts.count == 2, parts[1] == "categories" { return ["Cableado", "CCTV", "Fijación"] }
        var articulo: DemoJSON = [
            "id": intAtDeArticulo(parts), "sku": "SKU-0101", "name": "Cincho negro 20 cm", "category": "Fijación",
            "tipoArticulo": "CONSUMIBLE", "packagings": [["nombre": "Bote", "piezasPorUnidad": "100"]] as [DemoJSON],
        ]
        if method != "GET" {
            for clave in ["name", "category", "tipoArticulo", "sku"] {
                if let valor = json[clave] { articulo[clave] = valor }
            }
        }
        return articulo
    }

    private func intAtDeArticulo(_ parts: [String]) -> Int { parts.count > 2 ? Int(parts[2]) ?? 101 : 101 }
}
