import XCTest
@testable import NexaraApp

// MARK: - «Anteriores» en Actividades y «Llamar» en Mi equipo (tanda 2 de «funciones que faltan», 20-12-2026)
//
// «Anteriores» pide `GET me/activities?from=&to=&page=&limit=` (últimos 30 días, de a 20, con «Ver más»): el rango por
// omisión, la consulta, las páginas y la lectura del bloque `anteriores` son reglas puras. «Llamar» necesita que
// `TeamBoardUser` lea `telefono` sin tumbar la pizarra si falta o viene raro. Escritas sin Mac; las corre el trabajo
// «iOS · pruebas unitarias» del CI.

final class ActividadesAnterioresTests: XCTestCase {

    private func fecha(_ iso: String) -> Date {
        ISO8601DateFormatter().date(from: iso) ?? Date(timeIntervalSince1970: 0)
    }

    private func actividad(_ id: Int, _ campos: [String: Any] = [:]) throws -> MyActivityItem {
        var d: [String: Any] = ["id": id]
        for (clave, valor) in campos { d[clave] = valor }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(MyActivityItem.self, from: data)
    }

    private func persona(_ campos: [String: Any]) throws -> TeamBoardUser {
        var d: [String: Any] = ["id": 5, "nombre": "Ana Ruiz", "status": "activo"]
        for (clave, valor) in campos { d[clave] = valor }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(TeamBoardUser.self, from: data)
    }

    // MARK: El rango por omisión

    func testPorOmisionSonLosUltimos30DiasHoyIncluido() {
        // 12:00 en México del 20-dic-2026.
        let rango = ActividadesAnteriores.rangoPorOmision(hoy: fecha("2026-12-20T18:00:00Z"))
        XCTAssertEqual(rango, ActividadesAnteriores.Rango(from: "2026-11-21", to: "2026-12-20"))
    }

    func testElDiaEsElDeMexicoNoElDelTelefono() {
        // 21:00 del 20-dic en México ya es 21-dic en UTC: «hoy» sigue siendo el 20.
        let rango = ActividadesAnteriores.rangoPorOmision(hoy: fecha("2026-12-21T03:00:00Z"))
        XCTAssertEqual(rango.to, "2026-12-20")
        XCTAssertEqual(rango.from, "2026-11-21")
    }

    func testCruzaElFinDeAnio() {
        let rango = ActividadesAnteriores.rangoPorOmision(hoy: fecha("2027-01-10T18:00:00Z"))
        XCTAssertEqual(rango, ActividadesAnteriores.Rango(from: "2026-12-12", to: "2027-01-10"))
    }

    func testCruzaUnFebreroBisiesto() {
        let rango = ActividadesAnteriores.rangoPorOmision(hoy: fecha("2028-03-15T18:00:00Z"))
        XCTAssertEqual(rango, ActividadesAnteriores.Rango(from: "2028-02-15", to: "2028-03-15"))
    }

    func testLosDiasPorOmisionSon30YLaPaginaEs20() {
        XCTAssertEqual(ActividadesAnteriores.diasPorOmision, 30)
        XCTAssertEqual(ActividadesAnteriores.limitePorOmision, 20)
        XCTAssertEqual(ActividadesAnteriores.limiteMaximo, 100)
    }

    // MARK: La consulta

    func testLaConsultaLlevaRangoPaginaYLimite() {
        let rango = ActividadesAnteriores.Rango(from: "2026-11-21", to: "2026-12-20")
        XCTAssertEqual(
            ActividadesAnteriores.query(rango: rango, page: 2),
            ["from": "2026-11-21", "to": "2026-12-20", "page": "2", "limit": "20"]
        )
    }

    func testLaPaginaYElLimiteSeAcotanComoLoHaceElApi() {
        let rango = ActividadesAnteriores.Rango(from: "2026-11-21", to: "2026-12-20")
        let abajo = ActividadesAnteriores.query(rango: rango, page: 0, limit: 0)
        XCTAssertEqual(abajo["page"], "1")
        XCTAssertEqual(abajo["limit"], "1")
        let arriba = ActividadesAnteriores.query(rango: rango, page: 3, limit: 500)
        XCTAssertEqual(arriba["page"], "3")
        XCTAssertEqual(arriba["limit"], "100")
    }

    // MARK: «Ver más»

    func testHayMasMientrasFalteUnaPagina() {
        XCTAssertTrue(ActividadesAnteriores.hayMas(pagina: 1, totalPaginas: 3))
        XCTAssertTrue(ActividadesAnteriores.hayMas(pagina: 2, totalPaginas: 3))
        XCTAssertFalse(ActividadesAnteriores.hayMas(pagina: 3, totalPaginas: 3))
        XCTAssertFalse(ActividadesAnteriores.hayMas(pagina: 1, totalPaginas: 1))
        XCTAssertFalse(ActividadesAnteriores.hayMas(pagina: 0, totalPaginas: 0))
    }

    func testCuantasFaltanNuncaEsNegativo() {
        XCTAssertEqual(ActividadesAnteriores.restantes(total: 45, cargadas: 20), 25)
        XCTAssertEqual(ActividadesAnteriores.restantes(total: 45, cargadas: 45), 0)
        XCTAssertEqual(ActividadesAnteriores.restantes(total: 3, cargadas: 5), 0)
    }

    func testElBotonDiceCuantasFaltan() {
        XCTAssertEqual(ActividadesAnteriores.textoVerMas(restantes: 25), "Ver más (25)")
        XCTAssertEqual(ActividadesAnteriores.textoVerMas(restantes: 0), "Ver más")
    }

    func testAgregarUnaPaginaNoRepiteFilasYConservaElOrden() throws {
        let primera = [try actividad(10), try actividad(9), try actividad(8)]
        // Entre una página y otra algo se cerró y el corte se movió: la 8 llega de nuevo.
        let segunda = [try actividad(8), try actividad(7), try actividad(6)]
        let unidas = ActividadesAnteriores.fusionar(primera, segunda)
        XCTAssertEqual(unidas.map { $0.id }, [10, 9, 8, 7, 6])
        XCTAssertEqual(ActividadesAnteriores.fusionar([], primera).map { $0.id }, [10, 9, 8])
        XCTAssertEqual(ActividadesAnteriores.fusionar(primera, []).map { $0.id }, [10, 9, 8])
    }

    // MARK: Lo que dice la pantalla

    func testElTotalConSuSingularYPlural() {
        XCTAssertEqual(ActividadesAnteriores.textoTotal(1), "1 actividad cerrada")
        XCTAssertEqual(ActividadesAnteriores.textoTotal(0), "0 actividades cerradas")
        XCTAssertEqual(ActividadesAnteriores.textoTotal(37), "37 actividades cerradas")
    }

    func testElRangoSeEscribeEnDiasLegibles() {
        let texto = ActividadesAnteriores.textoRango(ActividadesAnteriores.Rango(from: "2026-11-21", to: "2026-12-20"))
        XCTAssertTrue(texto.contains(" al "))
        XCTAssertTrue(texto.hasPrefix("21"))
        XCTAssertFalse(texto.contains("2026-"), "nunca ISO")
    }

    func testElAccesoDiceLosDiasPorOmision() {
        XCTAssertEqual(ActividadesAnteriores.textoAcceso, "Lo que cerraste en los últimos 30 días")
    }

    func testElContextoDeCadaFila() throws {
        let conCliente = try actividad(1, ["cliente": "Clínica Santa Elena", "anNumber": "AN-0156", "proyecto": "Ignorado"])
        XCTAssertEqual(ActividadesAnteriores.contexto(conCliente), "Clínica Santa Elena · AN-0156")
        let soloProyecto = try actividad(2, ["proyecto": "Cableado nave 2", "cliente": "  "])
        XCTAssertEqual(ActividadesAnteriores.contexto(soloProyecto), "Cableado nave 2")
        let soloFolio = try actividad(3, ["anNumber": "AN-0200"])
        XCTAssertEqual(ActividadesAnteriores.contexto(soloFolio), "AN-0200")
        XCTAssertEqual(ActividadesAnteriores.contexto(try actividad(4)), "")
    }

    func testCuandoSeCerroEnHoraDeMexico() throws {
        let ahora = fecha("2026-12-20T18:00:00Z")
        // 18:11 UTC = 12:11 en México.
        let ayer = try actividad(1, ["fechaFinalizacion": "2026-12-19T18:11:00.000Z", "estatus": "Finalizada"])
        XCTAssertEqual(ActividadesAnteriores.cierreTexto(ayer, ahora: ahora), "ayer 12:11")
        let hoy = try actividad(2, ["fechaFinalizacion": "2026-12-20T17:05:00.000Z", "estatus": "Finalizada"])
        XCTAssertEqual(ActividadesAnteriores.cierreTexto(hoy, ahora: ahora), "hoy 11:05")
    }

    func testUnaNoCumplidaDiceSuEstadoEnVezDeUnaFecha() throws {
        let ahora = fecha("2026-12-20T18:00:00Z")
        let noCumplida = try actividad(1, ["estatus": "No cumplida"])
        XCTAssertEqual(ActividadesAnteriores.cierreTexto(noCumplida, ahora: ahora), "No cumplida")
        XCTAssertEqual(ActividadesAnteriores.estadoAparte(noCumplida), "No cumplida")
    }

    func testTerminadaNoRepiteSuEstado() throws {
        let terminada = try actividad(1, ["estatus": "Finalizada", "fechaFinalizacion": "2026-12-19T18:11:00.000Z"])
        XCTAssertNil(ActividadesAnteriores.estadoAparte(terminada))
    }

    // MARK: Leer la respuesta

    func testLeeElBloqueAnteriores() throws {
        let json: [String: Any] = [
            "canReorder": false, "canSelfAssign": false,
            "open": [Any](), "seguimiento": [Any](), "doneToday": [Any](), "noCumplidas": [Any](),
            "anteriores": [
                "from": "2026-11-21", "to": "2026-12-20", "page": 2, "limit": 20, "total": 45, "totalPages": 3,
                "data": [["id": 31, "titulo": "Cambiar cámara", "estatus": "Finalizada"], ["id": 30]],
            ] as [String: Any],
        ]
        let data = try JSONSerialization.data(withJSONObject: json)
        let respuesta = try JSONDecoder().decode(MyActivitiesAnterioresRespuesta.self, from: data)
        let a = try XCTUnwrap(respuesta.anteriores)
        XCTAssertEqual(a.from, "2026-11-21")
        XCTAssertEqual(a.to, "2026-12-20")
        XCTAssertEqual(a.page, 2)
        XCTAssertEqual(a.limit, 20)
        XCTAssertEqual(a.total, 45)
        XCTAssertEqual(a.totalPages, 3)
        XCTAssertEqual(a.data.map { $0.id }, [31, 30])
        XCTAssertEqual(a.data.first?.titulo, "Cambiar cámara")
    }

    func testSinElBloqueAnterioresNoHayNada() throws {
        // Una API anterior, o la demo, contesta la forma de siempre: no se inventa nada con la cola de hoy.
        let data = try JSONSerialization.data(withJSONObject: ["open": [["id": 1]], "doneToday": [Any]()] as [String: Any])
        let respuesta = try JSONDecoder().decode(MyActivitiesAnterioresRespuesta.self, from: data)
        XCTAssertNil(respuesta.anteriores)
        let vacia = try JSONDecoder().decode(MyActivitiesAnterioresRespuesta.self, from: Data("{}".utf8))
        XCTAssertNil(vacia.anteriores)
    }

    func testUnNumeroQueFaltaNoTumbaLaPagina() throws {
        let json: [String: Any] = ["anteriores": ["data": [["id": 5]]] as [String: Any]]
        let data = try JSONSerialization.data(withJSONObject: json)
        let a = try XCTUnwrap(JSONDecoder().decode(MyActivitiesAnterioresRespuesta.self, from: data).anteriores)
        XCTAssertEqual(a.page, 1)
        XCTAssertEqual(a.totalPages, 1)
        XCTAssertEqual(a.total, 0)
        XCTAssertEqual(a.limit, ActividadesAnteriores.limitePorOmision)
        XCTAssertEqual(a.data.map { $0.id }, [5])
        XCTAssertFalse(ActividadesAnteriores.hayMas(pagina: a.page, totalPaginas: a.totalPages))
    }

    // MARK: «Llamar» en Mi equipo: el teléfono de la persona

    func testLaPersonaTraeSuTelefono() throws {
        let ana = try persona(["telefono": "222 123 4567"])
        XCTAssertEqual(ana.telefono, "222 123 4567")
        XCTAssertNotNil(ContactoRules.urlLlamar(ana.telefono))
    }

    func testSinTelefonoNoHayQueLlamar() throws {
        let sin = try persona([:])
        XCTAssertNil(sin.telefono)
        XCTAssertNil(ContactoRules.urlLlamar(sin.telefono))
        let nulo = try persona(["telefono": NSNull()])
        XCTAssertNil(nulo.telefono)
    }

    func testUnTelefonoRaroNoTumbaLaPizarra() throws {
        // Un dato de otro tipo deja la ficha sin «Llamar», no sin persona.
        let raro = try persona(["telefono": ["x": 1]])
        XCTAssertNil(raro.telefono)
        XCTAssertEqual(raro.nombre, "Ana Ruiz")
    }
}
