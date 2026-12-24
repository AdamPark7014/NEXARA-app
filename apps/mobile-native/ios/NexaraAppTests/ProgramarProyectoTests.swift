import XCTest
@testable import NexaraApp

/// Mismos casos que Android `ProgramarProyectoRulesTest`.
final class ProgramarProyectoTests: XCTestCase {
    typealias R = ProgramarProyectoReglas

    private let hoy = "2027-01-13" // miércoles
    private let f = R.Forma(hitoId: 5, inicio: "2027-01-11", fin: "2027-01-19", persona: 7)

    private func con(_ cambio: (inout R.Forma) -> Void) -> R.Forma {
        var g = f
        cambio(&g)
        return g
    }

    func testCuentaDeLunesAViernesSinLosDiasQueYaPasaron() {
        XCTAssertEqual(R.dias(f.inicio, f.fin).count, 7)
        XCTAssertEqual(R.porCrear(f, hoy: hoy, sitios: nil), 5)
        XCTAssertEqual(R.yaPasaron(f, hoy: hoy), 2)
        XCTAssertEqual(R.porCrear(con { $0.porSitio = true }, hoy: hoy, sitios: 3), 15)
        // Entera en fin de semana: sus días de calendario.
        XCTAssertEqual(R.dias("2027-01-16", "2027-01-17").count, 2)
        XCTAssertEqual(R.dias("2027-01-19", "2027-01-11").count, 0)
    }

    func testDiceQueFaltaAntesDeCrear() {
        XCTAssertNil(R.falta(f, hoy: hoy, sitios: nil))
        XCTAssertEqual(R.falta(con { $0.fin = "" }, hoy: hoy, sitios: nil), "Pon el primer y el último día.")
        XCTAssertEqual(R.falta(con { $0.fin = "2027-01-01" }, hoy: hoy, sitios: nil), "El último día no puede ser antes del primero.")
        XCTAssertEqual(R.falta(con { $0.persona = nil }, hoy: hoy, sitios: nil), "Elige quién la lleva.")
        XCTAssertEqual(R.falta(con { $0.fin = "2027-01-12" }, hoy: hoy, sitios: nil), "Todos esos días ya pasaron: mueve las fechas.")
        XCTAssertEqual(
            R.falta(con { $0.porSitio = true }, hoy: hoy, sitios: 50),
            "Serían 250 actividades y el tope por vez es 200. Prográmala por partes."
        )
    }

    func testAvisaSinEstorbar() {
        XCTAssertEqual(
            R.avisos(f, hoy: hoy, inicioProyecto: "2027-01-04", finProyecto: "2027-01-18T00:00:00.000Z"),
            ["2 días ya pasaron y no se crean.", "Termina después del fin planeado del proyecto."]
        )
        XCTAssertEqual(R.avisos(con { $0.inicio = "2027-01-13" }, hoy: hoy, inicioProyecto: nil, finProyecto: nil), [])
    }

    func testMandaLaEtapaYCuentaLoQuePaso() {
        let c = R.cuerpo(con { $0.apoyo = [9, 7, 9] })
        XCTAssertEqual(c, R.Cuerpo(porSitio: false, etapas: [
            R.Cuerpo.Etapa(hitoId: 5, inicio: "2027-01-11", fin: "2027-01-19", responsableId: 7, apoyoIds: [9])
        ]))
        XCTAssertEqual(
            R.resultado(creadas: 5, yaEstaban: false, fallidas: 0, apoyosFallidos: 0),
            "Se crearon 5 actividades de un día."
        )
        XCTAssertEqual(
            R.resultado(creadas: 0, yaEstaban: true, fallidas: 0, apoyosFallidos: 0),
            "No se creó ninguna actividad nueva. Los días que ya estaban programados no se repitieron."
        )
        XCTAssertEqual(
            R.resultado(creadas: 1, yaEstaban: false, fallidas: 2, apoyosFallidos: 1),
            "Se creó 1 actividad de un día. 2 días no se pudieron crear: vuelve a programar la etapa con las mismas fechas y solo se crea lo que falta. Faltó sumar apoyo en alguna: súmalo desde la actividad."
        )
    }

    func testLaDemostracionProgramaUnaEtapa() throws {
        let g = DemoStore.shared.route(method: "GET", path: "proyectos/7001/programacion", query: [:], body: nil)
        let propuesta: PropuestaProgramacion = try ApiClient.decodeOne(g.data)
        XCTAssertEqual(propuesta.etapas?.count, 1)
        let p = DemoStore.shared.route(method: "POST", path: "proyectos/7001/programar-actividades", query: [:], body: Data("{}".utf8))
        let r: ResultadoProgramacion = try ApiClient.decodeOne(p.data)
        XCTAssertEqual(r.creadas?.count, 1)
        XCTAssertEqual(r.proyecto.id, 7001)
    }
}
