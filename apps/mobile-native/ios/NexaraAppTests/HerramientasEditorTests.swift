import XCTest
@testable import NexaraApp

/// Gemelo de `HerramientasEditorRulesTest.kt`.
final class HerramientasEditorTests: XCTestCase {
    private typealias R = HerramientasEditorReglas
    private let guardada = HerramientasEditorReglas.Renglon(id: 7, descripcion: "Taladro", toolId: 61, serie: "S-1")

    func testLoRepetidoSeDetectaSinAcentosNiMayusculas() {
        let lista = [R.Renglon(descripcion: "Multímetro")]
        XCTAssertEqual(R.impedimento(lista, "  MULTIMETRO "), "Esa herramienta ya está en la lista.")
        XCTAssertEqual(R.impedimento(lista, "  "), "Escribe qué herramienta.")
        XCTAssertNil(R.impedimento(lista, "Escalera"))
        XCTAssertEqual(R.agregar(lista, R.escrita("multimetro")), lista)
        XCTAssertFalse(R.atajos(lista).contains("Multímetro"))
    }

    func testLaListaTieneTope() {
        let llena = (1...40).map { R.Renglon(descripcion: "Pieza \($0)") }
        XCTAssertEqual(R.impedimento(llena, "Otra"), "La lista llega hasta 40 herramientas.")
        XCTAssertTrue(R.atajos(llena).isEmpty)
    }

    func testLaCantidadNoBajaDeUnoYRespetaLosDecimales() {
        XCTAssertEqual(R.masOMenos(1, -1), 1)
        XCTAssertEqual(R.masOMenos(2, 1), 3)
        XCTAssertEqual(R.masOMenos(30.5, -1), 29.5)
        XCTAssertEqual(R.masOMenos(0.5, -1), 0.5)
    }

    func testSinPiezasGuardadasSeMandaUnaSolaVez() {
        let nueva = R.dePieza(id: 9, nombre: "Rotomartillo", modelo: "GBH", serie: "R-2")
        XCTAssertEqual(nueva.descripcion, "Rotomartillo GBH · Serie R-2")
        let intentos = R.intentos([R.Renglon(id: 3, descripcion: "Escalera"), nueva])
        XCTAssertEqual(intentos.count, 1)
        XCTAssertEqual(intentos[0].map(\.toolSource), [nil, "INVENTORY"])
        XCTAssertEqual(intentos[0][0].id, 3)
    }

    func testUnaPiezaYaPrestadaTerminaAnotadaPorSuNombreYConservaSuRenglon() {
        let intentos = R.intentos([guardada, R.Renglon(descripcion: "Rotomartillo", toolId: 9)])
        XCTAssertEqual(intentos.map { $0[0].toolSource }, ["INVENTORY", "KIT", nil])
        XCTAssertEqual(intentos.map { $0[0].toolId }, [61, 61, nil])
        XCTAssertEqual(intentos[2][0].descripcion, "Taladro · Serie S-1")
        XCTAssertTrue(intentos.allSatisfy { $0[0].id == 7 && $0[1].toolSource == "INVENTORY" })
    }

    func testAvisaComoQuedo() {
        XCTAssertEqual(R.aviso(1, porNombre: false), "Guardado: 1 herramienta por llevar.")
        XCTAssertTrue(R.aviso(0, porNombre: false).hasPrefix("Sin lista"))
        XCTAssertTrue(R.aviso(2, porNombre: true).contains("por su nombre"))
    }
}
