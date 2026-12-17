import XCTest
@testable import NexaraApp

// «Equipo y su papel» y «Dinero del proyecto»: mismas reglas que `EquipoYDinero.tsx` de la web (4be40bc).
final class ProyectoEquipoYDineroTests: XCTestCase {
    private func detalle(_ json: String) throws -> ProyectoDetalle {
        try JSONDecoder().decode(ProyectoDetalle.self, from: Data(json.utf8))
    }

    func testResponsableArribaYLoQueHaceCadaQuien() throws {
        let p = try detalle("""
        {"id":1,"responsable":{"id":101,"nombre":"Mariana López Herrera"},
         "members":[
           {"id":5,"userId":108,"role":"INSTALADOR","notas":"Cableado y racks","user":{"id":108,"nombre":"Luis Fernando Torres"}},
           {"id":6,"userId":120,"role":"APOYO","user":{"id":120,"nombre":"Ana Demo","puesto":"Técnica"}},
           {"id":7,"userId":121,"role":"APOYO","user":{"id":121,"nombre":"Beto Demo"}}
         ]}
        """)
        let f = ProyectoEquipoYDinero.equipo(miembros: p.members ?? [], responsable: p.responsable)
        XCTAssertEqual(f.map(\.id), ["resp", "5", "6", "7"])
        XCTAssertEqual(f[0].hace, "Lleva el proyecto")
        XCTAssertEqual(f[0].papel, "Responsable")
        XCTAssertEqual(f[1].hace, "Cableado y racks")
        XCTAssertEqual(f[1].papel, "Instalador")
        XCTAssertEqual(f[2].hace, "Técnica")
        XCTAssertEqual(f[3].hace, "Falta decir qué hará")
    }

    func testResponsableDentroDelEquipoSubeSinRepetirse() throws {
        let p = try detalle("""
        {"id":1,"responsable":{"id":101,"nombre":"Mariana López Herrera"},
         "members":[
           {"id":5,"userId":108,"role":"INSTALADOR","user":{"id":108,"nombre":"Luis Fernando Torres"}},
           {"id":6,"userId":101,"role":"COORDINADOR","user":{"id":101,"nombre":"Mariana López Herrera"}}
         ]}
        """)
        let f = ProyectoEquipoYDinero.equipo(miembros: p.members ?? [], responsable: p.responsable)
        XCTAssertEqual(f.map(\.id), ["6", "5"])
        XCTAssertEqual(f[0].papel, "Responsable")
    }

    func testDineroContraLoCotizado() {
        let d = ProyectoEquipoYDinero.dinero(CostosDelProyectoResumen(directo: .init(cotizado: 100_000, real: 62_000), avance: 45))
        XCTAssertEqual(d.consumido, 62)
        XCTAssertTrue(d.pasado)
        XCTAssertEqual(d.nota, "Vas en 62 % de lo cotizado con 45 % de avance.")
        let bien = ProyectoEquipoYDinero.dinero(CostosDelProyectoResumen(directo: .init(cotizado: 100_000, real: 50_000), avance: 45))
        XCTAssertFalse(bien.pasado)
        let sinAvance = ProyectoEquipoYDinero.dinero(CostosDelProyectoResumen(directo: .init(cotizado: 100_000, real: 50_000), avance: nil))
        XCTAssertEqual(sinAvance.nota, "Vas en 50 % de lo cotizado.")
    }

    func testSinCotizacionNoHayContraQue() {
        let d = ProyectoEquipoYDinero.dinero(CostosDelProyectoResumen(directo: .init(cotizado: nil, real: 8_000), avance: 30))
        XCTAssertNil(d.cotizado)
        XCTAssertFalse(d.pasado)
        XCTAssertEqual(d.nota, "Sin cotización ligada: no hay contra qué comparar.")
    }
}
