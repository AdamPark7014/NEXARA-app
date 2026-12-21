import XCTest
@testable import NexaraApp

final class EvidenciaIARulesTests: XCTestCase {
    func testDescripcionCorta() {
        XCTAssertTrue(EvidenciaIARules.descripcionCorta(nil))
        XCTAssertTrue(EvidenciaIARules.descripcionCorta("Curso"))
        XCTAssertTrue(EvidenciaIARules.descripcionCorta("Curso de cinco horas"))
        XCTAssertFalse(EvidenciaIARules.descripcionCorta("Curso de cámaras IP de 5 horas en IPADE"))
    }

    func testMotivoDeBloqueo() {
        let larga = "Curso de cámaras IP de 5 horas en IPADE"
        XCTAssertNotNil(EvidenciaIARules.motivoDeBloqueo("corto", nil))
        XCTAssertNil(EvidenciaIARules.motivoDeBloqueo(larga, nil))
        let falta = CoreEvidenciaSugerida(suficiente: false, faltan: ["¿Cuántas cámaras?"], campos: [], archivo: nil, origen: "ia")
        XCTAssertEqual(EvidenciaIARules.motivoDeBloqueo(larga, falta), "Falta detalle en la descripción: ¿Cuántas cámaras?")
        let ok = CoreEvidenciaSugerida(suficiente: true, faltan: [], campos: [], archivo: nil, origen: "ia")
        XCTAssertNil(EvidenciaIARules.motivoDeBloqueo(larga, ok))
    }

    func testEtiquetaMomento() {
        XCTAssertEqual(EvidenciaIARules.etiquetaMomento("EN_PROGRESO"), "En progreso")
        XCTAssertEqual(EvidenciaIARules.etiquetaMomento("X"), "X")
    }
}
