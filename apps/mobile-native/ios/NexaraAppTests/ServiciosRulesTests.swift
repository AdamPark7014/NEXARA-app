import XCTest
@testable import NexaraApp

final class ServiciosRulesTests: XCTestCase {
    private func ticket(_ estado: String, atiende: Int? = 7, abierta: Int? = nil, fotos: [String] = []) -> ServicioTicket {
        ServicioTicket(
            id: 1, estado: estado,
            atiende: atiende.map { ServicioRef(id: $0, nombre: "Diego") },
            evidencias: fotos.enumerated().map { ServicioEvidencia(id: $0.offset, momento: $0.element) },
            miVisitaAbierta: abierta
        )
    }

    func testElBotonGrandeEsEntrarSiTeTocaYSalirSiEstasDentro() {
        XCTAssertEqual(ServiciosRules.accion(ticket("ASIGNADO"), miId: 7), .entrada)
        XCTAssertEqual(ServiciosRules.accion(ticket("ASIGNADO"), miId: 8), .ninguna)
        XCTAssertEqual(ServiciosRules.accion(ticket("ABIERTO", atiende: nil), miId: 7), .ninguna)
        XCTAssertEqual(ServiciosRules.accion(ticket("EN_SITIO", abierta: 3), miId: 7), .salida)
        XCTAssertEqual(ServiciosRules.accion(ticket("RESUELTO"), miId: 7), .ninguna)
    }

    func testParaResolverHacenFaltaLasDosFotos() {
        XCTAssertEqual(ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO"))), "Sube al menos una foto de antes y una de después.")
        XCTAssertEqual(ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO", fotos: ["ANTES"]))), "Falta la foto de después.")
        XCTAssertEqual(ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO", fotos: ["DESPUES"]))), "Falta la foto de antes.")
        XCTAssertNil(ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO", fotos: ["ANTES", "DESPUES"]))))
    }

    func testUrgentesYEnSitioPrimero() {
        let lista = [
            ServicioTicketFila(id: 1, estado: "ASIGNADO"),
            ServicioTicketFila(id: 2, estado: "EN_SITIO"),
            ServicioTicketFila(id: 3, prioridad: "URGENTE", estado: "ASIGNADO"),
            ServicioTicketFila(id: 4, estado: "ABIERTO"),
        ]
        XCTAssertEqual(ServiciosRules.ordenar(lista).map { $0.id }, [3, 2, 1, 4])
    }

    func testTextosCortos() {
        XCTAssertEqual(ServiciosRules.lugar(cliente: "SE", sucursal: "Centro", clave: "SE-014"), "SE · Centro (SE-014)")
        XCTAssertEqual(ServiciosRules.lugar(cliente: "TASK US", sucursal: nil, clave: nil), "TASK US")
        XCTAssertNil(ServiciosRules.marcaPrioridad("NORMAL"))
        XCTAssertEqual(ServiciosRules.duracion(85), "1 h 25 min")
        XCTAssertEqual(ServiciosRules.duracion(40), "40 min")
        XCTAssertNil(ServiciosRules.duracion(0))
        XCTAssertEqual(ServiciosRules.etiquetaEstado("ABIERTO"), "Sin asignar")
    }
}
