import Foundation

/// El conteo a medias de la demostración, mientras la app está abierta.
private final class ConteoDemoEstado {
    static let shared = ConteoDemoEstado()
    var contado: [Int: Double] = [:]
    var abierto = true
}

/// Demo del resumen de Almacén (`stock/resumen`) y del conteo físico (`stock/cycle-counts`).
extension DemoStore {
    func fxResumenAlmacen() -> DemoJSON {
        let bajos = DemoData.stock.filter { $0.reorder > 0 && cantidadDemo($0) <= $0.reorder }
        let faltantes: [DemoJSON] = bajos.enumerated().map { i, s in
            let hay = Double(cantidadDemo(s))
            let minimo = Double(s.reorder)
            // Uno ya viene en camino: así se ve el chip que evita pedirlo dos veces.
            let pedido: Any = i == 0 ? dj(["folio": "REQ-000038", "estado": "EN_CAMINO"]) as Any : NSNull() as Any
            return dj([
                "stockLevelId": s.id,
                "productId": 300 + s.id,
                "sku": s.sku,
                "producto": s.name,
                "unidad": "pz",
                "lugar": DemoData.warehouses.first { $0.id == s.warehouseId }?.name ?? "",
                "existencia": hay,
                "minimo": minimo,
                "sugerido": max(1, minimo * 2 - hay),
                "agotado": hay <= 0,
                "pedido": pedido,
            ])
        }
        let estado = ConteoDemoEstado.shared
        let toca: Any = estado.abierto
            ? dj([
                "id": 71, "folio": "CC-000071", "almacen": DemoData.warehouses[0].name, "para": iso(0),
                "articulos": conteoDemo().count, "empezado": !estado.contado.isEmpty,
            ]) as Any
            : NSNull() as Any
        return dj([
            "hoy": String(iso(0).prefix(10)),
            "articulos": DemoData.stock.count,
            "bajoMinimo": faltantes,
            "conteo": dj(["abiertos": estado.abierto ? 1 : 0, "diasDesdeElUltimo": estado.abierto ? 34 : 0, "toca": toca]),
            "valor": dj(["total": 184_350.5, "sinCosto": 2]),
            "puede": dj(["mover": true, "recibirHerramientas": true]),
        ])
    }

    private func conteoDemo() -> [DemoStockSeed] { DemoData.stock.filter { $0.warehouseId == DemoData.warehouses[0].id } }

    func routeConteo(method: String, parts: [String], json: DemoJSON) -> DemoJSON {
        let estado = ConteoDemoEstado.shared
        if method == "POST" {
            switch parts.count > 3 ? parts[3] : "" {
            case "items":
                for item in (json["items"] as? [DemoJSON]) ?? [] {
                    guard let id = item["productId"] as? Int, let hay = (item["countedQty"] as? NSNumber)?.doubleValue else { continue }
                    estado.contado[id] = hay
                }
            case "close", "cancel":
                estado.abierto = false
                estado.contado = [:]
            default:
                estado.abierto = true
            }
        }
        let items: [DemoJSON] = conteoDemo().map { s in
            let producto = 300 + s.id
            let contado: Any = estado.contado[producto].map { $0 as Any } ?? NSNull() as Any
            return dj([
                "id": s.id,
                "productId": producto,
                "expectedQty": cantidadDemo(s),
                "countedQty": contado,
                "product": dj(["id": producto, "name": s.name, "sku": s.sku]),
            ])
        }
        return dj(["id": 71, "countNumber": "CC-000071", "status": "IN_PROGRESS", "warehouse": dj(["name": DemoData.warehouses[0].name]), "items": items])
    }
}
