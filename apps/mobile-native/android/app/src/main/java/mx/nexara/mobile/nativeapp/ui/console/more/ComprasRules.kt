package mx.nexara.mobile.nativeapp.ui.console.more

/**
 * El renglón «Compras» de Almacén, para quien compra: un solo lugar con sus pedidos, las órdenes y los proveedores, y
 * en el renglón lo que sigue sin decidir. Gemelo de `ComprasReglas.swift`.
 */
internal object ComprasRules {
    const val TITULO = "Compras"

    /** Lo que se lee bajo «Compras»: lo que espera decisión o, si nada espera, lo que hay dentro. */
    fun resumen(puedePedir: Boolean, pedidosEnEspera: Int, ordenesEnEspera: Int): String {
        val espera = listOfNotNull(
            cuantos(ordenesEnEspera, "orden", "órdenes"),
            // Sin permiso para pedir, la hoja no trae sus pedidos: tampoco se cuentan aquí.
            cuantos(pedidosEnEspera, "pedido", "pedidos").takeIf { puedePedir },
        )
        return when {
            espera.isNotEmpty() -> espera.joinToString(" y ") + " por aprobar"
            puedePedir -> "Pedidos, órdenes y proveedores"
            else -> "Órdenes y proveedores"
        }
    }

    private fun cuantos(n: Int, uno: String, varios: String): String? = when {
        n <= 0 -> null
        n == 1 -> "1 $uno"
        else -> "$n $varios"
    }
}
