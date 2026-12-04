import XCTest
@testable import NexaraApp

// MARK: - Pruebas de los textos de Viáticos (línea de contexto y fechas)
//
// Capataz de diseño, ronda 1 (03-12-2026): la tarjeta lee primero el concepto y la cifra, y la fecha sale
// «2 dic» (sin «2026» ni «sept»). Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class ViaticosTextoTests: XCTestCase {

    /// 3 dic 2026, 09:00 en México.
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-03T15:00:00Z")!

    private func viatico(fecha: String?) -> Viatico {
        let campoFecha = fecha.map { "\"fechaSolicitud\": \"\($0)\"," } ?? ""
        let json = """
        {"id": 9004, "usuarioId": 104, "estatus": "Pendiente", "categoria": "HOSPEDAJE",
         "motivo": "Hospedaje 2 noches", "montoSolicitado": 1800, \(campoFecha)
         "usuario": {"id": 104, "nombre": "Javier Morales Ortega"},
         "actividad": {"id": 5145, "anNumber": "AN-0145", "titulo": "Cableado"}}
        """
        return try! JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    func testLaFechaDelViaticoSaleCortaYSinAnioSiEsDeEsteAnio() {
        XCTAssertEqual(ViaticoTextos.fecha(iso: "2026-12-02T15:00:00.000Z", ahora: ahora), "2 dic")
        XCTAssertEqual(ViaticoTextos.fecha(iso: "2026-11-30", ahora: ahora), "30 nov")
    }

    func testLaFechaDeOtroAnioLlevaElAnio() {
        XCTAssertEqual(ViaticoTextos.fecha(iso: "2025-04-12T15:00:00.000Z", ahora: ahora), "12 abr 2025")
    }

    func testSinFechaNoHayTexto() {
        XCTAssertNil(ViaticoTextos.fecha(iso: nil, ahora: ahora))
        XCTAssertNil(ViaticoTextos.fecha(iso: "  ", ahora: ahora))
    }

    func testLaLineaDeContextoNombraALaPersonaSoloEnLaListaDelEquipo() {
        let v = viatico(fecha: "2026-12-02T15:00:00.000Z")
        XCTAssertEqual(
            ViaticoTextos.meta(v, mostrarPersona: true, ahora: ahora),
            "Javier Morales Ortega · Hospedaje · 2 dic · AN-0145"
        )
        XCTAssertEqual(
            ViaticoTextos.meta(v, mostrarPersona: false, ahora: ahora),
            "Hospedaje · 2 dic · AN-0145"
        )
    }

    func testLaLineaDeContextoSaltaLoQueFalta() {
        let v = viatico(fecha: nil)
        XCTAssertEqual(
            ViaticoTextos.meta(v, mostrarPersona: false, ahora: ahora),
            "Hospedaje · AN-0145"
        )
    }
}
