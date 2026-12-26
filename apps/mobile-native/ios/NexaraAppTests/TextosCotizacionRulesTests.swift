import XCTest
@testable import NexaraApp

/// Los textos de la propuesta y las plantillas (espejo de `TextosCotizacionRulesTest.kt`).
final class TextosCotizacionRulesTests: XCTestCase {
    private typealias T = TextosCotizacionRules
    private typealias R = NuevaCotizacionRules
    private let modelo = "Entrada.\n\nBeneficios:\n1. Uno\n2. Dos\n\nCierre:\nFin."
    private let paquete = TextosCotizacionRules.Bloque(clave: "paquete:bala", titulo: "Cámara bala", parametros: .object(["n": .int(8)]))

    private func borrador() -> R.Borrador {
        var b = R.Borrador()
        b.cliente = R.Cliente(id: 5, nombre: "Bodega Norte")
        b.partidas = [R.Partida(clave: 1, nombre: "Cámara", precioCentavos: 10_000)]
        return b
    }

    private func leido<D: Decodable>(_ json: String, _ tipo: D.Type) throws -> D { try JSONDecoder().decode(D.self, from: Data(json.utf8)) }

    func testObjetivoIdaYVuelta() {
        let t = T.leerObjetivo(modelo)
        XCTAssertEqual(t, T.Textos(intro: "Entrada.", beneficios: "Uno\nDos", cierre: "Fin."))
        XCTAssertEqual(T.escribirObjetivo(t), modelo)
        XCTAssertEqual(T.escribirObjetivo(T.Textos()), "")
    }

    func testObjetivosViejos() {
        XCTAssertEqual(T.leerObjetivo("Solo esto.\r\n\r\n\r\nY esto.").intro, "Solo esto.\n\nY esto.")
        XCTAssertEqual(
            T.leerObjetivo("Entrada\n1) Uno que\nsigue\n- Dos\n\nCon esto termina"),
            T.Textos(intro: "Entrada", beneficios: "Uno que sigue\nDos", cierre: "Con esto termina")
        )
        XCTAssertEqual(T.leerObjetivo("Hola\nConclusión:\nListo").cierre, "Listo")
    }

    func testApartados() {
        let crudos: [AsistenteJson] = [
            .object(["clave": .string("libre-1"), "titulo": .string(" Uno "), "texto": .null, "vinetas": .array([.string("a"), .string(" "), .string("b")]), "parametros": .object(["n": .int(2)])]),
            .object(["titulo": .string(""), "vinetas": .string("x\ny")]),
        ]
        let b = T.leerBloques(crudos)
        XCTAssertEqual(b.map(\.clave), ["libre-1", "libre-2"])
        XCTAssertEqual(b[1].vinetas, "x\ny")
        let api = T.bloquesParaApi(b + [T.Bloque(clave: "libre-9", titulo: "  ")])
        XCTAssertEqual(api.count, 2)
        XCTAssertEqual(api[0], .object(["clave": .string("libre-1"), "titulo": .string("Uno"), "texto": .string(""), "vinetas": .array([.string("a"), .string("b")]), "parametros": .object(["n": .int(2)])]))
    }

    func testAgregarCambiarYQuitar() {
        let uno = T.conBloqueNuevo(T.Textos(bloques: [T.Bloque(clave: "libre-2")]))
        XCTAssertEqual(uno.bloques.map(\.clave), ["libre-2", "libre-3"])
        let dos = T.conBloque(uno, T.Bloque(clave: "libre-3", titulo: "Pruebas"))
        XCTAssertEqual(dos.bloques[1].titulo, "Pruebas")
        XCTAssertEqual(T.sinBloque(dos, "libre-2").bloques.map(\.clave), ["libre-3"])
    }

    func testResumen() {
        XCTAssertEqual(T.resumen(T.Textos(bloques: [paquete])), "Sin escribir: el PDF lleva el texto general")
        XCTAssertEqual(T.resumen(T.Textos(intro: "x", bloques: [T.Bloque(clave: "a", titulo: "T")])), "Alcance ejecutivo y 1 apartado")
    }

    func testRedaccionYDeshacer() throws {
        var antes = borrador()
        antes.proyecto = "Mi título"
        antes.textos = T.Textos(intro: "Mío", bloques: [T.Bloque(clave: "libre-1", titulo: "Mío"), paquete])
        antes.opciones = .object(["secciones": .object(["objetivo": .bool(false), "firma": .bool(true)]), "carta": .string("x")])
        let r = try leido("""
        {"via":"ia","proyecto":"Otro","objetivo":{"intro":"Entrada","beneficios":["Uno","Dos"],"cierre":"Fin"},"bloques":[{"clave":"ia:x","titulo":"T","texto":"t","vinetas":[]}],"quitadas":0,"uso":null}
        """, CotizacionRedactadaDto.self)
        let n = T.conRedaccion(antes, r)
        XCTAssertEqual(n.proyecto, "Mi título")
        XCTAssertEqual(n.textos.beneficios, "Uno\nDos")
        XCTAssertEqual(n.textos.bloques.map(\.clave), ["ia:x", "paquete:bala"])
        XCTAssertEqual(n.opciones, .object(["secciones": .object(["objetivo": .bool(true), "alcance": .bool(true), "firma": .bool(true)]), "carta": .string("x")]))
        XCTAssertEqual(T.deshacer(n, antes: antes), antes)
        XCTAssertEqual(T.conRedaccion(borrador(), r).proyecto, "Otro")
        XCTAssertNil(T.conRedaccion(borrador(), r).opciones)
    }

    private func plantilla(moneda: String = "MXN") throws -> PlantillaCompletaDto {
        try leido("""
        {"id":3,"nombre":"CCTV","conPartidas":true,"contenido":{"segmento":"RESIDENCIAL","projectName":"Nave","scope":"","objetivo":"Entrada.","alcanceBloques":[{"clave":"libre-1","titulo":"Uno"}],"note":"Garantía:\\nUn año","depositPercent":60,"currency":"\(moneda)","opciones":{"carta":null},"items":[{"name":"NVR","description":null,"unit":"Pieza","qty":2,"unitPrice":99.99,"discount":5,"tax":16,"grupo":"EQUIPOS","brand":null,"model":null,"imagenUrl":"/i.png"},{"name":" "}]}}
        """, PlantillaCompletaDto.self)
    }

    func testPlantilla() throws {
        let b = T.conPlantilla(borrador(), try plantilla())
        XCTAssertEqual(b.cliente?.nombre, "Bodega Norte")
        XCTAssertEqual(b.partidas.count, 1)
        XCTAssertEqual(b.partidas[0].precioCentavos, 9_999)
        let c = try XCTUnwrap(R.cuerpo(b))
        XCTAssertEqual(c.segmento, "RESIDENCIAL")
        XCTAssertEqual(c.projectName, "Nave")
        XCTAssertEqual(c.depositPercent, 60)
        XCTAssertEqual(c.objetivo, "Entrada.")
        XCTAssertEqual(c.note, "Garantía:\nUn año")
        XCTAssertNil(c.scope)
        XCTAssertEqual(c.alcanceBloques?.count, 1)
        XCTAssertEqual(c.items[0].grupo, "EQUIPOS")
        XCTAssertEqual(c.items[0].discount, 5)
        XCTAssertNil(T.problemaDePlantilla(try plantilla()))
        let deSiempre = try XCTUnwrap(R.cuerpo(borrador()))
        XCTAssertNil(deSiempre.objetivo)
        XCTAssertNil(deSiempre.alcanceBloques)
        XCTAssertNil(deSiempre.opciones)
    }

    func testPlantillaEnDolares() throws {
        let enDolares = try plantilla(moneda: "USD")
        XCTAssertNil(T.problemaDePlantilla(enDolares))
        let b = T.conPlantilla(borrador(), enDolares)
        XCTAssertEqual(R.cuerpo(b)?.currency, "USD")
        XCTAssertEqual(b.partidas[0].precioCentavos, 9_999)
        XCTAssertEqual(R.cuerpo(T.conPlantilla(b, try plantilla()))?.currency, "MXN", "La de pesos regresa a pesos")
        var sinPartidas = enDolares
        sinPartidas.contenido?.items = []
        XCTAssertEqual(R.cuerpo(T.conPlantilla(borrador(), sinPartidas))?.currency, "MXN", "Mis precios en pesos no se vuelven dólares")
        XCTAssertEqual(T.conPlantilla(R.Borrador(), sinPartidas).moneda, "USD")
        let fila = try leido(#"{"id":1,"currency":"USD"}"#, PlantillaCotizacionDto.self)
        XCTAssertEqual(T.detalleDePlantilla(fila), "Sin partidas · En dólares")
    }

    func testCambiarDeMonedaYTipoDeCambio() {
        let base = borrador()
        let b = R.conDolares(base, true)
        XCTAssertEqual(b.partidas, base.partidas)
        XCTAssertFalse(R.condicionesCambiadas(b))
        XCTAssertEqual(R.textoDolares(b), "Cambiar la moneda no convierte los precios")
        XCTAssertNil(R.conDolares(b, false).moneda)
        XCTAssertEqual(R.tipoCambio(R.conTipoCambio(b, "  DOF  del día de pago ")), "DOF del día de pago")
        XCTAssertEqual(R.conTipoCambio(base, " "), base, "Sin cambio no inventa opciones")
    }

    func testLoQueReemplazaYNombres() {
        XCTAssertNil(T.loQueReemplaza(R.Borrador(), conPartidas: true))
        XCTAssertNil(T.loQueReemplaza(borrador(), conPartidas: false))
        XCTAssertEqual(T.loQueReemplaza(borrador(), conPartidas: true), "Se reemplazan las partidas que ya tienes.")
        XCTAssertEqual(T.detalleDePlantilla(PlantillaCotizacionDto(id: 1, nombre: "a", conPartidas: true, partidas: 2, projectName: "Nave")), "2 partidas · Nave")
        XCTAssertEqual(T.nombreDePlantilla("  Mi   plantilla "), "Mi plantilla")
        XCTAssertNil(T.nombreDePlantilla(" a "))
    }

    func testEditarMandaSoloLoQueCambio() throws {
        let d = try leido("""
        {"id":9,"clientName":"Bodega","items":[{"id":1,"name":"Cámara","qty":1,"unitPrice":100}],"objetivo":"Entrada\\n- suelto","alcanceBloques":[{"clave":"libre-1","titulo":"Uno"}],"opciones":{"carta":null}}
        """, CotizacionDetalle.self)
        let o = EditarCotizacionRules.borrador(d)
        XCTAssertEqual(o.textos.bloques.count, 1)
        XCTAssertNotNil(o.opciones)
        var b = o
        b.proyecto = "Nuevo"
        let igual = EditarCotizacionRules.cuerpo(d, original: o, b)
        XCTAssertNil(igual.objetivo)
        XCTAssertNil(igual.alcanceBloques)
        XCTAssertNil(igual.opciones)
        b.textos = T.Textos()
        let c = EditarCotizacionRules.cuerpo(d, original: o, b)
        XCTAssertEqual(c.objetivo, "")
        XCTAssertEqual(c.alcanceBloques, [])
        XCTAssertNil(c.items)
    }

    func testVersiones() throws {
        let v = try leido("""
        {"version":2,"note":"Edición sobre Enviada","at":"2026-12-24T15:00:00Z","por":{"id":1,"nombre":"Ana"},"folio":"NEX","total":556.8}
        """, CotizacionVersionDto.self)
        XCTAssertTrue(T.tituloDeVersion(v).hasPrefix("Versión 2 · $556.80"))
        XCTAssertEqual(T.detalleDeVersion(v, fecha: "24 dic"), "Edición sobre Enviada · 24 dic · Ana")
    }
}
