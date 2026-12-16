import XCTest
@testable import NexaraApp

// MARK: - La conversación privada con el Asistente NEXARA (16-12-2026)
//
// Mismo contrato que la web (`AsistenteChat.tsx`) y Android (`AsistenteConversacionTest`).

final class AsistenteConversacionTests: XCTestCase {

    private func guardado(_ id: Int64, _ rol: String, _ texto: String, canalId: Int64? = nil) -> ChatMensajeAsistente {
        ChatMensajeAsistente(
            id: id, rol: rol, texto: texto, fuente: rol == "asistente" ? "codigo" : nil, canalId: canalId,
            createdAt: "2026-12-16T10:00:0\(id % 10).000Z"
        )
    }

    private var guardados: [ChatMensajeAsistente] {
        [guardado(11, "persona", "¿Qué tengo pendiente hoy?"), guardado(12, "asistente", "Tienes 2 actividades.")]
    }

    private func respuesta(_ texto: String, sugerencias: [String] = [], id: Int64? = nil, fuente: String = "codigo") -> ChatRespuestaAsistente {
        var raw: [String: Any] = ["texto": texto, "fuente": fuente, "sugerencias": sugerencias]
        if let id { raw["id"] = id }
        return ChatRespuestaAsistente(raw: raw)
    }

    func testLoGuardadoLlegaEnOrdenConQuienLoDijoYUnaClaveEstable() {
        let turnos = AsistenteConversacion.deGuardados(guardados + [guardado(13, "persona", "@asistente hola", canalId: 4)])
        XCTAssertEqual(turnos.map(\.clave), ["g-11", "g-12", "g-13"])
        XCTAssertEqual(turnos.map(\.mio), [true, false, true])
        XCTAssertEqual(turnos[1].fuente, "codigo")
        XCTAssertEqual(turnos[2].canalId, 4)
        XCTAssertNil(turnos[1].vivo)
    }

    func testLoGuardadoSeLeeDelJsonDeLaApi() {
        let m = ChatMensajeAsistente(raw: [
            "id": 12, "rol": "asistente", "texto": "Tienes 2 actividades.", "fuente": "codigo", "canalId": 4,
            "createdAt": "2026-12-16T10:00:02.000Z",
        ])
        XCTAssertEqual(m, ChatMensajeAsistente(
            id: 12, rol: "asistente", texto: "Tienes 2 actividades.", fuente: "codigo", canalId: 4,
            createdAt: "2026-12-16T10:00:02.000Z"
        ))
    }

    func testLosAnterioresSeAgreganArribaYNoSeRepiten() {
        let actuales = AsistenteConversacion.deGuardados(guardados)
        let viejos = [guardado(9, "persona", "hola"), guardado(10, "asistente", "Hola."), guardado(11, "persona", "¿Qué tengo pendiente hoy?")]
        let todo = AsistenteConversacion.conAnteriores(actuales, viejos: viejos)
        XCTAssertEqual(todo.map(\.clave), ["g-9", "g-10", "g-11", "g-12"])
    }

    func testElMasViejoGuardadoEsDesdeDondeSePidenLosAnteriores() {
        XCTAssertNil(AsistenteConversacion.masViejoGuardado([]))
        let turnos = AsistenteConversacion.conPregunta(
            AsistenteConversacion.deGuardados(guardados), clave: "l-1", texto: "otra", ahora: "2026-12-16T10:05:00.000Z"
        )
        XCTAssertEqual(AsistenteConversacion.masViejoGuardado(turnos), 11)
        // Solo con lo de esta sesión (sin id) no hay desde dónde pedir.
        XCTAssertNil(AsistenteConversacion.masViejoGuardado(
            AsistenteConversacion.conPregunta([], clave: "l-1", texto: "hola", ahora: "2026-12-16T10:05:00.000Z")
        ))
    }

    func testLaPreguntaSeVeEnCuantoSeMandaYLaRespuestaLlegaConLoSuyo() {
        let conPregunta = AsistenteConversacion.conPregunta(
            [], clave: "l-1", texto: "  Asígnale a Luis revisar cámaras  ", ahora: "2026-12-16T10:05:00.000Z"
        )
        XCTAssertEqual(conPregunta.count, 1)
        XCTAssertEqual(conPregunta.first?.texto, "Asígnale a Luis revisar cámaras")
        XCTAssertEqual(conPregunta.first?.mio, true)

        let r = respuesta("Listo, revisa la propuesta.", sugerencias: ["Mis pendientes de hoy"], id: 40, fuente: "ia")
        let conRespuesta = AsistenteConversacion.conRespuesta(conPregunta, clave: "l-2", respuesta: r, ahora: "2026-12-16T10:05:03.000Z")
        XCTAssertEqual(conRespuesta.count, 2)
        let ultima = conRespuesta.last
        XCTAssertEqual(ultima?.mio, false)
        XCTAssertEqual(ultima?.guardadoId, 40)
        XCTAssertEqual(ultima?.texto, "Listo, revisa la propuesta.")
        XCTAssertEqual(ultima?.fuente, "ia")
        XCTAssertEqual(ultima?.vivo, r)
    }

    func testSoloLaRespuestaMasRecienteConservaSusSugerencias() {
        var turnos = AsistenteConversacion.conPregunta([], clave: "l-1", texto: "p1", ahora: "t")
        turnos = AsistenteConversacion.conRespuesta(turnos, clave: "l-2", respuesta: respuesta("Uno", sugerencias: ["a", "b"]), ahora: "t")
        turnos = AsistenteConversacion.conPregunta(turnos, clave: "l-3", texto: "p2", ahora: "t")
        turnos = AsistenteConversacion.conRespuesta(turnos, clave: "l-4", respuesta: respuesta("Dos", sugerencias: ["c"]), ahora: "t")
        XCTAssertEqual(turnos[1].vivo?.sugerencias, [])
        XCTAssertEqual(turnos[3].vivo?.sugerencias, ["c"])
    }

    func testUnaPreguntaQueFalloSeQuedaALaVistaConSuErrorYAlReintentarSeLeQuita() {
        var turnos = AsistenteConversacion.conPregunta([], clave: "l-1", texto: "¿Quién está en jornada?", ahora: "t")
        turnos = AsistenteConversacion.conError(turnos, clave: "l-1", error: "Sin conexión.")
        XCTAssertEqual(turnos.first?.error, "Sin conexión.")
        XCTAssertEqual(turnos.first?.texto, "¿Quién está en jornada?")
        turnos = AsistenteConversacion.sinError(turnos, clave: "l-1")
        XCTAssertNil(turnos.first?.error)
        XCTAssertEqual(turnos.count, 1)
    }

    func testLaPresenciaDiceComoEstaElAsistente() {
        XCTAssertEqual(AsistenteConversacion.presencia(esperando: false, hablo: false, escribiendo: false), .reposo)
        XCTAssertEqual(AsistenteConversacion.presencia(esperando: false, hablo: false, escribiendo: true), .atento)
        XCTAssertEqual(AsistenteConversacion.presencia(esperando: false, hablo: true, escribiendo: true), .hablando)
        XCTAssertEqual(AsistenteConversacion.presencia(esperando: true, hablo: true, escribiendo: true), .pensando)
    }

    func testElUltimoRenglonDelAsistenteEsElQueLlevaSuPresencia() {
        XCTAssertNil(AsistenteConversacion.ultimoDelAsistente([]))
        let turnos = AsistenteConversacion.conPregunta(
            AsistenteConversacion.deGuardados(guardados), clave: "l-1", texto: "otra", ahora: "t"
        )
        XCTAssertEqual(AsistenteConversacion.ultimoDelAsistente(turnos), "g-12")
    }

    func testAlVolverAAbrirMandaLoGuardadoYLoRecienContestadoConservaSusPropuestas() {
        var turnos = AsistenteConversacion.conPregunta([], clave: "l-1", texto: "asígnale a Luis revisar cámaras", ahora: "t")
        turnos = AsistenteConversacion.conRespuesta(
            turnos, clave: "r-l-1", respuesta: respuesta("Te propongo esto.", sugerencias: ["a"], id: 31), ahora: "t"
        )
        let recargado = AsistenteConversacion.alRecargar(
            turnos,
            guardados: [guardado(30, "persona", "asígnale a Luis revisar cámaras"), guardado(31, "asistente", "Te propongo esto.")]
        )
        XCTAssertEqual(recargado.map(\.clave), ["g-30", "g-31"])
        XCTAssertNil(recargado[0].vivo)
        XCTAssertEqual(recargado[1].vivo?.sugerencias, ["a"])
    }

    func testLosDiasSeSeparanUnaSolaVezYEnOrden() {
        let turnos = [
            ChatTurnoPrivado(clave: "g-1", guardadoId: 1, mio: true, texto: "a", createdAt: "2026-12-15T18:00:00.000Z"),
            ChatTurnoPrivado(clave: "g-2", guardadoId: 2, mio: false, texto: "b", createdAt: "2026-12-15T18:00:05.000Z"),
            ChatTurnoPrivado(clave: "g-3", guardadoId: 3, mio: true, texto: "c", createdAt: "2026-12-16T09:00:00.000Z"),
        ]
        let filas = AsistenteConversacion.conDias(turnos) { String($0.prefix(10)) }
        XCTAssertEqual(
            filas.map { fila in fila.dia.map { "dia:\($0)" } ?? fila.turno?.clave ?? "" },
            ["dia:2026-12-15", "g-1", "g-2", "dia:2026-12-16", "g-3"]
        )
        XCTAssertEqual(filas.first?.fecha, "2026-12-15T18:00:00.000Z")
        // Cada fila tiene un id distinto: la lista de la pantalla no las confunde.
        XCTAssertEqual(Set(filas.map(\.id)).count, filas.count)
    }

    func testUnaRespuestaSinTextoNoCuentaComoRespuesta() {
        XCTAssertTrue(AsistenteConversacion.sirve(respuesta("Listo.")))
        XCTAssertFalse(AsistenteConversacion.sirve(respuesta("  ")))
        XCTAssertFalse(AsistenteConversacion.sirve(nil))
    }
}
