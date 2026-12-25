import XCTest
@testable import NexaraApp

final class ChecadaEnColaTests: XCTestCase {
    private func m(_ tipo: String, _ cuando: String, url: String = "https://x.mx/api/attendance", rechazo: String? = nil) -> QueuedMutation {
        QueuedMutation(id: cuando, method: "POST", url: url, body: "{\"type\":\"\(tipo)\",\"capturedAt\":\"\(cuando)\"}",
                       contentType: "application/json", rechazo: rechazo)
    }

    func testLaUltimaChecadaDeHoyQueEsperaSenal() {
        XCTAssertNil(ChecadaEnCola.de([], hoy: "2026-12-25"))
        XCTAssertEqual(ChecadaEnCola.de([m("entrada", "2026-12-25T15:58:00Z")], hoy: "2026-12-25"), "entrada")
        XCTAssertEqual(ChecadaEnCola.de([m("salida", "2026-12-26T00:10:00.123Z"), m("entrada", "2026-12-25T15:58:00Z")], hoy: "2026-12-25"), "salida")
    }

    func testLoDeAyerLoRechazadoYOtrasRutasNoApaganElBoton() {
        XCTAssertNil(ChecadaEnCola.de([m("entrada", "2026-12-24T16:00:00Z")], hoy: "2026-12-25"))
        XCTAssertNil(ChecadaEnCola.de([m("entrada", "2026-12-25T16:00:00Z", rechazo: "No")], hoy: "2026-12-25"))
        XCTAssertNil(ChecadaEnCola.de([m("entrada", "2026-12-25T16:00:00Z", url: "https://x.mx/api/attendance/gps/consent")], hoy: "2026-12-25"))
    }

    func testElLetreroDelBoton() {
        XCTAssertEqual(ChecadaEnCola.letrero("salida", registrando: true, enCola: false), "Registrando…")
        XCTAssertEqual(ChecadaEnCola.letrero("salida", registrando: false, enCola: true), "Salida por enviar")
        XCTAssertEqual(ChecadaEnCola.letrero("entrada", registrando: false, enCola: true), "Entrada por enviar")
        XCTAssertEqual(ChecadaEnCola.letrero("salida", registrando: false, enCola: false), "Terminar jornada")
    }
}
