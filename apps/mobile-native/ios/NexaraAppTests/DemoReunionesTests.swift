import XCTest
@testable import NexaraApp

/// Las reuniones de la demostración contestan lo que las pantallas piden: si no se entienden, la demo y las capturas salen vacías.
final class DemoReunionesTests: XCTestCase {
    private let demo = DemoStore.shared

    override func setUp() {
        super.setUp()
        demo.reset()
        DemoStore.segundosParaRepartir = 10
    }

    private func pedir(_ metodo: String, _ ruta: String, _ query: [String: String] = [:], _ cuerpo: DemoJSON? = nil) throws -> Data {
        let body = try cuerpo.map { try JSONSerialization.data(withJSONObject: $0) }
        return demo.route(method: metodo, path: ruta, query: query, body: body).data
    }

    private func leer<T: Decodable>(_ ruta: String, _ query: [String: String] = [:]) throws -> T {
        try JSONDecoder().decode(T.self, from: try pedir("GET", ruta, query))
    }

    private func grabacion(_ metodo: String, _ ruta: String, _ cuerpo: DemoJSON? = nil) throws -> GrabacionEstado {
        GrabacionEstado(mapa: ReunionLectura.mapa(try pedir(metodo, "grabaciones-reuniones/\(ruta)", [:], cuerpo)))
    }

    func testElTableroCuadraConLasListas() throws {
        let t: TableroReuniones = try leer("reuniones/tablero")
        XCTAssertEqual(t.acceso?.convocar, true)
        XCTAssertEqual(t.agenda?.compactMap(\.titulo), ["Arranque de Clínica Santa Elena", "Revisión semanal de proyectos", "Avance de cámaras perimetrales", "Compras de la semana"])
        XCTAssertEqual(t.ahora?.first?.dentro?.count, 2)
        XCTAssertEqual(t.ahora?.first?.faltan?.map(\.sonando), [true, false])
        XCTAssertEqual(t.cifras?.reunionesHoy, 3)

        let minutas: [ReunionFila] = try leer("reuniones", ["hasta": t.hoy ?? ""])
        XCTAssertEqual(minutas.map(\.minuta), ["POR_APROBAR", "APROBADA", "POR_APROBAR", "ESCRIBIENDO", "APROBADA", "APROBADA", nil])
        XCTAssertEqual(t.cifras?.minutasPorAprobar, minutas.filter { $0.minuta == "POR_APROBAR" }.count)

        let abiertos: MisAcuerdos = try leer("reuniones/acuerdos/abiertos")
        XCTAssertEqual(abiertos.acuerdos?.first?.vencido, true)
        XCTAssertEqual(abiertos.acuerdos?.first?.diasVencido, 2)
        XCTAssertEqual(t.cifras?.acuerdosAbiertos, abiertos.total)
        let mios: MisAcuerdos = try leer("reuniones/mis-acuerdos")
        XCTAssertEqual(mios.acuerdos?.map(\.id), [503])
    }

    func testCadaReunionSeAbreConSuMinuta() throws {
        let filas: [ReunionFila] = try leer("reuniones")
        XCTAssertEqual(filas.count, 11)
        for f in filas {
            let r: ReunionDetalle = try leer("reuniones/\(f.id)")
            XCTAssertEqual(r.minuta, f.minuta)
            XCTAssertEqual(r.asistentes?.count, f.asistentes)
            let g = try grabacion("GET", "\(f.id)")
            XCTAssertEqual(g.existe, f.minuta != nil)
            if g.estado == "LISTA" { XCTAssertFalse(MinutaReglas.propuestas(de: try XCTUnwrap(g.minuta)).isEmpty) }
        }
        let llamadas: [LlamadaHistorial] = try leer("llamadas/historial")
        XCTAssertTrue(llamadas.compactMap(\.meetingId).allSatisfy { id in filas.contains { $0.id == id } })
        let lecciones: [AcuerdoReunion] = try leer("reuniones/lecciones", ["q": "postes"])
        XCTAssertEqual(lecciones.count, 1)
    }

    func testAprobarSePuedeDeshacerYLuegoReparte() throws {
        let acuerdos: [DemoJSON] = [
            dj(["tipo": "ACUERDO", "descripcion": "Montar las dos cámaras", "responsableId": 104, "crearActividad": true]),
            dj(["tipo": "LECCION", "descripcion": "Revisar los postes", "crearActividad": false]),
        ]
        let cuerpo: DemoJSON = dj(["acuerdos": acuerdos, "correo": true])
        XCTAssertNotNil(try grabacion("POST", "9038/aprobar", cuerpo).repartirAt)
        XCTAssertNil(try grabacion("POST", "9038/aprobar/deshacer").repartirAt)
        XCTAssertNil(try grabacion("GET", "9038").acuerdosConfirmadosAt)

        DemoStore.segundosParaRepartir = 0
        _ = try grabacion("POST", "9038/aprobar", cuerpo)
        let g = try grabacion("GET", "9038")
        XCTAssertNotNil(g.acuerdosConfirmadosAt)
        XCTAssertEqual(g.reparto?.resultado, RepartoMinuta.Resultado(guardados: 2, actividades: 1, enviados: 4, errores: []))
        let r: ReunionDetalle = try leer("reuniones/9038")
        XCTAssertEqual(r.acuerdos?.map { $0.activity != nil }, [true, false])
        XCTAssertEqual(r.minuta, "APROBADA")
    }

    func testTimbrarYAbrirLaPuertaCambianLoDeAhora() throws {
        _ = try pedir("POST", "llamadas/reuniones/9041/timbrar", [:], dj(["userId": 103]))
        _ = try pedir("POST", "llamadas/900/invitados/71", [:], dj(["pasa": true]))
        let t: TableroReuniones = try leer("reuniones/tablero")
        XCTAssertEqual(t.ahora?.first?.faltan?.map(\.sonando), [true, true])
        XCTAssertEqual(t.ahora?.first?.esperando, [])
    }

    func testAlReiniciarSeEmpiezaDeCero() throws {
        _ = try pedir("POST", "reuniones", [:], dj(["tipo": "DIARIA", "asistentes": [1]]))
        demo.reset()
        let filas: [ReunionFila] = try leer("reuniones")
        XCTAssertEqual(filas.count, 11)
    }

    func testConvocarGrabarYConcluirDejaLaMinutaPorAprobar() throws {
        let creada = ReunionLectura.mapa(try pedir("POST", "reuniones", [:], dj(["tipo": "DIARIA", "fecha": DemoClock.day(DemoClock.now), "horaInicio": "10:00", "asistentes": [1, 101]])))
        let id = try XCTUnwrap(creada["id"] as? Int)
        XCTAssertEqual(try grabacion("POST", "\(id)/partes").estado, "GRABANDO")
        XCTAssertFalse(try grabacion("GET", "\(id)").notas.isEmpty)
        XCTAssertNotNil(try grabacion("POST", "\(id)/concluir").minuta)
        let r: ReunionDetalle = try leer("reuniones/\(id)")
        XCTAssertEqual(r.minuta, "POR_APROBAR")
        XCTAssertEqual(r.estado, "REALIZADA")
    }
}
