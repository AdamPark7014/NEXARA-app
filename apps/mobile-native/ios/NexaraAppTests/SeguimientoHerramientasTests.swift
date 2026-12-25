import XCTest
@testable import NexaraApp

/// Gemelo de `SeguimientoHerramientasTest.kt`: mismos casos.
final class SeguimientoHerramientasTests: XCTestCase {
    private typealias S = SeguimientoHerramientas
    // Jueves.
    private let hoy = HerramientasReglas.Dia(anio: 2026, mes: 12, dia: 24)

    private func leer<T: Decodable>(_ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    private func dia(_ texto: String) throws -> HerramientasReglas.Dia {
        try XCTUnwrap(HerramientasReglas.Dia.desdeTexto(texto))
    }

    private func prestamo(_ status: String, _ vuelve: String, desde: String = "2026-12-20") throws -> PrestamoHerramienta {
        try leer("""
        {"id":1,"usuarioId":9,"toolName":"Taladro","status":"\(status)","startDate":"\(desde)T18:00:00.000Z",
         "expectedReturnDate":"\(vuelve)T18:00:00.000Z","usuario":{"id":9,"nombre":"Ana López"}}
        """)
    }

    private func trae(_ tipo: String, _ vuelve: String? = nil, tarde: Int = 0) throws -> PoseedorDeHerramienta {
        let regreso = vuelve.map { "\"\($0)\"" } ?? "null"
        return try leer("""
        {"persona":{"id":9,"nombre":"Ana López","avatarUrl":null},"tipo":"\(tipo)","prestamoId":null,"vuelve":\(regreso),"tarde":\(tarde),"para":null}
        """)
    }

    func testLosDiasSeDicenComoEnLaWeb() {
        XCTAssertEqual(S.elDia(hoy, hoy: hoy), "hoy")
        XCTAssertEqual(S.elDia(hoy.sumando(dias: 1), hoy: hoy), "mañana")
        XCTAssertEqual(S.elDia(hoy.sumando(dias: -1), hoy: hoy), "ayer")
        XCTAssertEqual(S.elDia(hoy.sumando(dias: 2), hoy: hoy), "el sáb 26")
        XCTAssertEqual(S.elDia(hoy.sumando(dias: 7), hoy: hoy), "el 31 dic")
    }

    func testQuienLaTraeYHastaCuando() throws {
        XCTAssertEqual(S.quienLaTrae(try trae("PRESTAMO", "2026-12-26"), hoy: hoy), "La trae Ana López · vuelve el sáb 26")
        XCTAssertEqual(S.quienLaTrae(try trae("PRESTAMO", "2026-12-21", tarde: 3), hoy: hoy), "La trae Ana López · 3 días tarde")
        XCTAssertEqual(S.quienLaTrae(try trae("KIT"), hoy: hoy), "En el kit de Ana López")
        XCTAssertEqual(S.quienLaTrae(try trae("APARTADA", "2026-12-26"), hoy: hoy), "Reservada para Ana López")
        XCTAssertNil(S.quienLaTrae(nil, hoy: hoy))
    }

    func testLoQueNoHaVueltoSeMarcaEnElInventario() throws {
        var pieza: PiezaDeInventario = try leer(#"{"id":1,"toolName":"Taladro","status":"ASSIGNED"}"#)
        XCTAssertFalse(pieza.yaPedida)
        pieza.poseedor = try trae("PRESTAMO", "2026-12-21", tarde: 3)
        XCTAssertEqual(HerramientasReglas.chipDePieza(pieza, quien: nil).texto, "No ha vuelto")
    }

    func testParaQueSePidio() {
        XCTAssertEqual(S.paraQue(ParaQueHerramienta(tipo: "PROYECTO", nombre: "CCTV")), "Proyecto: CCTV")
        XCTAssertEqual(S.paraQue(ParaQueHerramienta(tipo: "OPERATIVO", nombre: nil)), "Operativo")
        XCTAssertNil(S.paraQue(nil))
    }

    func testNadieDecideLoSuyo() throws {
        let tarde = try prestamo("IN_USE", "2026-12-21")
        XCTAssertTrue(S.puedeAvisar(tarde, miId: 5, hoy: hoy))
        XCTAssertTrue(S.puedeMoverFecha(tarde, miId: 5))
        XCTAssertFalse(S.puedeAvisar(tarde, miId: 9, hoy: hoy))
        XCTAssertFalse(S.puedeMoverFecha(tarde, miId: 9))
        XCTAssertFalse(S.puedeAvisar(try prestamo("IN_USE", "2026-12-24"), miId: 5, hoy: hoy))
        XCTAssertFalse(S.puedeAvisar(try prestamo("APPROVED", "2026-12-21"), miId: 5, hoy: hoy))
        XCTAssertFalse(S.puedeMoverFecha(try prestamo("RETURNED", "2026-12-26"), miId: 5))
    }

    func testUnAvisoPorHora() throws {
        let ahora = try XCTUnwrap(HerramientasReglas.instante("2026-12-24T18:00:00Z"))
        XCTAssertFalse(S.yaSeLeAviso(nil, ahora: ahora))
        XCTAssertTrue(S.yaSeLeAviso("2026-12-24T17:30:00.000Z", ahora: ahora))
        XCTAssertFalse(S.yaSeLeAviso("2026-12-24T17:00:00.000Z", ahora: ahora))
    }

    func testLosAtajosCuentanDesdeLaFechaVigenteODesdeHoy() throws {
        XCTAssertEqual(S.atajos(try prestamo("IN_USE", "2026-12-21"), hoy: hoy).first?.fecha.iso, "2026-12-26")
        XCTAssertEqual(S.atajos(try prestamo("IN_USE", "2026-12-28"), hoy: hoy).first?.fecha.iso, "2026-12-30")
    }

    func testQueFechaNoSePuedeGuardar() throws {
        let p = try prestamo("PENDING", "2026-12-30", desde: "2026-12-28")
        XCTAssertEqual(S.fallaDeFecha(nil, prestamo: p, hoy: hoy), "Elige qué día la devuelve.")
        XCTAssertEqual(S.fallaDeFecha(hoy.sumando(dias: -1), prestamo: p, hoy: hoy), "Elige hoy o un día que venga.")
        XCTAssertEqual(S.fallaDeFecha(hoy.sumando(dias: 1), prestamo: p, hoy: hoy), "No puede ser antes del día en que empieza el préstamo.")
        XCTAssertEqual(S.fallaDeFecha(try dia("2026-12-30"), prestamo: p, hoy: hoy), "Es la fecha que ya tiene.")
        XCTAssertNil(S.fallaDeFecha(try dia("2026-12-29"), prestamo: p, hoy: hoy))
    }

    func testElAvisoDiceElDiaNuevoYAQuienSeLeAviso() throws {
        XCTAssertEqual(
            S.avisoDeFecha(try prestamo("IN_USE", "2026-12-21"), dia: try dia("2026-12-26"), hoy: hoy),
            "Taladro: ahora se devuelve el sáb 26. Se le avisó a Ana."
        )
    }

    func testLosMandosConsultanYTambienPidenLoSuyo() {
        XCTAssertEqual(HerramientasReglas.perfil(esDireccion: false, permisos: ["tools.inventory"]), .consulta)
        XCTAssertEqual(HerramientasReglas.perfil(esDireccion: false, permisos: ["tools.inventory", "tools.manage"]), .administra)
        XCTAssertEqual(HerramientasReglas.vistas(.consulta), [.inventario, .prestamosEmpresa, .kit, .prestamos, .material])
        XCTAssertEqual(HerramientasReglas.botonPrincipal(.consulta, vista: .inventario), .pedirPrestamo)
        XCTAssertFalse(HerramientasReglas.muestraEscaner(.consulta))
    }

    func testMoverLaFechaYAvisarNecesitanSenal() {
        XCTAssertTrue(ApiClient.isNeverQueued(path: "tool-requests/7/mover-devolucion"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "tool-requests/7/recordar"))
    }
}
