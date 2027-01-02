import XCTest
@testable import NexaraApp

/// «Falta que te autoricen» en el Inicio: lo que pidió y nadie ha decidido. Espejo de `QueSigueRulesTest.kt`.
final class QueSigueRulesTests: XCTestCase {

    private func fila(_ tipo: String, _ titulo: String, _ href: String) -> FilaEnEspera {
        FilaEnEspera(clave: tipo + ":1", tipo: tipo, titulo: titulo, detalle: nil, href: href)
    }

    func testLoQuePidioLlevaElDibujoDeSuModulo() {
        let frontier = fila("vehiculo", "Nissan Frontier", "/erp/vehiculos")
        let viatico = fila("viatico", "Viático", "/erp/finance/viatics")
        let uno = EnEsperaQueSigue(resumen: "Nissan Frontier · hoy, de 09:00 a 18:00", filas: [frontier])
        let varios = EnEsperaQueSigue(resumen: "Nissan Frontier y un viático", filas: [frontier, viatico])
        XCTAssertEqual(QueSigueRules.dibujoDelRenglon(uno), "vehiculo")
        XCTAssertEqual(QueSigueRules.dibujoDelRenglon(varios), "aprobaciones")
        XCTAssertEqual(QueSigueRules.dibujoDeEspera("herramienta"), "herramientas")
        XCTAssertEqual(QueSigueRules.dibujoDeEspera("material"), "almacen")
        XCTAssertEqual(QueSigueRules.dibujoDeEspera("viatico"), "maleta")
        XCTAssertEqual(QueSigueRules.dibujoDeEspera("otra-cosa"), "aprobaciones")
        XCTAssertEqual(QueSigueRules.dibujoDeEspera(nil), "aprobaciones")
    }

    func testLoQuePidioAbreElModuloYLaPestanaDondeSeVe() {
        // Las ligas las manda la API (`me/en-espera.ts`): cada una tiene que abrir un módulo del teléfono.
        let todos = CoreExtraModule.allCases
        XCTAssertEqual(QueSigueRules.moduloDeEspera("/erp/vehiculos", modulos: todos), .vehiculos)
        XCTAssertEqual(QueSigueRules.moduloDeEspera("/erp/almacen/herramientas?tab=myloans", modulos: todos), .herramientas)
        XCTAssertEqual(QueSigueRules.moduloDeEspera("/erp/almacen/herramientas?tab=material", modulos: todos), .herramientas)
        XCTAssertEqual(QueSigueRules.moduloDeEspera("/erp/finance/viatics", modulos: todos), .viaticos)
        XCTAssertNil(QueSigueRules.moduloDeEspera("/erp/vehiculos", modulos: [.viaticos]))
        XCTAssertNil(QueSigueRules.moduloDeEspera(nil, modulos: todos))
        // La herramienta y el material viven en la misma pantalla: la liga dice la pestaña, con los nombres de la web.
        XCTAssertEqual(QueSigueRules.pestanaDeEspera("/erp/almacen/herramientas?tab=myloans"), .prestamos)
        XCTAssertEqual(QueSigueRules.pestanaDeEspera("/erp/almacen/herramientas?tab=material"), .material)
        XCTAssertNil(QueSigueRules.pestanaDeEspera("/erp/vehiculos"))
        XCTAssertNil(QueSigueRules.pestanaDeEspera("/erp/almacen/herramientas?tab=otra"))
        XCTAssertNil(QueSigueRules.pestanaDeEspera(nil))
    }

    func testLaRespuestaDeUnaApiViejaSeSigueLeyendo() throws {
        let vieja = Data(#"{"aplica":true,"area":"campo","sugerencias":[],"resumen":null}"#.utf8)
        XCTAssertNil(try JSONDecoder().decode(QueSigueRespuesta.self, from: vieja).enEspera)

        let sinNada = Data(#"{"aplica":false,"area":null,"sugerencias":[],"resumen":null,"enEspera":null}"#.utf8)
        XCTAssertNil(try JSONDecoder().decode(QueSigueRespuesta.self, from: sinNada).enEspera)
    }

    func testLoQueEsperaLlegaConSuLineaYSusFilas() throws {
        let json = #"""
        {"aplica":false,"area":null,"sugerencias":[],"resumen":null,
         "enEspera":{"resumen":"Nissan Frontier y un viático de $260","filas":[
           {"clave":"vehiculo:7","tipo":"vehiculo","titulo":"Nissan Frontier","detalle":"Hoy, de 09:00 a 18:00","href":"/erp/vehiculos"},
           {"clave":"viatico:9","tipo":"viatico","titulo":"Viático de $260","detalle":null,"href":"/erp/finance/viatics"}]}}
        """#
        let espera = try XCTUnwrap(try JSONDecoder().decode(QueSigueRespuesta.self, from: Data(json.utf8)).enEspera)
        XCTAssertEqual(espera.resumen, "Nissan Frontier y un viático de $260")
        XCTAssertEqual(espera.filas.map(\.id), ["vehiculo:7", "viatico:9"])
        XCTAssertEqual(espera.filas.first?.detalle, "Hoy, de 09:00 a 18:00")
        XCTAssertNil(espera.filas.last?.detalle)
    }
}
