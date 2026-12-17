import XCTest
@testable import NexaraApp

// «Para cerrar el proyecto»: mismas reglas que `apps/web/lib/proyecto-para-cerrar.ts`.
final class ProyectoParaCerrarTests: XCTestCase {
    private func detalle(_ json: String) throws -> ProyectoDetalle {
        try JSONDecoder().decode(ProyectoDetalle.self, from: Data(json.utf8))
    }

    func testPendientesConRequerimientosTrabajoYActa() throws {
        let p = try detalle("""
        {"id":1,"title":"Obra","status":"ACTIVE",
         "resumen":{"avance":{"total":12,"cerradas":8,"abiertas":4}},
         "requirements":[
           {"id":1,"titulo":"Permiso de acceso","status":"CUMPLIDO","responsable":{"id":101,"nombre":"Mariana López Herrera"},"completedAt":"2026-12-12T18:00:00.000Z"},
           {"id":2,"titulo":"Horario de obra","status":"PENDIENTE","dueDate":"2026-12-18T00:00:00.000Z"},
           {"id":3,"titulo":"Andamios","status":"NO_APLICA"}
         ],
         "documents":[{"id":9,"nombre":"plano.pdf","kind":"PLANO"}]}
        """)
        let l = ProyectoParaCerrar.lista(p)
        XCTAssertEqual(l.items.map(\.id), ["req-1", "req-2", "trabajo", "acta"])
        XCTAssertEqual(l.items[0].hecho, true)
        XCTAssertTrue(l.items[0].detalle.hasPrefix("Mariana López Herrera · 12 dic"))
        XCTAssertTrue(l.items[1].detalle.hasPrefix("Para el 18 dic"))
        XCTAssertEqual(l.items[2].detalle, "Van 8 de 12")
        XCTAssertEqual(l.items[3].detalle, "Súbela en Documentos")
        XCTAssertEqual(l.texto, "1 de 4 · no se puede cerrar con pendientes")
    }

    func testTodoListo() throws {
        let p = try detalle("""
        {"id":1,"status":"ACTIVE","resumen":{"avance":{"total":3,"cerradas":3,"abiertas":0}},
         "requirements":[],"documents":[{"id":2,"nombre":"Acta de entrega firmada.pdf","createdAt":"2026-12-15T10:00:00Z"}]}
        """)
        let l = ProyectoParaCerrar.lista(p)
        XCTAssertEqual(l.items.map(\.hecho), [true, true])
        XCTAssertEqual(l.items[0].detalle, "Las 3 cerradas")
        XCTAssertEqual(l.texto, "Todo listo para cerrar")
    }

    func testSinActividadesYActaPorTipo() throws {
        let p = try detalle("""
        {"id":1,"status":"ACTIVE","documents":[{"id":2,"nombre":"scan.pdf","kind":"acta"}]}
        """)
        let l = ProyectoParaCerrar.lista(p)
        XCTAssertEqual(l.items[0].detalle, "Todavía no hay actividades")
        XCTAssertFalse(l.items[0].hecho)
        XCTAssertTrue(l.items[1].hecho)
    }
}
