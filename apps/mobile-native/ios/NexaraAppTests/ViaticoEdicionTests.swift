import XCTest
@testable import NexaraApp

// «Editar» un viático propio (tanda 2 de «funciones que faltan», 20-12-2026): qué trae la hoja, qué cambió de verdad y
// qué viaja al servidor (`PATCH viatics/:id` solo con lo corregido). Funciones puras: no tocan red ni pantalla. Escritas
// sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI (objetivo `NexaraAppTests`).

final class ViaticoEdicionTests: XCTestCase {

    private func viatico(_ json: String) throws -> Viatico {
        try JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    private func base() throws -> Viatico {
        try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","categoria":"HOSPEDAJE","motivo":"Hotel Casa Azul","montoSolicitado":"3950.00"}"#)
    }

    // MARK: Lo que trae la hoja

    func testElBorradorEsElViaticoComoEstaGuardado() throws {
        let b = ViaticoEdicionRules.borrador(de: try base())
        XCTAssertEqual(b.motivo, "Hotel Casa Azul")
        XCTAssertEqual(b.importe, "3950.00")
        XCTAssertEqual(b.categoria, "HOSPEDAJE")
    }

    func testLaCategoriaDesconocidaCaeEnOtros() throws {
        XCTAssertEqual(ViaticoEdicionRules.categoriaVigente("hospedaje"), "HOSPEDAJE")
        XCTAssertEqual(ViaticoEdicionRules.categoriaVigente("  caseta "), "CASETA")
        XCTAssertEqual(ViaticoEdicionRules.categoriaVigente("lo que sea"), "OTROS")
        XCTAssertEqual(ViaticoEdicionRules.categoriaVigente(nil), "OTROS")
        let sin = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente"}"#)
        let b = ViaticoEdicionRules.borrador(de: sin)
        XCTAssertEqual(b.categoria, "OTROS")
        XCTAssertEqual(b.importe, "")
    }

    // MARK: Qué cambió

    func testSinTocarNadaNoHayCambios() throws {
        let original = ViaticoEdicionRules.borrador(de: try base())
        XCTAssertTrue(ViaticoEdicionRules.cambios(original, original: original).estaVacio)
    }

    func testSoloViajaLoQueCambio() throws {
        let original = ViaticoEdicionRules.borrador(de: try base())
        var nuevo = original
        nuevo.importe = "4200"
        let soloImporte = ViaticoEdicionRules.cambios(nuevo, original: original)
        XCTAssertEqual(soloImporte.centavos, 420_000)
        XCTAssertNil(soloImporte.motivo)
        XCTAssertNil(soloImporte.categoria)

        nuevo = original
        nuevo.motivo = "  Hotel Casa Azul, 2 noches "
        nuevo.categoria = "OTROS"
        let resto = ViaticoEdicionRules.cambios(nuevo, original: original)
        XCTAssertEqual(resto.motivo, "Hotel Casa Azul, 2 noches")
        XCTAssertEqual(resto.categoria, "OTROS")
        XCTAssertNil(resto.centavos)
    }

    func testUnImporteIgualEscritoDeOtraFormaNoCuentaComoCambio() throws {
        let original = ViaticoEdicionRules.borrador(de: try base())
        var nuevo = original
        nuevo.importe = "3,950"
        XCTAssertTrue(ViaticoEdicionRules.cambios(nuevo, original: original).estaVacio)
    }

    // MARK: Qué le falta para guardar

    func testLoQueFaltaSigueElOrdenDelFormulario() throws {
        let original = ViaticoEdicionRules.borrador(de: try base())
        var nuevo = original
        nuevo.importe = ""
        XCTAssertEqual(ViaticoEdicionRules.falta(nuevo, original: original, fotoNueva: false), "Captura cuánto gastaste")
        nuevo.importe = "x"
        XCTAssertEqual(ViaticoEdicionRules.falta(nuevo, original: original, fotoNueva: false), "Ese importe no se entiende")
        nuevo.importe = "0"
        XCTAssertEqual(ViaticoEdicionRules.falta(nuevo, original: original, fotoNueva: false), "El importe tiene que ser mayor que cero")
        nuevo.importe = "4200"
        nuevo.motivo = "  "
        XCTAssertEqual(ViaticoEdicionRules.falta(nuevo, original: original, fotoNueva: false), "Di en qué se gastó")
    }

    func testSinCambiosNoSePuedeGuardarYConCambiosOFotoSi() throws {
        let original = ViaticoEdicionRules.borrador(de: try base())
        XCTAssertEqual(
            ViaticoEdicionRules.falta(original, original: original, fotoNueva: false),
            "Cambia algún dato para guardar"
        )
        var nuevo = original
        nuevo.importe = "4200"
        XCTAssertNil(ViaticoEdicionRules.falta(nuevo, original: original, fotoNueva: false))
        XCTAssertNil(ViaticoEdicionRules.falta(original, original: original, fotoNueva: true))
    }

    // MARK: Repartido entre actividades

    func testUnViaticoRepartidoNoCambiaDeImporteAqui() throws {
        let repartido = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","montoSolicitado":"1000","repartos":[{"id":1,"actividadId":10,"monto":"600"},{"id":2,"actividadId":11,"monto":"400"}]}"#)
        XCTAssertTrue(ViaticoEdicionRules.importeBloqueado(repartido))
        XCTAssertTrue(ViaticoEdicionRules.avisoImporteBloqueado(repartido).contains("2 actividades"))
        XCTAssertFalse(ViaticoEdicionRules.importeBloqueado(try base()))
        let uno = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","montoSolicitado":"1000","repartos":[{"id":1,"actividadId":10,"monto":"1000"}]}"#)
        XCTAssertTrue(ViaticoEdicionRules.avisoImporteBloqueado(uno).contains("1 actividad:"))
    }
}
