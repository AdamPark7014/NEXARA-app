import XCTest
@testable import NexaraApp

// iPad y pantalla grande como la web (16-12-2026): mismas reglas que `InicioEscritorioRules` de Android y que
// `apps/web/lib/inicio-cuadros.ts`.
final class InicioEscritorioRulesTests: XCTestCase {
    func testSaludoSegunLaHora() {
        XCTAssertEqual(InicioEscritorioRules.saludo(hora: 7), "Buenos días")
        XCTAssertEqual(InicioEscritorioRules.saludo(hora: 12), "Buenas tardes")
        XCTAssertEqual(InicioEscritorioRules.saludo(hora: 18), "Buenas tardes")
        XCTAssertEqual(InicioEscritorioRules.saludo(hora: 19), "Buenas noches")
        XCTAssertEqual(InicioEscritorioRules.saludo(hora: 3), "Buenas noches")
    }

    func testTituloConElPrimerNombre() {
        XCTAssertEqual(InicioEscritorioRules.titulo(hora: 9, nombre: "Mariana López Herrera"), "Buenos días, Mariana")
        XCTAssertEqual(InicioEscritorioRules.titulo(hora: 9, nombre: nil), "Buenos días")
        XCTAssertEqual(InicioEscritorioRules.titulo(hora: 9, nombre: "  "), "Buenos días")
    }

    func testColumnasComoLaWeb() {
        // 1000 pt: caben 7, tope 6.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 12, ancho: 1000), 6)
        // 13 mosaicos en 6 dejarían uno solo abajo: van 5.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 13, ancho: 1000), 5)
        // Angosto: nunca menos de 3.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 10, ancho: 300), 3)
        // Pocos mosaicos: no más columnas que mosaicos.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 2, ancho: 1000), 2)
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 0, ancho: 1000), 1)
    }

    func testCifrasDeUnaLineaConSuTono() {
        let c = InicioEscritorioRules.cifras(de: "12 en obra · 2 por cerrar · 1 en riesgo")
        XCTAssertEqual(c.map(\.valor), ["12", "2", "1"])
        XCTAssertEqual(c.map(\.etiqueta), ["en obra", "por cerrar", "en riesgo"])
        XCTAssertEqual(c.map(\.tono), [.normal, .alerta, .peligro])
    }

    func testCifrasEnCeroNoSeMarcan() {
        let c = InicioEscritorioRules.cifras(de: "5 abiertas · 0 por revisar · 0 van tarde")
        XCTAssertEqual(c.map(\.tono), [.normal, .normal, .normal])
        XCTAssertEqual(InicioEscritorioRules.cifras(de: "Obra, planeación y cierre"), [])
    }
}
