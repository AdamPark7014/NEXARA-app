import XCTest
@testable import NexaraApp

/// Los mismos casos que `CalendarioFestivosRulesTest.kt`.
final class CalendarioFestivosReglasTests: XCTestCase {
    private let hoy = "2026-12-24"
    private let lunes = "2027-02-01"

    private func nuevo() -> BorradorFestivo {
        var b = CalendarioFestivosReglas.borrador(nil, hoy: hoy)
        b.fecha = lunes
        b.nombre = "Aniversario"
        return b
    }

    private func falta(_ cambiar: (inout BorradorFestivo) -> Void) -> String? {
        var b = nuevo()
        cambiar(&b)
        return CalendarioFestivosReglas.falta(b, hoy: hoy, existentes: ["2027-01-01"])
    }

    func testComoSeTrabajaYQuien() {
        var medio = DiaFestivo(fecha: lunes, modo: "HORARIO", horaEntrada: "10:00", horaSalida: "14:00", personas: [1, 2])
        XCTAssertEqual(CalendarioFestivosReglas.comoSeTrabaja(medio), "Se labora 10:00 a 14:00")
        XCTAssertEqual(CalendarioFestivosReglas.quienTrabaja(medio), "Trabajan 2 personas, el resto descansa")
        XCTAssertEqual(CalendarioFestivosReglas.comoSeTrabaja(DiaFestivo()), "No se labora")
        XCTAssertEqual(CalendarioFestivosReglas.quienTrabaja(DiaFestivo()), "Todo el equipo descansa")
        medio.finDeSemana = true
        XCTAssertEqual(CalendarioFestivosReglas.quienTrabaja(medio), "Solo quien tenga guardia")
        XCTAssertEqual(CalendarioFestivosReglas.quienTrabaja(DiaFestivo(modo: "COMPLETA")), "Trabaja todo el equipo")
    }

    func testQueFaltaParaGuardar() {
        XCTAssertNil(falta { _ in })
        XCTAssertEqual(falta { $0.nombre = " " }, "Escribe el nombre del día")
        XCTAssertEqual(falta { $0.fecha = "2027-01-01" }, "Ese día ya está en la lista: edítalo ahí")
        XCTAssertEqual(falta { $0.fecha = "2026-12-23" }, "Elige un día de hoy en adelante")
        XCTAssertEqual(falta { $0.modo = "HORARIO"; $0.horaSalida = "09:00" }, "La salida va después de la entrada")
        XCTAssertEqual(falta { $0.modo = "COMPLETA"; $0.soloAlgunos = true }, "Elige quién trabaja")
        // Uno de ley no pide nombre ni fecha.
        XCTAssertNil(falta { $0.nuevo = false; $0.deLey = true; $0.nombre = ""; $0.fecha = "2027-01-01" })
    }

    func testLoQueSeManda() {
        var b = nuevo()
        b.modo = "COMPLETA"
        b.soloAlgunos = true
        b.personas = [9, 3]
        b.nota = " "
        let c = CalendarioFestivosReglas.cuerpo(b)
        XCTAssertEqual(c.personas, [3, 9])
        XCTAssertNil(c.horaEntrada)
        XCTAssertNil(c.nota)
        // Sábado: descanso aunque se haya elegido otra cosa antes de cambiar la fecha.
        b.fecha = "2027-02-06"
        let sabado = CalendarioFestivosReglas.cuerpo(b)
        XCTAssertEqual(sabado.modo, "NO_SE_LABORA")
        XCTAssertEqual(sabado.personas, [])
    }
}
