import XCTest
@testable import NexaraApp

/// Una clave sin dibujo no avisa: la fila pierde el icono y su hueco (pasó en «Viáticos» de quien pide lo suyo).
final class NxIconoColorTests: XCTestCase {
    func testLosNombresSinPrefijoTienenDibujoComoEnAndroid() {
        XCTAssertEqual(NxIconoColor.dibujo("viaticos"), "maleta")
        XCTAssertEqual(NxIconoColor.dibujo("gastos"), "tarjeta")
        XCTAssertEqual(NxIconoColor.dibujo("vehiculos"), "vehiculo")
        XCTAssertEqual(NxIconoColor.dibujo("facturas"), "factura")
        XCTAssertEqual(NxIconoColor.dibujo("pagos-empleados"), "pagos")
    }

    func testLoDesconocidoNoTieneDibujo() {
        XCTAssertNil(NxIconoColor.dibujo("no-existe"))
        XCTAssertFalse(NxIconoColor.tiene(nil))
    }
}
