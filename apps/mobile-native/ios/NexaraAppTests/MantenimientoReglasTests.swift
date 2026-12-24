import XCTest
@testable import NexaraApp

final class MantenimientoReglasTests: XCTestCase {
    private typealias R = MantenimientoReglas
    private let programa = [ConceptoDePrograma(id: 3, concepto: "Aceite y filtro"), ConceptoDePrograma(id: 5, concepto: "Frenos")]

    func testLoEscritoMandaSobreLoMarcado() {
        XCTAssertEqual(R.concepto("  ", programa: programa, marcados: [5, 3]), "Aceite y filtro, Frenos")
        XCTAssertEqual(R.concepto(" Llantas ", programa: programa, marcados: [3]), "Llantas")
        XCTAssertEqual(R.concepto("", programa: programa, marcados: []), "")
    }

    func testUnServicioPideQueSeLeHizoFechaYKilometrajeLegible() {
        XCTAssertEqual(R.faltaServicio(concepto: "", fecha: "2026-12-24", odometro: ""), "Marca qué se le hizo o escríbelo.")
        XCTAssertEqual(R.faltaServicio(concepto: "Frenos", fecha: "", odometro: ""), "Elige la fecha.")
        XCTAssertEqual(
            R.faltaServicio(concepto: "Frenos", fecha: "2026-12-24", odometro: "48 mil"), "Escribe el kilometraje solo con números."
        )
        XCTAssertNil(R.faltaServicio(concepto: "Frenos", fecha: "2026-12-24", odometro: "48,210"))
        XCTAssertNil(R.faltaServicio(concepto: "Frenos", fecha: "2026-12-24", odometro: ""))
    }

    func testLoVacioNoViaja() {
        XCTAssertEqual(
            R.camposDeServicio(fecha: "2026-12-24", concepto: "Frenos", odometro: "48,210", costo: nil, taller: "  ", marcados: [5, 3]),
            ["fecha": "2026-12-24", "concepto": "Frenos", "odometro": "48210", "planIds": "3,5"]
        )
        XCTAssertEqual(
            R.camposDeServicio(fecha: "2026-12-24", concepto: "Frenos", odometro: "", costo: "1800.5", taller: " Taller Norte ", marcados: []),
            ["fecha": "2026-12-24", "concepto": "Frenos", "costo": "1800.5", "proveedor": "Taller Norte"]
        )
    }

    func testUnPapelPideArchivoYOtroDiceCualEs() {
        XCTAssertEqual(R.faltaPapel(tipo: "POLIZA", nombre: "", hayArchivo: false), "Agrega la foto o el PDF.")
        XCTAssertEqual(R.faltaPapel(tipo: "OTRO", nombre: " ", hayArchivo: true), "Escribe qué documento es.")
        XCTAssertNil(R.faltaPapel(tipo: "OTRO", nombre: "Factura", hayArchivo: true))
        XCTAssertEqual(R.camposDePapel(tipo: "POLIZA", nombre: "x", venceEl: ""), ["tipo": "POLIZA", "nombre": "Póliza de seguro"])
        XCTAssertEqual(
            R.camposDePapel(tipo: "OTRO", nombre: " Factura ", venceEl: "2027-01-31"),
            ["tipo": "OTRO", "nombre": "Factura", "venceEl": "2027-01-31"]
        )
    }

    func testElVencimientoSeLeeCompleto() {
        XCTAssertEqual(R.vencimiento("SIN_FECHA", dia: ""), "Sin vencimiento")
        XCTAssertEqual(R.vencimiento("VENCIDO", dia: "3 dic"), "Venció el 3 dic")
        XCTAssertEqual(R.vencimiento("PRONTO", dia: "30 dic"), "Vence el 30 dic")
        XCTAssertEqual(R.nombreDePapel("VERIFICACION", " "), "Verificación")
        XCTAssertEqual(R.nombreDePapel("MANUAL", nil), "Manual del propietario")
    }

    func testUnaUnidadSiempreLlevaNombre() {
        XCTAssertEqual(R.faltaDato(nombre: " ", placas: "ABC"), "Escribe el nombre.")
        XCTAssertEqual(R.faltaDato(nombre: "Ranger", placas: String(repeating: "A", count: 21)), "Las placas llevan hasta 20 letras.")
        XCTAssertNil(R.faltaDato(nombre: "Ranger", placas: ""))
    }
}
