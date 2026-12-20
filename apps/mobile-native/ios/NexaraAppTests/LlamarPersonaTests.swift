import XCTest
@testable import NexaraApp

// MARK: - «Llamar» a una persona del equipo (tanda 2 de «funciones que faltan», 20-12-2026)
//
// El API manda `telefono` en Asistencia del equipo, Desempeño y Usuarios; con una versión anterior el campo no llega y
// nada se rompe. Son reglas y lecturas puras: no dependen de la pantalla ni de la red. Escritas sin Mac; las corre el
// trabajo «iOS · pruebas unitarias» del CI.

final class LlamarPersonaTests: XCTestCase {

    // MARK: Regla

    func testSoloSePuedeLlamarConUnNumeroMarcable() {
        XCTAssertTrue(LlamarPersonaRules.puedeLlamar("222 123 4567"))
        XCTAssertTrue(LlamarPersonaRules.puedeLlamar("+52 (222) 123-4567"))
        // 7 dígitos alcanzan para marcar (extensión o línea local), igual que en Operativo.
        XCTAssertTrue(LlamarPersonaRules.puedeLlamar("123-4567"))
        XCTAssertFalse(LlamarPersonaRules.puedeLlamar(nil))
        XCTAssertFalse(LlamarPersonaRules.puedeLlamar(""))
        XCTAssertFalse(LlamarPersonaRules.puedeLlamar("   "))
        XCTAssertFalse(LlamarPersonaRules.puedeLlamar("12345"))
    }

    func testElTelefonoMarcableSaleDelPrimeroQueSirve() {
        XCTAssertEqual(
            LlamarPersonaRules.telefonoMarcable([nil, "12", "  222 123 4567 ", "999 888 7777"]),
            "222 123 4567"
        )
        XCTAssertEqual(LlamarPersonaRules.telefonoMarcable(["222 000 1111", "999 888 7777"]), "222 000 1111")
        XCTAssertNil(LlamarPersonaRules.telefonoMarcable([nil, "", "  "]))
        XCTAssertNil(LlamarPersonaRules.telefonoMarcable([]))
    }

    func testElTextoVisibleQuitaLosEspaciosDeSobra() {
        XCTAssertEqual(LlamarPersonaRules.textoVisible("  222 123 4567 "), "222 123 4567")
        XCTAssertNil(LlamarPersonaRules.textoVisible("  "))
        XCTAssertNil(LlamarPersonaRules.textoVisible(nil))
    }

    func testElBotonMarcaConLasMismasReglasQueElRestoDeLaApp() {
        XCTAssertEqual(ContactoRules.urlLlamar("222 123 4567")?.absoluteString, "tel:2221234567")
        XCTAssertNil(ContactoRules.urlLlamar("12"))
    }

    // MARK: Asistencia del equipo (`attendance/hierarchy/range`)

    func testAsistenciaLeeElTelefonoDeCadaPersona() {
        let con = AttendanceTeamMember(raw: ["userId": 7, "userName": "Ana", "telefono": "222 123 4567"])
        XCTAssertEqual(con.telefono, "222 123 4567")
        XCTAssertTrue(LlamarPersonaRules.puedeLlamar(con.telefono))
    }

    func testAsistenciaSinTelefonoOConNuloNoTumbaNada() {
        // API anterior: el campo no existe.
        XCTAssertEqual(AttendanceTeamMember(raw: ["userId": 7, "userName": "Ana"]).telefono, "")
        // Persona sin teléfono: `null`.
        XCTAssertEqual(AttendanceTeamMember(raw: ["userId": 7, "telefono": NSNull()]).telefono, "")
        XCTAssertEqual(AttendanceTeamMember(raw: ["userId": 7, "telefono": "null"]).telefono, "")
        XCTAssertFalse(LlamarPersonaRules.puedeLlamar(AttendanceTeamMember(raw: ["userId": 7]).telefono))
    }

    // MARK: Desempeño (`filas[].persona`, `persona`)

    func testDesempenoLeeElTelefonoSoloSiLlega() throws {
        let con = try JSONDecoder().decode(
            DesempenoPersona.self,
            from: Data(#"{"id":4,"nombre":"Luis","puesto":"Coordinador","telefono":"222 123 4567"}"#.utf8)
        )
        XCTAssertEqual(con.telefono, "222 123 4567")

        // Un par que ve el ranking recibe `null`: no hay botón.
        let nulo = try JSONDecoder().decode(DesempenoPersona.self, from: Data(#"{"id":5,"nombre":"Eva","telefono":null}"#.utf8))
        XCTAssertNil(nulo.telefono)

        // API anterior: sin el campo.
        let sin = try JSONDecoder().decode(DesempenoPersona.self, from: Data(#"{"id":6,"nombre":"Rosa"}"#.utf8))
        XCTAssertNil(sin.telefono)
        XCTAssertEqual(sin.nombre, "Rosa")
    }

    func testElDetalleDeDesempenoPrefiereSuTelefonoYSinEseUsaElDeLaFila() {
        // Lo que hace `DesempenoPersonaView`: el del detalle y, si falta, el de la fila.
        XCTAssertEqual(LlamarPersonaRules.telefonoMarcable([nil, "222 123 4567"]), "222 123 4567")
        XCTAssertEqual(LlamarPersonaRules.telefonoMarcable(["999 888 7777", "222 123 4567"]), "999 888 7777")
    }

    // MARK: Usuarios (`GET users`)

    func testUsuariosLeeElTelefono() throws {
        let con = try JSONDecoder().decode(
            UsuarioCuenta.self,
            from: Data(#"{"id":9,"nombre":"Marta","email":"marta@ejemplo.test","telefono":"222 123 4567"}"#.utf8)
        )
        XCTAssertEqual(con.telefono, "222 123 4567")
        XCTAssertTrue(LlamarPersonaRules.puedeLlamar(con.telefono))
    }

    func testUsuariosSinTelefonoSigueDecodificando() throws {
        let sin = try JSONDecoder().decode(UsuarioCuenta.self, from: Data(#"{"id":10,"nombre":"Pedro"}"#.utf8))
        XCTAssertNil(sin.telefono)
        let nulo = try JSONDecoder().decode(UsuarioCuenta.self, from: Data(#"{"id":11,"telefono":null}"#.utf8))
        XCTAssertNil(nulo.telefono)
        XCTAssertFalse(LlamarPersonaRules.puedeLlamar(nulo.telefono))
    }
}
