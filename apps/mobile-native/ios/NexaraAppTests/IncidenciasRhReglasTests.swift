import XCTest
@testable import NexaraApp

/// Los mismos casos que `IncidenciasRhRulesTest.kt`.
final class IncidenciasRhReglasTests: XCTestCase {
    private typealias R = IncidenciasRhReglas
    private let hoy = "2026-12-24"
    private let registro = OpcionIncidencia(clave: "SOLO_REGISTRO")
    private let adeudo = OpcionIncidencia(clave: "DESCUENTO", causa: "ADEUDO")
    private let dia = OpcionIncidencia(clave: "DESCUENTO", causa: "DIA_NO_TRABAJADO")

    private func fila(_ id: Int, _ clave: String, persona: Int = 7) -> IncidenciaFila {
        IncidenciaFila(id: id, persona: PersonaIncidencia(id: persona), situacion: SituacionIncidencia(clave: clave))
    }

    func testACadaQuienLoQueLeTocaYNuncaLoSuyo() {
        let filas = [fila(1, "CERRADA"), fila(2, "CON_DIRECCION"), fila(3, "POR_DECIDIR"), fila(4, "POR_DECIDIR", persona: 5)]
        let g = R.grupos(filas, autoriza: false, yo: 5)
        XCTAssertEqual(g.map { $0.titulo }, ["Te toca decidir", "En espera", "Cerradas"])
        XCTAssertEqual(g.map { $0.filas.map { $0.id } }, [[3], [2, 4], [1]])
        XCTAssertEqual(R.grupos(filas, autoriza: true, yo: 5).first?.filas.map { $0.id }, [2, 3])
    }

    func testDesdeCincoSeSeparanPorDiaLoMasNuevoPrimero() {
        func g(_ dias: [String]) -> R.Grupo {
            R.Grupo(titulo: "Te toca decidir", filas: dias.enumerated().map { IncidenciaFila(id: $0.offset + 1, fecha: $0.element) })
        }
        let pocas = g(["2026-12-24", "2026-12-23"])
        XCTAssertEqual(R.porDia(pocas, hoy: hoy).map { $0.titulo }, ["Te toca decidir"])
        let muchas = R.porDia(g(["2026-12-23", "2026-12-24", "2026-12-24", "2026-12-14", "2026-12-24"]), hoy: hoy)
        XCTAssertEqual(muchas.map { $0.titulo }, ["Te toca decidir · Hoy", "Te toca decidir · Ayer", "Te toca decidir · Lun 14"])
        XCTAssertEqual(muchas.first?.filas.map { $0.id }, [2, 3, 5])
    }

    func testLasFechasComoEnLaWeb() {
        XCTAssertEqual(R.cuando("2026-12-24", hoy: hoy), "Hoy")
        XCTAssertEqual(R.cuando("2026-12-23", hoy: hoy), "Ayer")
        XCTAssertEqual(R.cuando("2026-12-14", hoy: hoy), "Lun 14")
        XCTAssertEqual(R.cuando("2026-11-16", hoy: hoy), "Lun 16 nov")
        XCTAssertEqual(R.cuando(nil, hoy: hoy), "")
        XCTAssertEqual(R.momento("2026-12-24T15:30:00.000Z", hoy: hoy), "Hoy 9:30")
        XCTAssertEqual(R.nombreDelMes("2026-12", hoy: hoy), "Diciembre")
        XCTAssertEqual(R.nombreDelMes("2027-01", hoy: hoy), "Enero 2027")
    }

    func testCadaMedidaPideLoSuyo() {
        XCTAssertEqual(R.falta(nil, actual: nil, nota: "", monto: ""), "Elige qué procede")
        XCTAssertEqual(R.falta(registro, actual: "SOLO_REGISTRO", nota: "", monto: ""), "Elige qué procede")
        XCTAssertNil(R.falta(registro, actual: nil, nota: "", monto: ""))
        XCTAssertNil(R.falta(dia, actual: nil, nota: "", monto: ""))
        XCTAssertEqual(R.falta(adeudo, actual: nil, nota: "Vale de gasolina", monto: "0"), "Escribe de cuánto es")
        XCTAssertEqual(R.falta(adeudo, actual: nil, nota: "Vale", monto: "350"), "De qué es el adeudo: al menos 5 letras")
        XCTAssertNil(R.falta(adeudo, actual: nil, nota: "Vale de gasolina", monto: "$1,350.50"))
        XCTAssertEqual(R.cuerpo(adeudo, nota: " Vale ", monto: "1,350.50"), DecidirIncidenciaBody(medida: "DESCUENTO", nota: "Vale", monto: 1350.5, causa: "ADEUDO"))
        XCTAssertEqual(R.cuerpo(dia, nota: "", monto: "9"), DecidirIncidenciaBody(medida: "DESCUENTO", nota: nil, monto: nil, causa: "DIA_NO_TRABAJADO"))
    }

    func testElBotonDiceADondeVaElDescuento() {
        XCTAssertEqual(R.accion(registro, autoriza: false), "Guardar")
        XCTAssertEqual(R.accion(dia, autoriza: false), "Mandar a Dirección")
        XCTAssertEqual(R.accion(dia, autoriza: true), "Descontar")
    }

    func testLoDecididoSeLeeEnPalabras() {
        var d = IncidenciaDetalle(id: 1)
        XCTAssertNil(R.decidido(d) { _ in "" })
        d.situacion = SituacionIncidencia(clave: "CON_DIRECCION")
        d.decision = IncidenciaDetalle.Decision(clave: "DESCUENTO", por: "Tere", at: "2026-12-24T15:30:00.000Z", causa: "DIA_NO_TRABAJADO")
        XCTAssertEqual(R.decidido(d) { _ in "" }, "Descuento. El día que no trabajó.")
        XCTAssertEqual(R.quienDecidio(d, hoy: hoy), "Tere, hoy 9:30. Falta que Dirección lo autorice.")
    }

    func testQuienesLaVenYLaVersion() {
        XCTAssertEqual(R.quienesLaVen(IncidenciaDetalle(id: 1, laVen: ["Ana Pérez", "Luis Aguilar", "tú"])), "La ven Ana, Luis y tú.")
        XCTAssertEqual(R.enLista(["Ana", "Israel"]), "Ana e Israel")
        XCTAssertEqual(R.faltaVersion(" si "), "Cuenta qué pasó (mínimo 5 letras)")
        XCTAssertNil(R.faltaVersion("Había bloqueo"))
        XCTAssertEqual(R.cuenta(IncidenciaDetalle(id: 1, en90Dias: 1, delMismoTipo: 1)), "1 incidencia en 90 días · 1 del mismo tipo")
    }
}
