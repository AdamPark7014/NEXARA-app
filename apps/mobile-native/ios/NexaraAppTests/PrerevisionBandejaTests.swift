import XCTest
@testable import NexaraApp

/// Revisión previa en la bandeja (20-12-2026): espejo de Android `PrerevisionBandejaTest` y de la web.
final class PrerevisionBandejaTests: XCTestCase {
    private func lista(_ json: String) throws -> [RevisionPendiente] {
        try JSONDecoder().decode([RevisionPendiente].self, from: Data(json.utf8))
    }

    func testConLaApiNuevaElLoteSonSoloLasQueSeVenBien() throws {
        let l = try lista("""
        [
          {"activityId":1,"persona":{"id":101,"nombre":"A"},"prerevision":{"estado":"bien","motivos":["Están las 4 fotos pedidas."],"fuente":"regla","iaPendiente":true}},
          {"activityId":2,"persona":{"id":102,"nombre":"B"},"prerevision":{"estado":"revisalo","motivos":["Falta la foto de salida."],"fuente":"regla","iaPendiente":false}},
          {"activityId":3,"persona":{"id":103,"nombre":"C"}},
          {"activityId":4,"persona":{"id":104,"nombre":"D"},"prerevision":{"estado":"bien","motivos":[]}}
        ]
        """)
        let e = BandejaRules.separar(l)
        XCTAssertEqual(BandejaRules.loteDe(e).map(\.activityId), [1, 4])
        XCTAssertEqual(BandejaRules.resumenPrevio(e), "2 revísalo primero · 2 se ven bien")
        XCTAssertEqual(BandejaRules.ordenPrevio(e.teTocan).map(\.activityId), [2, 3, 1, 4])
        XCTAssertEqual(BandejaRules.lineaPrevia(l[1]), "Revísalo · Falta la foto de salida.")
        XCTAssertEqual(BandejaRules.lineaPrevia(l[0]), "Se ve bien")
        XCTAssertEqual(BandejaRules.tituloHojaLote(2, soloBien: true), "Aprobar las 2 que se ven bien")
    }

    func testConUnaApiAnteriorTodoSigueComoAntes() throws {
        let e = BandejaRules.separar(try lista(#"[{"activityId":1,"persona":{"id":101}},{"activityId":2,"persona":{"id":102}}]"#))
        XCTAssertEqual(BandejaRules.loteDe(e).count, 2)
        XCTAssertNil(BandejaRules.resumenPrevio(e))
        XCTAssertEqual(BandejaRules.textoBoton(e), BandejaRules.textoBotonLote)
    }
}
