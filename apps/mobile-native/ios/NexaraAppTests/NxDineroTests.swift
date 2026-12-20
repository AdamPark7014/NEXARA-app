import XCTest
@testable import NexaraApp

// MARK: - Pruebas del helper único de cifras de dinero (`NxDinero`, Ola 2, 19-12-2026)
//
// Los centavos van en un trozo aparte (más chico); todo lo que no es «pesos con dos decimales» se deja tal cual para
// que el helper sea seguro con cualquier cifra. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class NxDineroTests: XCTestCase {

    func testSeparaLosCentavosDeUnMonto() {
        let partes = NxDinero.partir("$297,134.00")
        XCTAssertEqual(partes.entero, "$297,134")
        XCTAssertEqual(partes.centavos, ".00")
    }

    func testLoQueSigueAlPuntoDecimalVaEnElTrozoChico() {
        let partes = NxDinero.partir("$1,234.50 MXN")
        XCTAssertEqual(partes.entero, "$1,234")
        XCTAssertEqual(partes.centavos, ".50 MXN")
    }

    func testSinCentavosOSinMontoNoSeParte() {
        for texto in ["$1,235", "—", "Sin dato", "5", "12.5 km", "3.456", "v1.20x", ".00", ""] {
            let partes = NxDinero.partir(texto)
            XCTAssertEqual(partes.entero, texto, texto)
            XCTAssertEqual(partes.centavos, "", texto)
        }
    }

    func testNegativosYMontosGrandesSeParten() {
        XCTAssertEqual(NxDinero.partir("-$1,000.00").entero, "-$1,000")
        XCTAssertEqual(NxDinero.partir("$12,345,678.90").centavos, ".90")
    }
}
