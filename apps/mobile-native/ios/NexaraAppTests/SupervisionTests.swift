import XCTest
@testable import NexaraApp

/// Supervisión (24-12-2026). Mismas expectativas que `SupervisionRulesTest.kt` de Android.
final class SupervisionTests: XCTestCase {
    private let equipo = [
        PersonaSupervision(id: 1, nombre: "Ana López Ruiz"), PersonaSupervision(id: 2, nombre: "Iván Pérez"),
        PersonaSupervision(id: 3, nombre: "Ana Torres"),
    ]

    private func renglon(_ id: String = "x", persona: Int? = 1, que: String? = "Instalar cámaras", creada: Int? = nil) -> PlanRenglon {
        PlanRenglon(id: id, personaId: persona, personaNombre: "Ana", actividad: que, actividadCreadaId: creada)
    }

    private func leer<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(tipo, from: Data(json.utf8))
    }

    func testElPlanDeMananaSaltaElFinDeSemana() {
        XCTAssertEqual(SupervisionReglas.siguienteHabil("2026-12-24"), "2026-12-25")
        XCTAssertEqual(SupervisionReglas.siguienteHabil("2026-12-25"), "2026-12-28")
    }

    func testElDiaSeDiceEnPalabras() {
        XCTAssertEqual(SupervisionReglas.tituloDia("2026-12-24", hoy: "2026-12-24"), "Hoy, jueves 24")
        XCTAssertEqual(SupervisionReglas.tituloDia("2026-12-25", hoy: "2026-12-24"), "Mañana, viernes 25")
        XCTAssertEqual(SupervisionReglas.tituloDia("2026-12-28", hoy: "2026-12-24"), "Lunes 28 de diciembre")
    }

    func testCadaQuienVeLoSuyo() throws {
        let direccion = try leer(PlanesSupervision.self, #"{"rol":"autor","puedeEnviar":false,"puedeCerrar":true}"#)
        XCTAssertFalse(SupervisionReglas.vePlan(direccion))
        XCTAssertTrue(SupervisionReglas.veCierre(direccion))
        let encargado = try leer(PlanesSupervision.self, #"{"rol":"autor","puedeEnviar":true,"puedeCerrar":false,"planes":[{"id":9}]}"#)
        XCTAssertTrue(SupervisionReglas.vePlan(encargado))
        XCTAssertFalse(SupervisionReglas.veCierre(encargado))
        XCTAssertEqual(SupervisionReglas.planPropio(encargado)?.id, 9)
        // El supervisor recibe planes ajenos en `planes`: el suyo va aparte.
        let supervisor = try leer(PlanesSupervision.self, #"{"rol":"supervisor","planes":[{"id":9}],"propios":[{"id":4}]}"#)
        XCTAssertEqual(SupervisionReglas.planPropio(supervisor)?.id, 4)
    }

    func testElTextoSeSeparaSoloCuandoElNombreEsDelEquipo() {
        var n = 0
        let r = SupervisionReglas.separar(
            "ivan: Revisar NVR\n\nAna Lopez - Instalar 4 cámaras\nRevisar aire-acondicionado\nAna: Cotizar", equipo: equipo
        ) { n += 1; return "r\(n)" }
        XCTAssertEqual(r.map { $0.personaId }, [2, 1, nil, nil])
        XCTAssertEqual(r[0].personaNombre, "Iván Pérez")
        XCTAssertEqual(r[1].actividad, "Instalar 4 cámaras")
        XCTAssertEqual(r[2].actividad, "Revisar aire-acondicionado")
        // Hay dos Anas: no se adivina y no se pierde lo escrito.
        XCTAssertEqual(r[3].actividad, "Ana: Cotizar")
        XCTAssertEqual(Set(r.map { $0.id }).count, 4)
    }

    func testNoSeMandaUnPlanConHuecos() {
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar([]), "Agrega al menos una actividad")
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar([renglon(), renglon(persona: nil)])?.hasPrefix("A una actividad"), true)
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar([renglon(que: "ab"), renglon(persona: nil)])?.hasPrefix("A 2"), true)
        XCTAssertNil(SupervisionReglas.faltaParaEnviar([renglon()]))
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar(Array(repeating: renglon(), count: 201))?.contains("200"), true)
    }

    func testElEstadoDiceSiFaltaProgramarAlgo() {
        let parte = PlanDiario(id: 1, estado: "PROGRAMADO", renglones: [renglon("a", creada: 5), renglon("b")])
        XCTAssertEqual(SupervisionReglas.estado(parte).texto, "Programado en parte")
        XCTAssertEqual(SupervisionReglas.porProgramar(parte), 1)
        XCTAssertTrue(SupervisionReglas.yaTieneActividades(parte))
        let devuelto = PlanDiario(id: 2, estado: "DEVUELTO", renglones: [renglon()])
        XCTAssertEqual(SupervisionReglas.porProgramar(devuelto), 0)
        XCTAssertFalse(SupervisionReglas.yaTieneActividades(devuelto))
    }

    func testProgramarTodoCuentaLoQueSalioYLoQueNo() {
        let rs = [renglon("a", que: "Instalar"), renglon("b", que: "Revisar")]
        let bien = [ResultadoProgramar(renglonId: "a", actividadId: 1), ResultadoProgramar(renglonId: "b", actividadId: 2)]
        XCTAssertEqual(SupervisionReglas.resultado(bien, renglones: rs), "2 actividades programadas. Ya les avisamos.")
        let mal = [ResultadoProgramar(renglonId: "a", actividadId: 1), ResultadoProgramar(renglonId: "b", error: "Sin horario.")]
        XCTAssertEqual(SupervisionReglas.resultado(mal, renglones: rs), "Quedó 1 actividad. No se pudo una. Revisar: Sin horario.")
    }

    func testElCierreSeLeeSinCeros() throws {
        let p = try leer(PersonaCierre.self, #"{"userId":1,"programadas":3,"terminadas":1,"no_cumplidas":2,"sin_empezar":0,"checo":true}"#)
        XCTAssertEqual(SupervisionReglas.resumen(de: p), "3 programadas · 1 cumplida · 2 no cumplidas")
        XCTAssertNil(SupervisionReglas.asistencia(p))
        XCTAssertEqual(SupervisionReglas.resumen(de: PersonaCierre(userId: 1)), "Sin actividades")
        XCTAssertEqual(SupervisionReglas.asistencia(PersonaCierre(userId: 1, falta: true)), "Faltó")
        XCTAssertEqual(SupervisionReglas.asistencia(PersonaCierre(userId: 1, checo: true, retardo: true, minutosTarde: 12)), "12 min tarde")
        XCTAssertEqual(
            SupervisionReglas.planVsReal(PlanVsReal(planificados: 5, cumplidos: 2, sinProgramar: 1)),
            "Del plan se cumplieron 2 de 5 · 1 sin programar"
        )
        XCTAssertNil(SupervisionReglas.planVsReal(PlanVsReal(planificados: 0)))
    }

    func testElAvisoAbreSupervision() {
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/supervision"), .core(CoreLink(module: .actividades, extra: .supervision)))
    }
}
