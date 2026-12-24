import XCTest
@testable import NexaraApp

/// Gemelo de `KitsDeEmpresaTest.kt`: mismos casos.
final class KitsDeEmpresaTests: XCTestCase {
    private typealias K = KitsDeEmpresa
    private let hoy = HerramientasReglas.Dia(anio: 2026, mes: 12, dia: 24)

    private func leer<T: Decodable>(_ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    private func kit(
        _ id: Int, persona: (Int, String) = (1, "Ana López"), revision: String? = nil, activo: Bool = true,
        estatus: String = "ASSIGNED", evento: String? = nil, nombre: String = "Taladro"
    ) throws -> KitAsignacion {
        let proxima = revision.map { "\"\($0)T00:00:00.000Z\"" } ?? "null"
        let eventos = evento.map { "{\"id\":7,\"description\":\"No prende\",\"resolution\":\"\($0)\"}" } ?? ""
        return try leer("""
        {"id":\(id),"isActive":\(activo),"proximaInspeccion":\(proxima),"events":[\(eventos)],
         "inventoryItem":{"id":\(id),"toolName":"\(nombre)","status":"\(estatus)"},
         "user":{"id":\(persona.0),"nombre":"\(persona.1)"}}
        """)
    }

    private func pieza(_ estatus: String, _ tipo: String?) throws -> PiezaDeInventario {
        let poseedor = tipo.map { "{\"tipo\":\"\($0)\"}" } ?? "null"
        return try leer("{\"id\":1,\"status\":\"\(estatus)\",\"poseedor\":\(poseedor)}")
    }

    func testAgrupaPorPersonaSinLoQueYaDevolvio() throws {
        let kits = [try kit(1, persona: (2, "Óscar")), try kit(2), try kit(3), try kit(4, activo: false)]
        let grupos = K.porPersona(kits, consulta: "", hoy: hoy)
        XCTAssertEqual(grupos.map(\.nombre), ["Ana López", "Óscar"])
        XCTAssertEqual(grupos.first?.piezas.count, 2)
    }

    func testBuscaPorPersonaSinAcentosOPorHerramienta() throws {
        let kits = [try kit(1, persona: (2, "Óscar")), try kit(2), try kit(3, nombre: "Multímetro")]
        XCTAssertEqual(K.porPersona(kits, consulta: "oscar", hoy: hoy).map(\.nombre), ["Óscar"])
        XCTAssertEqual(K.porPersona(kits, consulta: "multimetro", hoy: hoy).flatMap(\.piezas).map(\.id), [3])
        XCTAssertTrue(K.porPersona(kits, consulta: "escalera", hoy: hoy).isEmpty)
    }

    func testPorRevisarSonLosAtrasadosYLosDeLaProximaSemana() throws {
        let kits = [
            try kit(1, revision: "2026-12-31"), try kit(2, revision: "2026-12-20"),
            try kit(3, revision: "2027-01-01"), try kit(4),
        ]
        XCTAssertEqual(K.porRevisar(kits, hoy: hoy).map(\.id), [2, 1])
        XCTAssertEqual(K.cuandoToca(kits[1], hoy: hoy)?.texto, "4 días de atraso")
        XCTAssertEqual(K.cuandoToca(kits[0], hoy: hoy)?.texto, "En 7 días")
        XCTAssertEqual(K.cuandoToca(try kit(5, revision: "2026-12-24"), hoy: hoy)?.texto, "Toca hoy")
        XCTAssertNil(K.cuandoToca(kits[3], hoy: hoy))
    }

    func testElChipDiceLoMasUrgente() throws {
        XCTAssertEqual(K.chip(try kit(1, revision: "2026-12-01", evento: "PENDING"), hoy: hoy).texto, "Daño reportado")
        XCTAssertEqual(K.chip(try kit(1, estatus: "IN_REPAIR"), hoy: hoy).texto, "En reparación")
        XCTAssertEqual(K.chip(try kit(1, revision: "2026-12-24"), hoy: hoy).texto, "Por revisar")
        XCTAssertEqual(K.chip(try kit(1), hoy: hoy).texto, "Sin pendientes")
    }

    func testConUnDanioSinResolverNoSeRegresa() throws {
        XCTAssertFalse(K.puedeRegresar(try kit(1, evento: "PENDING")))
        XCTAssertTrue(K.puedeRegresar(try kit(1, evento: "EQUIPMENT_FAILURE")))
        XCTAssertFalse(K.puedeRegresar(try kit(1, activo: false)))
    }

    func testLoQueFaltaEnCadaHoja() throws {
        XCTAssertEqual(K.faltaParaAsignar(piezaId: nil, personaId: 1), "Elige la herramienta.")
        XCTAssertEqual(K.faltaParaAsignar(piezaId: 1, personaId: nil), "Elige a la persona.")
        XCTAssertNil(K.faltaParaAsignar(piezaId: 1, personaId: 1))
        XCTAssertNil(K.faltaParaRevision(.ok, notas: ""))
        XCTAssertEqual(K.faltaParaRevision(.danado, notas: " "), "Escribe qué observaste.")
        XCTAssertEqual(K.faltaParaResolver(nil, monto: ""), "Elige qué pasó.")
        XCTAssertNil(K.faltaParaResolver(.falla, monto: ""))
        XCTAssertEqual(K.faltaParaResolver(.malUso, monto: "0"), "Escribe el monto de la multa.")
        XCTAssertNil(K.faltaParaResolver(.malUso, monto: "$1,250.50"))
        XCTAssertEqual(try XCTUnwrap(K.monto("$1,250.50")), 1250.5, accuracy: 0.001)
    }

    func testAManoSoloSeCambiaLoQueNadieTraePrestado() throws {
        XCTAssertTrue(K.estadosEditables(try pieza("ASSIGNED", "PRESTAMO")).isEmpty)
        XCTAssertEqual(K.estadosEditables(try pieza("IN_REPAIR", "KIT")).map(\.valor), ["IN_REPAIR", "AVAILABLE"])
        XCTAssertEqual(K.estadosEditables(try pieza("ASSIGNED", "KIT")).map(\.valor), ["ASSIGNED", "IN_REPAIR"])
        XCTAssertEqual(K.estadosEditables(try pieza("AVAILABLE", nil)).map(\.valor), ["AVAILABLE", "IN_REPAIR", "RETIRED"])
    }

    func testLosKitsNoEsperanEnLaColaPeroReportarSi() {
        for ruta in ["kits/assign", "kits/3/regresar", "kits/events/7/resolve", "kits/3/inspeccion", "kits/3/inspeccion-programada", "inventory/5/replace"] {
            XCTAssertTrue(ApiClient.isNeverQueued(path: "tool-requests/\(ruta)"), ruta)
        }
        XCTAssertFalse(ApiClient.isNeverQueued(path: "tool-requests/kits/3/report"))
    }
}
