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

    // 24-12-2026: la API manda la hora en UTC; después de las 6 de la tarde salía con la fecha del día siguiente.
    func testElDiaDelTicketEsElDeMexico() {
        XCTAssertEqual(ComprobacionTicketsReglas.dia("2026-12-21T02:30:00.000Z"), "2026-12-20")
        XCTAssertEqual(ComprobacionTicketsReglas.dia("2026-12-20T18:00:00Z"), "2026-12-20")
        XCTAssertEqual(ComprobacionTicketsReglas.dia("2026-12-21"), "2026-12-21")
        XCTAssertNil(ComprobacionTicketsReglas.dia(nil))
    }

    func testElTotalQueLeyoLaIaSeApruebaOSeCorrige() throws {
        let leida = try JSONDecoder().decode(LecturaDeFoto.self, from: Data(#"{"importe": 120.5, "mensaje": "La IA leyó este total.", "revisar": false}"#.utf8))
        let sinLeer = try JSONDecoder().decode(LecturaDeFoto.self, from: Data(#"{"importe": null, "mensaje": "No se pudo leer la foto."}"#.utf8))
        func nota(_ leyendo: Bool, _ l: LecturaDeFoto?, _ c: Int) -> String? {
            ComprobacionTicketsReglas.notaDeLectura(leyendo: leyendo, lectura: l, centavos: c)
        }
        XCTAssertEqual(nota(true, nil, 0), "Leyendo el total de la foto… Si prefieres, escríbelo.")
        XCTAssertEqual(nota(false, leida, 12050), "La IA leyó este total.")
        XCTAssertEqual(nota(false, leida, 12500), "La IA leyó $120.50. Se aprueba con lo que escribiste.")
        // Con «Aprobar» apagado siempre se dice por qué.
        XCTAssertEqual(nota(false, leida, 0), "Escribe el total para aprobar.")
        XCTAssertEqual(nota(false, nil, 0), "Escribe el total para aprobar.")
        XCTAssertEqual(nota(false, sinLeer, 0), "No se pudo leer la foto.")
        XCTAssertNil(nota(false, sinLeer, 8000))
    }

    func testElQueYaEstaEnOtroViaticoSePregunta() throws {
        let aviso = "Este ticket ya está en otro viático (número T-20450): el de Ana, por $250.50, subido el 11 dic."
        let json = #"{"id": 9, "monto": 250.5, "estado": "PENDIENTE", "folioTicket": "T-20450", "yaEstaEn": "\#(aviso)"}"#
        let t = try JSONDecoder().decode(TicketComprobacion.self, from: Data(json.utf8))
        XCTAssertEqual(t.folio, "T-20450")
        XCTAssertEqual(ComprobacionTicketsReglas.pregunta(t, [t]), "¿Es el mismo ticket que ya está en el otro viático?")
        XCTAssertEqual(ComprobacionTicketsReglas.motivoDeRepetido(aviso + " Si es el mismo ticket, no lo apruebes."), String(aviso.dropLast()))
        XCTAssertEqual(ComprobacionTicketsReglas.motivoDeRepetido("Ya aprobaste otro ticket."), "Es el mismo gasto que otro ticket ya aprobado en este viático")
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
        // Voucher y nota en el mismo escaneo: se guardaron los dos y suma uno.
        XCTAssertEqual(ComprobacionTicketsReglas.alGuardarVarios(2, r, sinSumar: 1),
                       "Se guardaron 2 papeles; 1 es del mismo gasto que otro y no se sumó. Te faltan $300.00 por comprobar.")
    }

    // Adam, 21-12-2026: el voucher y la nota del mismo gasto son dos papeles y un solo gasto.
    private func conVoucherYNota() throws -> ComprobacionViatico {
        let json = """
        {"viaticoId": 7, "puedeSubir": true, "puedeRevisar": false, "tickets": [
          {"id": 1, "monto": "250.00", "tipo": "COMIDA", "estado": "PENDIENTE", "estacionComercio": "Fonda de prueba",
           "fechaHora": "2026-12-20T18:00:00.000Z", "fotoUrl": "/uploads/viatico-tickets/a.jpg", "puedeCorregir": true, "puedeQuitar": true},
          {"id": 2, "monto": "250.00", "estado": "RESPALDO", "respaldoDeId": 1, "fotoUrl": "/uploads/viatico-tickets/b.pdf", "puedeSeparar": true},
          {"id": 3, "monto": "250.00", "estado": "PENDIENTE", "mismoGastoQue": 1, "puedeJuntar": true}]}
        """
        return try JSONDecoder().decode(ComprobacionViatico.self, from: Data(json.utf8))
    }

    func testElRespaldoVaConSuTicketYNoEsOtroGasto() throws {
        let c = try conVoucherYNota()
        let gastos = ComprobacionTicketsReglas.gastos(c.tickets)
        XCTAssertEqual(gastos.map(\.id), [1, 3])
        XCTAssertEqual(gastos.first?.respaldos.map(\.id), [2])
        XCTAssertEqual(ComprobacionTicketsReglas.nombre(c.tickets[0]), "Fonda de prueba")
        XCTAssertEqual(ComprobacionTicketsReglas.estado("RESPALDO").texto, "No se suma")
        // Un respaldo sin su ticket a la vista no se esconde.
        XCTAssertEqual(ComprobacionTicketsReglas.gastos([c.tickets[1]]).count, 1)
    }

    func testPreguntaSoloSiLaApiDejaJuntar() throws {
        var c = try conVoucherYNota()
        XCTAssertEqual(ComprobacionTicketsReglas.pregunta(c.tickets[2], c.tickets),
                       "Cuesta lo mismo que «Fonda de prueba» del 2026-12-20. ¿Es el mismo gasto?")
        c.tickets[2].puedeJuntar = false
        XCTAssertNil(ComprobacionTicketsReglas.pregunta(c.tickets[2], c.tickets))
    }

    func testAlSubirOtroPapelDelMismoGastoSeDiceQueNoSumo() {
        XCTAssertEqual(ComprobacionTicketsReglas.alGuardar(TicketSubido(monto: 250, dudas: ["Es otro papel del mismo gasto."], respaldoDeId: 1)),
                       "Es otro papel del mismo gasto.")
        XCTAssertEqual(ComprobacionTicketsReglas.alGuardar(TicketSubido(yaEstaba: true)), "Ese papel ya estaba: no se sumó otra vez.")
    }

    func testConTicketsDeMasNoSePintaComoTerminado() {
        var a = AvanceComprobacion()
        a.completo = true
        XCTAssertTrue(ComprobacionTicketsReglas.cuadra(a))
        a.excedente = 250
        XCTAssertFalse(ComprobacionTicketsReglas.cuadra(a))
    }

    func testElVisorSabeSiEsPdf() {
        XCTAssertTrue(ComprobacionTicketsReglas.esPdf("/uploads/viatico-tickets/abc.pdf"))
        XCTAssertFalse(ComprobacionTicketsReglas.esPdf("/uploads/viatico-tickets/abc"))
        XCTAssertEqual(ComprobacionTicketsReglas.nombreArchivo("/uploads/viatico-tickets/abc.pdf", numero: 1), "Comprobante 1.pdf")
        XCTAssertEqual(ComprobacionTicketsReglas.nombreArchivo("/uploads/viatico-tickets/abc", numero: 2), "Comprobante 2.jpg")
    }

    func testLaMesaAbreElViaticoDelTicketYNuncaSuId() {
        var fila = FilaMesa(clave: "ticket_pend:3", urgencia: "comprobacion", entidadId: 3)
        XCTAssertNil(MesaViaticosRules.viaticoDe(fila))
        fila.viaticoId = 9
        XCTAssertEqual(MesaViaticosRules.viaticoDe(fila), 9)
        XCTAssertEqual(MesaViaticosRules.textoPapeles(2), "Ver los 2 papeles")
        XCTAssertTrue(ComprobacionTicketsReglas.preguntaMismoGasto(ApiError.http(400, #"{"code":"POSIBLE_MISMO_GASTO"}"#)))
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
