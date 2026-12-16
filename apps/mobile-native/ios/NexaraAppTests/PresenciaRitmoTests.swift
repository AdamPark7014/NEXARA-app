import XCTest
@testable import NexaraApp

// MARK: - El ritmo del orbe del Asistente NEXARA (16-12-2026)
//
// Mismos tiempos que la web (`presencia.module.css`) y Android (`PresenciaRitmoTest`).

final class PresenciaRitmoTests: XCTestCase {

    private let d = 0.0005

    func testRespiraMasRapidoCuandoAtiendeYCuandoPiensa() {
        XCTAssertEqual(PresenciaRitmo.periodoRespiro(.reposo), 4.8, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.periodoRespiro(.hablando), 4.8, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.periodoRespiro(.atento), 3.2, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.periodoRespiro(.pensando), 2.0, accuracy: d)
    }

    func testLaRespiracionVaDeCeroAUnoYVuelveEnUnPeriodo() {
        XCTAssertEqual(PresenciaRitmo.respiro(.reposo, t: 0), 0, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.respiro(.reposo, t: 2.4), 1, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.respiro(.reposo, t: 4.8), 0, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.respiro(.pensando, t: 1), 1, accuracy: d)
    }

    func testLaEsferaCreceSeisPorCientoYElHaloSeAbreYSeEnciendeConElla() {
        XCTAssertEqual(PresenciaRitmo.escalaEsfera(respiro: 0), 1, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaEsfera(respiro: 1), 1.06, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaHalo(respiro: 0), 1, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaHalo(respiro: 1), 1.22, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.opacidadHalo(respiro: 0), 0.42, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.opacidadHalo(respiro: 1), 0.78, accuracy: d)
    }

    func testLasLucesDelBordeGiranUnaEn16SegundosYLaOtraAlRevesEn11() {
        XCTAssertEqual(PresenciaRitmo.giroBorde(t: 0), 0, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.giroBorde(t: 8), 180, accuracy: 0.01)
        XCTAssertEqual(PresenciaRitmo.giroBorde(t: 16), 0, accuracy: 0.01)
        XCTAssertEqual(PresenciaRitmo.giroBordeContrario(t: 5.5), -180, accuracy: 0.01)
    }

    func testLaLuzDePensarDaUnaVueltaCadaSegundoYMedio() {
        XCTAssertEqual(PresenciaRitmo.giroLuz(tEstado: 0), 0, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.giroLuz(tEstado: 1), 240, accuracy: 0.01)
        XCTAssertEqual(PresenciaRitmo.giroLuz(tEstado: 2), 120, accuracy: 0.01)
    }

    func testElEmblemaSeAcercaAlAtenderLateAlPensarYDaCuatroLatidosAlHablar() {
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.reposo, tEstado: 3), 1, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.atento, tEstado: 3), 1.06, accuracy: d)
        // Pensando: un latido por segundo, sin fin.
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.pensando, tEstado: 0), 1, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.pensando, tEstado: 0.5), 1.09, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.pensando, tEstado: 7.5), 1.09, accuracy: d)
        // Hablando: cuatro latidos de 0.55 s y se queda quieto.
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.hablando, tEstado: 0.275), 1.09, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.hablando, tEstado: 1.925), 1.09, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.hablando, tEstado: 2.2), 1, accuracy: d)
        XCTAssertEqual(PresenciaRitmo.escalaEmblema(.hablando, tEstado: 2.475), 1, accuracy: d)
    }

    func testAlHablarSueltaDosOndasQueSeAbrenYSeApaganYNadaMas() throws {
        XCTAssertNil(PresenciaRitmo.onda(.reposo, tEstado: 0.3))
        XCTAssertNil(PresenciaRitmo.onda(.pensando, tEstado: 0.3))

        let nace = try XCTUnwrap(PresenciaRitmo.onda(.hablando, tEstado: 0))
        XCTAssertEqual(nace.escala, 1, accuracy: d)
        XCTAssertEqual(nace.opacidad, 0.55, accuracy: d)

        let media = try XCTUnwrap(PresenciaRitmo.onda(.hablando, tEstado: 0.55))
        XCTAssertEqual(media.escala, 1.45, accuracy: d)
        XCTAssertEqual(media.opacidad, 0.275, accuracy: d)

        // La segunda onda vuelve a nacer en 1.1 s.
        let segunda = try XCTUnwrap(PresenciaRitmo.onda(.hablando, tEstado: 1.1))
        XCTAssertEqual(segunda.escala, 1, accuracy: d)
        let ultima = try XCTUnwrap(PresenciaRitmo.onda(.hablando, tEstado: 2.19))
        XCTAssertLessThan(ultima.opacidad, 0.01)
        XCTAssertNil(PresenciaRitmo.onda(.hablando, tEstado: 2.2))
    }

    func testElEmblemaTraeSusTrecePiezasYCadaTrazoSaleComoPoligonosCerrables() {
        XCTAssertEqual(EmblemaNexara.piezas.count, 13)
        for pieza in EmblemaNexara.piezas {
            let poligonos = EmblemaNexara.poligonos(pieza.d)
            XCTAssertFalse(poligonos.isEmpty, "pieza sin trazo: \(pieza.d.prefix(20))")
            for poligono in poligonos {
                XCTAssertGreaterThanOrEqual(poligono.count, 3)
                for punto in poligono {
                    XCTAssertTrue(punto.x >= 0 && punto.x <= EmblemaNexara.ancho, "punto fuera del emblema: \(punto)")
                    XCTAssertTrue(punto.y >= 0 && punto.y <= EmblemaNexara.alto, "punto fuera del emblema: \(punto)")
                }
            }
            XCTAssertTrue(pieza.degradado >= -1 && pieza.degradado < EmblemaNexara.degradados.count)
        }
        XCTAssertTrue(EmblemaNexara.poligonos("M1 2L3 4Z").isEmpty)
    }
}
