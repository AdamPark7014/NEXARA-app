import XCTest
@testable import NexaraApp

// «Cronología por día» (maqueta tanda 2): mismos casos que `apps/web/lib/proyecto-cronologia-dia.spec.ts`.
final class ProyectoCronologiaDiaTests: XCTestCase {
    private let mariana = ProyectoRefPersona(id: 101, nombre: "Mariana López Herrera")
    private let luis = ProyectoRefPersona(id: 108, nombre: "Luis Fernando Torres")

    private func a(_ id: Int, _ titulo: String, estatus: String = "Pendiente", inicio: String? = nil,
                   periodo: String? = nil, entrega: String? = nil, quien: ProyectoRefPersona? = nil) -> ProyectoActividad {
        ProyectoActividad(id: id, anNumber: nil, titulo: titulo, estatus: estatus, branchName: nil,
                          fechaEntregaEsperada: entrega, responsable: quien, fechaInicio: inicio, periodoInicio: periodo)
    }

    func testAgrupaPorDiaEnHoraDeMexicoYNumera() {
        // 02:00 UTC del 17 es todavía el 16 en México.
        let lista = [
            a(1, "Obra — Cableado", estatus: "Finalizada", inicio: "2026-12-15T15:00:00.000Z", quien: mariana),
            a(2, "Obra — Racks", inicio: "2026-12-17T02:00:00Z", quien: luis),
            a(3, "Obra — Pruebas", periodo: "2026-12-18T00:00:00.000Z", quien: mariana),
        ]
        let c = ProyectoCronologiaDia.cronologia(lista, hoy: "2026-12-16", proyecto: "Obra")
        XCTAssertEqual(c.dias.map(\.fecha), ["2026-12-15", "2026-12-16", "2026-12-18"])
        XCTAssertEqual(c.dias.map(\.numero), [1, 2, 3])
        XCTAssertEqual(c.dias.map(\.titulos), ["Cableado", "Racks", "Pruebas"])
        XCTAssertEqual(c.dias.map(\.estado), [.hecho, .enCurso, .programado])
        XCTAssertEqual(c.dias[1].cuando, "Hoy · mié 16")
        XCTAssertEqual(c.dias[2].cuando, "Vie 18")
        XCTAssertEqual(c.hechas, 1)
        XCTAssertEqual(c.total, 3)
        XCTAssertEqual(c.porcentaje, 33)
    }

    func testAtrasadoCanceladasYSinFecha() {
        let lista = [
            a(1, "Visita", inicio: "2026-12-10T16:00:00Z"),
            a(2, "Cancelada", estatus: "Cancelada", inicio: "2026-12-10T16:00:00Z"),
            a(3, "Sin día"),
        ]
        let c = ProyectoCronologiaDia.cronologia(lista, hoy: "2026-12-16")
        XCTAssertEqual(c.dias.count, 1)
        XCTAssertEqual(c.dias[0].estado, .atrasado)
        XCTAssertEqual(c.dias[0].total, 1)
        XCTAssertEqual(c.sinFecha, 1)
    }

    func testLoEntregadoQueEsperaAprobacionNoVaAtrasado() {
        let lista = [
            a(1, "Racks", estatus: "Por Validar", periodo: "2026-12-15T00:00:00.000Z"),
            a(2, "Ductos", estatus: "No cumplida", periodo: "2026-12-16T00:00:00.000Z"),
        ]
        let c = ProyectoCronologiaDia.cronologia(lista, hoy: "2026-12-17")
        XCTAssertEqual(c.dias.map(\.estado), [.porAprobar, .atrasado])
        XCTAssertEqual(c.dias[0].piezas[0].nota, "Por aprobar")
        XCTAssertEqual(c.dias[1].piezas[0].nota, "No cumplida")
        XCTAssertEqual(ProyectoCronologiaDia.avance(c, pct: 0), "Avance real: 0 de 2 actividades · 0 % · 1 por aprobar")
    }

    func testMananaYPersonasSinRepetir() {
        let lista = [
            a(1, "Uno", inicio: "2026-12-17T15:00:00Z", quien: mariana),
            a(2, "Dos", inicio: "2026-12-17T18:00:00Z", quien: mariana),
            a(3, "Tres", inicio: "2026-12-17T19:00:00Z", quien: luis),
        ]
        let d = ProyectoCronologiaDia.cronologia(lista, hoy: "2026-12-16").dias[0]
        XCTAssertEqual(d.cuando, "Mañana · jue 17")
        XCTAssertEqual(d.personas.map(\.id), [101, 108])
        XCTAssertEqual(d.titulos, "Uno · Dos · Tres")
    }

    func testLasActividadesDelDiaVanUnaPorRenglonYPrimeroLoQueFalta() {
        let cinco: [ProyectoCronologiaDia.Pieza] = [
            .init(id: 1, titulo: "A1", hecha: true), .init(id: 2, titulo: "A2", hecha: false),
            .init(id: 3, titulo: "A3", hecha: true), .init(id: 4, titulo: "A4", hecha: false),
            .init(id: 5, titulo: "A5", hecha: false),
        ]
        XCTAssertEqual(ProyectoCronologiaDia.piezasVisibles(cinco, todas: false).map(\.id), [2, 4, 5])
        XCTAssertEqual(ProyectoCronologiaDia.piezasVisibles(cinco, todas: true).count, 5)
        // Con una de más no se esconde: el botón ocuparía lo mismo que el renglón.
        XCTAssertEqual(ProyectoCronologiaDia.piezasVisibles(Array(cinco.prefix(4)), todas: false).count, 4)
    }

    func testVentanaDeDias() {
        let lista = (1...10).map { i in a(i, "A\(i)", estatus: i <= 3 ? "Finalizada" : "Pendiente",
                                          periodo: String(format: "2026-12-%02dT00:00:00.000Z", i + 5)) }
        let c = ProyectoCronologiaDia.cronologia(lista, hoy: "2026-12-12")
        // Días 6..15; 6-8 hechos, 9-11 atrasados, 12 en curso, 13-15 programados.
        let v = ProyectoCronologiaDia.ventana(c.dias, hoy: "2026-12-12", n: 6)
        XCTAssertEqual(v.map(\.fecha).first, "2026-12-09")
        XCTAssertEqual(v.count, 6)
        // Todo hecho y en el pasado: los últimos.
        let hechos = (1...8).map { i in a(i, "H\(i)", estatus: "Finalizada", periodo: String(format: "2026-12-%02dT00:00:00.000Z", i)) }
        let ch = ProyectoCronologiaDia.cronologia(hechos, hoy: "2026-12-20")
        XCTAssertEqual(ProyectoCronologiaDia.ventana(ch.dias, hoy: "2026-12-20", n: 6).first?.fecha, "2026-12-03")
    }

    func testSinActividadesNoHayPorcentaje() {
        XCTAssertNil(ProyectoCronologiaDia.cronologia([], hoy: "2026-12-16").porcentaje)
    }
}
