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
        XCTAssertEqual(NxColumna.anchoContenido + NxBarraLateral.ancho, 1264)
    }

    /// Los mismos cortes que Android y la web.
    func testElAcomodoSigueLosCortesDeLaWeb() {
        XCTAssertEqual(NxAcomodo.para(ancho: 440, alto: 956), .barraInferior)  // iPhone en vertical
        XCTAssertEqual(NxAcomodo.para(ancho: 874, alto: 402), .riel)          // iPhone acostado
        XCTAssertEqual(NxAcomodo.para(ancho: 744, alto: 1133), .riel)         // iPad mini en vertical
        XCTAssertEqual(NxAcomodo.para(ancho: 1032, alto: 1376), .lateral)     // iPad de 13" en vertical
        XCTAssertEqual(NxAcomodo.para(ancho: 956, alto: 440), .riel)          // iPhone Pro Max acostado: bajito
        XCTAssertEqual(NxAcomodo.para(ancho: 1194, alto: 834), .lateral)      // iPad de 11" acostado
    }

    /// Inicio en dos columnas: acostada o 840 de contenido, como Android.
    func testInicioVaEnDosColumnasEnPantallasAnchas() {
        XCTAssertTrue(NxColumna.dosColumnas(anchoContenido: 786, ancho: 874, alto: 402))     // iPhone acostado
        XCTAssertFalse(NxColumna.dosColumnas(anchoContenido: 656, ancho: 744, alto: 1133))   // iPad mini vertical
        XCTAssertTrue(NxColumna.dosColumnas(anchoContenido: 1000, ancho: 1376, alto: 1032))  // iPad 13" acostado
        XCTAssertFalse(NxColumna.dosColumnas(anchoContenido: 440, ancho: 440, alto: 956))    // iPhone vertical
    }

    @MainActor
    func testElMenuSabeQueModuloEstaAbierto() {
        XCTAssertEqual(ModulosNavegacion.clave(de: .modulo(.cotizaciones)), CoreExtraModule.cotizaciones.rawValue)
        XCTAssertEqual(ModulosNavegacion.clave(de: .clientes), "clientes")
        XCTAssertNil(ModulosNavegacion.clave(de: .perfil))
        XCTAssertNil(ModulosNavegacion.clave(de: nil))
    }
}
