import XCTest
@testable import NexaraApp

/// Los parámetros de la empresa que llegan en `GET me/navigation` → `parametros` (PAR-03/PAR-07): la app los lee con
/// el valor de siempre como respaldo. Sin red ni sesión.
final class ParametrosEmpresaTests: XCTestCase {

    private func respuesta(_ json: String) throws -> [String: Any] {
        let data = Data(json.utf8)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func parametros(_ json: String) throws -> ParametrosEmpresa {
        let map = try respuesta(json)
        return ParametrosEmpresa(ParametrosEmpresa.valores(desdeRespuesta: map))
    }

    // MARK: Respaldos

    func testSinParametrosRigenLosValoresDeSiempre() {
        let p = ParametrosEmpresa()
        XCTAssertEqual(p.radioGeocercaM, 500)
        XCTAssertEqual(p.radioSitioM, 300)
        XCTAssertEqual(p.fotoMaxPx, 1280)
        XCTAssertEqual(p.fotoCalidad, 0.6, accuracy: 0.000_001)
        XCTAssertEqual(p.loteMax, 50)
        XCTAssertEqual(p.jornadaEntrada, "10:00")
        XCTAssertEqual(p.jornadaSalida, "18:00")
        XCTAssertEqual(p.graciaMin, 15)
        XCTAssertEqual(ParametrosEmpresa(nil), p)
    }

    func testLosConsumidoresSinSesionUsanElRespaldo() {
        // En las pruebas no hay parámetros en la sesión: cada consumidor cae a su valor fijo de siempre.
        XCTAssertEqual(ActivityGeofence.radioM, 500)
        XCTAssertEqual(BandejaRules.topeLote, 50)
        XCTAssertEqual(CoreActivityRules.horaPorOmision, "10:00")
    }

    // MARK: Lo que manda la API

    func testLosValoresDeFabricaDeLaApiSeLeen() throws {
        let p = try parametros("""
        {"parametros":{"jornada.entrada":"10:00","jornada.salida":"18:00","jornada.gracia_min":15,
        "asistencia.radio_sitio_m":300,"actividades.radio_geocerca_m":500,"evidencias.foto_max_px":1280,
        "evidencias.foto_calidad":0.6,"evidencias.lote_max":100}}
        """)
        XCTAssertEqual(p.radioGeocercaM, 500)
        XCTAssertEqual(p.radioSitioM, 300)
        XCTAssertEqual(p.fotoMaxPx, 1280)
        XCTAssertEqual(p.fotoCalidad, 0.6, accuracy: 0.000_001)
        // La API de fábrica acepta 100 por lote: es lo que manda y lo que la app respeta.
        XCTAssertEqual(p.loteMax, 100)
        XCTAssertEqual(p.jornadaEntrada, "10:00")
        XCTAssertEqual(p.jornadaSalida, "18:00")
        XCTAssertEqual(p.graciaMin, 15)
    }

    func testLosValoresDeLaEmpresaMandanSobreLosDeSiempre() throws {
        let p = try parametros("""
        {"parametros":{"jornada.entrada":"09:00","jornada.salida":"17:30","jornada.gracia_min":10,
        "asistencia.radio_sitio_m":250,"actividades.radio_geocerca_m":800,"evidencias.foto_max_px":1600,
        "evidencias.foto_calidad":0.8,"evidencias.lote_max":200}}
        """)
        XCTAssertEqual(p.radioGeocercaM, 800)
        XCTAssertEqual(p.radioSitioM, 250)
        XCTAssertEqual(p.fotoMaxPx, 1600)
        XCTAssertEqual(p.fotoCalidad, 0.8, accuracy: 0.000_001)
        XCTAssertEqual(p.loteMax, 200)
        XCTAssertEqual(p.jornadaEntrada, "09:00")
        XCTAssertEqual(p.jornadaSalida, "17:30")
        XCTAssertEqual(p.graciaMin, 10)
    }

    func testUnaHoraSinCeroALaIzquierdaSeNormaliza() throws {
        let p = try parametros(#"{"parametros":{"jornada.entrada":"9:05","jornada.salida":"7:30"}}"#)
        XCTAssertEqual(p.jornadaEntrada, "09:05")
        XCTAssertEqual(p.jornadaSalida, "07:30")
    }

    // MARK: Valores que no sirven

    func testFueraDeRangoRegresaAlRespaldo() throws {
        let p = try parametros("""
        {"parametros":{"actividades.radio_geocerca_m":50,"asistencia.radio_sitio_m":5000,"evidencias.foto_max_px":100,
        "evidencias.foto_calidad":2,"evidencias.lote_max":5,"jornada.gracia_min":90}}
        """)
        XCTAssertEqual(p.radioGeocercaM, 500, "mínimo 100 m")
        XCTAssertEqual(p.radioSitioM, 300, "máximo 2,000 m")
        XCTAssertEqual(p.fotoMaxPx, 1280, "mínimo 640 px")
        XCTAssertEqual(p.fotoCalidad, 0.6, accuracy: 0.000_001, "entre 0.3 y 1")
        XCTAssertEqual(p.loteMax, 50, "mínimo 10")
        XCTAssertEqual(p.graciaMin, 15, "máximo 60 min")
    }

    func testElLimiteExactoSiSirve() throws {
        let p = try parametros("""
        {"parametros":{"actividades.radio_geocerca_m":100,"evidencias.foto_max_px":4096,"evidencias.foto_calidad":0.3,
        "evidencias.lote_max":500,"jornada.gracia_min":0}}
        """)
        XCTAssertEqual(p.radioGeocercaM, 100)
        XCTAssertEqual(p.fotoMaxPx, 4096)
        XCTAssertEqual(p.fotoCalidad, 0.3, accuracy: 0.000_001)
        XCTAssertEqual(p.loteMax, 500)
        XCTAssertEqual(p.graciaMin, 0, "cero minutos de tolerancia es un valor válido")
    }

    func testUnEnteroConDecimalesOUnTextoRaroNoSeCree() throws {
        let p = try parametros("""
        {"parametros":{"actividades.radio_geocerca_m":500.5,"evidencias.foto_max_px":"mucho",
        "jornada.entrada":"25:00","jornada.salida":"tarde","asistencia.radio_sitio_m":"","jornada.gracia_min":[1]}}
        """)
        XCTAssertEqual(p.radioGeocercaM, 500)
        XCTAssertEqual(p.fotoMaxPx, 1280)
        XCTAssertEqual(p.jornadaEntrada, "10:00")
        XCTAssertEqual(p.jornadaSalida, "18:00")
        XCTAssertEqual(p.radioSitioM, 300)
        XCTAssertEqual(p.graciaMin, 15)
    }

    func testUnaHoraMalEscritaNoSeCree() throws {
        let p = try parametros(#"{"parametros":{"jornada.entrada":"09:7","jornada.salida":"18:00:00"}}"#)
        XCTAssertEqual(p.jornadaEntrada, "10:00")
        XCTAssertEqual(p.jornadaSalida, "18:00")
    }

    func testUnNumeroComoTextoSeAcepta() throws {
        let p = try parametros(#"{"parametros":{"actividades.radio_geocerca_m":"750","evidencias.foto_calidad":"0,7"}}"#)
        XCTAssertEqual(p.radioGeocercaM, 750)
        XCTAssertEqual(p.fotoCalidad, 0.7, accuracy: 0.000_001)
    }

    func testUnNumeroDondeVaUnaHoraNoSirve() throws {
        let p = try parametros(#"{"parametros":{"jornada.entrada":9}}"#)
        XCTAssertEqual(p.jornadaEntrada, "10:00")
    }

    // MARK: Lectura de la respuesta

    func testSinObjetoParametrosLaSesionConservaLoQueTenia() throws {
        XCTAssertNil(ParametrosEmpresa.valores(desdeRespuesta: try respuesta(#"{"roleKey":"ceo"}"#)))
        XCTAssertNil(ParametrosEmpresa.valores(desdeRespuesta: try respuesta(#"{"parametros":[]}"#)))
        XCTAssertNil(ParametrosEmpresa.valores(desdeRespuesta: try respuesta(#"{"parametros":null}"#)))
    }

    func testUnObjetoVacioEsUnObjetoVacio() throws {
        let valores = try XCTUnwrap(ParametrosEmpresa.valores(desdeRespuesta: try respuesta(#"{"parametros":{}}"#)))
        XCTAssertTrue(valores.isEmpty)
    }

    func testSoloTextoYNumeroSonParametros() throws {
        let valores = try XCTUnwrap(ParametrosEmpresa.valores(desdeRespuesta: try respuesta("""
        {"parametros":{"a":"x","b":2,"c":{"d":1},"e":[1],"f":null}}
        """)))
        XCTAssertEqual(valores["a"], .texto("x"))
        XCTAssertEqual(valores["b"], .numero(2))
        XCTAssertNil(valores["c"])
        XCTAssertNil(valores["e"])
        XCTAssertNil(valores["f"])
    }

    // MARK: Sesión (Keychain)

    func testElValorSeGuardaYSeLeeComoJson() throws {
        let original: [String: ParametroValor] = ["jornada.entrada": .texto("09:00"), "actividades.radio_geocerca_m": .numero(800)]
        let data = try JSONEncoder().encode(original)
        let leido = try JSONDecoder().decode([String: ParametroValor].self, from: data)
        XCTAssertEqual(leido, original)
    }

    func testUnaSesionGuardadaAntesNoTraeParametros() throws {
        let viejo = #"""
        {"id":"7","nombre":"Valeria","email":"v@nexara.mx","token":"t","permissions":[],
        "isSuperAdmin":false,"isClient":false,"isBranchUser":false}
        """#
        let usuario = try JSONDecoder().decode(SessionUser.self, from: Data(viejo.utf8))
        XCTAssertNil(usuario.parametros)
        XCTAssertEqual(ParametrosEmpresa(usuario.parametros).radioGeocercaM, 500)
    }

    func testUnaSesionConParametrosLosConserva() throws {
        let nuevo = #"""
        {"id":"7","nombre":"Valeria","email":"v@nexara.mx","token":"t","permissions":[],
        "isSuperAdmin":false,"isClient":false,"isBranchUser":false,
        "parametros":{"actividades.radio_geocerca_m":800,"jornada.entrada":"09:00"}}
        """#
        let usuario = try JSONDecoder().decode(SessionUser.self, from: Data(nuevo.utf8))
        let p = ParametrosEmpresa(usuario.parametros)
        XCTAssertEqual(p.radioGeocercaM, 800)
        XCTAssertEqual(p.jornadaEntrada, "09:00")
    }

    // MARK: Consumidores con parámetros dados

    func testElRadioDeLaZonaDeLaEmpresaCambiaLaRegla() {
        // La regla pura recibe el radio: con 800 m, 700 m de distancia sigue dentro.
        XCTAssertFalse(ActivityGeofence.fueraDeZona(700, radioM: 800))
        XCTAssertTrue(ActivityGeofence.fueraDeZona(801, radioM: 800))
        XCTAssertTrue(ActivityGeofence.mensajeSalidaFueraDeZona(distancia: 900, radioM: 800).contains("el máximo es 800 m"))
    }
}
