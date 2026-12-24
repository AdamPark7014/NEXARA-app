import XCTest
@testable import NexaraApp

final class ClienteActividadTests: XCTestCase {
    private typealias R = ClienteActividadReglas
    private let activo = R.Opcion(nombre: "Colegio Montebello", servicioId: 8, padronId: 4)
    private let nuevo = R.Opcion(nombre: "Bodega Norte", padronId: 9)
    private let final = R.Opcion(nombre: "Aurora", finalId: 9)

    func testSaleTambienElQueFaltaActivarPorNombreYSinRepetir() {
        XCTAssertEqual(R.ordenar([activo, nuevo, activo, final, R.Opcion(nombre: " ", padronId: 1)]), [final, nuevo, activo])
    }

    func testSoloSeActivaElQueNoEstaEnOperacion() {
        XCTAssertTrue(nuevo.hayQueActivar)
        XCTAssertFalse(activo.hayQueActivar)
        XCTAssertFalse(final.hayQueActivar)
    }

    func testElMismoNumeroNoConfundeAUnClienteFinalConUnoDelPadron() {
        XCTAssertEqual(R.elegida([nuevo, final], clave: "f9", servicioId: nil), final)
        XCTAssertEqual(R.elegida([nuevo, activo], clave: nil, servicioId: 8), activo)
        XCTAssertNil(R.elegida([nuevo, activo], clave: nil, servicioId: nil))
    }

    func testPideClienteSalvoConProyectoEnUnTrasladoOSinLista() {
        XCTAssertEqual(R.falta(pideCliente: true, conProyecto: false, esTraslado: false, elegida: nil, hayOpciones: true), "Elige el cliente")
        XCTAssertNil(R.falta(pideCliente: true, conProyecto: false, esTraslado: false, elegida: nuevo, hayOpciones: true))
        XCTAssertNil(R.falta(pideCliente: true, conProyecto: true, esTraslado: false, elegida: nil, hayOpciones: true))
        XCTAssertNil(R.falta(pideCliente: true, conProyecto: false, esTraslado: true, elegida: nil, hayOpciones: true))
        XCTAssertNil(R.falta(pideCliente: true, conProyecto: false, esTraslado: false, elegida: nil, hayOpciones: false))
        XCTAssertNil(R.falta(pideCliente: false, conProyecto: false, esTraslado: false, elegida: nil, hayOpciones: true))
    }
}
