@testable import NexaraApp
import XCTest

/// Apagar la pantalla y desbloquear enseguida no vuelve a pedir Face ID (Android: 5 min por omisión).
final class AppLockGraciaTests: XCTestCase {
    func testSinFondoNoBloquea() {
        XCTAssertFalse(AppLock.debeBloquear(enFondoDesde: nil))
    }

    func testMenosDeCincoMinutosNoBloquea() {
        let ahora = Date()
        XCTAssertFalse(AppLock.debeBloquear(enFondoDesde: ahora.addingTimeInterval(-30), ahora: ahora))
        XCTAssertFalse(AppLock.debeBloquear(enFondoDesde: ahora.addingTimeInterval(-299), ahora: ahora))
    }

    func testCincoMinutosOMasBloquea() {
        let ahora = Date()
        XCTAssertTrue(AppLock.debeBloquear(enFondoDesde: ahora.addingTimeInterval(-300), ahora: ahora))
        XCTAssertTrue(AppLock.debeBloquear(enFondoDesde: ahora.addingTimeInterval(-3600), ahora: ahora))
    }
}
