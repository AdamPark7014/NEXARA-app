import XCTest
@testable import NexaraApp

/// «Deshacer» desde el Historial: a qué entradas se ofrece y cómo se dicen las respuestas del API (igual que la web
/// y Android).
final class DeshacerReglasTests: XCTestCase {

    private func entrada(
        id: Int = 9,
        clase: ExpedienteClase = .cambio,
        origen: ExpedienteOrigen = .web,
        autor: String? = "Ana Torres",
        campos: [ExpedienteCampo] = [ExpedienteCampo(campo: "prioridad", etiqueta: "Prioridad", antes: "Media", despues: "Alta")],
        deshechaPorId: Int? = nil,
        at: String = "2026-12-03T22:40:00.000Z"
    ) -> ExpedienteEntrada {
        ExpedienteEntrada(
            id: id,
            at: at,
            fecha: NxFormat.parseISO(at),
            clase: clase,
            origen: origen,
            autor: autor.map { ExpedienteAutor(id: 2, nombre: $0) },
            titulo: "cambió la prioridad",
            campos: campos,
            nota: nil,
            motor: nil,
            deshaceId: nil,
            deshechaPorId: deshechaPorId
        )
    }

    func testSoloCambiosDePersonasEnTiposQueSeDevuelven() {
        XCTAssertTrue(DeshacerReglas.puedeOfrecer(tipo: "Activity", entrada: entrada()))
        XCTAssertTrue(DeshacerReglas.puedeOfrecer(tipo: "VehicleAsset", entrada: entrada(origen: .app)))
        XCTAssertFalse(DeshacerReglas.puedeOfrecer(tipo: "Cotizacion", entrada: entrada()))
        XCTAssertFalse(DeshacerReglas.puedeOfrecer(tipo: "Activity", entrada: entrada(autor: nil)))
        XCTAssertFalse(DeshacerReglas.puedeOfrecer(tipo: "Activity", entrada: entrada(origen: .regla)))
        XCTAssertFalse(DeshacerReglas.puedeOfrecer(tipo: "Activity", entrada: entrada(clase: .comentario)))
        XCTAssertFalse(DeshacerReglas.puedeOfrecer(tipo: "Activity", entrada: entrada(campos: [])))
        XCTAssertFalse(DeshacerReglas.puedeOfrecer(tipo: "Activity", entrada: entrada(deshechaPorId: 10)))
    }

    func testLaEntradaDeshechaDiceQuienLaDeshizo() {
        let quien = entrada(id: 10, autor: "Adam Pozo")
        let deshecha = entrada(id: 9, deshechaPorId: 10)
        let texto = DeshacerReglas.textoDeshecha(deshecha, todas: [quien, deshecha]) ?? ""
        XCTAssertTrue(texto.hasPrefix("Deshecho por Adam Pozo a las "), texto)
        XCTAssertEqual(DeshacerReglas.textoDeshecha(deshecha, todas: [deshecha]), "Este cambio ya se deshizo.")
        XCTAssertNil(DeshacerReglas.textoDeshecha(entrada(), todas: []))
    }

    func testLeeLosVinculosDelApi() throws {
        let json = #"{"id":12,"at":"2026-12-03T22:40:00.000Z","clase":"cambio","origen":"web","autor":{"id":3,"nombre":"Luis"},"titulo":"deshizo un cambio","campos":[],"deshaceId":7,"deshechaPorId":"x"}"#
        let e = try JSONDecoder().decode(ExpedienteEntrada.self, from: Data(json.utf8))
        XCTAssertEqual(e.deshaceId, 7)
        XCTAssertNil(e.deshechaPorId)
    }

    func testTraduceLasRespuestasDelApi() {
        let apagado = DeshacerReglas.traducir(estado: 404, cuerpo: #"{"message":"Deshacer desde el historial todavía no está disponible."}"#)
        XCTAssertTrue(apagado.apagado)
        XCTAssertFalse(DeshacerReglas.traducir(estado: 404, cuerpo: #"{"message":"No encontramos esa entrada del historial."}"#).apagado)

        let prueba = DeshacerReglas.traducir(estado: 409, cuerpo: #"{"message":"En prueba.","code":"DESHACER_EN_OBSERVAR"}"#)
        XCTAssertEqual(prueba.aviso, AvisoDeshacer(tono: .info, texto: "En prueba."))

        let yaCambio = DeshacerReglas.traducir(estado: 409, cuerpo: #"{"message":"Ya cambió después.","code":"YA_CAMBIO_DESPUES"}"#)
        XCTAssertEqual(yaCambio.aviso.tono, .aviso)
        XCTAssertEqual(yaCambio.codigo, "YA_CAMBIO_DESPUES")
        XCTAssertEqual(DeshacerReglas.traducir(estado: 422, cuerpo: #"{"message":"No se puede."}"#).aviso, AvisoDeshacer(tono: .error, texto: "No se puede."))
        XCTAssertFalse(DeshacerReglas.traducir(estado: 502, cuerpo: "<html>").aviso.texto.contains("html"))
    }
}
