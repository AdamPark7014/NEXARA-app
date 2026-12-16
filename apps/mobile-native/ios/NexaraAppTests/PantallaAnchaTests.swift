import XCTest
@testable import NexaraApp

/// iPad y horizontal (16-12-2026): la cámara sigue a la pantalla y la app va en una columna centrada.
final class PantallaAnchaTests: XCTestCase {
    func testLaCamaraTomaElAnguloDeLaPantalla() {
        XCTAssertEqual(NxGiroCamara.angulo(.portrait), 90)
        XCTAssertEqual(NxGiroCamara.angulo(.landscapeRight), 0)
        XCTAssertEqual(NxGiroCamara.angulo(.landscapeLeft), 180)
        XCTAssertEqual(NxGiroCamara.angulo(.portraitUpsideDown), 270)
        XCTAssertEqual(NxGiroCamara.angulo(nil), 90)
    }

    func testLaColumnaSoloSeNotaEnPantallasAnchas() {
        XCTAssertFalse(NxColumna.centra(anchoDePantalla: 440))   // iPhone Pro Max en vertical
        XCTAssertTrue(NxColumna.centra(anchoDePantalla: 1032))   // iPad de 13" en vertical
        XCTAssertTrue(NxColumna.centra(anchoDePantalla: 1194))   // iPad de 11" en horizontal
        // Con menú lateral el contenido llega más lejos que la columna de lectura, como Android (1000 dp).
        XCTAssertGreaterThan(NxColumna.anchoContenido, NxColumna.anchoMaximo)
        XCTAssertEqual(NxColumna.anchoContenido + NxBarraLateral.ancho, 1248)
    }
}
