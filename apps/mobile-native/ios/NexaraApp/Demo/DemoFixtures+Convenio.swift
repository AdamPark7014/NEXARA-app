import Foundation

/// Demo de las condiciones de un proveedor (`procurement/mayoristas`): Syscom con crédito y dos precios por volumen.
extension DemoStore {
    func routeConvenio(method: String, parts: [String]) -> Any {
        let credito = dj(["limite": 50000, "saldo": 12400, "disponible": 37600])
        if parts.count == 2 { return [dj(["id": 8501, "nombre": "Syscom", "creditoDias": 30, "credito": credito])] }
        let id = Int(parts[2]) ?? 0
        guard parts.count >= 4 else {
            guard id == 8501 else { return dj(["supplierId": id, "esMayorista": false, "credito": dj(["saldo": 0])]) }
            return dj([
                "supplierId": id, "nombre": "Syscom", "esMayorista": true, "creditoDias": 30, "limiteCredito": 50000,
                "descuentoBase": 8, "leadTimeDias": 2, "pedidoMinimo": 3000, "credito": credito,
            ])
        }
        let bobina = dj(["id": 8561, "sku": "UTP-CAT6", "name": "Bobina UTP cat 6"])
        if parts[3] == "cotizar" {
            return dj([
                "lineas": [dj([
                    "nombre": "Bobina UTP cat 6", "sku": "UTP-CAT6", "cantidad": 10, "unitPrice": 2280, "origen": "ESCALON", "importe": 22800,
                ])],
                "importe": 22800, "ahorro": 1700, "leadTimeDias": 2, "avisos": [String](),
            ])
        }
        func precio(_ clave: Int, _ desde: String, _ monto: String) -> DemoJSON {
            dj([
                "id": clave, "productId": 8561, "cantidadMinima": desde, "unitPrice": monto, "currency": "MXN", "activo": true,
                "product": bobina,
            ])
        }
        let precios = [precio(8571, "5", "2350"), precio(8572, "10", "2280")]
        if method != "GET" { return precios[0] }
        return id == 8501 ? precios : [DemoJSON]()
    }
}
