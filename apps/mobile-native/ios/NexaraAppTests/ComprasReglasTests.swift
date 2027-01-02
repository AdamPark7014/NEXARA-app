import XCTest
@testable import NexaraApp

/// El renglón «Compras» de Almacén: dice lo que sigue sin decidir y, si nada espera, lo que hay dentro. Los mismos
/// casos que `ComprasRulesTest.kt`.
final class ComprasReglasTests: XCTestCase {
    private typealias C = ComprasReglas

    func testSinNadaEnEsperaDiceLoQueHayDentro() {
        XCTAssertEqual(C.resumen(puedePedir: true, pedidosEnEspera: 0, ordenesEnEspera: 0), "Pedidos, órdenes y proveedores")
        // Quien no puede pedir no trae sus pedidos en la hoja.
        XCTAssertEqual(C.resumen(puedePedir: false, pedidosEnEspera: 0, ordenesEnEspera: 0), "Órdenes y proveedores")
    }

    func testLoQueEsperaSeCuentaConSuNombre() {
        XCTAssertEqual(C.resumen(puedePedir: true, pedidosEnEspera: 1, ordenesEnEspera: 0), "1 pedido por aprobar")
        XCTAssertEqual(C.resumen(puedePedir: true, pedidosEnEspera: 2, ordenesEnEspera: 0), "2 pedidos por aprobar")
        XCTAssertEqual(C.resumen(puedePedir: true, pedidosEnEspera: 0, ordenesEnEspera: 1), "1 orden por aprobar")
        XCTAssertEqual(C.resumen(puedePedir: false, pedidosEnEspera: 0, ordenesEnEspera: 3), "3 órdenes por aprobar")
    }

    func testOrdenesYPedidosVanEnUnaSolaFrase() {
        XCTAssertEqual(C.resumen(puedePedir: true, pedidosEnEspera: 2, ordenesEnEspera: 1), "1 orden y 2 pedidos por aprobar")
        XCTAssertEqual(C.resumen(puedePedir: true, pedidosEnEspera: 1, ordenesEnEspera: 4), "4 órdenes y 1 pedido por aprobar")
    }

    func testSinPermisoParaPedirNoSeCuentanPedidos() {
        XCTAssertEqual(C.resumen(puedePedir: false, pedidosEnEspera: 2, ordenesEnEspera: 0), "Órdenes y proveedores")
        XCTAssertEqual(C.resumen(puedePedir: false, pedidosEnEspera: 2, ordenesEnEspera: 1), "1 orden por aprobar")
    }
}
