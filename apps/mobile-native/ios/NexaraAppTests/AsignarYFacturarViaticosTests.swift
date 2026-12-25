import XCTest
@testable import NexaraApp

/// Asignar a varias personas y facturar un ticket desde el teléfono (24-12-2026). Espejo de `AsignarViaticoRulesTest` y
/// `FacturarTicketRulesTest` de Android.
final class AsignarYFacturarViaticosTests: XCTestCase {
    private let op = DestinoElegido(destino: .operativo)
    private let hoy = "2026-12-24"

    func testPidePersonasDestinoEImporteYElConceptoEsOpcional() {
        XCTAssertNil(AsignarViaticoRules.falta(personas: [1], destino: op, centavos: 100))
        XCTAssertNotNil(AsignarViaticoRules.falta(personas: [], destino: op, centavos: 100))
        XCTAssertNotNil(AsignarViaticoRules.falta(personas: [1], destino: nil, centavos: 100))
        XCTAssertNotNil(AsignarViaticoRules.falta(personas: [1], destino: op, centavos: 0))
        XCTAssertNotNil(AsignarViaticoRules.falta(personas: Array(1...51), destino: op, centavos: 100))
        XCTAssertNotNil(AsignarViaticoRules.falta(personas: [1], destino: op, centavos: 100, desde: hoy, hasta: "2026-12-20"))
        XCTAssertNil(AsignarViaticoRules.falta(personas: [1], destino: op, centavos: 100, desde: hoy, hasta: hoy))
    }

    func testDesdeUnaActividadNoSePreguntaAQueSeCarga() {
        XCTAssertNil(AsignarViaticoRules.falta(personas: [1], destino: nil, centavos: 100, conActividad: true))
        XCTAssertNotNil(AsignarViaticoRules.falta(personas: [1], destino: nil, centavos: 0, conActividad: true))
    }

    func testLoQueAsignaDireccionYaSaleAutorizado() {
        XCTAssertEqual(AsignarViaticoRules.detalleAsignado(["Aprobado", "Aprobado"]), "Ya va autorizado, falta depositarlo")
        XCTAssertEqual(AsignarViaticoRules.detalleAsignado(["Aprobado", "Pendiente"]), "Les avisamos en unos segundos")
        XCTAssertEqual(AsignarViaticoRules.detalleAsignado([nil]), "Le avisamos en unos segundos")
    }

    func testLaCuentaMultiplicaLoDeCadaQuien() {
        XCTAssertEqual(AsignarViaticoRules.cuenta(personas: 3, centavos: 50_000, actividades: 0), "3 personas × $500.00 = $1,500.00")
        XCTAssertEqual(
            AsignarViaticoRules.cuenta(personas: 1, centavos: 50_000, actividades: 2),
            "1 persona × $500.00 = $500.00, repartido entre 2 actividades"
        )
        XCTAssertEqual(AsignarViaticoRules.avisoAsignado(creados: 2, totalCentavos: 100_000), "2 viáticos asignados · $1,000.00 en total")
    }

    func testLaSemanaVaDeLunesADomingo() {
        for dia in ["2026-12-21", "2026-12-24", "2026-12-27"] {
            let semana = AsignarViaticoRules.semana(hoy: dia)
            XCTAssertEqual(semana?.desde, "2026-12-21")
            XCTAssertEqual(semana?.hasta, "2026-12-27")
        }
        XCTAssertEqual(AsignarViaticoRules.alternar([1, 2], 1), [2])
        XCTAssertEqual(AsignarViaticoRules.alternar([1], 2), [1, 2])
    }

    func testSoloAceptaXmlYPdfDeHasta12MB() {
        XCTAssertNil(FacturarTicketRules.rechazo("Factura.XML", 10))
        XCTAssertNil(FacturarTicketRules.rechazo("factura.pdf", nil))
        XCTAssertNotNil(FacturarTicketRules.rechazo("foto.jpg", 10))
        XCTAssertNotNil(FacturarTicketRules.rechazo("factura.pdf", FacturarTicketRules.maxBytes + 1))
        XCTAssertEqual(FacturarTicketRules.campo("Factura.XML"), "facturaXml")
        XCTAssertEqual(FacturarTicketRules.mime("factura.pdf"), "application/pdf")
    }

    func testDiceHastaCuandoSePuedeFacturar() {
        func plazo(_ t: TicketPorFacturar) -> String? { FacturarTicketRules.plazo(t, hoy: hoy) { String($0.suffix(5)) } }
        XCTAssertEqual(plazo(TicketPorFacturar(id: 1, limite: hoy)), "Vence hoy")
        XCTAssertEqual(plazo(TicketPorFacturar(id: 1, limite: "2026-12-20")), "Venció el 12-20")
        XCTAssertEqual(plazo(TicketPorFacturar(id: 1, limite: "2026-12-31")), "Antes del 12-31")
        XCTAssertNil(plazo(TicketPorFacturar(id: 1)))
        XCTAssertTrue(FacturarTicketRules.urge(TicketPorFacturar(id: 1, limite: "2026-12-20"), hoy: hoy))
        XCTAssertFalse(FacturarTicketRules.urge(TicketPorFacturar(id: 1), hoy: hoy))
    }

    func testLeeLaListaDelServidorYBusca() throws {
        let json = """
        {"hoy": "2026-12-24", "puedeFacturarTickets": true, "items": [
          {"id": 1, "tipo": "GASOLINA", "monto": 650, "fotoUrl": "/a.jpg", "fechaLimiteFacturacion": "2026-12-24T06:00:00.000Z", "venceHoy": true,
           "viatico": {"id": 7, "motivo": "Ruta", "User": {"nombre": "David"}}},
          {"id": 2, "tipo": "GASOLINA", "monto": "120.50", "estacionComercio": "G500 Reforma", "archivos": ["/b.jpg", null, ""], "viatico": null}
        ]}
        """
        let r = try JSONDecoder().decode(PorFacturar.self, from: Data(json.utf8))
        let lista = try XCTUnwrap(r.items)
        XCTAssertEqual(r.puedeFacturarTickets, true)
        XCTAssertEqual(lista.map { FacturarTicketRules.titulo($0) }, ["Gasolina", "G500 Reforma"])
        XCTAssertEqual(lista[0].archivos, ["/a.jpg"])
        XCTAssertEqual(lista[1].archivos, ["/b.jpg"])
        XCTAssertEqual(lista[0].viaticoId, 7)
        XCTAssertEqual(lista[1].monto, 120.5)
        XCTAssertEqual(FacturarTicketRules.buscar(lista, "reforma").map(\.id), [2])
        XCTAssertEqual(FacturarTicketRules.buscar(lista, "david").map(\.id), [1])
    }
}
