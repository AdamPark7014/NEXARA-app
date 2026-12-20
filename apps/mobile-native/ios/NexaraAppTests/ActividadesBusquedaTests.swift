import XCTest
@testable import NexaraApp

// MARK: - Buscar y filtrar en Mis actividades y Mi equipo (tanda 1 de «funciones que faltan», 20-12-2026)
//
// La cifra tocada de la tira deja solo su lista, y el buscador pide todas las palabras sin distinguir mayúsculas ni
// acentos. Son reglas puras: no dependen de la pantalla ni de la red. Escritas sin Mac; las corre el trabajo
// «iOS · pruebas unitarias» del CI.

final class ActividadesBusquedaTests: XCTestCase {

    private func actividad(_ id: Int, _ campos: [String: Any] = [:]) throws -> MyActivityItem {
        var d: [String: Any] = ["id": id]
        for (clave, valor) in campos { d[clave] = valor }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(MyActivityItem.self, from: data)
    }

    private func persona(_ id: Int, _ nombre: String, puesto: String? = nil, email: String? = nil) throws -> TeamBoardUser {
        var d: [String: Any] = ["id": id, "nombre": nombre, "status": "activo"]
        if let puesto { d["puesto"] = puesto }
        if let email { d["email"] = email }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(TeamBoardUser.self, from: data)
    }

    // MARK: La tira de cifras

    func testSinCifraElegidaSeVeTodo() {
        XCTAssertEqual(ActividadesFiltro.partes(seleccion: nil), ActividadesFiltro.Partes(cola: true, seguimiento: true, hechas: true))
        // Una clave que no se conoce no esconde nada.
        XCTAssertEqual(ActividadesFiltro.partes(seleccion: "otra"), ActividadesFiltro.Partes(cola: true, seguimiento: true, hechas: true))
    }

    func testCadaCifraDejaSoloSuLista() {
        XCTAssertEqual(
            ActividadesFiltro.partes(seleccion: ActividadesUx.metricaPorHacer),
            ActividadesFiltro.Partes(cola: true, seguimiento: false, hechas: false)
        )
        XCTAssertEqual(
            ActividadesFiltro.partes(seleccion: ActividadesUx.metricaHechas),
            ActividadesFiltro.Partes(cola: false, seguimiento: false, hechas: true)
        )
        XCTAssertEqual(
            ActividadesFiltro.partes(seleccion: ActividadesUx.metricaSeguimiento),
            ActividadesFiltro.Partes(cola: false, seguimiento: true, hechas: false)
        )
    }

    func testTocarDosVecesLaMismaCifraLaSuelta() {
        XCTAssertEqual(ActividadesFiltro.alternar(nil, "hechas_hoy"), "hechas_hoy")
        XCTAssertNil(ActividadesFiltro.alternar("hechas_hoy", "hechas_hoy"))
        XCTAssertEqual(ActividadesFiltro.alternar("hechas_hoy", "por_hacer"), "por_hacer")
    }

    func testLaCifraElegidaSoloValeMientrasSigaEnLaTira() {
        let claves = ActividadesUx.metricas(porHacer: 2, urgentes: 0, hechasHoy: 1, seguimiento: 0).map { $0.clave }
        XCTAssertEqual(ActividadesFiltro.seleccionVigente("hechas_hoy", claves: claves), "hechas_hoy")
        // Sin seguimiento la cifra no existe: la elección se suelta sola.
        XCTAssertNil(ActividadesFiltro.seleccionVigente("seguimiento", claves: claves))
        XCTAssertNil(ActividadesFiltro.seleccionVigente(nil, claves: claves))
    }

    func testLosAvisosDeListaVaciaDicenQueHacer() {
        XCTAssertEqual(ActividadesFiltro.vacioDe(seleccion: "hechas_hoy").titulo, "Aún no terminas ninguna hoy")
        XCTAssertEqual(ActividadesFiltro.vacioDe(seleccion: "seguimiento").titulo, "Nada en seguimiento")
        XCTAssertEqual(ActividadesFiltro.vacioDe(seleccion: "por_hacer").titulo, "Nada por atender")
        XCTAssertFalse(ActividadesFiltro.vacioDe(seleccion: nil).detalle.isEmpty)
    }

    // MARK: Buscador

    func testElBuscadorSaleConCuatroRenglonesOSiHayAlgoEscrito() {
        XCTAssertFalse(ActividadesFiltro.muestraBuscador(total: 3, consulta: ""))
        XCTAssertTrue(ActividadesFiltro.muestraBuscador(total: 4, consulta: ""))
        // Una búsqueda que deja pocos resultados no esconde el campo en el que se escribió.
        XCTAssertTrue(ActividadesFiltro.muestraBuscador(total: 1, consulta: "luz"))
        XCTAssertFalse(ActividadesFiltro.muestraBuscador(total: 1, consulta: "   "))
    }

    func testBuscarNoDistingueMayusculasNiAcentos() throws {
        let a = try actividad(1, ["titulo": "Revisión de cámaras", "cliente": "Clínica Santa Elena", "anNumber": "AN-0156"])
        XCTAssertTrue(ActividadesFiltro.coincide(a, "REVISION"))
        XCTAssertTrue(ActividadesFiltro.coincide(a, "clinica"))
        XCTAssertTrue(ActividadesFiltro.coincide(a, "an-0156"))
        XCTAssertFalse(ActividadesFiltro.coincide(a, "hotel"))
    }

    func testBuscarPideTodasLasPalabrasEnCualquierOrden() throws {
        let a = try actividad(1, ["titulo": "Cambiar NVR", "cliente": "Hotel Real", "proyecto": "Torre Norte"])
        XCTAssertTrue(ActividadesFiltro.coincide(a, "nvr hotel"))
        XCTAssertTrue(ActividadesFiltro.coincide(a, "torre   real"))
        XCTAssertFalse(ActividadesFiltro.coincide(a, "nvr clinica"))
    }

    func testSinConsultaTodoCoincide() throws {
        let lista = [try actividad(1, ["titulo": "A"]), try actividad(2, ["titulo": "B"])]
        XCTAssertEqual(ActividadesFiltro.buscar(lista, "").map { $0.id }, [1, 2])
        XCTAssertEqual(ActividadesFiltro.buscar(lista, "   ").map { $0.id }, [1, 2])
        XCTAssertEqual(ActividadesFiltro.buscar(lista, "b").map { $0.id }, [2])
        XCTAssertEqual(ActividadesFiltro.buscar(lista, "zzz").map { $0.id }, [])
    }

    func testBuscarPersonasPorNombrePuestoOCorreo() throws {
        let equipo = [
            try persona(1, "Valeria Núñez", puesto: "Ingeniera de campo", email: "valeria@nexara.mx"),
            try persona(2, "Diego Ramírez", puesto: "Técnico", email: nil),
            try persona(3, "Óscar Pérez", puesto: nil, email: "oscar@nexara.mx"),
        ]
        XCTAssertEqual(ActividadesFiltro.buscar(equipo, "valeria").map { $0.id }, [1])
        XCTAssertEqual(ActividadesFiltro.buscar(equipo, "tecnico").map { $0.id }, [2])
        XCTAssertEqual(ActividadesFiltro.buscar(equipo, "oscar nexara").map { $0.id }, [3])
        XCTAssertEqual(ActividadesFiltro.buscar(equipo, "ramirez").map { $0.id }, [2])
        XCTAssertEqual(ActividadesFiltro.buscar(equipo, "").map { $0.id }, [1, 2, 3])
        XCTAssertEqual(ActividadesFiltro.buscar(equipo, "nadie").map { $0.id }, [])
    }
}
