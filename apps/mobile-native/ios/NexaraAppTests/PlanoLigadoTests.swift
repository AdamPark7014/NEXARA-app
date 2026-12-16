import XCTest
@testable import NexaraApp

/// Reestructura 3.16: la actividad de la que sale un plano lo dice en su detalle.
final class PlanoLigadoTests: XCTestCase {
    func testSoloConDisenoLigadoSeDice() {
        XCTAssertNotNil(ActivityDetailRules.planoLigado(["cctvDisenoId": 12]))
        XCTAssertNotNil(ActivityDetailRules.planoLigado(["cctvDisenoId": NSNumber(value: 3)]))
        XCTAssertNil(ActivityDetailRules.planoLigado(["cctvDisenoId": NSNull()]))
        XCTAssertNil(ActivityDetailRules.planoLigado([:]))
    }
}
