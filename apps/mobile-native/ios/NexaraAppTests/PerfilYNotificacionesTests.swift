import XCTest
@testable import NexaraApp

// MARK: - Pruebas de los textos de «Notificaciones» y «Mi perfil» (ronda 1 del capataz, 03-12-2026)
//
// Funciones puras: la hora relativa de un aviso, su renglón de datos y las frases del perfil (qué
// falta, domicilio en una línea, puesto legible). Escritas sin Mac; las corre el trabajo «iOS ·
// pruebas unitarias» del CI. Las horas se cuentan en la zona de México (UTC-6 en diciembre, sin
// horario de verano), que es la que usa `NxFormat`.

@MainActor
final class PerfilYNotificacionesTests: XCTestCase {

    /// 3 dic 2026, 9:41 en México.
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-03T15:41:00Z")!

    // MARK: Hora relativa

    func testMenosDeDosMinutosEsJustoAhora() {
        XCTAssertEqual(NotificationsCenterView.haceCuanto("2026-12-03T15:40:30Z", ahora: ahora), "justo ahora")
    }

    func testMinutosLlevanEspacioYMinusculas() {
        XCTAssertEqual(NotificationsCenterView.haceCuanto("2026-12-03T15:36:00Z", ahora: ahora), "hace 5 min")
    }

    func testHorasDelMismoDiaLlevanEspacio() {
        XCTAssertEqual(NotificationsCenterView.haceCuanto("2026-12-03T14:41:00Z", ahora: ahora), "hace 1 h")
        XCTAssertEqual(NotificationsCenterView.haceCuanto("2026-12-03T13:41:00Z", ahora: ahora), "hace 2 h")
    }

    func testAyerDiceLaHoraEn24HorasDeMexico() {
        // 22:42 UTC del 2 dic = 16:42 en México. Ronda 2: «Ayer, 16:42» (con mayúscula y coma, como el resto de la app).
        XCTAssertEqual(NotificationsCenterView.haceCuanto("2026-12-02T22:42:00Z", ahora: ahora), "Ayer, 16:42")
    }

    func testMasAtrasDiceDiaYHora() {
        let texto = NotificationsCenterView.haceCuanto("2026-11-29T22:42:00Z", ahora: ahora)
        XCTAssertTrue(texto.hasPrefix("29 "), texto)
        XCTAssertTrue(texto.hasSuffix("16:42"), texto)
    }

    func testFechaAdelantadaNoDiceHace() {
        XCTAssertEqual(NotificationsCenterView.haceCuanto("2026-12-03T15:51:00Z", ahora: ahora), "en 10 min")
    }

    func testTextoQueNoEsFechaSeVacia() {
        XCTAssertEqual(NotificationsCenterView.haceCuanto("no es fecha", ahora: ahora), "")
        XCTAssertEqual(NotificationsCenterView.haceCuanto("", ahora: ahora), "")
    }

    func testNingunTextoUsaFormatosProhibidos() {
        for iso in ["2026-12-03T15:36:00Z", "2026-12-03T13:41:00Z", "2026-12-02T22:42:00Z", "2026-11-20T10:00:00Z"] {
            let texto = NotificationsCenterView.haceCuanto(iso, ahora: ahora)
            XCTAssertFalse(texto.contains("p. m."), texto)
            XCTAssertFalse(texto.contains("a. m."), texto)
            XCTAssertFalse(texto.contains("1h"), texto)
        }
    }

    // MARK: Renglón de datos de un aviso

    func testLineaMetaUneCategoriaYTiempo() {
        XCTAssertEqual(
            NotificationsCenterView.lineaMeta(categoria: "Evidencias", hace: "hace 41 min"),
            "Evidencias · hace 41 min"
        )
    }

    func testLineaMetaSinCategoriaCapitalizaElTiempo() {
        XCTAssertEqual(NotificationsCenterView.lineaMeta(categoria: "", hace: "hace 41 min"), "Hace 41 min")
        XCTAssertEqual(NotificationsCenterView.lineaMeta(categoria: "  ", hace: "ayer 16:42"), "Ayer 16:42")
    }

    func testLineaMetaSinTiempoSoloDiceLaCategoria() {
        XCTAssertEqual(NotificationsCenterView.lineaMeta(categoria: "Chat", hace: ""), "Chat")
        XCTAssertEqual(NotificationsCenterView.lineaMeta(categoria: "", hace: ""), "")
    }

    // MARK: Perfil completo

    private func perfilCompleto() -> MyProfileFields {
        var campos = MyProfileFields()
        campos.telefono = "222 555 0101"
        campos.fechaNacimiento = "1988-04-12"
        campos.curp = "XEXX010101HNEXXXA4"
        campos.rfc = "XAXX010101000"
        campos.nss = "12345678901"
        campos.ciudad = "Puebla"
        campos.estado = "Puebla"
        return campos
    }

    func testCamposFaltantesDiceSoloLoQueFalta() {
        var campos = perfilCompleto()
        XCTAssertEqual(MyProfileView.camposFaltantes(campos), [])
        campos.nss = "  "
        // Ronda 2: nada de siglas sin explicar; «NSS» se dice «número de seguro social».
        XCTAssertEqual(MyProfileView.camposFaltantes(campos), ["número de seguro social"])
        campos.telefono = ""
        XCTAssertEqual(MyProfileView.camposFaltantes(campos), ["teléfono", "número de seguro social"])
    }

    func testCamposFaltantesCoincideConElPorcentaje() {
        var campos = perfilCompleto()
        campos.nss = ""
        // Faltan 1 de 7: 86 %, el número que enseña «Perfil completo al 86 %».
        XCTAssertEqual(campos.completeness, 86)
        XCTAssertEqual(MyProfileView.camposFaltantes(campos).count, 1)
    }

    func testListaNatural() {
        XCTAssertEqual(MyProfileView.listaNatural([]), "")
        XCTAssertEqual(MyProfileView.listaNatural(["NSS"]), "NSS")
        XCTAssertEqual(MyProfileView.listaNatural(["teléfono", "NSS"]), "teléfono y NSS")
        XCTAssertEqual(MyProfileView.listaNatural(["teléfono", "CURP", "NSS"]), "teléfono, CURP y NSS")
    }

    // MARK: Domicilio y emergencia

    func testDomicilioEnUnaLineaOmiteEstadoIgualYPaisMexico() {
        var campos = MyProfileFields()
        campos.direccion = "Av. Reforma 123"
        campos.colonia = "Centro"
        campos.codigoPostal = "72000"
        campos.ciudad = "Puebla"
        campos.estado = "Puebla"
        campos.pais = "México"
        XCTAssertEqual(MyProfileView.domicilio(campos), "Av. Reforma 123, Centro, C.P. 72000, Puebla")
    }

    func testDomicilioConEstadoYPaisDistintos() {
        var campos = MyProfileFields()
        campos.direccion = "Calle 5"
        campos.ciudad = "Monterrey"
        campos.estado = "Nuevo León"
        campos.pais = "Estados Unidos"
        XCTAssertEqual(MyProfileView.domicilio(campos), "Calle 5, Monterrey, Nuevo León, Estados Unidos")
    }

    func testDomicilioVacioNoInventaNada() {
        var campos = MyProfileFields()
        campos.pais = "México"
        XCTAssertEqual(MyProfileView.domicilio(campos), "")
    }

    func testEmergenciaUneNombreYTelefono() {
        var campos = MyProfileFields()
        campos.contactoEmergenciaNombre = "Andrea Montes"
        campos.contactoEmergenciaTelefono = "222 555 0199"
        XCTAssertEqual(MyProfileView.emergencia(campos), "Andrea Montes · 222 555 0199")
        campos.contactoEmergenciaNombre = ""
        XCTAssertEqual(MyProfileView.emergencia(campos), "222 555 0199")
        campos.contactoEmergenciaTelefono = ""
        XCTAssertEqual(MyProfileView.emergencia(campos), "")
    }

    // MARK: Puesto legible

    func testRolLegibleUsaElPuestoDelPerfil() {
        XCTAssertEqual(
            MyProfileView.rolLegible(
                esSuperAdmin: true, esCliente: false, esSucursal: false,
                puestoPerfil: "Directora de Operaciones", rolSesion: "Super Administrador"
            ),
            // Puestos en minúscula salvo la primera letra.
            "Directora de operaciones"
        )
    }

    func testRolLegibleRespetaLasSiglas() {
        XCTAssertEqual(
            MyProfileView.rolLegible(
                esSuperAdmin: false, esCliente: false, esSucursal: false,
                puestoPerfil: "Técnico de CCTV", rolSesion: nil
            ),
            "Técnico de CCTV"
        )
    }

    // MARK: Nombre repetido

    func testMismoNombreIgnoraMayusculasAcentosYEspacios() {
        XCTAssertTrue(MyProfileView.mismoNombre("Valeria Montes Rivera", "valeria  montes rivera"))
        XCTAssertTrue(MyProfileView.mismoNombre("José Pérez", "Jose Perez"))
        XCTAssertFalse(MyProfileView.mismoNombre("Valeria Montes Rivera", "Valeria Montes"))
    }

    func testRolLegibleNuncaMuestraElRolTecnico() {
        XCTAssertEqual(
            MyProfileView.rolLegible(
                esSuperAdmin: true, esCliente: false, esSucursal: false,
                puestoPerfil: nil, rolSesion: "Super Administrador"
            ),
            "Dirección general"
        )
        XCTAssertEqual(
            MyProfileView.rolLegible(
                esSuperAdmin: false, esCliente: false, esSucursal: false,
                puestoPerfil: "enc_soporte", rolSesion: nil
            ),
            "Colaborador"
        )
    }

    func testRolLegibleDePortales() {
        XCTAssertEqual(
            MyProfileView.rolLegible(
                esSuperAdmin: false, esCliente: true, esSucursal: false, puestoPerfil: nil, rolSesion: "client"
            ),
            "Portal de clientes"
        )
        XCTAssertEqual(
            MyProfileView.rolLegible(
                esSuperAdmin: false, esCliente: false, esSucursal: true, puestoPerfil: nil, rolSesion: "branch"
            ),
            "Portal de sucursal"
        )
    }

    func testRolLegibleSinNadaEsColaborador() {
        XCTAssertEqual(
            MyProfileView.rolLegible(
                esSuperAdmin: false, esCliente: false, esSucursal: false, puestoPerfil: "  ", rolSesion: nil
            ),
            "Colaborador"
        )
    }
}
