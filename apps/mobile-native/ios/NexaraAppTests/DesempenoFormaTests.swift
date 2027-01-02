import XCTest
@testable import NexaraApp

/// Gemelo de `DesempenoFormaTest.kt`: mismos casos.
final class DesempenoFormaTests: XCTestCase {
    private typealias F = DesempenoForma
    private let semana = DesempenoRules.Rango(desde: "2026-12-14", hasta: "2026-12-20")

    private func act(_ id: Int, _ dia: String, _ forma: String, _ motivos: [String] = [], detalle: String? = nil,
                     resultado: String = "EN_TIEMPO") throws -> DesempenoActividad {
        var f: [String: Any] = ["forma": forma, "motivos": motivos]
        if let detalle { f["detalle"] = detalle }
        let json: [String: Any] = ["id": id, "folio": "AN-\(id)", "titulo": "Act \(id)", "dia": dia, "resultado": resultado,
                                   "desviacionPct": 28, "forma": f]
        return try JSONDecoder().decode(DesempenoActividad.self, from: JSONSerialization.data(withJSONObject: json))
    }

    private func herramienta(_ dias: Int, _ devuelta: Bool) throws -> HerramientaTarde {
        try JSONDecoder().decode(HerramientaTarde.self, from: Data(#"{"id":1,"dias":\#(dias),"devuelta":\#(devuelta)}"#.utf8))
    }

    func testLaFilaDiceCuantoHizoYComo() {
        var forma = ResumenForma()
        XCTAssertNil(F.hechas(forma))
        XCTAssertNil(F.hechas(nil))
        forma.total = 1
        forma.hechas = 1
        XCTAssertEqual(F.hechas(forma), "1 hecha")
        forma.total = 8
        forma.hechas = 7
        forma.noCumplidas = 1
        forma.enFormaPct = 88
        forma.evidenciaPct = 92
        forma.estrellas = 4.5
        XCTAssertEqual(F.hechas(forma), "7 de 8 hechas · 88 % en tiempo y forma")
        var fila = DesempenoFila(persona: DesempenoPersona(id: 1, nombre: "A"), lugar: 1, resumen: DesempenoResumen())
        XCTAssertNil(F.apoyo(fila))
        fila.cambio = 0
        XCTAssertEqual(F.apoyo(fila), "Igual que el anterior")
        fila.cambio = -3
        XCTAssertEqual(F.apoyo(fila), "−3 contra el anterior")
        fila.cambio = 6
        fila.forma = forma
        XCTAssertEqual(F.apoyo(fila), "Evidencia 92 % · 4.5 estrellas · +6 contra el anterior")
    }

    func testLaSemanaDiaPorDiaSinFinDeSemanaVacio() throws {
        let cols = F.columnas(.semana, semana, [
            try act(1, "2026-12-17", "cumplida"), try act(2, "2026-12-17", "observada", ["tarde"]),
            try act(3, "2026-12-19", "no_cumplida", ["cierre"]),
        ])
        XCTAssertEqual(cols.map(\.corta), ["L", "M", "M", "J", "V", "S"])
        XCTAssertEqual(cols[3].lectura, "jueves 17: 1 en tiempo y forma, 1 con falta")
        XCTAssertEqual(cols[5].lectura, "sábado 19: 1 no cumplida")
        XCTAssertEqual(cols[0].lectura, "lunes 14: sin actividades")
    }

    func testElMesVaPorSemanas() throws {
        let cols = F.columnas(.mes, .init(desde: "2026-12-01", hasta: "2026-12-31"), [try act(1, "2026-12-31", "cumplida")])
        XCTAssertEqual(cols.map(\.corta), ["1", "7", "14", "21", "28"])
        XCTAssertEqual(cols.last?.cumplidas, 1)
    }

    func testLoQueBajoLaSemanaVaDeMasAMenos() throws {
        let motivos = F.motivos([
            try act(1, "2026-12-17", "observada", ["tarde"], detalle: "2 h después"),
            try act(2, "2026-12-15", "no_cumplida", ["cierre"]),
            try act(3, "2026-12-18", "no_cumplida", ["cierre"], resultado: "BAJO"),
            try act(4, "2026-12-16", "no_cumplida", ["registrada"], detalle: "Falta de material"),
        ])
        XCTAssertEqual(motivos.map(\.clave), ["cierre", "registrada", "tarde", "despues"])
        XCTAssertEqual(motivos[0].titulo, "Se cerraron solas al terminar la jornada")
        XCTAssertEqual(motivos[0].detalle, "Martes y viernes")
        XCTAssertEqual(motivos[1].detalle, "Miércoles · Falta de material")
        XCTAssertEqual(F.linea(motivos[2], motivos[2].actividades[0]), "AN-1 · jue 17 dic · 2 h después")
        XCTAssertEqual(F.linea(motivos[3], motivos[3].actividades[0]), "AN-3 · vie 18 dic · 28 % más")
        let lejos = F.motivos([try act(1, "2026-12-10", "x", ["tarde"]), try act(2, "2026-12-17", "x", ["tarde"])])
        XCTAssertEqual(lejos[0].detalle, "10 dic y 17 dic")
    }

    func testFaltasYHerramientasEnPalabras() throws {
        XCTAssertEqual(F.faltas(try act(1, "2026-12-17", "observada", ["tarde", "evidencia"])), "Entregada tarde · Sin evidencia completa")
        XCTAssertNil(F.faltas(try act(1, "2026-12-17", "no_cumplida", ["cierre"])))
        XCTAssertEqual(F.linea(try herramienta(1, false)), "1 día y sigue afuera")
        XCTAssertEqual(F.linea(try herramienta(3, true)), "3 días después de su fecha")
        XCTAssertEqual(F.tituloDeMotivos(.semana, soyYo: true), "Qué te bajó la semana")
        XCTAssertEqual(F.tituloDeMotivos(.mes, soyYo: false), "Qué le bajó el mes")
    }

    func testUnServidorAnteriorSigueAbriendo() throws {
        let d = try JSONDecoder().decode(DesempenoDetalle.self, from: Data(#"{"persona":{"id":1},"actividades":[{"id":2}]}"#.utf8))
        XCTAssertNil(d.forma)
        XCTAssertFalse(d.veDetalle)
        XCTAssertTrue(F.motivos(d.actividades).isEmpty)
    }

    func testLoQueEsperaRevisionSeCuentaAparte() throws {
        let json = #"[{"id":1,"estatus":"Por Validar"},{"id":2,"estatus":"Finalizada"},{"id":3}]"#
        let acts = try JSONDecoder().decode([DesempenoActividad].self, from: Data(json.utf8))
        XCTAssertEqual(DesempenoForma.porRevisar(acts), 1)
        XCTAssertEqual(DesempenoForma.porRevisar([]), 0)
        XCTAssertEqual(DesempenoForma.rotuloEnForma(porRevisar: 1), "entregadas a tiempo")
        XCTAssertEqual(DesempenoForma.rotuloEnForma(porRevisar: 0), "en tiempo y forma")
    }

    func testConPocasActividadesSeDiceCuantas() {
        var f = ResumenForma()
        f.total = 3; f.enForma = 3; f.enFormaPct = 100
        XCTAssertEqual(DesempenoForma.enFormaTexto(f), "3 de 3")
        f.total = 5; f.enForma = 4; f.enFormaPct = 80
        XCTAssertEqual(DesempenoForma.enFormaTexto(f), DesempenoForma.pct(80))
    }
}
