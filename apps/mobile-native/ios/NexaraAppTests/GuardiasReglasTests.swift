import XCTest
@testable import NexaraApp

// Guardias de fin de semana: las mismas reglas que `GuardiasRulesTest.kt` y la web. Escritas sin Mac (19-12-2026);
// las corre el trabajo «iOS · pruebas unitarias» del CI.

final class GuardiasReglasTests: XCTestCase {
    func testSoloSabadosYDomingosDeHoyEnAdelante() {
        XCTAssertEqual(
            GuardiasReglas.diasProgramables(hoy: "2026-12-19", hasta: "2027-01-02"),
            ["2026-12-19", "2026-12-20", "2026-12-26", "2026-12-27", "2027-01-02"]
        )
        XCTAssertEqual(GuardiasReglas.diasProgramables(hoy: "2026-12-21", hasta: "2026-12-27"), ["2026-12-26", "2026-12-27"])
    }

    func testNombraElDiaComoLaWeb() {
        XCTAssertEqual(GuardiasReglas.diaCorto("2026-12-19"), "sáb 19 dic")
        XCTAssertEqual(GuardiasReglas.etiquetaDia("2026-12-19", hoy: "2026-12-19"), "Hoy · sáb 19 dic")
        XCTAssertEqual(GuardiasReglas.etiquetaDia("2026-12-20", hoy: "2026-12-19"), "Mañana · dom 20 dic")
    }

    func testFinesDeSemanaDelRangoYCualYaPaso() {
        let fines = GuardiasReglas.finesDeSemana(desde: "2026-12-14", hasta: "2026-12-28", hoy: "2026-12-21")
        XCTAssertEqual(fines.map(\.sabado), ["2026-12-19", "2026-12-26"])
        XCTAssertTrue(fines[0].pasado)
        XCTAssertFalse(fines[1].pasado)
        // Si el rango empieza en domingo, ese domingo cuenta aunque su sábado quede fuera.
        let desdeDomingo = GuardiasReglas.finesDeSemana(desde: "2026-12-13", hasta: "2026-12-21", hoy: "2026-12-21")
        XCTAssertEqual(desdeDomingo.first?.sabado, "2026-12-12")
        XCTAssertEqual(desdeDomingo.first?.dias, ["2026-12-13"])
    }

    func testDiceQuienLlegoYQuienNo() {
        XCTAssertEqual(GuardiasReglas.estado(Guardia(id: 1, estado: "NO_LLEGO"))?.texto, "No llegó")
        XCTAssertEqual(GuardiasReglas.estado(Guardia(id: 1, estado: "ESPERANDO"))?.texto, "Sin entrada")
        XCTAssertEqual(GuardiasReglas.estado(Guardia(id: 1, estado: "LLEGO"))?.texto, "Llegó")
        XCTAssertEqual(GuardiasReglas.estado(Guardia(id: 1, estado: "LLEGO", entradaAt: "2026-12-19T13:03:00Z"))?.texto, "Llegó 07:03")
        // Un API viejo no manda estado: no se inventa nada.
        XCTAssertNil(GuardiasReglas.estado(Guardia(id: 1)))
        XCTAssertNil(GuardiasReglas.estado(Guardia(id: 1, estado: "PROXIMA")))
    }

    func testInsigniaDelFinDeSemana() {
        XCTAssertNil(GuardiasReglas.insigniaFin([]))
        XCTAssertEqual(GuardiasReglas.insigniaFin([Guardia(id: 1)]), "1 de guardia")
        XCTAssertEqual(GuardiasReglas.insigniaFin([Guardia(id: 1), Guardia(id: 2, estado: "LLEGO")]), "2 de guardia")
        XCTAssertEqual(GuardiasReglas.insigniaFin([Guardia(id: 1, estado: "NO_LLEGO"), Guardia(id: 2)]), "1 no llegó")
    }

    func testPidePersonaYDia() {
        XCTAssertEqual(GuardiasReglas.falta(persona: nil, dia: "2026-12-19"), "Elige a la persona")
        XCTAssertEqual(GuardiasReglas.falta(persona: 5, dia: nil), "Elige el día")
        XCTAssertNil(GuardiasReglas.falta(persona: 5, dia: "2026-12-19"))
        XCTAssertEqual(
            GuardiasReglas.textoQuitar(nombre: "Erick", dia: "2026-12-19"),
            "Erick ya no tendrá guardia el sáb 19 dic ni recibirá el aviso."
        )
    }
}
