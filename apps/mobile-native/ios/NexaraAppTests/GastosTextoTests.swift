import XCTest
@testable import NexaraApp

// MARK: - Pruebas de los textos de Gastos (concordancia, fechas y títulos)
//
// Capataz de diseño, ronda 1 (03-12-2026): «1 … bloquean el cierre» era un error de concordancia y las
// fechas salían con «sept» y con año de más. Escritas sin Mac; las corre el trabajo «iOS · pruebas
// unitarias» del CI (objetivo `NexaraAppTests`). Son funciones puras: no tocan red ni pantalla.

final class GastosTextoTests: XCTestCase {

    private func gasto(_ id: Int, estatus: String, ticket: String?) -> Gasto {
        Gasto(
            idServidor: id,
            concepto: "Gasto \(id)",
            categoria: "Material",
            montoSolicitado: "100.00",
            estatusPago: estatus,
            fechaGasto: "2026-12-02T12:00:00.000Z",
            ticketEvidenciaUrl: ticket
        )
    }

    // MARK: Qué suma y qué bloquea

    func testUnRechazadoSinTicketNoBloqueaElCierreNiSuma() {
        let lista = [gasto(1, estatus: "Rechazado", ticket: nil), gasto(2, estatus: "Pendiente", ticket: "https://x/t.jpg")]
        XCTAssertFalse(GastosRules.sinComprobante(lista[0]))
        // Los rechazados no suman: ya no van a contabilidad.
        XCTAssertEqual(GastosRules.sumaCentavos(lista), 10_000)
    }

    func testLosEstadosUsanElVocabularioDeAprobar() {
        XCTAssertEqual(GastosRules.Estado.pendiente.etiqueta, "Por aprobar")
        XCTAssertEqual(GastosRules.Estado.aprobado.etiqueta, "Aprobado")
        XCTAssertEqual(GastosRules.Filtro.porAutorizar.etiqueta, "Por aprobar")
    }

    // MARK: Título de la lista

    func testElTituloNoRepiteLaCuenta() {
        XCTAssertEqual(GastosRules.tituloLista(.porAutorizar), "Por aprobar")
        XCTAssertEqual(GastosRules.tituloLista(.todos), "Todos los gastos")
    }

    // MARK: Fechas

    /// 3 dic 2026, 09:00 en México.
    private let hoy = ISO8601DateFormatter().date(from: "2026-12-03T15:00:00Z")!

    func testLaFechaDelGastoSaleSinAnioSiEsDeEsteAnio() {
        let g = gasto(1, estatus: "Pendiente", ticket: nil)
        XCTAssertEqual(GastosRules.fechaTexto(g, ahora: hoy), "2 dic")
    }

    func testLaFechaDeOtroAnioLlevaElAnio() {
        let viejo = Gasto(idServidor: 2, concepto: "Viejo", fechaGasto: "2025-04-12T12:00:00.000Z")
        XCTAssertEqual(GastosRules.fechaTexto(viejo, ahora: hoy), "12 abr 2025")
    }

    func testSinFechaLegibleSaleUnaRaya() {
        let sin = Gasto(idServidor: 3, concepto: "Sin fecha")
        XCTAssertEqual(GastosRules.fechaTexto(sin, ahora: hoy), "—")
    }

    func testLasOpcionesDeFechaDelAltaSonHoyAyerYDosDias() {
        let etiquetas = GastosRules.opcionesDeFecha(hoy: hoy).map { $0.etiqueta }
        XCTAssertEqual(etiquetas, ["Hoy", "Ayer", "1 dic", "30 nov"])
    }

    func testLosMesesCortosNoLlevanSeptConT() {
        XCTAssertEqual(GastosRules.mesesCortos[8], "sep")
    }

    func testElReporteCubreLosDiasQueDice() {
        func r(_ o: GastosRules.RangoReporte, _ hoy: String) -> String {
            let x = GastosRules.rango(o, hoy: hoy)
            return "\(x.desde) \(x.hasta)"
        }
        XCTAssertEqual(r(.esteMes, "2026-12-25"), "2026-12-01 2026-12-25")
        XCTAssertEqual(r(.mesPasado, "2026-12-25"), "2026-11-01 2026-11-30")
        XCTAssertEqual(r(.mesPasado, "2028-01-31"), "2027-12-01 2027-12-31")
        XCTAssertEqual(r(.mesPasado, "2028-03-31"), "2028-02-01 2028-02-29")
        XCTAssertEqual(r(.esteAnio, "2026-12-25"), "2026-01-01 2026-12-25")
        XCTAssertEqual(GastosRules.faltaParaReporte(desde: "2026-12-25", hasta: "2026-12-01"), "La primera fecha va antes que la segunda.")
        XCTAssertNil(GastosRules.faltaParaReporte(desde: "2026-12-01", hasta: "2026-12-01"))
    }

    func testElFolioDiceSiEsLaReferenciaOLaPoliza() {
        XCTAssertEqual(GastosRules.etiquetaDeFolio(Gasto(idServidor: 1, contabilidadRef: "GAS-1-2026-12-29")), "Referencia")
        XCTAssertEqual(GastosRules.etiquetaDeFolio(Gasto(idServidor: 1, contabilidadRef: "JE-2026-0004")), "Póliza")
    }

    func testLoPagadoDiceCuandoYConQue() {
        var pagado = Gasto(idServidor: 3, estatusPago: "Pagado")
        XCTAssertNil(GastosRules.pagoTexto(pagado))
        pagado.formaPago = "TRANSFERENCIA"
        XCTAssertEqual(GastosRules.pagoTexto(pagado), "Transferencia")
        pagado.fechaPago = "2026-12-28T00:00:00.000Z"
        let dia = GastosRules.fechaLarga("2026-12-28") ?? "sin fecha"
        XCTAssertEqual(GastosRules.pagoTexto(pagado), "\(dia) · Transferencia")
        pagado.estatusPago = "Aprobado"
        XCTAssertNil(GastosRules.pagoTexto(pagado))
    }

    func testElPagoConArchivoMandaLosMismosCampos() {
        let sin = PagoDeGasto(fechaPago: "2026-12-28", formaPago: "EFECTIVO", referenciaPago: nil)
        XCTAssertEqual(sin.campos, ["fechaPago": "2026-12-28", "formaPago": "EFECTIVO"])
        let con = PagoDeGasto(fechaPago: "2026-12-28", formaPago: "CHEQUE", referenciaPago: "8841")
        XCTAssertEqual(con.campos["referenciaPago"], "8841")
    }
}
