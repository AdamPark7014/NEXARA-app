import XCTest
@testable import NexaraApp

// MARK: - Acciones de seguimiento de la ficha de cotización (revisar, pasar, retomar, descartar)
//
// Qué se ofrece en cada estado (`planDeAcciones` de la web), los cuerpos que salen a la API y las rutas que no se
// encolan sin conexión. Reglas puras: no dependen de la pantalla. Las corre el trabajo «iOS · pruebas unitarias».

final class CotizacionAccionesTests: XCTestCase {

    private func detalle(estado: String) throws -> CotizacionDetalle {
        try JSONDecoder().decode(CotizacionDetalle.self, from: Data(#"{"estado":"\#(estado)"}"#.utf8))
    }

    private func acciones(_ estado: String) throws -> [CotizacionAccionesRules.Accion] {
        CotizacionAccionesRules.acciones(try detalle(estado: estado))
    }

    func testBorradorSePasaSeRevisaYSeDescarta() throws {
        XCTAssertEqual(try acciones("BORRADOR"), [.pasar, .revisar, .descartar])
    }

    func testPedirApoyoSoloSaleEnUnBorradorYAQuienReparteTrabajo() throws {
        XCTAssertEqual(
            CotizacionAccionesRules.acciones(try detalle(estado: "BORRADOR"), puedeAsignar: true),
            [.pasar, .apoyo, .revisar, .descartar]
        )
        XCTAssertFalse(CotizacionAccionesRules.acciones(try detalle(estado: "ENVIADA"), puedeAsignar: true).contains(.apoyo))
        XCTAssertTrue(CotizacionAccionesRules.puedeAsignar(superAdmin: true, permisos: [], rol: nil))
        XCTAssertTrue(CotizacionAccionesRules.puedeAsignar(superAdmin: false, permisos: ["activities.manage"], rol: "dir_operaciones"))
        XCTAssertTrue(CotizacionAccionesRules.puedeAsignar(superAdmin: false, permisos: [], rol: "enc_soporte"))
        XCTAssertFalse(CotizacionAccionesRules.puedeAsignar(superAdmin: false, permisos: ["cotizaciones.access"], rol: "coord_ventas"))
    }

    func testUnaGanadaSinProyectoLoPuedeCrear() throws {
        func con(_ json: String) throws -> [CotizacionAccionesRules.Accion] {
            CotizacionAccionesRules.acciones(try JSONDecoder().decode(CotizacionDetalle.self, from: Data(json.utf8)))
        }
        XCTAssertEqual(try con(#"{"estado":"APROBADA","hilo":{"proyecto":null}}"#), [.crearProyecto])
        XCTAssertEqual(try con(#"{"estado":"APROBADA","hilo":{"proyecto":{"id":3}}}"#), [])
        XCTAssertEqual(CotizacionAccionesRules.avisoDeProyecto(" "), "Se creó su proyecto.")
        XCTAssertEqual(CotizacionAccionesRules.avisoDeProyecto("Falta el responsable"), "El proyecto no se pudo crear: Falta el responsable")
    }

    func testEnviadaSoloSeRevisa() throws {
        XCTAssertEqual(try acciones("ENVIADA"), [.revisar])
    }

    func testPerdidaYVencidaSeRetoman() throws {
        XCTAssertEqual(try acciones("RECHAZADA"), [.retomar, .revisar])
        XCTAssertEqual(try acciones("VENCIDA"), [.retomar, .revisar])
    }

    func testGanadaYEstadoDesconocidoNoOfrecenNada() throws {
        XCTAssertEqual(try acciones("APROBADA"), [])
        XCTAssertEqual(try acciones(""), [])
    }

    func testLasPalabrasSonLasDeLaWeb() {
        XCTAssertEqual(CotizacionAccionesRules.Accion.pasar.titulo, "Pasar a un compañero")
        XCTAssertEqual(CotizacionAccionesRules.Accion.revisar.titulo, "Marcar como revisada")
        XCTAssertEqual(CotizacionAccionesRules.Accion.retomar.titulo, "Retomar como borrador")
        XCTAssertEqual(CotizacionAccionesRules.Accion.descartar.titulo, "Descartar")
        XCTAssertTrue(CotizacionAccionesRules.Accion.descartar.esDestructiva)
        XCTAssertFalse(CotizacionAccionesRules.Accion.pasar.esDestructiva)
    }

    func testPasarPideElegirAAlguienYDiceSiNoHayNadie() {
        XCTAssertEqual(
            CotizacionAccionesRules.faltaParaPasar(elegido: nil, hayCompaneros: true),
            "Elige a quién se la pasas."
        )
        XCTAssertNil(CotizacionAccionesRules.faltaParaPasar(elegido: 12, hayCompaneros: true))
        XCTAssertEqual(
            CotizacionAccionesRules.faltaParaPasar(elegido: nil, hayCompaneros: false),
            "No hay nadie más que pueda cotizar ahora mismo."
        )
    }

    func testLineaDeCompaneroLlevaElPuestoSiLoHay() {
        XCTAssertEqual(
            CotizacionAccionesRules.lineaDeCompanero(CotizacionCompanero(id: 1, nombre: "Ana López", puesto: "Ventas")),
            "Ana López · Ventas"
        )
        XCTAssertEqual(
            CotizacionAccionesRules.lineaDeCompanero(CotizacionCompanero(id: 2, nombre: "Luis Torres", puesto: "  ")),
            "Luis Torres"
        )
    }

    func testDescartarPideAlMenosCincoLetras() {
        XCTAssertNotNil(CotizacionAccionesRules.faltaParaDescartar(motivo: "no"))
        XCTAssertNotNil(CotizacionAccionesRules.faltaParaDescartar(motivo: "     "))
        XCTAssertNil(CotizacionAccionesRules.faltaParaDescartar(motivo: "Por precio"))
    }

    func testElCompaneroSeLeeDeLaRespuestaDeLaApi() throws {
        let json = #"[{"id":7,"nombre":"Ana López","email":"ana@x.mx","puesto":"Ventas","avatarUrl":null}]"#
        let lista = try JSONDecoder().decode([CotizacionCompanero].self, from: Data(json.utf8))
        XCTAssertEqual(lista, [CotizacionCompanero(id: 7, nombre: "Ana López", puesto: "Ventas")])
    }

    func testLosCuerposSalenComoLosEsperaLaApi() throws {
        let pasar = try JSONSerialization.jsonObject(
            with: JSONEncoder().encode(CotizacionPasarCuerpo(destinatarioId: 7, nota: "  Falta el NVR  "))
        ) as? [String: Any]
        XCTAssertEqual(pasar?["destinatarioId"] as? Int, 7)
        XCTAssertEqual(pasar?["nota"] as? String, "Falta el NVR")

        // La nota vacía no viaja.
        let sinNota = try JSONSerialization.jsonObject(
            with: JSONEncoder().encode(CotizacionPasarCuerpo(destinatarioId: 7, nota: "   "))
        ) as? [String: Any]
        XCTAssertNil(sinNota?["nota"])

        let retomar = try JSONSerialization.jsonObject(with: JSONEncoder().encode(CotizacionRetomarCuerpo())) as? [String: Any]
        XCTAssertEqual(retomar?["status"] as? String, "BORRADOR")
    }

    func testRevisarPasarYRetomarNuncaSeEncolanSinConexion() {
        XCTAssertTrue(ApiClient.isNeverQueued(path: "cotizaciones/12/revisar"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "cotizaciones/12/asignar"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "cotizaciones/12"))
        // Lo que no es una acción de la ficha sigue su camino de siempre.
        XCTAssertFalse(ApiClient.isNeverQueued(path: "cotizaciones/core"))
        XCTAssertFalse(ApiClient.isNeverQueued(path: "cotizaciones/companeros"))
    }
}
