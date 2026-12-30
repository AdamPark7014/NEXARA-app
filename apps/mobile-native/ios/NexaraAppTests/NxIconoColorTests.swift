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

    /// Adam (12-2026): «todos deben tener distinto icono». Supervisión salía con el de Actividades.
    func testNingunModuloComparteDibujoConOtro() {
        var vistos: [String: String] = [:]
        let claves: [String] = CoreExtraModule.allCases.map(\.rawValue) + ["actividades", "asistencia", "chat"]
        for clave in claves {
            guard let dibujo = NxIconoColor.dibujo(clave) else { continue }
            XCTAssertNil(vistos[dibujo], "\(clave) usa el dibujo de \(vistos[dibujo] ?? "")")
            vistos[dibujo] = clave
        }
    }

    func testLoDesconocidoNoTieneDibujo() {
        XCTAssertNil(NxIconoColor.dibujo("no-existe"))
        XCTAssertFalse(NxIconoColor.tiene(nil))
    }
}
