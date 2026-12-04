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

    private func pistaDeSinComprobante(_ gastos: [Gasto]) -> String? {
        let celda = GastosRules.cifras(gastos).first { $0.clave == GastosRules.Filtro.sinComprobante.clave }
        return celda?.pista
    }

    func testLaTiraDiceBloqueaConUnoYBloqueanConVarios() {
        let uno = [gasto(1, estatus: "Pendiente", ticket: nil), gasto(2, estatus: "Pendiente", ticket: "https://x/t.jpg")]
        XCTAssertEqual(pistaDeSinComprobante(uno), "bloquea el cierre")

        let dos = [gasto(1, estatus: "Pendiente", ticket: nil), gasto(2, estatus: "Aprobado", ticket: nil)]
        XCTAssertEqual(pistaDeSinComprobante(dos), "bloquean el cierre")

        let ninguno = [gasto(1, estatus: "Pendiente", ticket: "https://x/t.jpg")]
        XCTAssertEqual(pistaDeSinComprobante(ninguno), "todo comprobado")
    }

    func testUnRechazadoSinTicketNoBloqueaElCierre() {
        let lista = [gasto(1, estatus: "Rechazado", ticket: nil), gasto(2, estatus: "Pendiente", ticket: "https://x/t.jpg")]
        XCTAssertEqual(pistaDeSinComprobante(lista), "todo comprobado")
    }

    func testLaCifraDeSinComprobanteEsUnConteoNeutro() {
        let lista = [gasto(1, estatus: "Pendiente", ticket: nil)]
        let celda = GastosRules.cifras(lista).first { $0.clave == GastosRules.Filtro.sinComprobante.clave }
        XCTAssertEqual(celda?.valor, "1")
        // El rojo es solo para alarma: un conteo va en la tinta normal.
        XCTAssertNil(celda?.color)
    }

    func testLasPistasDeDineroConcuerdanEnSingularYPlural() {
        let una = GastosRules.cifras([gasto(1, estatus: "Pendiente", ticket: "https://x/t.jpg")])
        XCTAssertEqual(una.first { $0.clave == GastosRules.Filtro.porAutorizar.clave }?.pista, "1 gasto esperando")

        let dos = GastosRules.cifras([
            gasto(1, estatus: "Pendiente", ticket: "https://x/t.jpg"),
            gasto(2, estatus: "Pendiente", ticket: "https://x/u.jpg"),
        ])
        XCTAssertEqual(dos.first { $0.clave == GastosRules.Filtro.porAutorizar.clave }?.pista, "2 gastos esperando")
    }

    // MARK: Título de la lista

    func testElTituloLlevaLaCuentaAdentro() {
        XCTAssertEqual(GastosRules.tituloLista(.porAutorizar, cuantos: 3), "Por autorizar · 3")
        XCTAssertEqual(GastosRules.tituloLista(.todos, cuantos: 9), "Todos · 9")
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
