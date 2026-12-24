import XCTest
@testable import NexaraApp

// MARK: - Minuta de la llamada y sala de espera (24-12-2026)
//
// Quién graba, en qué parte va, cómo se mezcla el audio y qué notas se ven: lo mismo que la web
// (`LlamadasProvider.tsx`) y Android (`LlamadaMinutaTest`, `MezcladorLlamadaTest`).

final class MezcladorLlamadaTests: XCTestCase {
    private let hz = 16_000

    private func tono(_ valor: Int16, ms: Int, a: Int = 16_000) -> [Int16] { Array(repeating: valor, count: a * ms / 1000) }

    func testSumaLasVocesQueHablanAlMismoTiempo() {
        let m = MezcladorLlamada(inicioMs: 0)
        m.agregar("yo", tono(1000, ms: 10), hz: hz, ahoraMs: 10)
        m.agregar("demas", tono(500, ms: 10), hz: hz, ahoraMs: 10)
        XCTAssertEqual(m.cortar(10), tono(1500, ms: 10))
    }

    func testSiLaSumaSePasaSeQuedaEnElTope() {
        let m = MezcladorLlamada(inicioMs: 0)
        m.agregar("yo", tono(30_000, ms: 10), hz: hz, ahoraMs: 10)
        m.agregar("demas", tono(30_000, ms: 10), hz: hz, ahoraMs: 10)
        XCTAssertEqual(m.cortar(10).first, Int16.max)
    }

    func testQuienSeCallaDejaSilencioYLoSiguienteCaeEnSuMomento() {
        let m = MezcladorLlamada(inicioMs: 0)
        m.agregar("yo", tono(1000, ms: 10), hz: hz, ahoraMs: 10)
        m.agregar("yo", tono(1000, ms: 10), hz: hz, ahoraMs: 1_000)
        let audio = m.cortar(1_000)
        XCTAssertEqual(audio.count, hz)
        XCTAssertEqual(audio[0], 1000)
        XCTAssertEqual(audio[hz / 2], 0)
        XCTAssertEqual(audio[hz - 1], 1000)
    }

    func testLosTrozosConPocoRetrasoQuedanPegadosSinHuecos() {
        let m = MezcladorLlamada(inicioMs: 0)
        for ms: Int64 in [10, 25, 60, 45, 50] { m.agregar("yo", tono(700, ms: 10), hz: hz, ahoraMs: ms) }
        XCTAssertTrue(m.cortar(100).prefix(hz * 50 / 1000).allSatisfy { $0 == 700 })
    }

    func testCadaCorteEmpiezaDondeTerminoElAnterior() {
        let m = MezcladorLlamada(inicioMs: 5_000)
        m.agregar("yo", tono(100, ms: 20), hz: hz, ahoraMs: 5_020)
        XCTAssertEqual(m.cortar(5_020).count, hz * 20 / 1000)
        m.agregar("yo", tono(200, ms: 20), hz: hz, ahoraMs: 5_040)
        XCTAssertEqual(m.cortar(5_040), tono(200, ms: 20))
        XCTAssertEqual(m.cortar(5_040).count, 0)
    }

    func testPasaElAudioDelTelefonoA16kSinCambiarSuDuracion() {
        let m = MezcladorLlamada(inicioMs: 0)
        m.agregar("yo", tono(900, ms: 10, a: 48_000), hz: 48_000, ahoraMs: 10)
        m.agregar("demas", tono(100, ms: 10, a: 44_100), hz: 44_100, ahoraMs: 10)
        XCTAssertEqual(m.cortar(10), tono(1000, ms: 10))
    }
}

final class LlamadaMinutaTests: XCTestCase {
    private func persona(_ id: Int64, _ userId: Int64?, _ estado: String = "DENTRO", rol: String = "PERSONAL", nombre: String = "Ana Ríos", empresa: String? = nil) -> LlamadaParticipanteDto {
        LlamadaParticipanteDto(id: id, userId: userId, nombre: nombre, puesto: nil, foto: nil, rol: rol, estado: estado, empresa: empresa)
    }

    private func llamada(_ p: [LlamadaParticipanteDto], estado: String = "EN_CURSO", origen: String = "INTERNA", motivo: String? = nil, folio: String? = nil) -> LlamadaDto {
        LlamadaDto(id: 1, origen: origen, carril: nil, estado: estado, video: false, motivo: motivo, ticketFolio: folio,
                   cliente: nil, meetingId: nil, contestadaAt: nil, yo: nil, participantes: p, pase: nil)
    }

    func testGrabaSoloElPrimeroDelEquipoQueSigueDentro() {
        let l = llamada([persona(10, 1), persona(11, 2)])
        XCTAssertTrue(LlamadaMinuta.meTocaGrabar(l, yoId: 1, minuta: true))
        XCTAssertFalse(LlamadaMinuta.meTocaGrabar(l, yoId: 2, minuta: true))
        // Si el primero sale, sigue el siguiente; el cliente y los invitados no cuentan.
        XCTAssertTrue(LlamadaMinuta.meTocaGrabar(llamada([persona(10, 1, "SALIO"), persona(11, 2)]), yoId: 2, minuta: true))
        XCTAssertTrue(LlamadaMinuta.meTocaGrabar(llamada([persona(5, nil, rol: "CLIENTE"), persona(11, 2)]), yoId: 2, minuta: true))
    }

    func testNoSeGrabaSinMinutaNiAntesDeContestar() {
        let p = [persona(10, 1)]
        XCTAssertFalse(LlamadaMinuta.meTocaGrabar(llamada(p), yoId: 1, minuta: false))
        XCTAssertFalse(LlamadaMinuta.meTocaGrabar(llamada(p, estado: "SONANDO"), yoId: 1, minuta: true))
        XCTAssertFalse(LlamadaMinuta.meTocaGrabar(nil, yoId: 1, minuta: true))
    }

    func testElNumeroDeParteSaleDelTiempoIgualQueEnLaWeb() {
        XCTAssertEqual(LlamadaMinuta.numeroDeParte(ahoraMs: 1_000, contestadaMs: 1_000), 1)
        XCTAssertEqual(LlamadaMinuta.numeroDeParte(ahoraMs: 61_000, contestadaMs: 1_000), 11)
        XCTAssertEqual(LlamadaMinuta.numeroDeParte(ahoraMs: 0, contestadaMs: 5_000), 1)
        XCTAssertEqual(LlamadaMinuta.numeroDeParte(ahoraMs: 999_999_999, contestadaMs: 0), 9_999)
    }

    func testQuienEsperaAfueraYComoSeAnuncia() {
        let l = llamada([
            persona(1, 9),
            persona(2, nil, "ESPERANDO", rol: "INVITADO", nombre: "Rosa Méndez", empresa: "Farmacias Aurora"),
            persona(3, nil, "ESPERANDO", rol: "INVITADO", nombre: "Iván Soto"),
            persona(4, nil, "RECHAZO", rol: "INVITADO"),
        ])
        let esperan = LlamadaMinuta.esperando(l)
        XCTAssertEqual(esperan.map(\.id), [2, 3])
        XCTAssertEqual(LlamadaMinuta.pideEntrar(esperan[0]), "de Farmacias Aurora pide entrar con el enlace de invitados")
        XCTAssertEqual(LlamadaMinuta.pideEntrar(esperan[1]), "pide entrar con el enlace de invitados")
    }

    func testNotasEnVivoLoNuevoArribaYSinRepetir() throws {
        let json = """
        {"existe":true,"notas":[
          {"palabras":10,"notas":{"decisiones":["Cambiar la cámara 4"],"pendientes":["Mandar la cotización"]}},
          {"palabras":20,"notas":{"decisiones":["Cambiar la cámara 4"],
            "acuerdos":[{"que":"Visita el lunes","responsable":"Iván"},{"que":"Enviar fotos","responsable":null}],
            "temas":[{"titulo":"Accesos","puntos":["Falta un lector","Hay dos tarjetas","Uno más"]}]}}]}
        """
        let g = try JSONDecoder().decode(LlamadaGrabacionDto.self, from: Data(json.utf8))
        XCTAssertEqual(LlamadaMinuta.notasEnVivo(g.notas), [
            "Decisión: Cambiar la cámara 4",
            "Acuerdo: Visita el lunes (Iván)",
            "Acuerdo: Enviar fotos",
            "Accesos: Falta un lector",
            "Accesos: Hay dos tarjetas",
            "Pendiente: Mandar la cotización",
        ])
        XCTAssertEqual(LlamadaMinuta.notasEnVivo(g.notas, max: 2).count, 2)
        XCTAssertEqual(LlamadaMinuta.notasEnVivo(nil), [])
    }

    func testAsuntoYQuienEsCadaPersona() {
        XCTAssertEqual(LlamadaTextos.asunto(llamada([], origen: "CLIENTE", motivo: "La cámara 4 no graba", folio: "TK-0102")), "TK-0102 · La cámara 4 no graba")
        // En una reunión el motivo ya es el título: no se repite.
        XCTAssertNil(LlamadaTextos.asunto(llamada([], origen: "REUNION", motivo: "Revisión semanal")))
        XCTAssertEqual(LlamadaTextos.detalleParticipante(LlamadaParticipanteDto(id: 1, userId: 1, nombre: nil, puesto: "Soporte", foto: nil, rol: nil, estado: nil, empresa: "NEXARA")), "Soporte")
        XCTAssertEqual(LlamadaTextos.detalleParticipante(persona(1, nil, rol: "INVITADO", empresa: "Farmacias Aurora")), "Farmacias Aurora")
        XCTAssertEqual(LlamadaTextos.detalleParticipante(persona(1, nil, rol: "CLIENTE")), "Cliente")
        XCTAssertNil(LlamadaTextos.detalleParticipante(persona(1, nil, rol: "INVITADO")))
    }
}

/// El resumen corto que se le manda al cliente después de su llamada (Android `ResumenClienteRulesTest`).
final class ResumenClienteRulesTests: XCTestCase {
    private let mexico = TimeZone(identifier: "America/Mexico_City")!

    func testUnResumenDeMenosDeDiezLetrasNoSeManda() {
        XCTAssertFalse(ResumenClienteRules.sePuedeMandar("   Listo.      "))
        XCTAssertTrue(ResumenClienteRules.sePuedeMandar("Quedó lista la cámara 4."))
    }

    func testElAvisoDelGuardiaSeConfirmaElDeYaMandadoNo() {
        XCTAssertTrue(ResumenClienteRules.esGuardia(409, "El texto menciona un precio. ¿Mandarlo así?"))
        XCTAssertFalse(ResumenClienteRules.esGuardia(409, "Ese resumen ya se mandó."))
        XCTAssertFalse(ResumenClienteRules.esGuardia(403, "El texto menciona un precio."))
        XCTAssertFalse(ResumenClienteRules.esGuardia(nil, nil))
    }

    func testSinMinutaListaAvisaQueSePuedeEsperar() {
        XCTAssertTrue(ResumenClienteRules.explicacion("LISTA").hasPrefix("Sale de la minuta."))
        XCTAssertTrue(ResumenClienteRules.explicacion("CONCLUYENDO").hasPrefix("La minuta aún no está lista"))
        XCTAssertTrue(ResumenClienteRules.explicacion(nil).hasPrefix("La minuta aún no está lista"))
    }

    func testDiceEnQueConversacionOQueDiaSeMando() {
        XCTAssertNil(ResumenClienteRules.yaSeMando(enviadoAt: nil, carril: nil, zona: mexico))
        XCTAssertEqual(ResumenClienteRules.yaSeMando(enviadoAt: nil, carril: "Cliente directo", zona: mexico), "Ya se le mandó en «Cliente directo».")
        XCTAssertEqual(ResumenClienteRules.yaSeMando(enviadoAt: "2026-12-24T17:05:00.000Z", carril: nil, zona: mexico), "Ya se le mandó el 24 dic 2026, 11:05.")
    }
}
