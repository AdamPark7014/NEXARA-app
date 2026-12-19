import XCTest
@testable import NexaraApp

/// Modelo único Área → Tipo (18-12-2026): mismo filtro que la web y Android.
final class TiposActividadRulesTests: XCTestCase {
    private func catalogo() throws -> CatalogoTipos {
        let json = """
        {"areas":[{"clave":"proyectos","nombre":"Proyectos","ayuda":""},{"clave":"servicios","nombre":"Servicios","ayuda":""},{"clave":"operativo","nombre":"Operativo","ayuda":""}],
         "tipos":[{"clave":"proyectos.instalacion","area":"proyectos","nombre":"Instalación","ayuda":"","coreKind":"obra","ticketType":"INSTALACION","ticketTypeCustom":null,"titulo":null,"pide":["proyecto","horario"],"cierre":"Fotos antes y después"},
                  {"clave":"servicios.preventivo","area":"servicios","nombre":"Preventivo","ayuda":"","coreKind":"servicio","ticketType":"PREVENTIVO","ticketTypeCustom":null,"titulo":null,"pide":[],"cierre":"Hoja"},
                  {"clave":"operativo.compra","area":"operativo","nombre":"Compra","ayuda":"","coreKind":"tarea","ticketType":"OTRO","ticketTypeCustom":"Compra de material","titulo":"Compra: ","pide":[],"cierre":"Factura"}]}
        """
        return try JSONDecoder().decode(CatalogoTipos.self, from: Data(json.utf8))
    }

    func testSoloAreasConTiposQueSePuedenAsignar() throws {
        let p = TiposActividadRules.permitidos(try catalogo(), kinds: [.tarea, .obra])
        XCTAssertEqual(p.areas.map(\.clave), ["proyectos", "operativo"])
        XCTAssertEqual(p.tipos.count, 2)
        XCTAssertTrue(TiposActividadRules.permitidos(nil, kinds: [.tarea]).tipos.isEmpty)
    }

    func testElTipoPideProyectoYHorario() throws {
        let t = try catalogo().tipos[0]
        XCTAssertTrue(t.pideProyecto)
        XCTAssertTrue(t.pideHorario)
        XCTAssertEqual(t.kind, .obra)
        XCTAssertEqual(t.cierreTexto, "Se da por terminada con: fotos antes y después.")
        XCTAssertEqual(t.pideTexto, "Te va a pedir: proyecto · día y hora")
    }
}
