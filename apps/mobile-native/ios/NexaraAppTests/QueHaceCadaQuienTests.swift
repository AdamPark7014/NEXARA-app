import XCTest
@testable import NexaraApp

/// «Qué hace cada quien» (web `/erp/actividades/ahora`, API `actividades-panel/en-curso`).
final class QueHaceCadaQuienTests: XCTestCase {
    func testSoloLosPuestosQueLaApiContesta() {
        XCTAssertTrue(QueHaceCadaQuienRules.ve(roleKey: "rh", isSuperAdmin: false))
        XCTAssertTrue(QueHaceCadaQuienRules.ve(roleKey: "CEO", isSuperAdmin: false))
        XCTAssertTrue(QueHaceCadaQuienRules.ve(roleKey: nil, isSuperAdmin: true))
        XCTAssertFalse(QueHaceCadaQuienRules.ve(roleKey: "tecnico", isSuperAdmin: false))
    }

    func testDuracionComoLaWeb() {
        XCTAssertEqual(QueHaceCadaQuienRules.duracion(95), "1 h 35 min")
        XCTAssertEqual(QueHaceCadaQuienRules.duracion(40), "40 min")
        XCTAssertEqual(QueHaceCadaQuienRules.duracion(120), "2 h")
        XCTAssertEqual(QueHaceCadaQuienRules.duracion(nil), "0 min")
    }

    func testDecodificaYFiltra() throws {
        let json = #"{"enCurso":[{"userId":104,"nombre":"Javier Morales Ortega","actividadId":7,"frase":"Javier está instalando cámaras","vertiente":"PROYECTO","clase":"campo","proyectoId":3,"desde":"2026-12-24T15:00:00Z","minutos":95,"estimadoMin":60,"pasada":true},{"userId":105,"nombre":"Sofía Martínez Ruiz","actividadId":8,"frase":"Sofía está haciendo una cotización","vertiente":"OPERATIVO","clase":"administrativa","proyectoId":null,"desde":"2026-12-24T16:00:00Z","minutos":20,"estimadoMin":null,"pasada":false}],"cuenta":{"personas":2,"campo":1,"administrativas":1}}"#
        let panel = try JSONDecoder().decode(PanelEnCurso.self, from: Data(json.utf8))
        let filas = panel.enCurso ?? []
        XCTAssertEqual(QueHaceCadaQuienRules.filtrar(filas, .campo).map(\.userId), [104])
        XCTAssertEqual(QueHaceCadaQuienRules.filtrar(filas, .administrativa).map(\.userId), [105])
        XCTAssertEqual(QueHaceCadaQuienRules.meta(filas[0]), "Proyecto · De campo · estimado 1 h")
        XCTAssertEqual(QueHaceCadaQuienRules.meta(filas[1]), "Operativo · Administrativa")
    }
}
