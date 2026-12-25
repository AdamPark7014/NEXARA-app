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
}
