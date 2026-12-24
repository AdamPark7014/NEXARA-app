import XCTest
@testable import NexaraApp

final class PlaneacionTests: XCTestCase {
    private typealias R = PlaneacionReglas

    private var nuevo: R.Formulario {
        R.formulario(PlaneacionLeida(
            tienePlan: false,
            sugeridas: [
                PartidaDelPlan(concepto: "Cámaras", cantidad: 0, horasPorUnidad: 1.5),
                PartidaDelPlan(concepto: "Cable (metros)", cantidad: 0, horasPorUnidad: 0.05),
            ],
            personas: 1, jornada: 8, jornadaMaxima: 12, diasPorSemana: 6, turno: "DIA"
        ))
    }

    func testEmpiezaConLoSugeridoYSoloMandaLoQueLlevaCantidad() {
        var f = nuevo
        XCTAssertEqual(f.filas.map(\.concepto), ["Cámaras", "Cable (metros)"])
        XCTAssertEqual(f.filas[0].cantidad, "")
        XCTAssertEqual(R.problema(f), "Escribe al menos una cantidad")
        f.filas[0].cantidad = "20"
        f.personas = "2"
        f.deNoche = true
        XCTAssertNil(R.problema(f))
        XCTAssertEqual(R.resumen(f), "30 horas de trabajo: 15 por persona, 2 días de jornada.")
        XCTAssertEqual(R.cuerpo(f), GuardarPlaneacionCuerpo(
            foraneo: false, turno: "NOCHE", horasPorDia: 8, personas: 2, diasPorSemana: 6,
            partidas: [.init(concepto: "Cámaras", cantidad: 20, horasPorUnidad: 1.5)]
        ))
    }

    func testDiceQueNoCuadra() {
        func con(_ filas: R.Fila...) -> String? {
            var f = nuevo
            f.filas = filas
            return R.problema(f)
        }
        var f = nuevo
        f.personas = "0"
        XCTAssertEqual(R.problema(f), "Escribe cuántas personas van, de 1 a 200")
        f = nuevo
        f.jornada = "13"
        XCTAssertEqual(R.problema(f), "Las horas por día van de 1 a 12")
        XCTAssertEqual(con(.init(clave: 1, concepto: "Cámaras", cantidad: "x")), "Revisa la cantidad de «Cámaras»")
        XCTAssertEqual(con(.init(clave: 1, concepto: " ", cantidad: "4")), "Falta decir qué es lo que lleva 4")
        XCTAssertEqual(
            con(.init(clave: 1, concepto: "Cámaras", cantidad: "4", horas: "")),
            "Escribe cuántas horas lleva cada unidad de «Cámaras»"
        )
        XCTAssertEqual(
            con(.init(clave: 1, concepto: "Cámaras", cantidad: "4"), .init(clave: 2, concepto: "cámaras ", cantidad: "2")),
            "«cámaras» está dos veces: júntalos en uno"
        )
    }

    func testVaciarUnPlanGuardadoSePermiteYSeAvisa() {
        var vacio = nuevo
        vacio.conPlan = true
        XCTAssertNil(R.problema(vacio))
        XCTAssertEqual(R.resumen(vacio), "Sin cantidades, el proyecto se queda sin plan.")
        XCTAssertTrue(R.cuerpo(vacio).partidas.isEmpty)
    }

    private var plan: PlaneacionLeida {
        PlaneacionLeida(
            tienePlan: true,
            partidas: [PartidaDelPlan(concepto: "Cámaras", cantidad: 20, horasPorUnidad: 2)],
            jornada: 8, horasPersona: 40, horasReales: 12.5,
            reparto: RepartoDelPlan(
                origen: "AJUSTADO", dias: 2,
                personas: [
                    PersonaDelReparto(userId: 5, nombre: "Ana", partidas: [PartidaDeLaPersona(concepto: "Cámaras", cantidad: 10)]),
                    PersonaDelReparto(userId: 6, nombre: "Beto", partidas: [PartidaDeLaPersona(concepto: "Cámaras", cantidad: 0)]),
                ],
                partidas: [PartidaDelPlan(concepto: "Cámaras", cantidad: 20)]
            )
        )
    }

    func testElRepartoDiceLoQueFaltaYNoDejaPasarse() {
        XCTAssertTrue(R.sePuedeRepartir(plan))
        var celdas = R.celdas(plan)
        XCTAssertEqual(celdas[R.Celda(persona: 5, concepto: "Cámaras")], "10")
        XCTAssertEqual(R.porRepartir(plan, celdas), ["Faltan 10 de «Cámaras» por repartir."])
        XCTAssertNil(R.problemaDelReparto(plan, celdas))
        XCTAssertEqual(
            R.cuerpoDelReparto(plan, celdas),
            GuardarRepartoCuerpo(reparto: [.init(userId: 5, concepto: "Cámaras", cantidad: 10)])
        )
        celdas[R.Celda(persona: 6, concepto: "Cámaras")] = "11"
        XCTAssertEqual(R.problemaDelReparto(plan, celdas), "Repartiste 21 de «Cámaras» y el plan tiene 20")
        celdas[R.Celda(persona: 6, concepto: "Cámaras")] = "x"
        XCTAssertEqual(R.problemaDelReparto(plan, celdas), "Revisa «Cámaras» de Beto")
    }

    func testAvisaAQuienNoLeCabeEnSuJornada() {
        let celdas = R.celdas(plan)
        XCTAssertEqual(R.carga(plan, persona: 5, celdas), R.Carga(texto: "20 h en total · 10 h por día", pasaLaJornada: true))
        XCTAssertFalse(R.carga(plan, persona: 6, celdas).pasaLaJornada)
        XCTAssertEqual(R.detalleDeFila(plan), "Van 12,5 h trabajadas de 40 h planeadas")
    }
}
