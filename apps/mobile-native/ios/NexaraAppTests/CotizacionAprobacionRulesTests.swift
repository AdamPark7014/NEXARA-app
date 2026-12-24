import XCTest
@testable import NexaraApp

/// Los mismos casos que `CotizacionAprobacionRulesTest.kt`.
final class CotizacionAprobacionRulesTests: XCTestCase {
    private func a(_ motivo: String?, _ estado: String?) -> CotizacionAutorizacion {
        CotizacionAutorizacion(motivo: motivo, estado: estado)
    }

    func testElBotonSigueLoQueDiceElServidor() {
        XCTAssertEqual(CotizacionAprobacionRules.paso(borradorListo: true, a("margen", "por_pedir")), .pedir)
        XCTAssertEqual(CotizacionAprobacionRules.paso(borradorListo: true, a("monto", "pendiente")), .esperar)
        XCTAssertEqual(CotizacionAprobacionRules.paso(borradorListo: true, a("monto", "autorizada")), .libre)
        XCTAssertEqual(CotizacionAprobacionRules.paso(borradorListo: true, a(nil, nil)), .libre)
        XCTAssertEqual(CotizacionAprobacionRules.paso(borradorListo: true, nil), .libre)
    }

    func testSinUnBorradorListoNoSePideNada() {
        XCTAssertEqual(CotizacionAprobacionRules.paso(borradorListo: false, a("margen", "por_pedir")), .libre)
        XCTAssertNil(CotizacionAprobacionRules.porQue(borradorListo: false, a("margen", "por_pedir"), margenMinimo: 12))
    }

    func testDicePorQueConLasPalabrasDeLaWeb() {
        XCTAssertEqual(
            CotizacionAprobacionRules.porQue(borradorListo: true, a("margen", "por_pedir"), margenMinimo: 12),
            "Con margen debajo de 12 %, la autoriza dirección antes de enviarse."
        )
        XCTAssertEqual(
            CotizacionAprobacionRules.porQue(borradorListo: true, a("margen", "por_pedir"), margenMinimo: nil),
            "Con margen debajo de 10 %, la autoriza dirección antes de enviarse."
        )
        XCTAssertEqual(
            CotizacionAprobacionRules.porQue(borradorListo: true, a("monto", "por_pedir"), margenMinimo: nil),
            "Por su monto, la autoriza dirección antes de enviarse."
        )
        XCTAssertEqual(
            CotizacionAprobacionRules.porQue(borradorListo: true, a("monto", "pendiente"), margenMinimo: nil),
            "Ya la tiene dirección. Te avisamos cuando conteste."
        )
        XCTAssertEqual(
            CotizacionAprobacionRules.porQue(borradorListo: true, a("monto", "autorizada"), margenMinimo: nil),
            "Dirección ya la autorizó: se puede enviar."
        )
        XCTAssertNil(CotizacionAprobacionRules.porQue(borradorListo: true, nil, margenMinimo: nil))
    }

    func testElAvisoAlPedirlaDiceComoQuedo() {
        XCTAssertEqual(CotizacionAprobacionRules.aviso(a("monto", "pendiente")), "Se la pedimos a dirección. Te avisamos cuando conteste.")
        XCTAssertEqual(CotizacionAprobacionRules.aviso(a("monto", "autorizada")), "Dirección ya la autorizó: se puede enviar.")
    }
}
