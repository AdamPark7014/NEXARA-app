import XCTest
@testable import NexaraApp

/// Gemela de `ListaDeApoyoTest.kt` y de `sin-permiso.spec.ts`.
final class ListaDeApoyoTests: XCTestCase {
    func testUnaListaQueFalloNoEsUnaListaVacia() async {
        let llena = await leerDeApoyo { [1] }
        XCTAssertEqual(llena, [1])
        let vacia = await leerDeApoyo { [Int]() }
        XCTAssertEqual(vacia, [])
        let caida: [Int]? = await leerDeApoyo { throw ApiError.http(500, nil) }
        XCTAssertNil(caida)
        let sinRed: [Int]? = await leerDeApoyo { throw ApiError.transport(URLError(.notConnectedToInternet)) }
        XCTAssertNil(sinRed)
    }

    func testSinPermisoLlegaVaciaPorqueReintentarNoLaTrae() async {
        let lista: [Int]? = await leerDeApoyo { throw ApiError.http(403, "Sin permiso") }
        XCTAssertEqual(lista, [])
    }

    func testElAvisoNombraLoQueNoCargoIgualQueLaWeb() {
        XCTAssertEqual(ListaDeApoyoRules.titulo(["las personas"]), "No se pudieron cargar las personas")
        XCTAssertEqual(ListaDeApoyoRules.titulo(["los clientes", "las personas"]), "No se pudieron cargar los clientes ni las personas")
        XCTAssertEqual(
            ListaDeApoyoRules.titulo(["los proyectos", "los clientes", "las personas"]),
            "No se pudieron cargar los proyectos, los clientes ni las personas"
        )
    }

    func testCadaDestinoSabeSiSuListaFallo() {
        let o = OpcionesDestino(noCargaron: [ListaDeApoyoRules.proyectos])
        XCTAssertTrue(o.fallo(.proyecto))
        XCTAssertFalse(o.fallo(.servicio))
        XCTAssertFalse(o.fallo(.operativo))
    }
}
