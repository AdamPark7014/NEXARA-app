package mx.nexara.mobile.nativeapp.ui.console.more

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * El renglón «Compras» de Almacén: dice lo que sigue sin decidir y, si nada espera, lo que hay dentro. Los mismos
 * casos que `ComprasReglasTests.swift`.
 */
class ComprasRulesTest {

    @Test
    fun sinNadaEnEsperaDiceLoQueHayDentro() {
        assertEquals("Pedidos, órdenes y proveedores", ComprasRules.resumen(puedePedir = true, pedidosEnEspera = 0, ordenesEnEspera = 0))
        // Quien no puede pedir no trae sus pedidos en la hoja.
        assertEquals("Órdenes y proveedores", ComprasRules.resumen(puedePedir = false, pedidosEnEspera = 0, ordenesEnEspera = 0))
    }

    @Test
    fun loQueEsperaSeCuentaConSuNombre() {
        assertEquals("1 pedido por aprobar", ComprasRules.resumen(puedePedir = true, pedidosEnEspera = 1, ordenesEnEspera = 0))
        assertEquals("2 pedidos por aprobar", ComprasRules.resumen(puedePedir = true, pedidosEnEspera = 2, ordenesEnEspera = 0))
        assertEquals("1 orden por aprobar", ComprasRules.resumen(puedePedir = true, pedidosEnEspera = 0, ordenesEnEspera = 1))
        assertEquals("3 órdenes por aprobar", ComprasRules.resumen(puedePedir = false, pedidosEnEspera = 0, ordenesEnEspera = 3))
    }

    @Test
    fun ordenesYPedidosVanEnUnaSolaFrase() {
        assertEquals("1 orden y 2 pedidos por aprobar", ComprasRules.resumen(puedePedir = true, pedidosEnEspera = 2, ordenesEnEspera = 1))
        assertEquals("4 órdenes y 1 pedido por aprobar", ComprasRules.resumen(puedePedir = true, pedidosEnEspera = 1, ordenesEnEspera = 4))
    }

    @Test
    fun sinPermisoParaPedirNoSeCuentanPedidos() {
        assertEquals("Órdenes y proveedores", ComprasRules.resumen(puedePedir = false, pedidosEnEspera = 2, ordenesEnEspera = 0))
        assertEquals("1 orden por aprobar", ComprasRules.resumen(puedePedir = false, pedidosEnEspera = 2, ordenesEnEspera = 1))
    }
}
