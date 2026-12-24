import XCTest
@testable import NexaraApp

/// La llamada vista desde el portal del cliente (24-12-2026): mismos textos y reglas que la web (`LlamadaCliente.tsx`,
/// `InvitacionesPortal.tsx`) y Android (`LlamadaClienteRulesTest`).
final class LlamadaClienteRulesTests: XCTestCase {
    private let pase = LlamadaPaseDto(url: "wss://ejemplo", token: "pase")

    private func llamada(_ estado: String, pase: LlamadaPaseDto? = nil, atiende: [LlamadaAtiendeDto]? = nil) -> LlamadaClienteDto {
        LlamadaClienteDto(id: 1, estado: estado, atiende: atiende, pase: pase)
    }

    func testMientrasContestaElAsistenteSeVeElOrbeYConElPaseLaSala() {
        XCTAssertEqual(LlamadaClienteRules.fase(nil), .asistente)
        XCTAssertEqual(LlamadaClienteRules.fase(llamada("RECEPCION")), .asistente)
        // Le suena al equipo pero el servidor de video aún no dio el pase: sigue el orbe.
        XCTAssertEqual(LlamadaClienteRules.fase(llamada("SONANDO")), .asistente)
        XCTAssertEqual(LlamadaClienteRules.fase(llamada("SONANDO", pase: pase)), .comunicando)
        XCTAssertEqual(LlamadaClienteRules.fase(llamada("EN_CURSO", pase: pase)), .hablando)
    }

    func testAlTerminarOSiNadieContestaLaLlamadaYaNoSigue() {
        XCTAssertEqual(LlamadaClienteRules.fase(llamada("TERMINADA", pase: pase)), .fin)
        XCTAssertEqual(LlamadaClienteRules.fase(llamada("PERDIDA")), .fin)
        XCTAssertFalse(LlamadaClienteRules.sigue(llamada("PERDIDA")))
        XCTAssertTrue(LlamadaClienteRules.sigue(llamada("RECEPCION")))
        XCTAssertFalse(LlamadaClienteRules.sigue(nil))
    }

    func testLoQueSeLeeEsLoQueDijoElAsistenteOEnQueQuedoLaLlamada() {
        XCTAssertEqual(LlamadaClienteRules.texto(nil, dice: ""), "Conectando…")
        XCTAssertEqual(LlamadaClienteRules.texto(llamada("RECEPCION"), dice: "¿En qué le ayudo?"), "¿En qué le ayudo?")
        XCTAssertEqual(LlamadaClienteRules.texto(llamada("TERMINADA"), dice: "¿En qué le ayudo?"), "La llamada terminó.")
        XCTAssertTrue(LlamadaClienteRules.texto(llamada("PERDIDA"), dice: "").hasPrefix("Ahora nadie pudo contestar."))
        XCTAssertEqual(LlamadaClienteRules.comunicando("Soporte"), "Le estamos comunicando con Soporte…")
        XCTAssertEqual(LlamadaClienteRules.comunicando(nil), "Le estamos comunicando con el área…")
    }

    func testElNombreGrandeEsElAsistenteHastaQueContestaUnaPersona() {
        let carla = [LlamadaAtiendeDto(nombre: "Carla", puesto: "Soporte", foto: nil)]
        XCTAssertEqual(LlamadaClienteRules.nombre(llamada("SONANDO", atiende: carla)), "Asistente NEXARA")
        XCTAssertEqual(LlamadaClienteRules.nombre(llamada("EN_CURSO", atiende: carla)), "Carla · Soporte")
        XCTAssertEqual(LlamadaClienteRules.nombre(llamada("EN_CURSO", atiende: [LlamadaAtiendeDto(nombre: "Carla", puesto: nil, foto: nil)])), "Carla")
        XCTAssertEqual(LlamadaClienteRules.nombre(llamada("EN_CURSO")), "Asistente NEXARA")
    }

    func testUnaInvitacionSeAbreCuandoEmpiezaYSeQuitaCuandoTermina() {
        let antes = InvitacionPortalDto(codigo: "ABC", titulo: "Avance de obra", hora: "09:30", empezo: false, termino: false)
        let ya = InvitacionPortalDto(codigo: "ABC", titulo: "Avance de obra", hora: "09:30", empezo: true, termino: false)
        let termino = InvitacionPortalDto(codigo: "ABC", titulo: "Avance de obra", hora: "09:30", empezo: true, termino: true)
        XCTAssertEqual(LlamadaClienteRules.detalle(antes), "Videollamada con NEXARA · hoy a las 9:30")
        XCTAssertEqual(LlamadaClienteRules.detalle(InvitacionPortalDto(codigo: "A", titulo: nil, hora: nil, empezo: false, termino: false)), "Videollamada con NEXARA · hoy")
        XCTAssertEqual(LlamadaClienteRules.detalle(InvitacionPortalDto(codigo: "A", titulo: nil, hora: "16:00", empezo: false, termino: false)), "Videollamada con NEXARA · hoy a las 16:00")
        XCTAssertEqual(LlamadaClienteRules.detalle(ya), "Ya empezó · te están esperando")
        XCTAssertEqual(LlamadaClienteRules.boton(antes, entrando: false), "Se abre al empezar")
        XCTAssertEqual(LlamadaClienteRules.boton(ya, entrando: false), "Entrar a la videollamada")
        XCTAssertEqual(LlamadaClienteRules.boton(ya, entrando: true), "Entrando…")
        XCTAssertEqual(LlamadaClienteRules.vigentes([ya, termino, InvitacionPortalDto(codigo: nil, titulo: nil, hora: nil, empezo: nil, termino: nil)]), [ya])
    }

    func testRevisaSeguidoSoloSiHayUnaPorEmpezar() {
        let porEmpezar = InvitacionPortalDto(codigo: "ABC", titulo: "Avance", hora: nil, empezo: false, termino: false)
        let ya = InvitacionPortalDto(codigo: "ABC", titulo: "Avance", hora: nil, empezo: true, termino: false)
        XCTAssertEqual(LlamadaClienteRules.cadaSegundos([porEmpezar]), 15)
        XCTAssertEqual(LlamadaClienteRules.cadaSegundos([ya]), 60)
        XCTAssertEqual(LlamadaClienteRules.cadaSegundos([]), 60)
    }
}
