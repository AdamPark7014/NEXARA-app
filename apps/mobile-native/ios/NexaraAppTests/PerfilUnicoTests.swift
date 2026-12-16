import XCTest
@testable import NexaraApp

/// Reestructura 6.6: «Lo tuyo hoy» con `GET me/perfil`, los mismos textos que la web (`lib/perfil-unico.ts`).
final class PerfilUnicoTests: XCTestCase {

    private func perfil(_ json: String) throws -> PerfilUnico {
        try JSONDecoder().decode(PerfilUnico.self, from: Data(json.utf8))
    }

    func testSeisRenglonesEnOrdenConLoVencidoMarcado() throws {
        let p = try perfil(#"""
        {"persona": {"id": 7, "nombre": "Ana"}, "campo": true,
         "actividades": {"abiertas": 3, "vencidas": 1, "enCurso": {"id": 1, "titulo": "Instalar 4 cámaras", "lugar": "IPADE"}, "proximas": []},
         "viaticos": {"porComprobar": 1250.5, "porComprobarCuantos": 2, "enTramite": 1},
         "vehiculo": {"nombre": "Aveo blanco", "placas": "TXA-123", "estado": "EN_USO", "hasta": "2026-12-17T20:00:00.000Z"},
         "herramienta": {"enMiPoder": 2, "vencidas": 0, "piezas": [{"id": 1, "nombre": "Taladro", "devolverEl": "2026-12-18T18:00:00.000Z", "vencida": false}]},
         "kit": null,
         "rendimiento": {"desde": "2026-12-14", "hasta": "2026-12-20", "nivel": "BAJO", "indice": 0.8, "medidas": 3, "noCumplidas": 1},
         "sinLeer": []}
        """#)
        let r = PerfilUnicoRules.renglones(p)
        XCTAssertEqual(r.map(\.parte), PerfilUnicoRules.Parte.allCases)
        XCTAssertEqual(r[0].valor, "3")
        XCTAssertEqual(r[0].detalle, "En curso: Instalar 4 cámaras · IPADE")
        XCTAssertEqual(r[0].aviso, "1 vencida")
        XCTAssertEqual(r[0].tono, .danger)
        XCTAssertEqual(r[1].valor, "$1,250.50")
        XCTAssertEqual(r[1].detalle, "2 por comprobar · 1 en trámite")
        XCTAssertEqual(r[2].detalle, "TXA-123 · En uso hasta el 17 dic")
        XCTAssertEqual(r[3].detalle, "Taladro, se devuelve el 18 dic")
        XCTAssertEqual(r[4].valor, "Sin kit")
        XCTAssertEqual(r[5].valor, "Bajo")
        XCTAssertEqual(r[5].detalle, "3 medidas esta semana · 1 no cumplida")
        XCTAssertEqual(r[5].tono, .warning)
    }

    func testLoQueNoSePudoLeerSeDiceEnVezDeUnCero() throws {
        let p = try perfil(#"{"campo": true, "actividades": null, "viaticos": {"porComprobar": 0}, "sinLeer": ["actividades", "viaticos"]}"#)
        let r = PerfilUnicoRules.renglones(p)
        XCTAssertTrue(r[0].sinLeer)
        XCTAssertEqual(r[1].detalle, "No se pudo leer")
        XCTAssertEqual(r[2].valor, "Ninguno")
    }

    func testElDiaEsElDeMexico() {
        XCTAssertEqual(PerfilUnicoRules.diaMes("2026-12-18T03:00:00.000Z"), "17 dic")
        XCTAssertEqual(PerfilUnicoRules.diaMes(nil), "")
    }
}
