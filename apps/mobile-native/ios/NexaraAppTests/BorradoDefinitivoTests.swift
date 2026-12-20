import XCTest
@testable import NexaraApp

/// Adam, 20-12-2026: solo Christian, Getzemani y Adam borran para siempre (que desaparezca de la base); ellos también
/// dan de alta con el escáner en Almacén y Herramientas. Iván solo registra entradas y salidas; Claudia (tester) no
/// borra. Espejo de `BORRADO_DEFINITIVO_EMAILS` del API y de `PorRolTest` en Android.
final class BorradoDefinitivoTests: XCTestCase {
    func testSoloNivelAltoBorraParaSiempre() {
        XCTAssertTrue(CoreOrg.puedeBorrarDefinitivo("gerencia@nexara.com.mx"))
        XCTAssertTrue(CoreOrg.puedeBorrarDefinitivo(" Getzemani.DelValle@nexara.com.mx "))
        XCTAssertTrue(CoreOrg.puedeBorrarDefinitivo("developer@nexara.com.mx"))

        XCTAssertFalse(CoreOrg.puedeBorrarDefinitivo("administracion.ventas@nexara.com.mx"))
        XCTAssertFalse(CoreOrg.puedeBorrarDefinitivo("claudia.bernal@nexara.com.mx"))
        XCTAssertFalse(CoreOrg.puedeBorrarDefinitivo("lizeth.antonio@nexara.com.mx"))
        XCTAssertFalse(CoreOrg.puedeBorrarDefinitivo(nil))
    }

    func testIvanOperaPorSuPermisoYLaDireccionDePruebaSoloConsulta() {
        XCTAssertEqual(AlmacenReglas.perfil(esDireccion: false, permisos: ["stock.manage"]), .opera)
        XCTAssertEqual(AlmacenReglas.perfil(esDireccion: true, permisos: ["stock.manage"]), .direccion)
        XCTAssertEqual(HerramientasReglas.perfil(esDireccion: false, permisos: ["tools.manage"]), .administra)
        XCTAssertEqual(HerramientasReglas.perfil(esDireccion: true, permisos: ["tools.manage"]), .direccion)
    }

    func testGetzemaniEsDireccionYNoEmpleadaComoEnAndroid() {
        XCTAssertTrue(CoreOrg.isCeo("getzemani.delvalle@nexara.com.mx"))
        XCTAssertTrue(CoreOrg.esDireccion(email: "getzemani.delvalle@nexara.com.mx", roleKey: nil))
        XCTAssertTrue(CoreOrg.isNonEmployee("getzemani.delvalle@nexara.com.mx"))
    }
}
