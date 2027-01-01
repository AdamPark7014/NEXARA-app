import XCTest
@testable import NexaraApp

// Vacaciones y permisos, entrada por día y pagar un periodo (24-12-2026). Mismas expectativas que `AusenciasRulesTest.kt`,
// `PagoPeriodoRulesTest.kt` y `HorariosRulesTest.kt` de Android.

final class NominaYAusenciasTests: XCTestCase {
    private func p(_ a: String, _ b: String) -> PeriodoNomina { PeriodoNomina(desde: a, hasta: b) }

    // MARK: Vacaciones y permisos

    func testJuntaLosDiasSeguidosYSeparaLosSueltosAunqueCrucenDeAnio() {
        let dias: Set<String> = ["2027-01-04", "2026-12-31", "2027-01-01"]
        XCTAssertEqual(AusenciasReglas.enRangos(dias).map { "\($0.desde) \($0.hasta)" }, ["2026-12-31 2027-01-01", "2027-01-04 2027-01-04"])
        XCTAssertEqual(AusenciasReglas.enPalabras(dias), "31 dic al 1 ene, 4 ene")
        XCTAssertEqual(AusenciasReglas.rangoCorto("2026-12-28", "2026-12-29"), "28 al 29 dic")
    }

    func testAvisaSiPidioUnDomingo() {
        XCTAssertNil(AusenciasReglas.avisoDeDomingo(["2026-12-26"]))
        XCTAssertEqual(AusenciasReglas.avisoDeDomingo(["2026-12-26", "2026-12-27"]), "El 27 dic es domingo: si no te toca trabajar, no hace falta pedirlo.")
        XCTAssertEqual(AusenciasReglas.avisoDeDomingo(["2026-12-27", "2027-01-03"]), "Elegiste 2 domingos: si no te toca trabajar, no hace falta pedirlo.")
    }

    func testElCalendarioEmpiezaEnLunesYCambiaDeAnio() {
        XCTAssertEqual(AusenciasReglas.tituloMes("2026-12"), "Diciembre 2026")
        XCTAssertEqual(AusenciasReglas.sumarMeses("2026-12", 1), "2027-01")
        XCTAssertEqual(AusenciasReglas.sumarMeses("2026-01", -1), "2025-12")
        XCTAssertEqual(AusenciasReglas.ultimo("2028-02"), "2028-02-29")
        // El 1 de diciembre de 2026 es martes: un hueco.
        let celdas = AusenciasReglas.celdas("2026-12")
        XCTAssertEqual(celdas.count, 32)
        XCTAssertNil(celdas[0])
        XCTAssertEqual(celdas[1], "2026-12-01")
        XCTAssertEqual(AusenciasReglas.celdas("2026-06").first, "2026-06-01")
    }

    func testUnPermisoPorHorasDiceElDiaYLasHoras() {
        var a = Ausencia(id: 1, desde: "2026-12-28", hasta: "2026-12-28", dias: 1)
        XCTAssertEqual(AusenciasReglas.cuando(a), "28 dic · 1 día")
        a.horaDesde = "16:00"
        a.horaHasta = "18:00"
        XCTAssertEqual(AusenciasReglas.cuando(a), "Lunes 28 dic, de 16:00 a 18:00")
        XCTAssertEqual(AusenciasReglas.cuando(Ausencia(id: 2)), "")
        XCTAssertEqual(AusenciasReglas.diasDe(Ausencia(id: 3, desde: "2026-12-30", hasta: "2027-01-02")).count, 4)
    }

    func testDelMesTomaLasQueCruzanDeMesYSoloDeEsaPersona() {
        let lista = [
            Ausencia(id: 1, userId: 5, desde: "2026-12-30", hasta: "2027-01-02"),
            Ausencia(id: 2, userId: 6, desde: "2026-12-10", hasta: "2026-12-10"),
        ]
        XCTAssertEqual(AusenciasReglas.delMes(lista, userId: 5, mes: "2027-01").map(\.id), [1])
        XCTAssertEqual(AusenciasReglas.delMes(lista, userId: 5, mes: "2027-02").map(\.id), [])
    }

    func testAntesDeEnviarDiceQueFalta() {
        let bien = HorasDePermiso(desde: "16:00", hasta: "18:00")
        let mal = HorasDePermiso(desde: "18:00", hasta: "16:00")
        let dia: Set<String> = ["2026-12-28"]
        XCTAssertEqual(AusenciasReglas.faltaParaPedir(.horas, elegidos: [], horas: bien, motivo: "Cita"), "Toca en el calendario los días que necesitas.")
        XCTAssertEqual(AusenciasReglas.faltaParaPedir(.horas, elegidos: dia, horas: mal, motivo: "Cita"), "Revisa las horas: la de regreso va después.")
        XCTAssertEqual(AusenciasReglas.faltaParaPedir(.horas, elegidos: dia, horas: bien, motivo: " "), "Escribe el motivo, aunque sea corto.")
        XCTAssertNil(AusenciasReglas.faltaParaPedir(.horas, elegidos: dia, horas: bien, motivo: "Cita"))
        XCTAssertNil(AusenciasReglas.faltaParaPedir(.vacaciones, elegidos: dia, horas: mal, motivo: ""))
        XCTAssertEqual(AusenciasReglas.tipo(de: .horas, conGoce: false), "UNPAID")
        XCTAssertEqual(AusenciasReglas.tipo(de: .vacaciones, conGoce: false), "VACATION")
    }

    // MARK: Horario de un día

    func testElDiaDeVacacionesNoEnsenaHorario() {
        var d = DiaHorario(fecha: "2026-12-28", horario: HorarioCitado(horaEntrada: "10:00", horaSalida: "18:00"), trabaja: true)
        XCTAssertEqual(HorariosReglas.rango(d), "10:00–18:00")
        d.ausencia = AusenciaDelDia(etiqueta: "Permiso con goce", horaDesde: "16:00", horaHasta: "18:00")
        XCTAssertEqual(HorariosReglas.rango(d), "10:00–18:00")
        XCTAssertEqual(HorariosReglas.ausencia(d), "Permiso con goce de 16:00 a 18:00")
        d.ausencia = AusenciaDelDia(etiqueta: "Vacaciones")
        XCTAssertEqual(HorariosReglas.rango(d), "Vacaciones")
    }

    func testProgramarPideDosHorasDistintasYDiceLosAvisos() {
        XCTAssertNil(HorariosReglas.faltaParaProgramar(entrada: "06:00", salida: "18:00"))
        XCTAssertNotNil(HorariosReglas.faltaParaProgramar(entrada: "10:00", salida: "10:00"))
        XCTAssertNotNil(HorariosReglas.faltaParaProgramar(entrada: "", salida: "18:00"))
        XCTAssertEqual(HorariosReglas.avisos(nil), [])
        let avisos = AvisosHorario(descansoCorto: [AvisoHorario(fechaA: "2026-12-28", fechaB: "2026-12-29", horasDescanso: 7.5)])
        XCTAssertEqual(HorariosReglas.avisos(avisos), ["Descansa solo 7 h 30 min entre el lunes 28 y el martes 29."])
    }

    // MARK: Pagar un periodo

    func testSemanaQuincenaYMesQueContienenElDiaYElDeAlLado() {
        let dia = "2026-12-24"
        XCTAssertEqual(PagoPeriodoReglas.periodo(.semana, dia: dia), p("2026-12-21", "2026-12-27"))
        let quincena = PagoPeriodoReglas.periodo(.quincena, dia: dia)
        XCTAssertEqual(quincena, p("2026-12-16", "2026-12-31"))
        XCTAssertEqual(PagoPeriodoReglas.mover(.quincena, quincena, hacia: 1), p("2027-01-01", "2027-01-15"))
        XCTAssertEqual(PagoPeriodoReglas.mover(.mes, p("2026-12-01", "2026-12-31"), hacia: -1), p("2026-11-01", "2026-11-30"))
        XCTAssertEqual(PagoPeriodoReglas.mover(.fechas, p("2026-12-01", "2026-12-05"), hacia: 1), p("2026-12-06", "2026-12-10"))
    }

    func testElCalendarioCierraElRangoEnCualquierOrden() {
        let nuevo = PagoPeriodoReglas.tocar(desde: "2026-12-05", hasta: "2026-12-10", dia: "2026-12-10")
        XCTAssertEqual(nuevo.desde, "2026-12-10")
        XCTAssertNil(nuevo.hasta)
        let cerrado = PagoPeriodoReglas.tocar(desde: "2026-12-10", hasta: nil, dia: "2026-12-05")
        XCTAssertEqual(cerrado.desde, "2026-12-05")
        XCTAssertEqual(cerrado.hasta, "2026-12-10")
        XCTAssertEqual(p("2026-12-05", "2026-12-10").dias, 6)
    }

    func testDeLoPagadoAMediasDiceQueDiasFaltan() {
        let semana = p("2026-12-14", "2026-12-20")
        XCTAssertEqual(PagoPeriodoReglas.loQueFalta(semana, YaPagado(desde: "2026-12-01", hasta: "2026-12-15")), p("2026-12-16", "2026-12-20"))
        XCTAssertEqual(PagoPeriodoReglas.loQueFalta(semana, YaPagado(desde: "2026-12-18", hasta: "2026-12-31")), p("2026-12-14", "2026-12-17"))
        XCTAssertNil(PagoPeriodoReglas.loQueFalta(semana, YaPagado(desde: "2026-12-01", hasta: "2026-12-31")))
        XCTAssertNil(PagoPeriodoReglas.loQueFalta(semana, nil))
    }

    func testDescuentosYAjusteCambianElTotalEnCentavos() {
        let s = [
            DescuentoSugerido(fecha: "2026-12-03", concepto: "Falta", monto: 583.33),
            DescuentoSugerido(fecha: "2026-12-04", concepto: "Falta", monto: 583.33),
        ]
        XCTAssertEqual(PagoPeriodoReglas.totalElegido(total: 7000, sugeridos: s, descontar: ["2026-12-03"], ajuste: 0), 641_667)
        XCTAssertEqual(PagoPeriodoReglas.totalElegido(total: 7000, sugeridos: s, descontar: [], ajuste: -10_000), 690_000)
        XCTAssertEqual(PagoPeriodoReglas.decimal(641_667), "6416.67")
        XCTAssertEqual(PagoPeriodoReglas.decimal(-10_005), "-100.05")
    }

    func testSinComprobanteSoloSePagaEnEfectivo() {
        func falta(_ total: Int, _ forma: String, _ comprobante: Bool, _ ajuste: Int?, _ motivo: String) -> String? {
            PagoPeriodoReglas.faltaParaPagar(total: total, forma: forma, conComprobante: comprobante, ajuste: ajuste, motivo: motivo)
        }
        XCTAssertEqual(falta(100, "deposito", false, nil, ""), "Adjunta el comprobante de la transferencia o del depósito.")
        XCTAssertNil(falta(100, "efectivo", false, nil, ""))
        XCTAssertNil(falta(100, "transferencia", true, 500, "Bono de obra"))
        XCTAssertEqual(falta(100, "efectivo", false, 0, "Bono"), "Escribe cuánto sumar o restar en el ajuste.")
        XCTAssertEqual(falta(0, "efectivo", false, nil, ""), "El total queda en cero: no hay nada que pagar.")
        XCTAssertEqual(HorariosReglas.forma("deposito"), "Depósito")
    }

    func testLaAsistenciaDiceSoloLoQueHay() {
        let a = AsistenciaNomina(diasEsperados: 11, diasTrabajados: 9, faltasInjustificadas: 2, retardos: 1, minutosTarde: 25)
        XCTAssertEqual(PagoPeriodoReglas.asistenciaCorta(a), "9 de 11 días · 2 faltas · 1 retardo")
        XCTAssertEqual(PagoPeriodoReglas.asistenciaCorta(AsistenciaNomina()), "Sin días por checar")
        // Trabajó un día que no se le esperaba: no se lee «1 de 4» junto a 4 faltas ni «1 de 0».
        XCTAssertEqual(PagoPeriodoReglas.asistenciaCorta(AsistenciaNomina(diasEsperados: 4, diasTrabajados: 1, faltasInjustificadas: 4)), "1 día trabajado · 4 faltas")
        XCTAssertEqual(PagoPeriodoReglas.asistenciaCorta(AsistenciaNomina(diasEsperados: 0, diasTrabajados: 1)), "1 día trabajado")
        XCTAssertEqual(PagoPeriodoReglas.asistenciaCorta(AsistenciaNomina(diasEsperados: 5, diasTrabajados: 5, festivosTrabajados: 1)), "5 de 5 días · 1 festivo trabajado")
        let datos = PagoPeriodoReglas.asistenciaEnDatos(a)
        XCTAssertEqual(datos.first { $0.titulo == "Llegó tarde" }?.valor, "1 vez, 25 min")
        XCTAssertEqual(datos.first { $0.titulo == "Horas extra pagadas" }?.valor, "Ninguna")
        // Sin los días (el recibo, un API viejo) queda el número; con ellos, de cuándo son.
        XCTAssertEqual(datos.first { $0.titulo == "Faltas sin justificar" }?.valor, "2")
        let dias = [DiaDeNomina(fecha: "2026-12-29", lugar: "Falta"), DiaDeNomina(fecha: "2026-12-28", lugar: "Falta"), DiaDeNomina(fecha: "2026-12-30", lugar: "Oficina")]
        let conDias = PagoPeriodoReglas.asistenciaEnDatos(a, dias: dias)
        XCTAssertEqual(conDias.first { $0.titulo == "Faltas sin justificar" }?.valor, "2: lun 28 dic, mar 29 dic")
    }

    func testPagaDireccionYNoRecursosHumanos() {
        XCTAssertTrue(PagoPeriodoReglas.puedePagar(email: CoreOrg.direccionGeneralEmail, isSuperAdmin: false))
        XCTAssertTrue(PagoPeriodoReglas.puedePagar(email: "alguien@ejemplo.test", isSuperAdmin: true))
        XCTAssertFalse(PagoPeriodoReglas.puedePagar(email: "alguien@ejemplo.test", isSuperAdmin: false))
        XCTAssertEqual(NominaRules.vistas(paga: false, vePagos: false), [.semana])
        XCTAssertEqual(NominaRules.vistas(paga: true, vePagos: true), [.pagar, .semana, .lista])
    }

    // MARK: Recibo, ligas y demostración

    func testElReciboDiceElPeriodoQueMandaElServidor() throws {
        let json = #"{"id":4,"semana":"2026-12-01","fin":"2026-12-15","periodo":"Del 1 al 15 de diciembre de 2026","asistencia":{"diasTrabajados":9}}"#
        let r = try JSONDecoder().decode(ReciboNomina.self, from: Data(json.utf8))
        XCTAssertEqual(RecibosNominaRules.tituloPeriodo(r), "Del 1 al 15 de diciembre de 2026")
        XCTAssertEqual(r.asistencia?.diasTrabajados, 9)
        let viejo = ReciboNomina(id: 5, semana: "2026-12-14", fin: "2026-12-20")
        XCTAssertEqual(RecibosNominaRules.tituloPeriodo(viejo), "Semana del 14 al 20 de diciembre de 2026")
        XCTAssertEqual(RecibosNominaRules.periodoCorto(inicio: "2026-12-05", fin: "2026-12-05"), "5 dic 2026")
    }

    func testLosAvisosDeIncidenciasAbrenSuPantalla() {
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/mis-incidencias?id=9"), .core(CoreLink(module: .perfil, tab: "mis-incidencias", entityId: 9)))
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/hr/incidencias?id=4"), .core(CoreLink(module: .perfil, tab: "incidencias-rh", entityId: 4)))
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/hr/incidencias?ver=POR_DECIDIR"), .core(CoreLink(module: .perfil, tab: "incidencias-rh")))
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/hr/orgchart"), .core(CoreLink.home))
    }

    func testElAvisoDeAusenciasAbreVacacionesYPermisos() {
        let esperado = DeepLinkDestination.core(CoreLink(module: .perfil, tab: "ausencias"))
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/ausencias"), esperado)
        XCTAssertEqual(
            NotificationDeepLinkResolver.resolve(relatedUrl: nil, entityType: "LeaveRequest", relatedEntityId: 4, category: nil),
            esperado
        )
    }
}
