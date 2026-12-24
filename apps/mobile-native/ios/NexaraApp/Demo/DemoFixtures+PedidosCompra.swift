import Foundation

/// Demo de «Pedir compra» (`me/pedidos-compra`): un pedido por aprobar y uno aprobado.
extension DemoBackend {
    func routePedidosCompra(method: String) -> Any {
        let pendiente = dj([
            "id": 8401,
            "folio": "REQ-000041",
            "titulo": "Cableado del Corporativo Norte",
            "urgente": true,
            "estado": "SUBMITTED",
            "estadoTexto": "Por aprobar",
            "puedeCancelar": true,
            "materiales": [dj(["id": 1, "descripcion": "Bobina UTP cat 6", "cantidad": 2])],
        ])
        guard method == "GET" else { return pendiente }
        let aprobado = dj([
            "id": 8400,
            "folio": "REQ-000040",
            "titulo": "Reponer almacén",
            "urgente": false,
            "estado": "APPROVED",
            "estadoTexto": "Aprobado",
            "puedeCancelar": false,
            "materiales": [dj(["id": 2, "descripcion": "Conector RJ45", "cantidad": 100])],
        ])
        return dj(["puedePedir": true, "pedidos": [pendiente, aprobado]])
    }
}
