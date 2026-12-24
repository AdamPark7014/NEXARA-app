import XCTest
@testable import NexaraApp

final class HorarioDeSiempreTests: XCTestCase {
    private typealias R = HorarioDeSiempreReglas

    func testSinHorarioPropioTodoVaVacioYVacioRegresaALaPlantilla() {
        let f = R.desde(nil)
        XCTAssertTrue(f.plantilla)
        XCTAssertNil(R.falta(f))
        XCTAssertEqual(
            R.cuerpo(userId: 9, f),
            HorarioDeSiempreCuerpo(userId: 9, horaEntrada: nil, horaSalida: nil, dias: [], graciaMin: nil, jornadaOrdinariaMin: nil)
        )
    }

    func testSinTocarNadaMandaLoMismoQueLlego() {
        let h = HorarioDeSiempre(userId: 9, horaEntrada: "08:00", horaSalida: "17:00", dias: [1, 2, 6], graciaMin: 0, jornadaOrdinariaMin: 450)
        XCTAssertEqual(
            R.cuerpo(userId: 9, R.desde(h)),
            HorarioDeSiempreCuerpo(userId: 9, horaEntrada: "08:00", horaSalida: "17:00", dias: [1, 2, 6], graciaMin: 0, jornadaOrdinariaMin: 450)
        )
    }

    func testDiceQueEstaMal() {
        XCTAssertEqual(R.hora("9:30"), "09:30")
        XCTAssertEqual(R.falta(.init(entra: "25:00")), "Escribe la entrada como 09:30")
        XCTAssertEqual(R.falta(.init(sale: "6")), "Escribe la salida como 18:30")
        XCTAssertEqual(R.falta(.init(entra: "9:00", sale: "09:00")), "La entrada y la salida no pueden ser la misma hora")
        XCTAssertEqual(R.falta(.init(jornada: "20")), "La jornada va de 1 a 16 horas")
        XCTAssertEqual(R.falta(.init(tolerancia: "200")), "La tolerancia va de 0 a 180 minutos")
    }

    func testLosDiasSePrendenYSeApagan() {
        var f = R.Formulario()
        f.alternar(6)
        f.alternar(1)
        f.alternar(6)
        XCTAssertEqual(f.dias, [1])
    }
}
