import XCTest
@testable import NexaraApp

// MARK: - Pruebas de los textos de Gastos (concordancia, fechas y títulos)
//
// Capataz de diseño, ronda 1 (03-12-2026): «1 … bloquean el cierre» era un error de concordancia y las
// fechas salían con «sept» y con año de más. Escritas sin Mac; las corre el trabajo «iOS · pruebas
// unitarias» del CI (objetivo `NexaraAppTests`). Son funciones puras: no tocan red ni pantalla.

final class GastosTextoTests: XCTestCase {

    // MARK: Concordancia de «bloquea / bloquean el cierre»

    func testPistaSinComprobanteConcuerdaConLaCuenta() {
        XCTAssertEqual(GastosRules.pistaSinComprobante(0), "todo comprobado")
        XCTAssertEqual(GastosRules.pistaSinComprobante(1), "bloquea el cierre")
        XCTAssertEqual(GastosRules.pistaSinComprobante(2), "bloquean el cierre")
        XCTAssertEqual(GastosRules.pistaSinComprobante(7), "bloquean el cierre")
    }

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

    // MARK: Resumen de la lista (ronda 2: sin tira de cifras; la suma va en el encabezado, con MXN)

    func testElResumenSumaConMXNYConcuerdaEnSingularYPlural() {
        let uno = [gasto(1, estatus: "Pendiente", ticket: "https://x/t.jpg")]
        XCTAssertEqual(
            GastosRules.subtituloLista(.porAutorizar, visibles: uno, puedeDecidir: true),
            "Suma $100.00 MXN · toca uno para ver su comprobante y aprobarlo."
        )

        let dos = [
            gasto(1, estatus: "Pendiente", ticket: "https://x/t.jpg"),
            gasto(2, estatus: "Pendiente", ticket: "https://x/u.jpg"),
        ]
        XCTAssertEqual(
            GastosRules.subtituloLista(.porAutorizar, visibles: dos, puedeDecidir: false),
            "Suman $200.00 MXN · toca uno para ver su comprobante."
        )
    }

    func testLaListaSinComprobanteConcuerdaConLaCuenta() {
        let uno = [gasto(1, estatus: "Pendiente", ticket: nil)]
        XCTAssertEqual(
            GastosRules.subtituloLista(.sinComprobante, visibles: uno, puedeDecidir: true),
            "Suma $100.00 MXN · bloquea el cierre"
        )
        let dos = [gasto(1, estatus: "Pendiente", ticket: nil), gasto(2, estatus: "Aprobado", ticket: nil)]
        XCTAssertEqual(
            GastosRules.subtituloLista(.sinComprobante, visibles: dos, puedeDecidir: true),
            "Suman $200.00 MXN · bloquean el cierre"
        )
    }

    func testUnRechazadoSinTicketNoBloqueaElCierreNiSuma() {
        let lista = [gasto(1, estatus: "Rechazado", ticket: nil), gasto(2, estatus: "Pendiente", ticket: "https://x/t.jpg")]
        XCTAssertFalse(GastosRules.sinComprobante(lista[0]))
        // Los rechazados no suman: ya no van a contabilidad.
        XCTAssertEqual(GastosRules.sumaCentavos(lista), 10_000)
        XCTAssertEqual(
            GastosRules.subtituloLista(.rechazados, visibles: [lista[0]], puedeDecidir: true),
            "Los rechazados no suman: ya no van a contabilidad."
        )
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
}
