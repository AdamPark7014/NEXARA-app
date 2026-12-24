import XCTest
@testable import NexaraApp

/// Gemelo de `EvaluacionRulesTest.kt`.
final class EvaluacionTests: XCTestCase {
    func testPidePersonaFechaYCalificacion() {
        var f = EvaluacionReglas.Formulario(fecha: "2026-12-24")
        XCTAssertEqual(EvaluacionReglas.falta(persona: nil, f), "Elige a la persona")
        XCTAssertEqual(EvaluacionReglas.falta(persona: 3, f), "Elige la calificación")
        f.calificacion = 4
        XCTAssertNil(EvaluacionReglas.falta(persona: 3, f))
        f.fecha = ""
        XCTAssertEqual(EvaluacionReglas.falta(persona: 3, f), "Elige la fecha")
    }

    func testAlCorregirLoBorradoViajaVacioYLaFechaCompleta() {
        var f = EvaluacionReglas.desde(EvaluacionPersonal(
            id: 1, period: "MONTHLY", reviewDate: "2026-12-01T00:00:00.000Z", overallRating: 4.5, goals: "Certificarse"
        ))
        f.metas = " "
        let c = EvaluacionReglas.cuerpo(persona: nil, f)
        XCTAssertEqual(c.goals, "")
        XCTAssertEqual(c.reviewDate, "2026-12-01T00:00:00.000Z")
        XCTAssertEqual(c.overallRating, 4.5)
        XCTAssertNil(c.userId)
        XCTAssertNil(c.status)
    }

    func testSeLeeComoEnLaWeb() {
        XCTAssertEqual(EvaluacionReglas.calificacion(4), "4 de 5")
        XCTAssertEqual(EvaluacionReglas.calificacion(4.5), "4.5 de 5")
        XCTAssertNil(EvaluacionReglas.calificacion(nil))
        XCTAssertEqual(["DRAFT", "SUBMITTED", "ACKNOWLEDGED"].map(EvaluacionReglas.estado), ["Borrador", "Enviada", "Recibida"])
    }
}
