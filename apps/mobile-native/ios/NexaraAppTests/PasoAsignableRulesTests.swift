import XCTest
@testable import NexaraApp

/// Paso del proyecto hecho actividad (18-12-2026): mismo criterio que la web y Android.
final class PasoAsignableRulesTests: XCTestCase {
    func testSoloLosPasosQueSeAsignan() {
        XCTAssertEqual(PasoAsignableRules.pasoActual(FlujoProyectoApi(pasos: [], actual: "planos")), "planos")
        XCTAssertNil(PasoAsignableRules.pasoActual(FlujoProyectoApi(pasos: [], actual: "cotizacion")))
        XCTAssertNil(PasoAsignableRules.pasoActual(nil))
        XCTAssertEqual(PasoAsignableRules.pasoActual(FlujoProyectoApi(pasos: [], actual: "cronologia")), "cronologia")
        XCTAssertNil(PasoAsignableRules.pasoActual(FlujoProyectoApi(pasos: [], actual: "cronologia"), actividades: 7))
    }

    func testEnElProyectoSeEligeElTipoYElLevantamientoEstaIncluido() throws {
        let json = #"""
        {"areas": [], "tipos": [
          {"clave": "proyectos.levantamiento", "area": "proyectos", "nombre": "Levantamiento", "ayuda": "", "coreKind": "proyecto",
           "ticketType": "OTRO", "titulo": "Levantamiento: ", "pide": [], "cierre": ""},
          {"clave": "proyectos.cableado", "area": "proyectos", "nombre": "Cableado", "ayuda": "", "coreKind": "proyecto",
           "ticketType": "OTRO", "pide": [], "cierre": ""},
          {"clave": "servicios.correctivo", "area": "servicios", "nombre": "Correctivo", "ayuda": "", "coreKind": "servicio",
           "ticketType": "CORRECTIVO", "pide": [], "cierre": ""}]}
        """#
        let tipos = PasoAsignableRules.tiposDeProyecto(try JSONDecoder().decode(CatalogoTipos.self, from: Data(json.utf8)))
        XCTAssertEqual(tipos.map(\.clave), ["proyectos.levantamiento", "proyectos.cableado"])
        XCTAssertEqual(PasoAsignableRules.pasoDeTipo("proyectos.levantamiento"), "levantamiento")
        XCTAssertNil(PasoAsignableRules.pasoDeTipo("proyectos.cableado"))
        // El arranque cambia con el tipo, salvo que ya se haya escrito algo.
        let inicio = PasoAsignableRules.tituloAlCambiarTipo("", antes: nil, nuevo: tipos[0], proyecto: "Plaza Norte")
        XCTAssertEqual(inicio, "Levantamiento: Plaza Norte")
        XCTAssertEqual(PasoAsignableRules.tituloAlCambiarTipo(inicio, antes: tipos[0], nuevo: tipos[1], proyecto: "Plaza Norte"), "")
        XCTAssertEqual(PasoAsignableRules.tituloAlCambiarTipo("Medir azotea", antes: tipos[0], nuevo: tipos[1], proyecto: "Plaza Norte"), "Medir azotea")
    }

    func testIndicacionesUnaPorRenglon() {
        XCTAssertEqual(PasoAsignableRules.indicacionesComoTexto("- Fotos\n\n  Medidas "), "• Fotos\n• Medidas")
        XCTAssertNil(PasoAsignableRules.indicacionesComoTexto("  \n "))
        XCTAssertEqual(PasoAsignableRules.tituloInicial("cronologia", proyecto: "IPADE"), "Instalación: IPADE")
    }
}
