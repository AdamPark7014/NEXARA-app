import Foundation

/// El renglón «Compras» de Almacén, para quien compra: un solo lugar con sus pedidos, las órdenes y los proveedores, y
/// en el renglón lo que sigue sin decidir. Gemelo de `ComprasRules.kt`.
enum ComprasReglas {
    static let titulo = "Compras"

    /// Lo que se lee bajo «Compras»: lo que espera decisión o, si nada espera, lo que hay dentro.
    static func resumen(puedePedir: Bool, pedidosEnEspera: Int, ordenesEnEspera: Int) -> String {
        var espera: [String] = []
        if let ordenes = cuantos(ordenesEnEspera, "orden", "órdenes") { espera.append(ordenes) }
        // Sin permiso para pedir, la hoja no trae sus pedidos: tampoco se cuentan aquí.
        if puedePedir, let pedidos = cuantos(pedidosEnEspera, "pedido", "pedidos") { espera.append(pedidos) }
        if !espera.isEmpty {
            let lista = espera.joined(separator: " y ")
            return "\(lista) por aprobar"
        }
        return puedePedir ? "Pedidos, órdenes y proveedores" : "Órdenes y proveedores"
    }

    private static func cuantos(_ n: Int, _ uno: String, _ varios: String) -> String? {
        if n <= 0 { return nil }
        return n == 1 ? "1 \(uno)" : "\(n) \(varios)"
    }
}
