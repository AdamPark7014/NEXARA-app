import XCTest
@testable import NexaraApp

/// Reuniones en el iPhone (12-12-2026): mismo contrato que `ReunionesRulesTest.kt` en Android.
final class ReunionesRulesTests: XCTestCase {
    private func fila(_ id: Int, _ fecha: String, estado: String = "PROGRAMADA", hora: String? = nil) -> ReunionFila {
        ReunionFila(id: id, tipo: "DIARIA", titulo: nil, fecha: fecha, horaInicio: hora, estado: estado)
    }

    private func acuerdo(_ id: Int, _ estado: String, vencido: Bool = false, dias: Int? = nil, compromiso: String? = nil) -> AcuerdoReunion {
        AcuerdoReunion(id: id, estado: estado, fechaCompromiso: compromiso, vencido: vencido, diasVencido: dias)
    }

    func testElDiaEsElDeMexicoAunqueLaHoraVengaEnUTC() {
        // 02:00 UTC del 12 = 20:00 del 11 en México.
        let d = ReunionesRules.dia("2026-12-12T02:00:00.000Z")
        XCTAssertEqual(d?.day, 11)
        XCTAssertEqual(d?.month, 12)
    }

    func testProximasDeLaMasCercanaYAnterioresDeLaMasReciente() {
        let hoy = ISO8601DateFormatter().date(from: "2026-12-11T18:00:00Z")!
        let lista = [
            fila(1, "2026-12-15T15:00:00Z"),
            fila(2, "2026-12-11T15:00:00Z", hora: "09:00"),
            fila(3, "2026-12-01T15:00:00Z", estado: "REALIZADA"),
            fila(4, "2026-12-08T15:00:00Z", estado: "REALIZADA"),
            fila(5, "2026-12-20T15:00:00Z", estado: "CANCELADA"),
        ]
        let partes = ReunionesRules.partir(lista, hoy: hoy)
        XCTAssertEqual(partes.proximas.map(\.id), [2, 1])
        XCTAssertEqual(partes.pasadas.map(\.id), [5, 4, 3])
    }

    func testTituloResumenYSiguientePaso() {
        XCTAssertEqual(ReunionesRules.titulo(tipo: "CIERRE_SEMANAL", titulo: "  "), "Junta de cierre")
        let r = ReunionFila(id: 1, tipo: "DIARIA", titulo: "Arranque", asistentes: 1, acuerdos: 2)
        XCTAssertEqual(ReunionesRules.resumen(r), "Reunión diaria · 1 persona · 2 acuerdos")
        XCTAssertEqual(ReunionesRules.siguienteEstado(acuerdo(1, "PENDIENTE"))?.boton, "Empezar")
        XCTAssertEqual(ReunionesRules.siguienteEstado(acuerdo(1, "EN_PROCESO"))?.estado, "CUMPLIDO")
        XCTAssertNil(ReunionesRules.siguienteEstado(acuerdo(1, "CUMPLIDO")))
    }

    func testAcuerdosAbiertosYVencidosPrimero() {
        let lista = [
            acuerdo(1, "CUMPLIDO"),
            acuerdo(2, "PENDIENTE", compromiso: "2026-12-20T12:00:00Z"),
            acuerdo(3, "EN_PROCESO", vencido: true, dias: 2),
            acuerdo(4, "PENDIENTE", vencido: true, dias: 5),
            acuerdo(5, "PENDIENTE", compromiso: "2026-12-14T12:00:00Z"),
        ]
        XCTAssertEqual(ReunionesRules.ordenarAcuerdos(lista).map(\.id), [4, 3, 5, 2, 1])
        XCTAssertEqual(ReunionesRules.plazo(lista[3]), "Venció hace 5 días")
        XCTAssertFalse(ReunionesRules.vencido(AcuerdoReunion(id: 9, estado: "CUMPLIDO", vencido: true)))
    }

    func testDeQueEsSoloCuandoNoEsInterna() {
        let proyecto = DeQueEsReunion(destino: "PROYECTO", id: 3, nombre: "IPADE Santa Fe", etiqueta: "Proyecto · IPADE Santa Fe")
        XCTAssertEqual(ReunionesRules.deQueEs(proyecto), "Proyecto · IPADE Santa Fe")
        XCTAssertNil(ReunionesRules.deQueEs(DeQueEsReunion(destino: "INTERNA", id: nil, nombre: nil, etiqueta: "Interna")))
        XCTAssertNil(ReunionesRules.deQueEs(nil))
        XCTAssertEqual(ReunionesRules.deQueEsDetalle(nil), "Interna")
        let fila = ReunionFila(id: 1, tipo: "PLANEACION_SEMANAL", titulo: "Arranque", fecha: nil, horaInicio: nil, estado: "PROGRAMADA",
                               agenda: nil, facilitador: nil, asistentes: 6, acuerdos: nil, deQueEs: proyecto)
        XCTAssertEqual(ReunionesRules.resumen(fila), "Proyecto · IPADE Santa Fe · Planeación semanal · 6 personas")
    }
}
