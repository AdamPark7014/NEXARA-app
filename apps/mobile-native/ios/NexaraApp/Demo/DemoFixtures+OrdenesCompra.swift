import Foundation

/// Demo de «Órdenes de compra» (`procurement/purchase-orders`): una por aprobar, una recibida y dos proveedores.
extension DemoStore {
    func routeOrdenesCompra(method: String, parts: [String]) -> Any {
        let syscom = dj(["id": 8501, "name": "Syscom", "rfc": "SYS010203AB1"])
        if parts.count >= 3, parts[2] == "suppliers" {
            return method == "GET" ? [syscom, dj(["id": 8502, "name": "Tecnosinergia"])] : syscom
        }
        let porAprobar = dj([
            "id": 8511,
            "poNumber": "PO-000012",
            "status": "DRAFT",
            "totalAmount": "4850",
            "currency": "MXN",
            "supplier": syscom,
            "items": [dj(["description": "Bobina UTP cat 6", "quantity": "2", "unitPrice": "2425"])],
        ])
        guard method == "GET" else { return porAprobar }
        let recibida = dj([
            "id": 8510,
            "poNumber": "PO-000011",
            "status": "RECEIVED",
            "totalAmount": "1200",
            "currency": "MXN",
            "supplier": syscom,
            "items": [dj(["description": "Conector RJ45", "quantity": "100", "unitPrice": "12"])],
        ])
        return dj(["data": [porAprobar, recibida]])
    }
}
