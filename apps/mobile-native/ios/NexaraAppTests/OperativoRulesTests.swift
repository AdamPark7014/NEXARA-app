import XCTest
@testable import NexaraApp

final class OperativoRulesTests: XCTestCase {
    func testFechasIdaYVuelta() {
        XCTAssertEqual(OperativoRules.dia(de: "1970-01-01"), 0)
        XCTAssertEqual(OperativoRules.iso(dia: OperativoRules.dia(de: "2026-12-31")! + 1), "2027-01-01")
        XCTAssertEqual(OperativoRules.iso(dia: OperativoRules.dia(de: "2028-02-28")! + 1), "2028-02-29")
        XCTAssertNil(OperativoRules.dia(de: "ayer"))
    }

    func testEntregaContraHoy() {
        let hoy = "2026-12-14"
        XCTAssertEqual(OperativoRules.entrega("2026-12-12T18:00:00.000Z", hoy: hoy)?.texto, "Venció hace 2 días")
        XCTAssertEqual(OperativoRules.entrega("2026-12-13", hoy: hoy)?.texto, "Venció ayer")
        XCTAssertEqual(OperativoRules.entrega("2026-12-14", hoy: hoy)?.texto, "Para hoy")
        XCTAssertEqual(OperativoRules.entrega("2026-12-15", hoy: hoy)?.texto, "Para mañana")
        XCTAssertEqual(OperativoRules.entrega("2027-01-02", hoy: hoy)?.texto, "Para el 2 ene")
        XCTAssertNil(OperativoRules.entrega(nil, hoy: hoy))
    }

    func testVencidoPrimeroYSinFechaAlFinal() {
        let l = [
            OperativoActividad(id: 1, entrega: nil),
            OperativoActividad(id: 2, entrega: "2026-12-20"),
            OperativoActividad(id: 3, entrega: "2026-12-01"),
        ]
        XCTAssertEqual(OperativoRules.ordenar(l).map(\.id), [3, 2, 1])
    }

    func testClientesYContacto() {
        let l = [ClienteFinalFila(id: 1, nombre: "Ferretería Juárez", telefono: "2221234567"), ClienteFinalFila(id: 2, nombre: "Hotel Real")]
        XCTAssertEqual(OperativoRules.filtrar(l, "juárez").map(\.id), [1])
        XCTAssertEqual(OperativoRules.filtrar(l, "1234").map(\.id), [1])
        XCTAssertEqual(OperativoRules.conteo(ventas: 3, cotizaciones: 1), "3 ventas · 1 cotización")
        XCTAssertNil(OperativoRules.conteo(ventas: 0, cotizaciones: nil))
        XCTAssertEqual(OperativoRules.marcar("222 123 4567"), "tel:2221234567")
        XCTAssertNil(OperativoRules.marcar("12"))
        XCTAssertEqual(OperativoRules.whatsapp("(222) 123-4567"), "https://wa.me/522221234567")
        XCTAssertEqual(OperativoRules.pesos(12500), "$12,500")
        XCTAssertEqual(OperativoRules.pesos(1234.5), "$1,234.50")
    }

    func testTareaNueva() {
        XCTAssertEqual(OperativoRules.faltaTarea(" ab "), "Escribe qué hay que hacer (al menos 4 letras).")
        XCTAssertNil(OperativoRules.faltaTarea("Llamar al proveedor"))
        XCTAssertNil(OperativoRules.fecha(.sinFecha, hoy: "2026-12-14"))
        XCTAssertEqual(OperativoRules.fecha(.manana, hoy: "2026-12-14"), "2026-12-15")
    }

    func testDosAreasComoLaWeb() {
        XCTAssertEqual(OperativoRules.area(de: .tareas), .interna)
        // El área interna se rotula «Operativo», como su tarjeta del Inicio.
        XCTAssertEqual(OperativoRules.Area.interna.rawValue, "Operativo")
        XCTAssertEqual(OperativoRules.area(de: .comercial), .comercial)
        XCTAssertEqual(OperativoRules.Area.comercial.vistas.map(\.rawValue), ["Clientes", "Ventas", "Prospectos"])
        for v in OperativoRules.Vista.allCases {
            XCTAssertEqual(OperativoRules.Area.allCases.filter { $0.vistas.contains(v) }.count, 1)
        }
    }
}
