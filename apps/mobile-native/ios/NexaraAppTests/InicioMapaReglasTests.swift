import XCTest
@testable import NexaraApp

/// Las reglas del mapa de Inicio (A1 «Obra», 20-12-2026): qué punto vale, de dónde sale el destino de «Ahora» y cómo
/// se encuadra el mapa. Sin MapKit ni pantalla. Espejo de `InicioMapaReglasTest.kt` de Android.
final class InicioMapaReglasTests: XCTestCase {

    // MARK: Punto válido

    func testPuntoValidoConCoordenadasNormales() {
        XCTAssertEqual(InicioMapaReglas.punto(lat: 19.0432, lng: -98.1981), InicioMapaReglas.Punto(lat: 19.0432, lng: -98.1981))
    }

    func testPuntoLosLimitesDelGloboSiValen() {
        XCTAssertNotNil(InicioMapaReglas.punto(lat: 90, lng: 180))
        XCTAssertNotNil(InicioMapaReglas.punto(lat: -90, lng: -180))
    }

    func testPuntoCeroCeroNoVale() {
        XCTAssertNil(InicioMapaReglas.punto(lat: 0, lng: 0))
    }

    func testPuntoConUnSoloCeroSiVale() {
        // El ecuador o el meridiano de Greenwich son lugares reales; solo (0, 0) es «no hay dato».
        XCTAssertNotNil(InicioMapaReglas.punto(lat: 0, lng: -98.19))
        XCTAssertNotNil(InicioMapaReglas.punto(lat: 19.04, lng: 0))
    }

    func testPuntoFueraDeRangoNoVale() {
        XCTAssertNil(InicioMapaReglas.punto(lat: 90.0001, lng: -98))
        XCTAssertNil(InicioMapaReglas.punto(lat: -91, lng: -98))
        XCTAssertNil(InicioMapaReglas.punto(lat: 19, lng: 180.5))
        XCTAssertNil(InicioMapaReglas.punto(lat: 19, lng: -181))
    }

    func testPuntoNoFinitoONuloNoVale() {
        XCTAssertNil(InicioMapaReglas.punto(lat: .nan, lng: -98))
        XCTAssertNil(InicioMapaReglas.punto(lat: 19, lng: .infinity))
        XCTAssertNil(InicioMapaReglas.punto(lat: nil, lng: -98))
        XCTAssertNil(InicioMapaReglas.punto(lat: 19, lng: nil))
    }

    // MARK: Destino del detalle

    func testDestinoDelDetalleConNumeros() {
        let detalle: [String: Any] = ["id": 5142, "destino": ["direccion": "Av. Juárez 12, Puebla", "lat": 19.05, "lng": -98.2]]
        let destino = InicioMapaReglas.destino(desde: detalle)
        XCTAssertEqual(destino?.punto, InicioMapaReglas.Punto(lat: 19.05, lng: -98.2))
        XCTAssertEqual(destino?.direccion, "Av. Juárez 12, Puebla")
    }

    func testDestinoTolerarNumerosComoTexto() {
        let detalle: [String: Any] = ["destino": ["lat": "19.05", "lng": "-98.2"]]
        XCTAssertEqual(InicioMapaReglas.destino(desde: detalle)?.punto, InicioMapaReglas.Punto(lat: 19.05, lng: -98.2))
    }

    func testDestinoSinDireccionNoLaInventa() {
        let detalle: [String: Any] = ["destino": ["lat": 19.05, "lng": -98.2]]
        XCTAssertNil(InicioMapaReglas.destino(desde: detalle)?.direccion)
        let vacia: [String: Any] = ["destino": ["direccion": "   ", "lat": 19.05, "lng": -98.2]]
        XCTAssertNil(InicioMapaReglas.destino(desde: vacia)?.direccion)
    }

    func testDestinoAusenteOSinCoordenadasNoHayMapa() {
        XCTAssertNil(InicioMapaReglas.destino(desde: ["id": 1]))
        XCTAssertNil(InicioMapaReglas.destino(desde: ["destino": NSNull()]))
        XCTAssertNil(InicioMapaReglas.destino(desde: ["destino": ["direccion": "Calle 5"]]))
        XCTAssertNil(InicioMapaReglas.destino(desde: ["destino": ["lat": 19.05]]))
        XCTAssertNil(InicioMapaReglas.destino(desde: ["destino": ["lat": 0, "lng": 0]]))
        XCTAssertNil(InicioMapaReglas.destino(desde: ["destino": ["lat": 190, "lng": -98]]))
    }

    // MARK: Posición propia

    func testPosicionPropiaSinCoordenadasNoSale() {
        XCTAssertNil(InicioMapaReglas.posicionPropia(nil))
    }

    func testPosicionPropiaRecienteSale() {
        let coords = DeviceCoords(latitude: 19.04, longitude: -98.19, accuracyM: 10, fixAgeMs: 30_000)
        XCTAssertEqual(InicioMapaReglas.posicionPropia(coords), InicioMapaReglas.Punto(lat: 19.04, lng: -98.19))
    }

    func testPosicionPropiaSinAntiguedadConocidaSale() {
        let coords = DeviceCoords(latitude: 19.04, longitude: -98.19)
        XCTAssertNotNil(InicioMapaReglas.posicionPropia(coords))
    }

    func testPosicionPropiaViejaYaNoDiceDondeEstas() {
        let vieja = DeviceCoords(latitude: 19.04, longitude: -98.19, fixAgeMs: InicioMapaReglas.Medidas.edadMaximaPosicionMs + 1)
        XCTAssertNil(InicioMapaReglas.posicionPropia(vieja))
        let justa = DeviceCoords(latitude: 19.04, longitude: -98.19, fixAgeMs: InicioMapaReglas.Medidas.edadMaximaPosicionMs)
        XCTAssertNotNil(InicioMapaReglas.posicionPropia(justa))
    }

    func testPosicionPropiaSimuladaNoSale() {
        XCTAssertNil(InicioMapaReglas.posicionPropia(DeviceCoords(latitude: 19.04, longitude: -98.19, mock: true, fixAgeMs: 100)))
    }

    func testEnElSitioDebajoDe80Metros() {
        let lugar = InicioMapaReglas.Punto(lat: 19.0414, lng: -98.2063)
        // ~22 m al norte (0.0002° de latitud).
        let cerca = InicioMapaReglas.Punto(lat: 19.0416, lng: -98.2063)
        // ~220 m al norte.
        let lejos = InicioMapaReglas.Punto(lat: 19.0434, lng: -98.2063)
        XCTAssertTrue(InicioMapaReglas.enElSitio(lugar: lugar, propia: cerca))
        XCTAssertFalse(InicioMapaReglas.enElSitio(lugar: lugar, propia: lejos))
        XCTAssertFalse(InicioMapaReglas.enElSitio(lugar: lugar, propia: nil))
    }

    func testDistanciaEntreDosPuntosEsLaDeLaTierra() {
        let a = InicioMapaReglas.Punto(lat: 19.0, lng: -98.0)
        let b = InicioMapaReglas.Punto(lat: 19.01, lng: -98.0)
        // 0.01° de latitud ≈ 1,112 m.
        XCTAssertEqual(InicioMapaReglas.distanciaM(a, b), 1_112, accuracy: 5)
        XCTAssertEqual(InicioMapaReglas.distanciaM(a, a), 0, accuracy: 0.001)
    }

    func testPosicionPropiaCeroCeroNoSale() {
        XCTAssertNil(InicioMapaReglas.posicionPropia(DeviceCoords(latitude: 0, longitude: 0, fixAgeMs: 100)))
    }

    // MARK: Encuadre

    func testEncuadreSinPuntosNoHay() {
        XCTAssertNil(InicioMapaReglas.encuadre([], minimoMetros: 700))
    }

    func testEncuadreSoloElLugarAbarcaAlMenosSetecientosMetros() throws {
        let lugar = InicioMapaReglas.Punto(lat: 19.0, lng: -98.2)
        let e = InicioMapaReglas.encuadreAhora(lugar: lugar, propia: nil)
        XCTAssertEqual(e.centroLat, 19.0, accuracy: 1e-9)
        XCTAssertEqual(e.centroLng, -98.2, accuracy: 1e-9)
        // 700 m de alto ≈ 0.00629° de latitud.
        XCTAssertEqual(e.deltaLat, 700.0 / 111_320.0, accuracy: 1e-6)
        // La longitud se corrige por la latitud: los grados de longitud valen menos al alejarse del ecuador.
        XCTAssertGreaterThan(e.deltaLng, e.deltaLat)
        XCTAssertEqual(e.deltaLng, e.deltaLat / cos(19.0 * Double.pi / 180), accuracy: 1e-6)
    }

    func testEncuadreConLugarYPosicionPropiaLosContieneConMargen() {
        let lugar = InicioMapaReglas.Punto(lat: 19.06, lng: -98.20)
        let propia = InicioMapaReglas.Punto(lat: 19.04, lng: -98.18)
        let e = InicioMapaReglas.encuadreAhora(lugar: lugar, propia: propia)
        XCTAssertEqual(e.centroLat, 19.05, accuracy: 1e-9)
        XCTAssertEqual(e.centroLng, -98.19, accuracy: 1e-9)
        // 0.02° de separación con el margen de 1.8: el mapa abarca más que los dos puntos.
        XCTAssertEqual(e.deltaLat, 0.02 * 1.8, accuracy: 1e-9)
        XCTAssertEqual(e.deltaLng, 0.02 * 1.8, accuracy: 1e-9)
    }

    func testEncuadreDeDosPuntosMuyCercanosNoPasaDelMinimo() {
        let a = InicioMapaReglas.Punto(lat: 19.0, lng: -98.2)
        let b = InicioMapaReglas.Punto(lat: 19.0001, lng: -98.2001)
        let e = InicioMapaReglas.encuadreAhora(lugar: a, propia: b)
        XCTAssertEqual(e.deltaLat, 700.0 / 111_320.0, accuracy: 1e-6)
    }

    func testEncuadreTieneTopeParaPuntosEnLadosOpuestosDelMundo() {
        let a = InicioMapaReglas.Punto(lat: 80, lng: -170)
        let b = InicioMapaReglas.Punto(lat: -80, lng: 170)
        let e = InicioMapaReglas.encuadre([a, b], minimoMetros: 700)
        XCTAssertEqual(e?.deltaLat, 120)
        XCTAssertEqual(e?.deltaLng, 300)
    }

    func testEncuadreDelEquipoNuncaPasaDelZoomDeCalle() throws {
        let una = personaEnCampo(id: 1, lat: 19.04, lng: -98.19)
        let e = try XCTUnwrap(InicioMapaReglas.encuadreEquipo([una]))
        XCTAssertEqual(e.deltaLat, InicioMapaReglas.Medidas.metrosMinimosEquipo / 111_320.0, accuracy: 1e-6)
        XCTAssertNil(InicioMapaReglas.encuadreEquipo([]))
    }

    func testEncuadreDelEquipoContieneATodos() throws {
        let personas = [
            personaEnCampo(id: 1, lat: 19.00, lng: -98.30),
            personaEnCampo(id: 2, lat: 19.10, lng: -98.10),
        ]
        let e = try XCTUnwrap(InicioMapaReglas.encuadreEquipo(personas))
        XCTAssertEqual(e.centroLat, 19.05, accuracy: 1e-9)
        XCTAssertEqual(e.centroLng, -98.20, accuracy: 1e-9)
        XCTAssertGreaterThanOrEqual(e.deltaLat, 0.10)
        XCTAssertGreaterThanOrEqual(e.deltaLng, 0.20)
    }

    // MARK: Equipo en campo (dirección)

    func testEquipoEnCampoSoloConPuntoYSinQuienConsulta() {
        let filas = [
            GpsTeamLocation(raw: ["id": 1, "usuarioId": 101, "latitud": 19.04, "longitud": -98.2, "estaActivo": true,
                                  "usuario": ["nombre": "Mariana López Herrera"]]),
            GpsTeamLocation(raw: ["id": 2, "usuarioId": 108, "latitud": 19.05, "longitud": -98.21,
                                  "usuario": ["nombre": "Luis Fernando Torres"]]),
            GpsTeamLocation(raw: ["id": 3, "usuarioId": 109, "usuario": ["nombre": "Sin punto"]]),
            GpsTeamLocation(raw: ["id": 4, "usuarioId": 110, "latitud": 0, "longitud": 0]),
        ]
        XCTAssertEqual(InicioMapaReglas.equipoEnCampo(filas, excluyendo: 108).map(\.id), [101])
        XCTAssertEqual(Set(InicioMapaReglas.equipoEnCampo(filas, excluyendo: nil).map(\.id)), [101, 108])
        XCTAssertTrue(InicioMapaReglas.equipoEnCampo([], excluyendo: nil).isEmpty)
    }

    func testAtencionDelPinSalDeLasExcepcionesYaCalculadas() throws {
        func persona(_ id: Int) throws -> TeamBoardUser {
            try JSONDecoder().decode(TeamBoardUser.self, from: Data(#"{"id":\#(id),"nombre":"Persona \#(id)"}"#.utf8))
        }
        let excepciones = [
            InicioV2Rules.Excepcion(persona: try persona(1), motivo: .atrasada, detalle: nil),
            InicioV2Rules.Excepcion(persona: try persona(2), motivo: .sinActividad, detalle: nil),
            InicioV2Rules.Excepcion(persona: try persona(3), motivo: .sinEntrada, detalle: nil),
        ]
        let atencion = InicioMapaReglas.atencion(excepciones)
        XCTAssertEqual(atencion[1], .atrasada)
        XCTAssertEqual(atencion[2], .sinActividad)
        // «Sin entrada» y quien no está en la lista no llevan punto de color.
        XCTAssertNil(atencion[3])
        XCTAssertNil(atencion[99])
        XCTAssertTrue(InicioMapaReglas.atencion([]).isEmpty)
    }

    // MARK: Textos

    func testTextosDelMapa() {
        XCTAssertEqual(InicioMapaReglas.enCampoTexto(3), "3 en jornada")
        XCTAssertEqual(InicioMapaReglas.etiquetaMapaEquipo(1), "Mapa del equipo: 1 en jornada")
        XCTAssertEqual(InicioMapaReglas.etiquetaComoLlegar(lugar: "Clínica Santa Elena"), "Cómo llegar a Clínica Santa Elena")
        XCTAssertEqual(InicioMapaReglas.etiquetaComoLlegar(lugar: nil), "Cómo llegar")
        XCTAssertEqual(InicioMapaReglas.etiquetaComoLlegar(lugar: "  "), "Cómo llegar")
    }

    // MARK: Ayuda

    private func personaEnCampo(id: Int, lat: Double, lng: Double) -> MapaEquipoRules.Persona {
        MapaEquipoRules.Persona(id: id, nombre: "Persona \(id)", avatarUrl: nil, lat: lat, lng: lng, activo: true)
    }
}
