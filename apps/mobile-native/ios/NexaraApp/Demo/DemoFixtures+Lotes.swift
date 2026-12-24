import Foundation

/// Demo de lotes, presentaciones y almacenes (`stock/lots`, `stock/products/:id/empaques`, `warehouse`).
extension DemoStore {
    func routeLotes(method: String, parts: [String]) -> Any? {
        if parts.count == 2, parts[1] == "lots" {
            let lotes = [
                dj([
                    "id": 8701, "lotNumber": "BAT-0926", "expirationDate": DemoOperativo.dia(12), "notes": "Baterías del rack",
                    "product": dj(["sku": "BAT-12V7", "name": "Batería 12 V 7 Ah"]),
                ]),
                dj([
                    "id": 8702, "lotNumber": "SIL-114", "expirationDate": DemoOperativo.dia(-3),
                    "product": dj(["sku": "SIL-280", "name": "Silicón neutro 280 ml"]),
                ]),
                dj(["id": 8703, "lotNumber": "UTP-22B", "product": dj(["sku": "UTP-CAT6", "name": "Bobina UTP cat 6"])]),
            ]
            return method == "GET" ? lotes : lotes[0]
        }
        if parts.count == 4, parts[1] == "products", parts[3] == "empaques" {
            let caja = dj(["id": 8721, "nombre": "Caja", "piezasPorUnidad": "12"])
            return method == "GET" ? [caja] : caja
        }
        if method == "POST", parts.count == 2, parts[1] == "movements" { return dj(["id": 8731]) }
        return nil
    }
}
