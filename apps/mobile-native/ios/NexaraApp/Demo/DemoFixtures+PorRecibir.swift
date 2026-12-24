import Foundation

/// Lo ya recibido en la demostración, mientras la app está abierta: `[partida: cantidad]`.
private final class PorRecibirDemoEstado {
    static let shared = PorRecibirDemoEstado()
    var recibido: [Int: Double] = [:]
}

/// Demo de «Por recibir» (`stock/por-recibir`): una orden atrasada con dos artículos.
extension DemoStore {
    func routePorRecibir(method: String, parts: [String], json: DemoJSON) -> DemoJSON {
        let estado = PorRecibirDemoEstado.shared
        if method == "POST" {
            for p in (json["partidas"] as? [DemoJSON]) ?? [] {
                guard let id = p["id"] as? Int, let n = (p["cantidad"] as? NSNumber)?.doubleValue else { continue }
                estado.recibido[id, default: 0] += n
            }
            return dj(["id": 901, "folio": "GR-000014", "orden": "PO-000021", "completa": partidasDemo().isEmpty])
        }
        let partidas = partidasDemo()
        let ordenes: [DemoJSON] = partidas.isEmpty ? [] : [dj([
            "id": 21,
            "folio": "PO-000021",
            "proveedor": "Syscom",
            "esperada": String(iso(-1).prefix(10)),
            "atrasada": true,
            "enParte": !estado.recibido.isEmpty,
            "partidas": partidas,
        ])]
        let almacenes: [DemoJSON] = DemoData.warehouses.map { dj(["id": $0.id, "nombre": $0.name]) }
        let recibidas: [DemoJSON] = [dj([
            "id": 900,
            "folio": "GR-000013",
            "orden": "PO-000019",
            "proveedor": "Syscom",
            "dia": String(iso(-1).prefix(10)),
            "quien": "Diego Ramírez Soto",
            "articulos": [dj(["descripcion": "Conector RJ45 cat 6", "cantidad": 100])],
        ])]
        return dj(["puedeRecibir": true, "ordenes": ordenes, "almacenes": almacenes, "recibidas": recibidas])
    }

    private func partidasDemo() -> [DemoJSON] {
        let pedidas: [(Int, String, Double)] = [(211, "Cámara domo IP 4 MP", 8), (212, "Bobina UTP cat 6", 2)]
        return pedidas.compactMap { id, nombre, pedido in
            let recibido = PorRecibirDemoEstado.shared.recibido[id] ?? 0
            guard pedido > recibido else { return nil }
            return dj([
                "id": id, "descripcion": nombre, "unidad": "pz", "enCatalogo": true,
                "pedido": pedido, "recibido": recibido, "falta": pedido - recibido,
            ])
        }
    }
}
