@testable import NexaraApp
import XCTest

/// Comprobar con tickets (18-12-2026): la app pinta lo que la API calcula. Espejo de `ComprobacionTicketsRulesTest.kt`.
final class ComprobacionTicketsRulesTests: XCTestCase {
    func testDecodificaLaComprobacionConNumerosComoTexto() throws {
        let json = """
        {"viaticoId": 7, "puedeSubir": true, "iaDisponible": true,
         "avance": {"entregado": 1000, "comprobado": 589, "aprobado": 0, "enRevision": 1, "falta": 411,
                    "excedente": 0, "tickets": 1, "completo": false, "porcentaje": 59,
                    "mensaje": "Llevas $589.00 de $1,000.00. Te faltan $411.00 por comprobar."},
         "tickets": [{"id": 3, "monto": "589.00", "tipo": "COMIDA", "estado": "PENDIENTE",
                      "dudas": ["No se leyó la fecha del ticket."]}]}
        """
        let c = try JSONDecoder().decode(ComprobacionViatico.self, from: Data(json.utf8))
        XCTAssertEqual(c.viaticoId, 7)
        XCTAssertTrue(c.puedeSubir)
        XCTAssertEqual(c.avance.falta, 411)
        XCTAssertEqual(c.avance.enRevision, 1)
        XCTAssertEqual(c.tickets.first?.monto, 589)
        XCTAssertEqual(c.tickets.first?.dudas.count, 1)
    }

    func testPesosConSignoYMillares() {
        XCTAssertEqual(ComprobacionTicketsReglas.pesos(1234.5), "$1,234.50")
        XCTAssertEqual(ComprobacionTicketsReglas.pesos(0), "$0.00")
    }

    func testEstadoYTipo() {
        XCTAssertEqual(ComprobacionTicketsReglas.estado("PENDIENTE").texto, "En revisión")
        XCTAssertEqual(ComprobacionTicketsReglas.estado("RECHAZADO").tono, .danger)
        XCTAssertEqual(ComprobacionTicketsReglas.tipo("HOSPEDAJE"), "Hotel")
        XCTAssertEqual(ComprobacionTicketsReglas.tipo(nil), "Gasto")
    }

    func testNotaDeRechazoYDudas() {
        let rechazado = TicketComprobacion(id: 1, monto: 100, estado: "RECHAZADO", motivoRechazo: "Ilegible")
        XCTAssertEqual(ComprobacionTicketsReglas.nota(rechazado), "Rechazado: Ilegible. Sube otro en su lugar.")
        let dudoso = TicketComprobacion(id: 2, monto: 100, estado: "PENDIENTE", dudas: ["A.", "B."])
        XCTAssertEqual(ComprobacionTicketsReglas.nota(dudoso), "Por revisar: A. B.")
        XCTAssertNil(ComprobacionTicketsReglas.nota(TicketComprobacion(id: 3, monto: 1, estado: "APROBADO")))
    }

    func testMensajeAlGuardar() {
        var completo = AvanceComprobacion()
        completo.completo = true
        completo.mensaje = "Ya comprobaste todos tus gastos, gracias."
        XCTAssertEqual(ComprobacionTicketsReglas.alGuardar(TicketSubido(monto: 411, avance: completo)),
                       "Ya comprobaste todos tus gastos, gracias.")
        var parcial = AvanceComprobacion()
        parcial.mensaje = "Te faltan $411.00 por comprobar."
        XCTAssertEqual(ComprobacionTicketsReglas.alGuardar(TicketSubido(monto: 589, avance: parcial)),
                       "Ticket de $589.00 guardado. Te faltan $411.00 por comprobar.")
        XCTAssertTrue(ComprobacionTicketsReglas.alGuardar(TicketSubido(queued: true)).hasPrefix("Sin conexión"))
    }

    func testPideTotalSoloConElCodigo() {
        XCTAssertTrue(ComprobacionTicketsReglas.pideTotal(
            ApiError.http(400, #"{"message":"Escribe el total","code":"TICKET_SIN_TOTAL"}"#)))
        XCTAssertFalse(ComprobacionTicketsReglas.pideTotal(ApiError.http(400, #"{"message":"otro"}"#)))
        XCTAssertFalse(ComprobacionTicketsReglas.pideTotal(ApiError.http(500, "TICKET_SIN_TOTAL")))
    }

    func testVariosTicketsDeUnEscaneo() {
        var avance = AvanceComprobacion()
        avance.mensaje = "Te faltan $300.00 por comprobar."
        let r = TicketSubido(monto: 100, avance: avance)
        XCTAssertEqual(ComprobacionTicketsReglas.alGuardarVarios(3, r), "Se guardaron 3 tickets. Te faltan $300.00 por comprobar.")
        XCTAssertEqual(ComprobacionTicketsReglas.alGuardarVarios(1, r), ComprobacionTicketsReglas.alGuardar(r))
    }

    func testTicketLargoCuidaElAncho() {
        XCTAssertEqual(4000 * TamanoEscaneo.escala(ancho: 3000, alto: 4000), 1600, accuracy: 0.5)
        XCTAssertEqual(6000 * TamanoEscaneo.escala(ancho: 900, alto: 6000), 2400, accuracy: 0.5)
        XCTAssertEqual(1200 * TamanoEscaneo.escala(ancho: 1200, alto: 3000), 720, accuracy: 0.5)
        XCTAssertEqual(TamanoEscaneo.escala(ancho: 500, alto: 800), 1)
    }

    func testPdfSeReconocePorSuFirma() {
        XCTAssertNotNil(ArchivoTicket.pdf(Data("%PDF-1.7 ...".utf8), nombre: "factura.pdf"))
        XCTAssertNil(ArchivoTicket.pdf(Data([0xFF, 0xD8, 0xFF, 0xE0, 0, 0]), nombre: "foto.pdf"))
        XCTAssertEqual(ArchivoTicket.pdf(Data("%PDF-1.7 ...".utf8), nombre: "x")?.nombre, "comprobante.pdf")
    }
}
