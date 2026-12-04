import XCTest
@testable import NexaraApp

// MARK: - Pruebas de los textos de Pagos a empleados (semana, periodo, estados)
//
// Capataz de diseño, ronda 1 (03-12-2026): la semana se lee «lun 30 nov – dom 6 dic» y dice si es la de
// ahora o la pasada (en Android la semana anterior decía «esta semana»). Escritas sin Mac; las corre el
// trabajo «iOS · pruebas unitarias» del CI. Funciones puras: sin red ni pantalla.
//
// Referencia de calendario: el 30-11-2026 es lunes; el 28-12-2026 también.

final class PagosTextoTests: XCTestCase {

    // MARK: La semana

    func testElTituloDeLaSemanaTraeDiaDeLaSemanaYMes() {
        XCTAssertEqual(PagosRules.tituloSemana(lunes: "2026-11-30", hoy: "2026-12-02"), "lun 30 nov – dom 6 dic")
        XCTAssertEqual(PagosRules.tituloSemana(lunes: "2026-11-23", hoy: "2026-12-02"), "lun 23 nov – dom 29 nov")
    }

    func testElAnioSoloApareceSiLaSemanaCruzaDeAnio() {
        XCTAssertEqual(
            PagosRules.tituloSemana(lunes: "2026-12-28", hoy: "2026-12-30"),
            "lun 28 dic – dom 3 ene 2027"
        )
        // Una semana del año pasado vista desde este también lleva el año.
        XCTAssertEqual(
            PagosRules.tituloSemana(lunes: "2025-12-29", hoy: "2026-01-07"),
            "lun 29 dic – dom 4 ene 2026"
        )
    }

    func testLaEtiquetaDeLaSemanaDiceCualEs() {
        let hoy = "2026-12-02" // miércoles
        XCTAssertEqual(PagosRules.etiquetaSemana(lunes: "2026-11-30", hoy: hoy), "Esta semana")
        XCTAssertEqual(PagosRules.etiquetaSemana(lunes: "2026-11-23", hoy: hoy), "Semana pasada")
        XCTAssertEqual(PagosRules.etiquetaSemana(lunes: "2026-11-09", hoy: hoy), "Hace 3 semanas")
        XCTAssertEqual(PagosRules.etiquetaSemana(lunes: "2026-12-07", hoy: hoy), "Próxima semana")
        XCTAssertEqual(PagosRules.etiquetaSemana(lunes: "2026-12-21", hoy: hoy), "Dentro de 3 semanas")
    }

    func testHoyDomingoSigueSiendoLaMismaSemana() {
        // El domingo 6 dic todavía es la semana del lunes 30 nov.
        XCTAssertEqual(PagosRules.etiquetaSemana(lunes: "2026-11-30", hoy: "2026-12-06"), "Esta semana")
        XCTAssertEqual(PagosRules.etiquetaSemana(lunes: "2026-11-30", hoy: "2026-12-07"), "Semana pasada")
    }

    func testElLunesDeCualquierDia() {
        let lunes = PagosRules.Dia(anio: 2026, mes: 11, dia: 30)
        XCTAssertEqual(PagosRules.lunes(de: PagosRules.Dia(anio: 2026, mes: 11, dia: 30)), lunes)
        XCTAssertEqual(PagosRules.lunes(de: PagosRules.Dia(anio: 2026, mes: 12, dia: 2)), lunes)
        XCTAssertEqual(PagosRules.lunes(de: PagosRules.Dia(anio: 2026, mes: 12, dia: 6)), lunes)
    }

    func testSumarDiasCruzaMesesYAnios() {
        XCTAssertEqual(
            PagosRules.sumar(PagosRules.Dia(anio: 2026, mes: 12, dia: 30), dias: 5),
            PagosRules.Dia(anio: 2027, mes: 1, dia: 4)
        )
        XCTAssertEqual(
            PagosRules.sumar(PagosRules.Dia(anio: 2026, mes: 3, dia: 1), dias: -1),
            PagosRules.Dia(anio: 2026, mes: 2, dia: 28)
        )
    }

    // MARK: Estado de la semana y avance

    func testElEstadoDeLaSemanaTrabajaEnPalabrasDeCampo() {
        XCTAssertEqual(PagosRules.estadoSemana("por_pagar").texto, "Por pagar")
        XCTAssertEqual(PagosRules.estadoSemana("parcial").texto, "Pago parcial")
        XCTAssertEqual(PagosRules.estadoSemana("pagado").texto, "Pagado")
        XCTAssertEqual(PagosRules.estadoSemana("sin_monto").texto, "Sin monto")
        XCTAssertEqual(PagosRules.estadoSemana(nil).texto, "Sin monto")
    }

    func testElAvanceDePagoNoInventaUnCero() {
        XCTAssertEqual(PagosRules.avanceDePago(pagado: 100, total: 400), 0.25)
        XCTAssertEqual(PagosRules.avanceDePago(pagado: 500, total: 400), 1)
        XCTAssertEqual(PagosRules.avanceDePago(pagado: nil, total: 400), 0)
        // Sin total no hay avance que decir: nil, no «0 %».
        XCTAssertNil(PagosRules.avanceDePago(pagado: 100, total: 0))
        XCTAssertNil(PagosRules.avanceDePago(pagado: 100, total: nil))
    }

    // MARK: Periodo y fecha de pago

    private func pago(desde: String, hasta: String, pagadoEl: String? = nil, estado: String = "Borrador") -> PagoEmpleado {
        let pagado = pagadoEl.map { "\"\($0)\"" } ?? "null"
        let json = """
        {"id": 1, "userId": 102, "periodFrom": "\(desde)T00:00:00.000Z", "periodTo": "\(hasta)T00:00:00.000Z",
         "totalMinutes": 5160, "amount": "8125.00", "concepto": "Quincena", "status": "\(estado)", "paidAt": \(pagado)}
        """
        return try! JSONDecoder().decode(PagoEmpleado.self, from: Data(json.utf8))
    }

    /// 3 dic 2026, 09:00 en México.
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-03T15:00:00Z")!

    func testElPeriodoDentroDelMismoMesEscribeElMesUnaVez() {
        XCTAssertEqual(PagosRules.periodoTexto(pago(desde: "2026-12-01", hasta: "2026-12-15"), ahora: ahora), "1 – 15 dic")
    }

    func testElPeriodoQueCruzaDeMesLlevaLosDos() {
        XCTAssertEqual(PagosRules.periodoTexto(pago(desde: "2026-11-28", hasta: "2026-12-12"), ahora: ahora), "28 nov – 12 dic")
    }

    func testElPeriodoDeOtroAnioLlevaElAnio() {
        XCTAssertEqual(PagosRules.periodoTexto(pago(desde: "2025-09-01", hasta: "2025-09-15"), ahora: ahora), "1 – 15 sep 2025")
    }

    func testPagadoElSaleSinAnioYSinSept() {
        // 1 dic 2026, 11:00 en México = 17:00Z.
        let p = pago(desde: "2026-11-16", hasta: "2026-11-30", pagadoEl: "2026-12-01T17:00:00.000Z", estado: "Pagado")
        XCTAssertEqual(PagosRules.pagadoElTexto(p, ahora: ahora), "Pagado el 1 dic")
    }

    func testLasHorasUsanElFormatoUnico() {
        let p = pago(desde: "2026-11-16", hasta: "2026-11-30")
        // 5,160 min = 86 h.
        XCTAssertEqual(PagosRules.horasTexto(p), "86 h")
    }

    // MARK: Título y resumen de la lista

    /// Ronda 2 (04-12): el título ya no lleva la cuenta (el chip la dice); el resumen suma con MXN.
    func testElTituloDeLaListaNoRepiteLaCuenta() {
        XCTAssertEqual(PagosRules.tituloLista(.borradores), "Borradores")
        XCTAssertEqual(PagosRules.tituloLista(.todos), "Todos los pagos")
    }

    private func pagoDe(_ id: Int, monto: String, estado: String) -> PagoEmpleado {
        let json = """
        {"id": \(id), "userId": \(100 + id), "amount": "\(monto)", "concepto": "Quincena", "status": "\(estado)"}
        """
        return try! JSONDecoder().decode(PagoEmpleado.self, from: Data(json.utf8))
    }

    func testElResumenSumaConMXNSinContarAnulados() {
        let pagos = [
            pagoDe(1, monto: "8125.00", estado: "Borrador"),
            pagoDe(2, monto: "6388.50", estado: "Borrador"),
            pagoDe(3, monto: "2500.00", estado: "Anulado"),
        ]
        XCTAssertEqual(PagosRules.sumaCentavos(pagos), 1_451_350)
        XCTAssertEqual(
            PagosRules.subtituloLista(.todos, visibles: pagos),
            "Suman $14,513.50 MXN · sin contar 1 anulado"
        )
        XCTAssertEqual(
            PagosRules.subtituloLista(.borradores, visibles: Array(pagos.prefix(2))),
            "Suman $14,513.50 MXN"
        )
        XCTAssertEqual(PagosRules.subtituloLista(.borradores, visibles: [pagos[0]]), "Suma $8,125.00 MXN")
        XCTAssertEqual(
            PagosRules.subtituloLista(.anulados, visibles: [pagos[2]]),
            "Los anulados no suman en ningún total."
        )
    }

    func testElEstadoDeUnPagoTieneTono() {
        XCTAssertEqual(PagosRules.estadoDe(pago(desde: "2026-11-16", hasta: "2026-11-30")), .borrador)
        XCTAssertEqual(PagosRules.tonoDe(.pagado), .success)
        XCTAssertEqual(PagosRules.tonoDe(.borrador), .warning)
        XCTAssertEqual(PagosRules.tonoDe(.anulado), .neutral)
    }
}
