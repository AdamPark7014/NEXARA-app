import XCTest
@testable import NexaraApp

/// Lo hecho sin señal no se borra solo ni sale dos veces. Gemelo de `ReglasDeColaTest.kt`.
final class ReglasDeColaTests: XCTestCase {
    func testLaEsperaCreceHastaCincoMinutosYNuncaSeRinde() {
        XCTAssertEqual(ReglasDeCola.espera(intentos: 0), 0)
        XCTAssertEqual(ReglasDeCola.espera(intentos: 1), 2)
        XCTAssertEqual(ReglasDeCola.espera(intentos: 9), 300)
        XCTAssertEqual(ReglasDeCola.espera(intentos: 500), 300)
        XCTAssertFalse(ReglasDeCola.leToca(intentos: 1, ultimo: 10, ahora: 11))
        XCTAssertTrue(ReglasDeCola.leToca(intentos: 1, ultimo: 10, ahora: 12))
        XCTAssertTrue(ReglasDeCola.leToca(intentos: 3, ultimo: nil, ahora: 0))
    }

    func testLoDeUnaMismaActividadVaEnOrden() {
        XCTAssertEqual(ReglasDeCola.asunto("https://x.mx/api/me/activities/12/evidence/entry?a=1"), "me/activities/12")
        XCTAssertEqual(ReglasDeCola.asunto("https://x.mx/api/me/activities/12/evidence/exit"), "me/activities/12")
        XCTAssertEqual(ReglasDeCola.asunto("https://x.mx/api/attendance/salida"), "attendance")
    }

    func testElMotivoUsaLasPalabrasDelServidor() {
        XCTAssertEqual(ReglasDeCola.motivo(estado: 409, cuerpo: Data(#"{"message":"Ya se decidió."}"#.utf8)), "Ya se decidió.")
        XCTAssertEqual(ReglasDeCola.motivo(estado: 400, cuerpo: Data(#"{"message":["Falta el motivo","otro"]}"#.utf8)), "Falta el motivo")
        XCTAssertEqual(ReglasDeCola.motivo(estado: 404, cuerpo: Data(#"{"message":"Cannot POST /api/x"}"#.utf8)), "Lo que cambiaste ya no existe.")
        XCTAssertEqual(ReglasDeCola.motivo(estado: 403, cuerpo: Data("<html>".utf8)), "Ya no tienes permiso para hacer este cambio.")
        XCTAssertEqual(ReglasDeCola.motivo(estado: 422, cuerpo: nil), "El servidor no aceptó este cambio.")
    }

    func testSoloLasNotasAvisanPorSuCuenta() {
        XCTAssertTrue(ReglasDeCola.avisaPorSuCuenta("https://x.mx/api/expediente/Activity/12/notas"))
        XCTAssertFalse(ReglasDeCola.avisaPorSuCuenta("https://x.mx/api/me/activities/12/evidence"))
    }

    // MARK: Lo último guardado

    func testElAvisoDeLoGuardadoSeQuitaConAlgoPedidoDespues() {
        var lectura = LecturaGuardada()
        lectura.contesto(pedidaEn: 1)
        XCTAssertFalse(lectura.viendo)
        lectura.guardada(ahora: 10)
        lectura.contesto(pedidaEn: 9)
        XCTAssertTrue(lectura.viendo)
        lectura.contesto(pedidaEn: 11)
        XCTAssertFalse(lectura.viendo)
    }

    func testLoGuardadoNoSeMezclaEntreCuentas() {
        // Dos sesiones reales empiezan igual: lo que cambia viene después.
        let inicio = "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOj"
        let una = OfflineApiCache.cuenta(sesion: nil, autorizacion: inicio + "Ex")
        XCTAssertNotEqual(una, OfflineApiCache.cuenta(sesion: nil, autorizacion: inicio + "Iy"))
        XCTAssertEqual(una, OfflineApiCache.cuenta(sesion: nil, autorizacion: inicio + "Ex"))
        XCTAssertEqual(OfflineApiCache.cuenta(sesion: nil, autorizacion: nil), "anon")
        XCTAssertEqual(OfflineApiCache.huella(String(repeating: "x", count: 900)).count, 64)
    }

    // MARK: La clave desde el primer envío

    private func envio(_ cuerpo: String, metodo: String = "POST", ruta: String = "/api/viatics", tipo: String? = "application/json") -> ClavesDeEnvio.Envio? {
        ClavesDeEnvio.envio(metodo: metodo, url: "https://x.mx" + ruta, ruta: ruta, contentType: tipo, quien: "7", cuerpo: Data(cuerpo.utf8))
    }

    func testElMismoEnvioRepetidoTrasUnCorteLlevaLaMismaClave() throws {
        var t = 0.0, n = 0
        let claves = ClavesDeEnvio(ahora: { t }, nueva: { n += 1; return "envio-\(n)" })
        let uno = try XCTUnwrap(envio(#"{"monto":120,"motivo":"Agua"}"#))
        // Las mismas llaves en otro orden son el mismo envío.
        let mismo = try XCTUnwrap(envio(#"{"motivo":"Agua","monto":120}"#))
        let otro = try XCTUnwrap(envio(#"{"motivo":"Agua","monto":350}"#))
        let a = claves.para(uno)
        XCTAssertEqual(a, claves.para(mismo))
        XCTAssertNotEqual(a, claves.para(otro))
        claves.contesto(uno, estado: 502)
        XCTAssertEqual(a, claves.para(uno))
        claves.contesto(uno, estado: 201)
        let b = claves.para(uno)
        XCTAssertNotEqual(a, b)
        t += ClavesDeEnvio.vidaSeg
        XCTAssertNotEqual(b, claves.para(uno))
    }

    func testUnViaticoConFotoRepetidoLlevaLaMismaClave() throws {
        func viatico(_ monto: String, separador: String) throws -> ClavesDeEnvio.Envio {
            try XCTUnwrap(envio("--\(separador)\r\nmonto\r\n\(monto)\r\n--\(separador)--\r\n", tipo: "multipart/form-data; boundary=\(separador)"))
        }
        let claves = ClavesDeEnvio()
        // El separador del formulario es otro en cada intento.
        let a = claves.para(try viatico("120", separador: "NexaraBoundaryA"))
        XCTAssertEqual(a, claves.para(try viatico("120", separador: "NexaraBoundaryB")))
        XCTAssertNotEqual(a, claves.para(try viatico("350", separador: "NexaraBoundaryA")))
    }

    func testNiLecturasNiSesionNiUbicacionLlevanClave() {
        XCTAssertNotNil(envio("{}"))
        XCTAssertNotNil(envio("", metodo: "DELETE", ruta: "/api/viatics/3", tipo: nil))
        XCTAssertNil(envio("", metodo: "GET"))
        XCTAssertNil(envio("x", ruta: "/api/ai/voz/transcribir", tipo: "multipart/form-data; boundary=x"))
        XCTAssertNil(envio("{}", ruta: "/api/auth/login"))
        XCTAssertNil(envio("{}", ruta: "/api/gps/position"))
    }
}
