import XCTest
@testable import NexaraApp

/// «Nueva cotización» en el iPhone (espejo de `NuevaCotizacionIaTest.kt`): condiciones solo para esta cotización, lo que la
/// IA propone de más (complementos, una parecida, margen o IVA dichos) y que lo que quedó sin precio no se guarde en cero.
final class NuevaCotizacionCondicionesTests: XCTestCase {
    typealias R = NuevaCotizacionRules

    private func propuesta(_ json: String) throws -> PropuestaCotizarDto {
        try JSONDecoder().decode(PropuestaCotizarDto.self, from: Data(json.utf8))
    }

    func testLeeComplementosParecidaMargenEIva() throws {
        let r = try propuesta("""
        {"partidas":[],"avisos":["No encontré precio para «cable»: ponlo tú."],"margen":30,"conIva":false,
         "complementos":[{"pedido":"fuente","name":"Fuente 12 V 10 A","brand":"Epcom","unitPrice":650}],
         "parecida":{"id":412,"folio":"NEX-0412","cliente":"Parque Industrial","proyecto":null,"enComun":5,"deLineas":6}}
        """)
        XCTAssertEqual(r.complementos.count, 1)
        XCTAssertEqual(r.margen, 30)
        XCTAssertEqual(r.conIva, false)
        XCTAssertEqual(R.textoParecida(r), "Ya cotizaste casi lo mismo: NEX-0412 para Parque Industrial · 5 de 6 partidas iguales")
        let b = R.conCondicionesDeFrase(R.Borrador(), r)
        XCTAssertEqual(b.margenPct, 30)
        XCTAssertEqual(b.conIva, false)
    }

    func testUnaRespuestaViejaSinLoNuevoSigueLeyendose() throws {
        let r = try propuesta(#"{"partidas":[],"avisos":[]}"#)
        XCTAssertTrue(r.complementos.isEmpty)
        XCTAssertNil(r.parecida)
        XCTAssertNil(R.textoParecida(r))
        XCTAssertEqual(R.conCondicionesDeFrase(R.Borrador(), r), R.Borrador())
    }

    func testLosComplementosQueYaEstanNoSeOfrecen() throws {
        let r = try propuesta(#"{"complementos":[{"name":"Fuente 12 V"},{"name":"Disco duro 2 TB"}]}"#)
        var b = R.Borrador()
        b.partidas = [try XCTUnwrap(R.partidaManual(clave: 1, nombre: "fuente 12 v", cantidad: "1", precio: "300"))]
        XCTAssertEqual(R.complementosDe(r, b).map(\.name), ["Disco duro 2 TB"])
    }

    func testLasCondicionesCambiadasViajanAlGuardarYALaVistaPrevia() throws {
        var b = R.Borrador()
        b.cliente = R.Cliente(id: 3, nombre: "Bodega Norte")
        b.partidas = [try XCTUnwrap(R.partidaManual(clave: 1, nombre: "Cámara", cantidad: "2", precio: "1000"))]
        XCTAssertFalse(R.condicionesCambiadas(b))
        b.margenPct = 35
        b.anticipoPct = 30
        b.vigenciaDias = 30
        b.conIva = false
        XCTAssertTrue(R.condicionesCambiadas(b))
        let cuerpo = try XCTUnwrap(R.cuerpo(b))
        XCTAssertEqual(cuerpo.marginPercent, 35)
        XCTAssertEqual(cuerpo.depositPercent, 30)
        XCTAssertEqual(cuerpo.conIva, false)
        let vista = try XCTUnwrap(R.cuerpoVistaPrevia(b))
        XCTAssertEqual(vista.marginPercent, 35)
        XCTAssertEqual(vista.depositPercent, 30)
        XCTAssertEqual(vista.conIva, false)
    }

    func testSinCambiosVanLasDeLaEmpresa() {
        let v = R.Valores.respaldo
        XCTAssertEqual(R.condiciones(R.Borrador(), v), v)
    }

    func testLoEscritoSeValida() {
        XCTAssertEqual(R.margenDe("25,5 %"), 25.5)
        XCTAssertNil(R.margenDe("500"))
        XCTAssertNil(R.margenDe("abc"))
        XCTAssertEqual(R.anticipoDe("40"), 40)
        XCTAssertNil(R.anticipoDe("120"))
        XCTAssertNil(R.anticipoDe("40.5"))
        XCTAssertEqual(R.vigenciaDe("30"), 30)
        XCTAssertNil(R.vigenciaDe("0"))
        XCTAssertEqual(R.textoDias(1), "1 día")
        XCTAssertEqual(R.textoDias(15), "15 días")
    }

    func testLoQueLaIaDejoSinPrecioNoSeGuardaEnCero() throws {
        var b = R.Borrador()
        b.cliente = R.Cliente(id: 3, nombre: "Bodega Norte")
        b.partidas = [try XCTUnwrap(R.partidaDePropuesta(PartidaPropuestaDto(pedido: "mano de obra", seguridad: "ninguna"), clave: 1))]
        XCTAssertEqual(R.faltante(b), "Hay una partida sin precio: tócala para ponérselo")
        b.partidas[0].precioCentavos = 150_000
        b.partidas[0].revisar = false
        XCTAssertNil(R.faltante(b))
    }

    func testLoDictadoSeSumaALoEscrito() {
        XCTAssertEqual(R.unirDictado("6 cámaras", " y un NVR "), "6 cámaras y un NVR")
        XCTAssertEqual(R.unirDictado("", "cable"), "cable")
    }
}
