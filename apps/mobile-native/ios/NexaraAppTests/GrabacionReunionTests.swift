import XCTest
@testable import NexaraApp

/// Lo que se dice mientras se graba una reunión, con las palabras y los topes de Android (`GrabacionRules.kt`).
final class GrabacionReunionTests: XCTestCase {
    func testElCronometroSiempreLlevaDosCifrasDeMinutos() {
        XCTAssertEqual(GrabacionReglas.reloj(ms: 5_000), "00:05")
        XCTAssertEqual(GrabacionReglas.reloj(ms: 725_000), "12:05")
        XCTAssertEqual(GrabacionReglas.reloj(ms: 3_725_000), "1:02:05")
    }

    func testAvisaCuandoFaltaPocoParaElTope() {
        XCTAssertNil(GrabacionReglas.avisoDeTope(ms: 60_000))
        XCTAssertEqual(GrabacionReglas.avisoDeTope(ms: GrabacionReglas.maxMs - 8 * 60_000), "Faltan 8 min para el tope de 3 horas; después se concluye sola.")
        XCTAssertEqual(GrabacionReglas.avisoDeTope(ms: GrabacionReglas.maxMs - 30_000), "Faltan 1 min para el tope de 3 horas; después se concluye sola.")
        XCTAssertEqual(GrabacionReglas.avisoDeTope(ms: GrabacionReglas.maxMs), "Se acaba el tiempo: la junta se concluye en unos segundos.")
    }

    func testCuentaLasPartesPorSubir() {
        XCTAssertEqual(GrabacionReglas.textoPendientes(1), "1 parte por subir")
        XCTAssertEqual(GrabacionReglas.textoPendientes(3), "3 partes por subir")
    }

    func testPreguntaAlServidorSegunLoQuePasa() {
        XCTAssertEqual(GrabacionReglas.cadaCuantoPreguntar(grabandoAqui: true, concluyendo: false, enOtroLado: false), 6)
        XCTAssertEqual(GrabacionReglas.cadaCuantoPreguntar(grabandoAqui: true, concluyendo: true, enOtroLado: false), 4)
        XCTAssertEqual(GrabacionReglas.cadaCuantoPreguntar(grabandoAqui: false, concluyendo: false, enOtroLado: true), 15)
        XCTAssertNil(GrabacionReglas.cadaCuantoPreguntar(grabandoAqui: false, concluyendo: false, enOtroLado: false))
    }

    func testLasNotasEnVivoVanDeLaMasNuevaALaMasViejaYSinRepetir() {
        func nota(_ m: [String: Any]) -> GrabacionNota { GrabacionNota(mapa: ["notas": m]) }
        let viejas = nota(["temas": [["titulo": "Cámaras"]], "decisiones": ["Se cambia el proveedor"]])
        let nuevas = nota(["acuerdos": [["que": "Mandar la cotización", "responsable": "Luis"]], "decisiones": ["Se cambia el proveedor"], "riesgos": ["Falta permiso"]])
        XCTAssertEqual(GrabacionReglas.renglonesEnVivo([viejas, nuevas]), [
            "Decisión: Se cambia el proveedor", "Acuerdo: Mandar la cotización (Luis)", "Riesgo: Falta permiso", "Tema: Cámaras",
        ])
        XCTAssertEqual(GrabacionReglas.renglonesEnVivo([viejas, nuevas], tope: 2).count, 2)
    }

    func testCincoSegundosSinSonidoYaEsSilencio() {
        XCTAssertFalse(GrabacionReglas.sinSonido(msSeguidos: 4_900))
        XCTAssertTrue(GrabacionReglas.sinSonido(msSeguidos: 5_000))
    }
}
