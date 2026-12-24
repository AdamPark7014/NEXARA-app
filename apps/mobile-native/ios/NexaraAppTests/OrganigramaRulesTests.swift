import XCTest
@testable import NexaraApp

/// Mismos casos que Android `OrganigramaRulesTest`.
final class OrganigramaRulesTests: XCTestCase {
    private let ana = PersonaOrg(id: 3, nombre: "Ana", puesto: "Técnica", managerId: 2)
    private var beto: PersonaOrg { PersonaOrg(id: 2, nombre: "Beto", puesto: " Ingeniero ", managerId: 1, children: [ana]) }
    private var jefa: PersonaOrg {
        PersonaOrg(id: 1, nombre: "Zoe", puesto: "Directora", children: [PersonaOrg(id: 4, nombre: "Álvaro", managerId: 1, lateralDeId: 2), beto])
    }
    private var filas: [OrganigramaRules.Fila] { OrganigramaRules.filas([jefa]) }

    func testCadaJefeVaSeguidoDeSuGente() {
        XCTAssertEqual(filas.map(\.id), [1, 4, 2, 3])
        XCTAssertEqual(filas.map(\.nivel), [0, 1, 1, 2])
    }

    func testLaSangriaTieneTope() {
        var p = PersonaOrg(id: 10, nombre: "Último")
        for i in 0..<7 { p = PersonaOrg(id: 11 + i, nombre: "N\(i)", children: [p]) }
        XCTAssertEqual(OrganigramaRules.filas([p]).last?.nivel, OrganigramaRules.nivelMaximo)
    }

    func testElRenglonDicePuestoGenteYColocacion() {
        XCTAssertEqual(filas.map(OrganigramaRules.subtitulo), ["Directora · 3 a cargo", "Al lado de Beto", "Ingeniero · 1 a cargo", "Técnica"])
    }

    func testBuscaSinAcentosYSinSangria() {
        XCTAssertEqual(OrganigramaRules.buscar(filas, " alvaro ").map(\.id), [4])
        XCTAssertEqual(OrganigramaRules.buscar(filas, "TECNICA").map(\.nivel), [0])
        XCTAssertEqual(OrganigramaRules.buscar(filas, " "), filas)
    }

    func testNadieReportaASuPropiaGente() {
        XCTAssertEqual(OrganigramaRules.opciones(filas, para: beto).map(\.nombre), ["Álvaro", "Zoe"])
        XCTAssertTrue(OrganigramaRules.opciones(filas, para: jefa).isEmpty)
    }

    func testAvisaAntesDeCambiarDeJefe() {
        XCTAssertNil(OrganigramaRules.avisoDeJefe(antes: 1, ahora: 1, nombre: "Zoe"))
        XCTAssertEqual(OrganigramaRules.avisoDeJefe(antes: 1, ahora: 2, nombre: "Beto"), "Sus solicitudes y su equipo pasan a Beto.")
        XCTAssertEqual(OrganigramaRules.avisoDeJefe(antes: 1, ahora: nil, nombre: nil), "Se queda sin jefe: nadie recibirá sus solicitudes como jefe directo.")
    }
}
