import XCTest
@testable import NexaraApp

// MARK: - Pruebas de los formateadores únicos de la app (`NxFormat`)
//
// SISTEMA-APPS (capataz, 03-12-2026): hora de 24 h en la zona de México, miles con coma, «75 %» con espacio,
// duraciones «13 h» y «1 h 30 min», fechas «2 dic» (con año solo si no es el actual) y nunca ISO. Escritas sin
// Mac; las corre el trabajo «iOS · pruebas unitarias» del CI. Las fechas se arman con el calendario de México
// para que el resultado no dependa de la zona del simulador. Los meses esperados son las abreviaturas de
// `es_MX` sin punto («dic», «abr»): si el simulador las trajera con punto, se ajustan solo esas cadenas.

final class NxFormatTests: XCTestCase {

    /// Instante en la zona de México.
    private func fecha(_ anio: Int, _ mes: Int, _ dia: Int, _ hora: Int = 12, _ minuto: Int = 0) -> Date {
        var c = DateComponents()
        c.year = anio
        c.month = mes
        c.day = dia
        c.hour = hora
        c.minute = minuto
        return NxFormat.calendar.date(from: c)!
    }

    /// «Ahora» de las pruebas: jueves 3 de diciembre de 2026, 18:00 en México.
    private var ahora: Date { fecha(2026, 12, 3, 18, 0) }

    // MARK: Números

    func testMilesConComa() {
        XCTAssertEqual(NxFormat.integer(48_210), "48,210")
        XCTAssertEqual(NxFormat.integer(1_200), "1,200")
        XCTAssertEqual(NxFormat.integer(999), "999")
        XCTAssertEqual(NxFormat.integer(0), "0")
        XCTAssertEqual(NxFormat.integer(1_234_567), "1,234,567")
        XCTAssertEqual(NxFormat.integer(-1_234), "-1,234")
    }

    func testKilometrosConMilesYUnidad() {
        XCTAssertEqual(NxFormat.km(48_210), "48,210 km")
        XCTAssertEqual(NxFormat.km(48_210.4), "48,210 km")
        XCTAssertEqual(NxFormat.km(950), "950 km")
    }

    func testPorcentajeConEspacio() {
        // Espacio duro (U+00A0): «75 %» no se parte en dos renglones.
        XCTAssertEqual(NxFormat.percent(75), "75\u{00A0}%")
        XCTAssertTrue(NxFormat.percent(100).hasSuffix("\u{00A0}%"))
        XCTAssertFalse(NxFormat.percent(75).contains("75%"))
    }

    func testDineroConComasYCentavos() {
        XCTAssertEqual(NxFormat.mxn(2_775.5), "$2,775.50")
        XCTAssertEqual(NxFormat.mxnWhole(12_345.4), "$12,345")
    }

    // MARK: Duraciones

    func testDuracionEnMinutos() {
        XCTAssertEqual(NxFormat.duracion(minutos: 0), "0 min")
        XCTAssertEqual(NxFormat.duracion(minutos: 45), "45 min")
        XCTAssertEqual(NxFormat.duracion(minutos: 60), "1 h")
        XCTAssertEqual(NxFormat.duracion(minutos: 90), "1 h 30 min")
        XCTAssertEqual(NxFormat.duracion(minutos: 125), "2 h 5 min")
        XCTAssertEqual(NxFormat.duracion(minutos: 13 * 60), "13 h")
        // Nunca negativa.
        XCTAssertEqual(NxFormat.duracion(minutos: -5), "0 min")
    }

    func testDuracionEnSegundosSinSegundosSueltos() {
        XCTAssertEqual(NxFormat.duracion(segundos: 9_000), "2 h 30 min")
        XCTAssertEqual(NxFormat.duracion(segundos: 59), "0 min")
        XCTAssertEqual(NxFormat.duracion(segundos: 3_661), "1 h 1 min")
    }

    func testJornadaAbiertaSinSegundosYSinCronometroDeDias() {
        let ahora = self.ahora
        // Dentro de las 24 h: «2 h 30 min».
        let reciente = ahora.addingTimeInterval(-2.5 * 3600)
        XCTAssertEqual(NxFormat.jornadaAbierta(desde: reciente, ahora: ahora), "2 h 30 min")
        // Pasadas las 24 h no es un cronómetro sino un olvido.
        let olvidada = fecha(2026, 12, 2, 16, 0)
        let texto = NxFormat.jornadaAbierta(desde: olvidada, ahora: ahora)
        XCTAssertEqual(texto, "Sin salida desde el 2 dic")
        XCTAssertFalse(texto.contains(":"))
    }

    // MARK: Hora y fechas

    func testHoraDe24HorasEnZonaDeMexico() {
        XCTAssertEqual(NxFormat.time(fecha(2026, 12, 3, 16, 42)), "16:42")
        XCTAssertEqual(NxFormat.time(fecha(2026, 12, 3, 9, 5)), "09:05")
        XCTAssertEqual(NxFormat.time(fecha(2026, 12, 3, 0, 0)), "00:00")
        // 22:42 UTC es 16:42 en México (UTC-6 en diciembre), sin importar la zona del simulador.
        var utc = DateComponents()
        utc.year = 2026; utc.month = 12; utc.day = 3; utc.hour = 22; utc.minute = 42
        var calendarioUtc = Calendar(identifier: .gregorian)
        calendarioUtc.timeZone = TimeZone(secondsFromGMT: 0)!
        XCTAssertEqual(NxFormat.time(calendarioUtc.date(from: utc)!), "16:42")
        // Nunca «p. m.».
        XCTAssertFalse(NxFormat.time(fecha(2026, 12, 3, 16, 42)).lowercased().contains("m."))
    }

    func testDiaSinAnioSiEsElActual() {
        XCTAssertEqual(NxFormat.day(fecha(2026, 12, 2), now: ahora), "2 dic")
        XCTAssertEqual(NxFormat.day(fecha(2026, 1, 15), now: ahora), "15 ene")
    }

    func testDiaConAnioSiNoEsElActual() {
        XCTAssertEqual(NxFormat.day(fecha(1988, 4, 12), now: ahora), "12 abr 1988")
        XCTAssertEqual(NxFormat.day(fecha(2025, 12, 31), now: ahora), "31 dic 2025")
    }

    func testDiaYHora() {
        XCTAssertEqual(NxFormat.dayTime(fecha(2026, 12, 2, 18, 30), now: ahora), "2 dic, 18:30")
        XCTAssertEqual(NxFormat.dayTime(fecha(2025, 12, 2, 9, 10), now: ahora), "2 dic 2025, 09:10")
    }

    func testFechaLegibleNuncaEsISO() {
        XCTAssertEqual(NxFormat.fechaLegible("1988-04-12", now: ahora), "12 abr 1988")
        XCTAssertEqual(NxFormat.fechaLegible("2026-12-02", now: ahora), "2 dic")
        // Con hora (ISO completo) se formatea como instante.
        XCTAssertEqual(NxFormat.fechaLegible("2026-12-02T18:00:00Z", now: ahora), "2 dic")
        XCTAssertEqual(NxFormat.fechaLegible(nil, now: ahora), "—")
        XCTAssertEqual(NxFormat.fechaLegible("  ", now: ahora), "—")
        // Lo que no es una fecha se devuelve tal cual, sin inventar nada.
        XCTAssertEqual(NxFormat.fechaLegible("por definir", now: ahora), "por definir")
    }

    func testFechaDeSoloDiaNoSeCorreUnDiaPorLaZona() {
        // Se arma a mediodía con el calendario de México: ninguna zona la corre al día anterior.
        XCTAssertEqual(NxFormat.fechaLegible("2026-01-01", now: ahora), "1 ene")
        XCTAssertEqual(NxFormat.fechaLegible("2025-12-31", now: ahora), "31 dic 2025")
    }

    func testFriendlyHoyAyerYMasViejo() {
        let ahora = self.ahora
        XCTAssertEqual(NxFormat.friendly(fecha(2026, 12, 3, 16, 42), now: ahora), "Hoy, 16:42")
        XCTAssertEqual(NxFormat.friendly(fecha(2026, 12, 2, 9, 10), now: ahora), "Ayer, 09:10")
        let masViejo = NxFormat.friendly(fecha(2026, 11, 30, 18, 0), now: ahora)
        XCTAssertTrue(masViejo.hasSuffix(", 18:00"), masViejo)
        XCTAssertTrue(masViejo.contains("30 nov"), masViejo)
        // Otro año: con año y sin día de la semana.
        XCTAssertEqual(NxFormat.friendly(fecha(2025, 12, 2, 9, 10), now: ahora), "2 dic 2025, 09:10")
    }
}
