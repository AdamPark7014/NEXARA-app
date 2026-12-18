import LocalAuthentication
import XCTest
@testable import NexaraApp

/// Face ID al volver (Adam 18-12: «funciona pero se queda en blanco… pasmada»).
final class AppLockTests: XCTestCase {
    func testSoloPideIdentidadDespuesDeCincoMinutos() {
        let ahora = Date()
        XCTAssertFalse(AppLock.debeBloquear(enFondoDesde: nil, ahora: ahora))
        XCTAssertFalse(AppLock.debeBloquear(enFondoDesde: ahora.addingTimeInterval(-60), ahora: ahora))
        XCTAssertTrue(AppLock.debeBloquear(enFondoDesde: ahora.addingTimeInterval(-301), ahora: ahora))
    }

    func testCancelacionesDelSistemaSeReintentanSolas() {
        XCTAssertTrue(AppLock.esPasajero(LAError.Code.systemCancel.rawValue))
        XCTAssertTrue(AppLock.esPasajero(LAError.Code.notInteractive.rawValue))
        XCTAssertTrue(AppLock.esPasajero(LAError.Code.appCancel.rawValue))
        XCTAssertFalse(AppLock.esPasajero(LAError.Code.userCancel.rawValue))
        XCTAssertFalse(AppLock.esPasajero(nil))
    }
}
