import XCTest
@testable import NexaraApp

/// Gemelo de `ResumenAlmacenRulesTest.kt`: mismos casos.
final class ResumenAlmacenTests: XCTestCase {
    private typealias R = ResumenAlmacenReglas

    private let bobina = FaltanteAlmacen(
        stockLevelId: 1, sku: "UTP-6", producto: "Bobina UTP", unidad: "caja", lugar: "Central",
        existencia: 2, minimo: 5, sugerido: 7.2, agotado: false
    )

    private var conector: FaltanteAlmacen {
        FaltanteAlmacen(
            stockLevelId: 2, sku: "RJ45", producto: "Conector RJ45", unidad: "pz", lugar: "Central",
            existencia: 0, minimo: 5, sugerido: 0, agotado: true
        )
    }

    private func pedido(_ f: FaltanteAlmacen, _ estado: String) -> FaltanteAlmacen {
        var copia = f
        copia.pedido = .init(folio: "REQ-1", estado: estado)
        return copia
    }

    private func renglon(_ id: Int, _ nombre: String, _ sistema: Double, contado: Double? = nil) -> RenglonConteo {
        RenglonConteo(id: id, productId: id, esperado: sistema, contado: contado, product: .init(name: nombre))
    }

    private func resumen(_ dias: Int?, _ toca: ResumenDeConteo.Toca? = nil, mover: Bool = true) -> ResumenAlmacen {
        ResumenAlmacen(hoy: "2026-12-24", articulos: 40, conteo: ResumenDeConteo(abiertos: 0, diasDesdeElUltimo: dias, toca: toca), puede: .init(mover: mover))
    }

    func testDiceCuantoQuedaYSiYaSePidio() {
        XCTAssertEqual(R.detalle(bobina), "Quedan 2 cajas · mínimo 5 · Central")
        XCTAssertEqual(R.detalle(conector), "Sin existencia · mínimo 5 · Central")
        XCTAssertEqual(R.chip(conector).texto, "Agotado")
        XCTAssertEqual(R.chip(pedido(conector, "PEDIDO")).texto, "Ya pedido")
        XCTAssertEqual(R.chip(pedido(bobina, "EN_CAMINO")).texto, "En camino")
        XCTAssertEqual(R.conUnidad(140, "pz"), "140 pz")
        XCTAssertEqual(R.conUnidad(1, "Caja"), "1 caja")
    }

    func testElPedidoSaleLlenoConLoQueFalta() {
        let uno = R.formulario([bobina])
        XCTAssertEqual(uno.para, "Reponer Bobina UTP")
        XCTAssertEqual(uno.renglones.map(\.material), ["Bobina UTP (UTP-6)"])
        XCTAssertEqual(uno.renglones.map(\.cantidad), ["8"])
        XCTAssertFalse(uno.urgente)
        let dos = R.formulario([bobina, conector])
        XCTAssertEqual(dos.para, "Reponer 2 artículos de almacén")
        XCTAssertEqual(dos.renglones[1].cantidad, "5")
        XCTAssertTrue(dos.urgente)
        XCTAssertNil(PedirCompraReglas.falta(dos))
        var largo = bobina
        largo.producto = String(repeating: "x", count: 400)
        XCTAssertEqual(R.descripcion(largo).count, 300)
    }

    func testLoYaPedidoNoSeVuelveAPedir() {
        XCTAssertEqual(R.sinPedir([bobina, pedido(conector, "APROBADO")]).map(\.id), [1])
    }

    func testAvisaDelConteoQueTocaODeQueHaceFaltaUno() {
        var toca = ResumenDeConteo.Toca(id: 3, almacen: "Central", para: "2026-12-25", articulos: 12, empezado: false)
        XCTAssertEqual(
            R.avisoDeConteo(resumen(40, toca)),
            .init(titulo: "Conteo pendiente · Central", detalle: "12 artículos, para mañana · el último fue hace 40 días", boton: "Empezar conteo")
        )
        toca.empezado = true
        toca.articulos = 1
        XCTAssertEqual(
            R.avisoDeConteo(resumen(1, toca)),
            .init(titulo: "Conteo a medias · Central", detalle: "1 artículo · el último fue ayer", boton: "Seguir conteo")
        )
        XCTAssertEqual(R.avisoDeConteo(resumen(nil))?.detalle, "Nunca se ha contado")
        XCTAssertNil(R.avisoDeConteo(resumen(10)))
        // A quien no puede programarlo no se le dice.
        XCTAssertNil(R.avisoDeConteo(resumen(nil, mover: false)))
    }

    func testElDiaSeDiceComoSeHabla() {
        XCTAssertEqual(R.diaCercano("2026-12-24", hoy: "2026-12-24"), "hoy")
        XCTAssertEqual(R.diaCercano("2026-12-28", hoy: "2026-12-24"), "lun 28")
        XCTAssertEqual(R.diaCercano("2027-01-15", hoy: "2026-12-24"), "15 ene")
        XCTAssertNil(R.diaCercano(nil, hoy: "2026-12-24"))
    }

    func testContarCeroCuentaYLoVacioNo() {
        let items = [renglon(1, "Taquete", 1200), renglon(2, "Cable", 10), renglon(3, "Abrazadera", 4, contado: 4)]
        var captura = [1: "1197.5", 2: "0", 3: ""]
        XCTAssertEqual(R.progreso(items, captura), "2 de 3 contados")
        XCTAssertEqual(R.cuerpo(items, captura), [.init(productId: 1, countedQty: 1197.5), .init(productId: 2, countedQty: 0)])
        XCTAssertEqual(R.comparacion(items[0], texto: "1197.5"), "En sistema 1,200 · faltan 2.5")
        XCTAssertEqual(R.comparacion(items[1], texto: "11"), "En sistema 10 · sobran 1")
        XCTAssertEqual(R.comparacion(items[1], texto: "10"), "En sistema 10 · cuadra")
        XCTAssertEqual(R.comparacion(items[1], texto: ""), "En sistema 10")
        XCTAssertEqual(R.capturaMala(items, captura), "«Abrazadera» ya estaba contado: escribe cuánto hay")
        captura[3] = "4"
        XCTAssertNil(R.capturaMala(items, captura))
        XCTAssertEqual(R.capturaMala(items, [2: "-3"]), "Revisa la cantidad de «Cable»")
        XCTAssertEqual(R.ordenar(items).map(R.nombre), ["Cable", "Taquete", "Abrazadera"])
        XCTAssertEqual(R.capturaInicial(items), [3: "4"])
        XCTAssertEqual(R.capturaInicial([renglon(1, "Taquete", 1200, contado: 1200)]), [1: "1200"])
        XCTAssertFalse(R.sinGuardar(items, [1: " ", 3: "4"]))
        XCTAssertTrue(R.sinGuardar(items, [1: "5", 3: "4"]))
    }

    func testAlCerrarDiceQuePasaConLoQueFalta() {
        let items = [renglon(1, "A", 1), renglon(2, "B", 1), renglon(3, "C", 1)]
        XCTAssertTrue(R.avisoDeCierre(items, [1: "1"]).contains("Faltan 2 artículos por contar: se quedan como están."))
        XCTAssertTrue(R.avisoDeCierre(items, [1: "1", 2: "2"]).contains("Falta 1 artículo por contar: se queda como está."))
        XCTAssertFalse(R.avisoDeCierre(items, [1: "1", 2: "2", 3: "0"]).contains("Falta"))
    }

    func testLasCantidadesLleganComoTextoOComoNumero() throws {
        let json = #"{"id":3,"warehouse":{"name":"Central"},"items":[{"id":1,"productId":9,"expectedQty":"12.5","countedQty":null},{"id":2,"productId":8,"expectedQty":4,"countedQty":"0"}]}"#
        let conteo = try JSONDecoder().decode(ConteoFisico.self, from: Data(json.utf8))
        XCTAssertEqual(conteo.items?.map(\.esperado), [12.5, 4])
        XCTAssertEqual(conteo.items?.map(\.contado), [nil, 0])
    }

    func testElValorDiceCuantosArticulosSumaYCuantosNoTraenCosto() throws {
        let r = try JSONDecoder().decode(ResumenAlmacen.self, from: Data(#"{"articulos":40,"valor":{"total":1500,"sinCosto":3}}"#.utf8))
        XCTAssertEqual(r.valor?.total, 1500)
        XCTAssertEqual(R.detalleDelValor(r), "40 artículos · 3 sin costo capturado")
        XCTAssertEqual(R.tituloDelValor(try JSONDecoder().decode(ResumenAlmacen.self, from: Data(#"{"articulos":1,"valor":null}"#.utf8))), "Faltan costos para saber cuánto vale el inventario")
        XCTAssertEqual(R.detalleDelValor(try JSONDecoder().decode(ResumenAlmacen.self, from: Data(#"{"articulos":1,"valor":null}"#.utf8))), "1 artículo")
        // Nadie ha capturado un costo: $0.00 sería mentira.
        XCTAssertTrue(R.seSabeElValor(r))
        let sinCostos = try JSONDecoder().decode(ResumenAlmacen.self, from: Data(#"{"articulos":4,"valor":{"total":0,"sinCosto":4}}"#.utf8))
        XCTAssertFalse(R.seSabeElValor(sinCostos))
    }
}
