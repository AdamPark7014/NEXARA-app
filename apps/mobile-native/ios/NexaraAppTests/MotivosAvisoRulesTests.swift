import XCTest
@testable import NexaraApp

// Mismas expectativas que `MotivosAvisoRulesTest.kt` de Android y `MotivosAviso.spec.tsx` de la web. Escritas sin
// Mac (04-12-2026); las corre el trabajo «iOS · pruebas unitarias» del CI.

final class MotivosAvisoRulesTests: XCTestCase {
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-04T18:00:00Z")!

    private func motivo(_ estado: String = "pendiente", aviso: String = "sin_entrada", hasta: String? = nil) -> MotivoAviso {
        MotivoAviso(id: 1, userId: 7, persona: nil, fecha: "2026-12-04", aviso: aviso, categoria: "turno_nocturno",
                    etiqueta: "Turno nocturno", detalle: "Cubro de 22 a 6", hasta: hasta, estado: estado, nota: nil)
    }

    func testAvisoDelDiaSaleDeLaJornada() {
        XCTAssertEqual(MotivosAvisoRules.avisoDelDia(esHoy: true, jornadaAbierta: false, hayEntrada: false), "sin_entrada")
        XCTAssertEqual(MotivosAvisoRules.avisoDelDia(esHoy: true, jornadaAbierta: true, hayEntrada: true), "sin_actividad")
        XCTAssertNil(MotivosAvisoRules.avisoDelDia(esHoy: true, jornadaAbierta: false, hayEntrada: true))
        XCTAssertNil(MotivosAvisoRules.avisoDelDia(esHoy: false, jornadaAbierta: false, hayEntrada: false))
        XCTAssertFalse(MotivosAvisoRules.seOfrece("sin_actividad", conActividadEnCurso: true))
        XCTAssertTrue(MotivosAvisoRules.seOfrece("sin_actividad", conActividadEnCurso: false))
    }

    func testCallaPendienteOAceptadoVigenteNuncaObjetadoNiVencido() {
        XCTAssertEqual(MotivosAvisoRules.vigente([motivo()], aviso: "sin_entrada", ahora: ahora)?.id, 1)
        XCTAssertEqual(MotivosAvisoRules.vigente([motivo("aceptado")], aviso: "sin_entrada", ahora: ahora)?.id, 1)
        XCTAssertNil(MotivosAvisoRules.vigente([motivo("objetado")], aviso: "sin_entrada", ahora: ahora))
        XCTAssertNil(MotivosAvisoRules.vigente([motivo(aviso: "sin_actividad", hasta: "2026-12-04T17:00:00.000Z")], aviso: "sin_actividad", ahora: ahora))
        XCTAssertEqual(MotivosAvisoRules.vigente([motivo(aviso: "sin_actividad", hasta: "2026-12-04T19:00:00.000Z")], aviso: "sin_actividad", ahora: ahora)?.id, 1)
        XCTAssertNil(MotivosAvisoRules.vigente([motivo()], aviso: "sin_actividad", ahora: ahora))
    }

    func testTextosYMinimo() {
        XCTAssertEqual(MotivosAvisoRules.boton("sin_entrada"), "Hoy no entro: dejar motivo")
        XCTAssertTrue(MotivosAvisoRules.textoVigente(motivo(), hora: { _ in "1:00 p. m." }).contains("pendiente de que tu jefe lo revise"))
        XCTAssertEqual(MotivosAvisoRules.minimo(nil), 15)
        XCTAssertEqual(MotivosAvisoRules.minimo(CategoriaMotivo(clave: "otro", etiqueta: "Otro", detalleMinimo: 30)), 30)
    }

    /// 16-12: «no me asignan nada» con pendientes: 400 SIN_ASIGNAR se enseña tal cual y ofrece ir a sus actividades.
    func testSinAsignarSeReconoceSoloEnEl400ConSuCodigo() {
        let cuerpo = #"{"code":"SIN_ASIGNAR","message":"Eso no justifica… Tienes 2 pendientes: AN-0410 y AN-0412. Inicia uno ahora."}"#
        XCTAssertTrue(MotivosAvisoRules.esSinAsignar(ApiError.http(400, cuerpo)))
        XCTAssertFalse(MotivosAvisoRules.esSinAsignar(ApiError.http(400, #"{"message":"Muy corto"}"#)))
        XCTAssertFalse(MotivosAvisoRules.esSinAsignar(ApiError.http(409, cuerpo)))
        XCTAssertNotNil(DeepLinkParser.parseWebPath("/erp/actividades"))
    }
}
