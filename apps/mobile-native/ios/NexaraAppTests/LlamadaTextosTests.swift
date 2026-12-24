import XCTest
@testable import NexaraApp

// MARK: - Llamadas (16-12-2026)
//
// Mismos textos y reglas que la web (`lib/llamadas-api.ts`) y Android (`LlamadaTextosTest`).

final class LlamadaTextosTests: XCTestCase {

    private func llamada(origen: String, cliente: String? = nil, participantes: [LlamadaParticipanteDto] = []) -> LlamadaDto {
        LlamadaDto(id: 1, origen: origen, carril: nil, estado: "EN_CURSO", video: false, motivo: nil, ticketFolio: nil,
                   cliente: cliente, meetingId: nil, contestadaAt: nil, yo: nil, participantes: participantes, pase: nil)
    }

    private func persona(_ userId: Int64, _ nombre: String, _ estado: String) -> LlamadaParticipanteDto {
        LlamadaParticipanteDto(id: userId, userId: userId, nombre: nombre, puesto: nil, foto: nil, rol: "PERSONAL", estado: estado)
    }

    func testTipoDeLlamada() {
        XCTAssertEqual(LlamadaTextos.tipo(origen: "CLIENTE", carril: "SOPORTE", video: false), "Cliente · Soporte")
        XCTAssertEqual(LlamadaTextos.tipo(origen: "REUNION", carril: nil, video: true), "Videollamada de reunión")
        XCTAssertEqual(LlamadaTextos.tipo(origen: "INTERNA", carril: nil, video: true), "Videollamada")
        XCTAssertEqual(LlamadaTextos.tipo(origen: nil, carril: nil, video: false), "Llamada")
    }

    func testTituloNombraALosDemas() {
        let l = llamada(origen: "INTERNA", participantes: [
            persona(1, "César Domínguez", "DENTRO"),
            persona(8, "Diego Morales", "DENTRO"),
            persona(6, "Diana Guerrero", "SONANDO"),
            persona(5, "Marisol Gil", "SALIO"),
        ])
        XCTAssertEqual(LlamadaTextos.titulo(l, yoId: 1), "Diego, Diana")
        XCTAssertEqual(LlamadaTextos.titulo(llamada(origen: "CLIENTE", cliente: "ACME"), yoId: 1), "ACME")
        XCTAssertEqual(LlamadaTextos.titulo(llamada(origen: "INTERNA"), yoId: 1), "Llamada")
    }

    func testCronometroEIniciales() {
        XCTAssertEqual(LlamadaTextos.cronometro(-5), "00:00")
        XCTAssertEqual(LlamadaTextos.cronometro(134), "02:14")
        XCTAssertEqual(LlamadaTextos.cronometro(3605), "1:00:05")
        XCTAssertEqual(LlamadaTextos.iniciales("Carla Jiménez Ortega"), "CJ")
        XCTAssertEqual(LlamadaTextos.iniciales("  "), "·")
    }

    func testFechaIso() {
        XCTAssertEqual(LlamadaTextos.fecha("2026-12-16T08:00:00.000Z")?.timeIntervalSince1970, 1_797_408_000)
        XCTAssertEqual(LlamadaTextos.fecha("2026-12-16T08:00:00Z")?.timeIntervalSince1970, 1_797_408_000)
        XCTAssertNil(LlamadaTextos.fecha("ayer"))
        XCTAssertNil(LlamadaTextos.fecha(nil))
    }

    func testAQuienLeSuena() {
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "DIRECT", peerId: 8, miembros: nil, yoId: 1, supervisada: false), [8])
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "DIRECT", peerId: 8, miembros: nil, yoId: 1, supervisada: true), [])
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "PRIVATE", peerId: nil, miembros: [1, 5, 6, 5], yoId: 1, supervisada: false), [5, 6])
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "PUBLIC", peerId: nil, miembros: Array(1...20), yoId: 1, supervisada: false), [])
    }

    /// Adam, 18-12-2026: llamada grupal solo entre trabajadores; con un cliente en la conversación no se llama.
    func testConUnClienteNoSeLlama() {
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "PRIVATE", peerId: nil, miembros: [1, 5, 6], yoId: 1, supervisada: false, conCliente: true), [])
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "DIRECT", peerId: 8, miembros: nil, yoId: 1, supervisada: false, conCliente: true), [])
        XCTAssertTrue(LlamadaTextos.conversacionConCliente(marcado: nil, slug: "servicio-12"))
        XCTAssertTrue(LlamadaTextos.conversacionConCliente(marcado: nil, slug: "mesa-clientes"))
        XCTAssertFalse(LlamadaTextos.conversacionConCliente(marcado: nil, slug: "soporte"))
        XCTAssertFalse(LlamadaTextos.conversacionConCliente(marcado: false, slug: "servicio-12"), "manda lo que dice el servidor")
        XCTAssertTrue(LlamadaTextos.conversacionConCliente(marcado: true, slug: ""))
        XCTAssertTrue(ChatChannelDetail(raw: ["id": 4, "kind": "PRIVATE", "slug": "servicio-4"]).conCliente)
        XCTAssertFalse(ChatChannelDetail(raw: ["id": 5, "kind": "PRIVATE", "slug": "obra", "conCliente": false]).conCliente)
    }

    func testInvitarClienteEnPalabras() throws {
        let datosCliente: [String: Any] = ["clienteId": 31, "nombre": "Clínica Norte", "contacto": "Laura Méndez", "conPortal": true, "conCorreo": true]
        let c = try JSONDecoder().decode(ClienteInvitableDto.self, from: JSONSerialization.data(withJSONObject: datosCliente))
        XCTAssertEqual(LlamadaTextos.comoLlegaInvitacion(c), "Le llega a su portal y a su correo")
        XCTAssertEqual(LlamadaTextos.filtrarClientes([c], buscar: "clinica").count, 1)
        XCTAssertEqual(LlamadaTextos.filtrarClientes([c], buscar: "laura").count, 1)
        XCTAssertEqual(LlamadaTextos.filtrarClientes([c], buscar: "otro").count, 0)
        let datosInvitado: [String: Any] = ["cliente": "Clínica Norte", "link": "https://nexara.com.mx/sala/K7P-42Q", "codigo": "K7P-42Q", "enSala": true, "porCorreo": false]
        let r = try JSONDecoder().decode(ClienteInvitadoDto.self, from: JSONSerialization.data(withJSONObject: datosInvitado))
        XCTAssertEqual(LlamadaTextos.avisoDeInvitacion(r), "Listo. Clínica Norte ya tiene el enlace en su portal.")
    }

    func testErroresEnPalabras() {
        XCTAssertEqual(LlamadaTextos.error(ApiError.http(503, nil)), "El servidor de video aún no está listo.")
        XCTAssertEqual(LlamadaTextos.error(URLError(.notConnectedToInternet)), "Sin señal. Intenta de nuevo.")
    }

    // MARK: Mosaico y equipo (pulido visual del 16-12-2026, igual que la web)

    func testFilasDelMosaicoDePie() {
        XCTAssertEqual(LlamadaTextos.filasMosaico(0, acostado: false), [])
        XCTAssertEqual(LlamadaTextos.filasMosaico(1, acostado: false), [1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(2, acostado: false), [1, 1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(3, acostado: false), [2, 1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(4, acostado: false), [2, 2])
        XCTAssertEqual(LlamadaTextos.filasMosaico(6, acostado: false), [2, 2, 2])
        XCTAssertEqual(LlamadaTextos.filasMosaico(7, acostado: false), [3, 3, 1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(12, acostado: false), [3, 3, 3])
    }

    func testFilasDelMosaicoAcostado() {
        XCTAssertEqual(LlamadaTextos.filasMosaico(2, acostado: true), [2])
        XCTAssertEqual(LlamadaTextos.filasMosaico(3, acostado: true), [3])
        XCTAssertEqual(LlamadaTextos.filasMosaico(4, acostado: true), [4])
        XCTAssertEqual(LlamadaTextos.filasMosaico(5, acostado: true), [3, 2])
    }

    private func colega(_ id: Int64, _ nombre: String, puesto: String? = nil, area: String? = nil, areaNombre: String? = nil, ocupado: Bool? = false) -> LlamadaColegaDto {
        LlamadaColegaDto(id: id, nombre: nombre, avatarUrl: nil, puesto: puesto, area: area, areaNombre: areaNombre, enLlamada: ocupado)
    }

    func testGruposDelEquipoPorArea() {
        let equipo = [
            colega(26, "Lorenzo Acosta", puesto: "Supervisor General"),
            colega(25, "César Domínguez", area: "DIRECCION", areaNombre: "Dirección"),
            colega(23, "Diana Guerrero", area: "COMERCIAL", areaNombre: "Clientes y cotizaciones"),
            colega(21, "Alberto Gómez", area: "SOPORTE", areaNombre: "Soporte"),
            colega(12, "Carla Jiménez", area: "SOPORTE", areaNombre: "Soporte"),
        ]
        let grupos = LlamadaTextos.gruposColegas(equipo, buscar: "", excluir: [12])
        XCTAssertEqual(grupos.map { $0.titulo }, ["Soporte", "Clientes y cotizaciones", "Dirección", "Todo el equipo"])
        XCTAssertEqual(grupos[0].gente.compactMap { $0.id }, [21], "quien ya está en la llamada no sale")
        // La búsqueda ignora acentos y también mira el área.
        XCTAssertEqual(LlamadaTextos.gruposColegas(equipo, buscar: "gomez", excluir: []).first?.gente.first?.id, 21)
        XCTAssertEqual(LlamadaTextos.gruposColegas(equipo, buscar: "direccion", excluir: []).map { $0.titulo }, ["Dirección"])
        XCTAssertTrue(LlamadaTextos.gruposColegas(equipo, buscar: "nadie así", excluir: []).isEmpty)
    }

    func testDetalleDelColegaYCuantos() {
        XCTAssertEqual(LlamadaTextos.detalleColega(colega(1, "A", puesto: "Ingeniero de Campo")), "Ingeniero de Campo · libre")
        XCTAssertEqual(LlamadaTextos.detalleColega(colega(1, "A", ocupado: true)), "en otra llamada")
        XCTAssertEqual(LlamadaTextos.detalleColega(colega(1, "A", puesto: "Técnico", ocupado: nil)), "Técnico", "API anterior: no se sabe si está libre")
        XCTAssertEqual(LlamadaTextos.cuantosEnLlamada(1), "Solo tú por ahora")
        XCTAssertEqual(LlamadaTextos.cuantosEnLlamada(3), "3 en la llamada")
    }

    /// Una llamada vale en el momento: encolada sin señal, le sonaría a la gente horas después.
    func testNadaDeLlamadasEsperaEnLaColaSinConexion() {
        for ruta in [
            "llamadas", "llamadas/9/contestar", "llamadas/9/colgar", "/llamadas/9/clientes/", "llamadas/9/grabacion/partes",
            "llamadas/reuniones/9/clientes", "sala/ABC-123/salir", "servicios/portal/llamadas", "servicios/portal/llamadas/9/turno",
        ] {
            XCTAssertFalse(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: false, path: ruta), ruta)
        }
    }
}
