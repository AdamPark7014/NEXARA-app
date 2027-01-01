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

    func testColumnasSinMosaicoHuerfano() {
        // 1000 pt: caben 7; en un iPad de 1232 de contenido, 8.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 12, ancho: 1000), 7)
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 19, ancho: 1232), 8)
        // 15 mosaicos en 7 dejarían uno solo abajo: 6.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 15, ancho: 1000), 6)
        // Angosto: nunca menos de 3.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 10, ancho: 300), 3)
        // Pocos mosaicos: no más columnas que mosaicos.
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 2, ancho: 1000), 2)
        XCTAssertEqual(InicioEscritorioRules.columnas(n: 0, ancho: 1000), 1)
    }

    func testCuatroAreasEnFilaSoloSiHayAncho() {
        XCTAssertEqual(InicioEscritorioRules.areasPorFila(n: 4, ancho: 1232), 4)
        // Adam: «los 4 grandes en una sola fila»; con el iPad parado (768 a 834) también.
        XCTAssertEqual(InicioEscritorioRules.areasPorFila(n: 4, ancho: 720), 4)
        XCTAssertEqual(InicioEscritorioRules.areasPorFila(n: 4, ancho: 600), 2)
        XCTAssertEqual(InicioEscritorioRules.areasPorFila(n: 3, ancho: 720), 3)
        XCTAssertEqual(InicioEscritorioRules.areasPorFila(n: 3, ancho: 500), 1)
    }

    func testAsistenciaYFraseDelDia() {
        XCTAssertNil(InicioEscritorioRules.asistencia(entradas: []))
        XCTAssertEqual(InicioEscritorioRules.miJornada(entrada: nil, salida: nil, abierta: false).valor, "Registrar")
        XCTAssertEqual(InicioEscritorioRules.miJornada(entrada: "05:25", salida: nil, abierta: true).valor, "05:25")
        XCTAssertEqual(InicioEscritorioRules.miJornada(entrada: "05:25", salida: "14:00", abierta: false).valor, "05:25 a 14:00")
        XCTAssertTrue(InicioEscritorioRules.miJornada(entrada: nil, salida: nil, abierta: true).falta)
        XCTAssertEqual(
            InicioEscritorioRules.asistencia(entradas: ["2026-12-25T16:00:00Z", nil, ""]),
            InicioEscritorioRules.Asistencia(presentes: 1, total: 3)
        )
        XCTAssertEqual(InicioEscritorioRules.asistencia(entradas: ["x"], tarde: 8)?.etiqueta, "con entrada · 8 tarde")
        XCTAssertEqual(InicioEscritorioRules.fraseDelDia(porDecidir: nil), "")
        XCTAssertEqual(InicioEscritorioRules.fraseDelDia(porDecidir: 1), "Una decisión te espera.")
        XCTAssertEqual(InicioEscritorioRules.fraseDelDia(porDecidir: 4), "4 decisiones te esperan.")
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

    func testElOrbeAbreNexiSoloSinMensajesPendientes() {
        XCTAssertTrue(InicioEscritorioRules.abreNexi(asistentePrivado: true, sinLeer: 0))
        XCTAssertFalse(InicioEscritorioRules.abreNexi(asistentePrivado: true, sinLeer: 2))
        XCTAssertFalse(InicioEscritorioRules.abreNexi(asistentePrivado: false, sinLeer: 0))
    }

    func testElPieEsTarjetaSoloEnLaColumnaCentrada() {
        XCTAssertTrue(NxLosaInferior.enColumna(propio: 1000, total: 1376))
        XCTAssertFalse(NxLosaInferior.enColumna(propio: 834, total: 834))
        XCTAssertFalse(NxLosaInferior.enColumna(propio: 640, total: 1376), "una hoja")
        XCTAssertFalse(NxLosaInferior.enColumna(propio: 440, total: nil), "un panel")
    }
}
