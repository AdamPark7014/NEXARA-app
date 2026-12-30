import XCTest
@testable import NexaraApp

/// Pedir o asignar una herramienta y comprobar su uso. Mismos casos que `HerramientasPorRolTest.kt`.
final class AsignarHerramientaReglasTests: XCTestCase {
    private typealias R = HerramientasReglas
    private let hoy = HerramientasReglas.Dia(anio: 2026, mes: 11, dia: 4)

    private func leer<T: Decodable>(_ json: String) throws -> T { try JSONDecoder().decode(T.self, from: Data(json.utf8)) }

    func testAsignarSaleAQuienLaApiSeLoPermite() {
        for vista in R.Vista.allCases { XCTAssertNil(R.botonPrincipal(.direccion, vista: vista)) }
        XCTAssertEqual(R.botonPrincipal(.direccion, vista: .prestamosEmpresa, asigna: true), .asignar)
        XCTAssertEqual(R.botonPrincipal(.administra, vista: .prestamosEmpresa, asigna: true), .asignar)
        XCTAssertEqual(R.botonPrincipal(.administra, vista: .inventario), .nuevaHerramienta)
        XCTAssertEqual(R.botonPrincipal(.administra, vista: .prestamos), .pedirPrestamo)
        XCTAssertEqual(R.botonPrincipal(.personal, vista: .material, asignaMaterial: true, loMio: false), .asignarMaterial)
        XCTAssertEqual(R.botonPrincipal(.personal, vista: .material, asignaMaterial: true, loMio: true), .pedirMaterial)
        XCTAssertEqual(R.botonPrincipal(.personal, vista: .material), .pedirMaterial)
    }

    func testLosEnlacesDeLaWebAbrenSuPestana() {
        XCTAssertEqual(R.vistaDeEnlace("material"), .material)
        XCTAssertEqual(R.vistaDeEnlace("approvals"), .prestamosEmpresa)
        XCTAssertEqual(R.vistaDeEnlace(" MyLoans "), .prestamos)
        XCTAssertNil(R.vistaDeEnlace(nil))
        XCTAssertNil(R.vistaDeEnlace("otra"))
    }

    func testQuienPideSinActividadCuentaParaQue() {
        let ayer = hoy.sumando(dias: -1)
        XCTAssertTrue(R.pideMotivo(asigna: false, conActividad: false))
        XCTAssertFalse(R.pideMotivo(asigna: false, conActividad: true))
        XCTAssertFalse(R.pideMotivo(asigna: true, conActividad: false))
        XCTAssertEqual(R.faltaDeUso(sale: hoy, regreso: nil, pideMotivo: false, motivo: ""), "Elige las fechas.")
        XCTAssertEqual(R.faltaDeUso(sale: hoy, regreso: ayer, pideMotivo: false, motivo: ""), "Se devuelve después de recogerla.")
        XCTAssertEqual(R.faltaDeUso(sale: hoy, regreso: hoy, pideMotivo: true, motivo: " obra "), "Cuenta qué vas a hacer con ella.")
        XCTAssertNil(R.faltaDeUso(sale: hoy, regreso: hoy, pideMotivo: true, motivo: "Fijar las cámaras"))
        XCTAssertNil(R.faltaDeUso(sale: hoy, regreso: hoy, pideMotivo: false, motivo: ""))
    }

    func testLaActividadProponeSuDiaSiTodaviaNoPasa() {
        XCTAssertEqual(R.diaUtil(hoy.sumando(dias: 4).iso, hoy: hoy).iso, "2026-11-08")
        XCTAssertEqual(R.diaUtil(hoy.sumando(dias: -2).iso, hoy: hoy).iso, "2026-11-04")
        XCTAssertEqual(R.diaUtil(nil, hoy: hoy).iso, "2026-11-04")
        // 21:43 en México ya es el día siguiente en UTC: se propone el de México.
        XCTAssertEqual(R.diaUtil("2026-11-05T03:43:00.000Z", hoy: hoy).iso, "2026-11-04")
        XCTAssertEqual(R.diaUtil("2026-11-05T00:00:00.000Z", hoy: hoy).iso, "2026-11-05")
    }

    func testProponeLaQueSugiereElServidorYSinEllaLaUnicaQueCorre() throws {
        func a(_ id: Int, _ extra: String) throws -> ActividadDeSolicitud { try leer("{\"id\":\(id)\(extra)}") }
        XCTAssertEqual(HerramientasRepository.sugerida([try a(1, ""), try a(2, ",\"sugerida\":true")])?.id, 2)
        XCTAssertEqual(HerramientasRepository.sugerida([try a(1, ",\"enCurso\":true"), try a(2, "")])?.id, 1)
        XCTAssertNil(HerramientasRepository.sugerida([try a(1, ",\"enCurso\":true"), try a(2, ",\"enCurso\":true")]))
    }

    func testUnaPiezaSinFotosOYaPedidaNoSeElige() throws {
        func pieza(_ extra: String) throws -> PiezaDeInventario { try leer("{\"id\":1,\"toolName\":\"Taladro\",\"panoramicPhotoUrl\":\"/a.jpg\"\(extra)}") }
        XCTAssertNil(R.bloqueoDe(try pieza(",\"serialPhotoUrl\":\"/b.jpg\"")))
        XCTAssertEqual(R.bloqueoDe(try pieza(",\"serialPhotoUrl\":\"/b.jpg\",\"yaPedida\":true")), "Ya la pidieron")
        XCTAssertEqual(
            R.bloqueoDe(try pieza(",\"serialPhotoUrl\":\"/b.jpg\",\"yaPedida\":true,\"pedidaPara\":\"30 dic al 2 ene\"")),
            "Ya la pidieron: 30 dic al 2 ene"
        )
        XCTAssertEqual(R.bloqueoDe(try pieza(",\"serialPhotoUrl\":\" \"")), "Sin fotos en inventario")
    }

    func testSeCompruebaSoloLoQueSeTraeYHastaSeisFotos() throws {
        func prestamo(_ status: String, fotos: Int = 0, extra: String = "") throws -> PrestamoHerramienta {
            let lista = (0..<fotos).map { "\"/f\($0).jpg\"" }.joined(separator: ",")
            return try leer("{\"id\":1,\"status\":\"\(status)\",\"comprobacionFotos\":[\(lista)]\(extra)}")
        }
        XCTAssertTrue(R.sePuedeComprobar(try prestamo("IN_USE")))
        XCTAssertFalse(R.sePuedeComprobar(try prestamo("APPROVED")))
        XCTAssertFalse(R.sePuedeComprobar(try prestamo("IN_USE", fotos: 6)))
        XCTAssertEqual(R.quienAsigno(try prestamo("IN_USE", extra: ",\"asignadoPor\":{\"id\":2,\"nombre\":\"Iván\"}")), "Iván")
        XCTAssertNil(R.quienAsigno(try prestamo("IN_USE")))
        XCTAssertEqual(R.avisoAsignada(piezas: 1, primera: "Taladro", persona: "Ana"), "Taladro queda apartada para Ana. Ya tiene su código para recoger.")
        XCTAssertEqual(R.avisoAsignada(piezas: 3, primera: "Taladro", persona: "Ana"), "3 herramientas quedan apartadas para Ana. Ya tiene su código para recoger.")
    }
}
