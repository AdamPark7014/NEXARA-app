import XCTest
@testable import NexaraApp

/// Traslados con ruta: la línea del mapa, el pasaje, los pasos y el aviso de desvío. Mismos casos que
/// `TrayectoRutaRulesTest.kt` de Android.
final class TrayectoRutaTests: XCTestCase {
    private typealias R = TrayectoRutaRules

    private func tramo(_ json: String) throws -> ActivityTrayecto {
        try JSONDecoder().decode(ActivityTrayecto.self, from: Data(json.utf8))
    }

    func testDecodificaLaPolilineaDeEjemploDeGoogle() {
        let puntos = R.decodificar("_p~iF~ps|U_ulLnnqC_mqNvxq`@")
        XCTAssertEqual(puntos, [
            .init(lat: 38.5, lng: -120.2), .init(lat: 40.7, lng: -120.95), .init(lat: 43.252, lng: -126.453),
        ])
    }

    func testPolilineaVaciaORotaNoDibujaNada() {
        for rota in [nil, "", "   ", "_p~iF~ps|U_ulL"] as [String?] {
            XCTAssertTrue(R.decodificar(rota).isEmpty)
        }
    }

    func testResumenConCaminataSoloEnTransporte() {
        var ruta = RutaTrayecto(modo: "TRANSPORTE", minutos: 35, km: 4.24, caminataMin: 12)
        XCTAssertEqual(R.resumen(ruta), "35 min · 4.2 km · caminas 12 min")
        ruta.modo = "AUTO"
        XCTAssertEqual(R.resumen(ruta), "35 min · 4.2 km")
        XCTAssertEqual(R.resumen(RutaTrayecto(modo: "AUTO", minutos: 65, km: 0.8)), "1 h 5 min · 800 m")
    }

    func testPasajeDiceMontoCamionesYDeDondeSalio() {
        var ruta = RutaTrayecto(modo: "TRANSPORTE", pasaje: PasajeRuta(monto: 17, fuente: "tarifa", abordajes: 2))
        XCTAssertEqual(R.pasaje(ruta), "Pasaje $17 · 2 camiones · tarifa de la empresa")
        ruta.pasaje = PasajeRuta(monto: 8.5, fuente: "google", abordajes: 1)
        XCTAssertEqual(R.pasaje(ruta), "Pasaje $8.50 · 1 camión · tarifa de Google")
        ruta.pasaje = PasajeRuta(monto: 0)
        XCTAssertNil(R.pasaje(ruta))
        ruta = RutaTrayecto(modo: "AUTO", pasaje: PasajeRuta(monto: 17))
        XCTAssertNil(R.pasaje(ruta))
    }

    func testAvisaCuandoLaRutaEsAproximada() {
        XCTAssertEqual(R.avisoAproximada(RutaTrayecto(aproximada: true))?.hasPrefix("Ruta aproximada"), true)
        XCTAssertNil(R.avisoAproximada(RutaTrayecto(aproximada: false)))
    }

    func testPasosUsanElTextoDeLaApiOUnoMinimo() {
        XCTAssertEqual(R.textoPaso(PasoRuta(tipo: "CAMION", texto: " Toma L2 en Paseo Bravo ")), "Toma L2 en Paseo Bravo")
        XCTAssertEqual(
            R.textoPaso(PasoRuta(tipo: "CAMION", linea: "L2", sube: "Paseo Bravo", baja: "CAPU")),
            "Toma L2 en Paseo Bravo y baja en CAPU"
        )
        XCTAssertEqual(R.textoPaso(PasoRuta(tipo: "CAMION", texto: "")), "Toma el camión")
        XCTAssertEqual(R.textoPaso(PasoRuta(tipo: "CAMINAR", minutos: 4)), "Camina 4 min")
        XCTAssertEqual(R.textoPaso(PasoRuta(tipo: "AUTO", minutos: 20)), "Maneja 20 min")
        XCTAssertEqual(R.icono(PasoRuta()), "car")
    }

    func testAvisoDeDesvioSoloFueraDeLaRuta() {
        XCTAssertNil(R.avisoDesvio(nil))
        XCTAssertNil(R.avisoDesvio(DesvioRuta(metros: 120, fuera: false)))
        XCTAssertEqual(R.avisoDesvio(DesvioRuta(metros: 420.4, fuera: true)), "Te saliste de la ruta: vas a 420 m de ella.")
        XCTAssertEqual(R.avisoDesvio(DesvioRuta(metros: 1500, fuera: true)), "Te saliste de la ruta: vas a 1.5 km de ella.")
        XCTAssertEqual(R.avisoDesvio(DesvioRuta(fuera: true)), "Te saliste de la ruta.")
    }

    func testTramoCerradoDiceElPasajeEnViaticosYElDesvio() throws {
        let completo = try tramo(#"""
        {"id": 1, "modo": "TRANSPORTE", "pasaje": 17, "viaticoId": 9, "desviado": true, "desvioMaxM": 512.6}
        """#)
        XCTAssertEqual(R.extrasDeTramo(completo), [
            "Pasaje $17 · ya está en tus viáticos por comprobar", "Se salió de la ruta (hasta 513 m)",
        ])
        XCTAssertEqual(R.extrasDeTramo(try tramo(#"{"id": 1, "modo": "TRANSPORTE", "pasaje": 17}"#)), ["Pasaje $17"])
        XCTAssertTrue(R.extrasDeTramo(try tramo(#"{"id": 2}"#)).isEmpty)
    }

    func testEnCaminoHayRutaConPasosOConLinea() throws {
        XCTAssertFalse(R.tieneRuta(try tramo(#"{"id": 1, "pasos": [], "polilinea": " "}"#)))
        XCTAssertFalse(R.tieneRuta(try tramo(#"{"id": 1, "pasos": null}"#)))
        XCTAssertTrue(R.tieneRuta(try tramo(#"{"id": 1, "pasos": [{"tipo": "CAMINAR"}]}"#)))
        XCTAssertEqual(
            R.pasajeEnCamino(try tramo(#"{"id": 1, "modo": "TRANSPORTE", "pasaje": 17}"#)),
            "Pasaje $17: se manda a tus viáticos al llegar"
        )
    }
}
