import XCTest
@testable import NexaraApp

final class QuitarFotoDeCampoTests: XCTestCase {
    func testSoloSeQuitaLaFotoQueYaEstaEnElServidor() {
        XCTAssertTrue(CoreEvidence.sePuedeQuitarFoto("/uploads/activities/a.jpg"))
        for no in [nil, "", "data:image/jpeg;base64,AAAA"] { XCTAssertFalse(CoreEvidence.sePuedeQuitarFoto(no)) }
    }
}
