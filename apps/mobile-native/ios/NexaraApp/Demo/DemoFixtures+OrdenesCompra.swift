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

    /// Comparar proveedores (`procurement/rfq`): dos ya cotizaron lo mismo y falta elegir.
    func routeCompararPrecios(method: String, parts: [String]) -> Any {
        let pedido = dj([
            "id": 8521,
            "reqNumber": "REQ-000009",
            "title": "Cable para IPADE",
            "status": "APPROVED",
            "items": [dj(["description": "Bobina UTP cat 6", "quantity": "2"])],
        ])
        if parts[1] == "requisitions" { return dj(["data": [pedido]]) }
        let comparacion = dj(["id": 8531, "rfqNumber": "RFQ-000003", "status": "QUOTED", "requisition": pedido])
        if parts.count >= 4, parts[3] == "award" {
            return dj(["id": 8512, "poNumber": "PO-000013", "status": "DRAFT"])
        }
        guard parts.count >= 4, parts[3] == "compare" else {
            return parts.count == 2 && method == "GET" ? [comparacion] : comparacion
        }
        func precios(_ id: Int, _ nombre: String, _ linea: Int, _ precio: Int, _ dias: Int) -> DemoJSON {
            let renglon = dj([
                "id": linea, "description": "Bobina UTP cat 6", "quantity": "2", "unitPrice": "\(precio)", "leadTimeDays": dias,
            ])
            return dj([
                "supplierId": id, "supplierName": nombre, "lines": [renglon], "totalPrice": precio * 2, "quotedLines": 1, "totalLines": 1,
            ])
        }
        return dj([
            "rfq": comparacion,
            "suppliers": [precios(8501, "Syscom", 8541, 2380, 2), precios(8502, "Tecnosinergia", 8542, 2425, 1)],
            "bestPriceSupplierId": 8501,
            "bestLeadTimeSupplierId": 8502,
        ])
    }
}
