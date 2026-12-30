import XCTest
@testable import NexaraApp

/// Actividades en lenguaje de lista (maqueta v4, 24-12-2026). El mismo contrato que `ActividadesListaRulesTest.kt`.
final class ActividadesListaReglasTests: XCTestCase {
    private typealias Reglas = ActividadesListaReglas

    /// Viernes 18-dic-2026, 15:00 en México.
    private var ahora: Date { ActivityDetailFormat.parse("2026-12-18T21:00:00.000Z") ?? Date(timeIntervalSince1970: 0) }

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ campos: [String: Any]) throws -> T {
        try JSONDecoder().decode(tipo, from: JSONSerialization.data(withJSONObject: campos))
    }

    private func actividad(_ campos: [String: Any]) throws -> MyActivityItem {
        try decodificar(MyActivityItem.self, ["id": 1, "titulo": "Cableado"].merging(campos) { $1 })
    }

    private func persona(_ id: Int, _ status: String, _ campos: [String: Any] = [:]) throws -> TeamBoardUser {
        let base: [String: Any] = ["id": id, "nombre": "Persona \(id)", "status": status, "entradaHoyAt": NSNull(), "salidaHoyAt": NSNull()]
        return try decodificar(TeamBoardUser.self, base.merging(campos) { $1 })
    }

    func testLosChipsSoloEnsenanLoQueHay() {
        XCTAssertEqual(Reglas.chips(hoy: 4, proximas: 0, hechas: 0, seguimiento: 0).map(\.etiqueta), ["Hoy"])
        XCTAssertEqual(
            Reglas.chips(hoy: 4, proximas: 2, hechas: 1, seguimiento: 1).map(\.etiqueta),
            ["Hoy", "Próximas", "Hechas", "En seguimiento"]
        )
        XCTAssertNil(Reglas.chips(hoy: 0, proximas: 2, hechas: 0, seguimiento: 0)[0].conteo)
    }

    func testProximaEsLaQueEmpiezaOtroDiaYNadieHaTocado() throws {
        let manana = "2026-12-19T16:30:00.000Z"
        XCTAssertTrue(Reglas.esProxima(try actividad(["fechaInicio": manana]), ahora: ahora))
        XCTAssertFalse(Reglas.esProxima(try actividad(["fechaInicio": manana, "enCurso": true]), ahora: ahora))
        XCTAssertFalse(Reglas.esProxima(try actividad(["fechaInicio": "2026-12-18T23:30:00.000Z"]), ahora: ahora))
        // Atrasada de ayer o sin fecha: es de hoy, hay que atenderla.
        XCTAssertFalse(Reglas.esProxima(try actividad(["fechaInicio": "2026-12-17T16:30:00.000Z"]), ahora: ahora))
        XCTAssertFalse(Reglas.esProxima(try actividad([:]), ahora: ahora))
    }

    func testElRenglonDiceCuandoYDonde() throws {
        XCTAssertEqual(
            Reglas.detalle(try actividad(["fechaInicio": "2026-12-18T16:30:00.000Z", "cliente": "IPADE Santa Fe"]), ahora: ahora),
            "10:30 · IPADE Santa Fe"
        )
        XCTAssertEqual(Reglas.detalle(try actividad(["fechaInicio": "2026-12-19T16:30:00.000Z"]), ahora: ahora), "Mañana 10:30")
    }

    func testLaLineaDeCadaPersona() throws {
        let tarde = try persona(1, "atrasado", ["currentLateMinutes": 25, "openActivities": [["id": 9, "titulo": "Cableado IPADE"]]])
        XCTAssertEqual(Reglas.persona(tarde, ahora: ahora), Reglas.Linea(texto: "Atrasada 25 min · Cableado IPADE", tono: .danger))
        let trabaja = try persona(2, "activo", ["openActivities": [["id": 9, "titulo": "Instalación de cámaras", "cliente": "IPADE", "progressPct": 50]]])
        XCTAssertEqual(Reglas.persona(trabaja, ahora: ahora), Reglas.Linea(texto: "IPADE · Instalación de cámaras"))
        XCTAssertEqual(Reglas.avance(trabaja), "50 %")
        XCTAssertEqual(Reglas.persona(try persona(3, "sin_actividad"), ahora: ahora).texto, "Sin entrada hoy")
        let parado = try persona(4, "sin_actividad", ["entradaHoyAt": "2026-12-18T16:00:00.000Z", "idleSinceAt": "2026-12-18T19:50:00.000Z"])
        XCTAssertEqual(Reglas.persona(parado, ahora: ahora), Reglas.Linea(texto: "Sin actividad hace 1 h 10 min", tono: .warning))
    }

    func testEnLosGruposNoFaltaNiSeRepiteNadie() throws {
        let entrada = "2026-12-18T16:00:00.000Z"
        let equipo = [
            try persona(1, "activo", ["entradaHoyAt": entrada]),
            try persona(2, "atrasado", ["entradaHoyAt": entrada]),
            try persona(3, "sin_actividad"),
            try persona(4, "sin_actividad", ["entradaHoyAt": entrada, "salidaHoyAt": "2026-12-18T20:00:00.000Z"]),
            try persona(5, "libre", ["entradaHoyAt": entrada]),
            try persona(6, "activo", ["entradaHoyAt": entrada, "openActivities": [["id": 9, "titulo": "Plan de mañana"]]]),
            try persona(7, "activo", ["entradaHoyAt": entrada, "openActivities": [["id": 8, "titulo": "Rack", "estatus": "Por Validar", "progressPct": 100]]]),
        ]
        let g = Reglas.grupos(equipo, ahora: ahora)
        XCTAssertEqual(g.porEmpezar.map(\.id), [6])
        XCTAssertEqual(g.necesitan.map(\.id), [2, 3])
        XCTAssertEqual(g.trabajando.map(\.id), [1])
        XCTAssertEqual(g.demas.map(\.id), [4, 5, 7])
        XCTAssertEqual(g.demas.last.map { Reglas.persona($0, ahora: ahora).texto }, "En revisión · Rack")
        // Su ficha dice lo mismo que su renglón.
        XCTAssertEqual(g.demas.last.map { ActividadesTexto.estadoTexto($0, now: ahora) }, "En revisión")
        XCTAssertEqual(g.porEmpezar.first.map { ActividadesTexto.estadoTexto($0, now: ahora) }, "Por empezar")
        XCTAssertEqual(g.trabajando.first.map { ActividadesTexto.estadoTexto($0, now: ahora) }, "Activo")
        // Entregó una y le falta empezar la otra: no está trabajando en la entregada.
        let mixta = try persona(8, "activo", ["entradaHoyAt": entrada, "openActivities": [
            ["id": 8, "titulo": "Rack", "estatus": "Por Validar", "progressPct": 100], ["id": 9, "titulo": "Grabador", "estatus": "Pendiente"],
        ]])
        XCTAssertTrue(Reglas.porEmpezar(mixta))
        XCTAssertEqual(Reglas.persona(mixta, ahora: ahora).texto, "Por empezar · Grabador")
    }
}
