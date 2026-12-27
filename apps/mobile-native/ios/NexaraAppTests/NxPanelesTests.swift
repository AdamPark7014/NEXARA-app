import XCTest
@testable import NexaraApp

/// Lista y detalle lado a lado: solo donde caben los dos. Mismos cortes que `NxPanelesTest` de Android.
final class NxPanelesTests: XCTestCase {
    func testSoloDondeCabenLosDos() {
        XCTAssertTrue(NxPaneles.dos(ancho: 1194, alto: 834))
        XCTAssertTrue(NxPaneles.dos(ancho: 1024, alto: 1366))
        XCTAssertFalse(NxPaneles.dos(ancho: 393, alto: 852))
        XCTAssertFalse(NxPaneles.dos(ancho: 932, alto: 430))
        XCTAssertFalse(NxPaneles.dos(ancho: 834, alto: 1194))
    }

    func testLaListaTomaUnTercioConTopes() {
        XCTAssertEqual(NxPaneles.anchoLista(1194), 398)
        XCTAssertEqual(NxPaneles.anchoLista(1024), 360)
        XCTAssertEqual(NxPaneles.anchoLista(1366), 440)
    }

    /// La hoja del iPad mide lo que su contenido: ni cortada con pantalla libre abajo, ni vacía con dos renglones.
    func testLaHojaMideLoQueSuContenido() {
        XCTAssertEqual(NxAltoDeHojaEnTableta.de(contenido: 700, pantalla: 1180), 700)
        XCTAssertEqual(NxAltoDeHojaEnTableta.de(contenido: 1500, pantalla: 1180), 1084)
        XCTAssertEqual(NxAltoDeHojaEnTableta.de(contenido: 120, pantalla: 1180), 260)
        XCTAssertEqual(NxAltoDeHojaEnTableta.de(contenido: nil, pantalla: 1180), 760)
        XCTAssertEqual(NxAltoDeHojaEnTableta.de(contenido: nil, pantalla: 820), 724)
    }
}
