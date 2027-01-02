import XCTest
@testable import NexaraApp

/// La lista de «Entrada» y «Salida»: un renglón por artículo, y lo que no se puede sacar dice por qué en vez de
/// dejar que el servidor lo rechace después de llenar el formulario. Los mismos casos que `EntradaSalidaRulesTest.kt`.
final class EntradaSalidaReglasTests: XCTestCase {
    private func niveles(_ json: String) throws -> [StockNivel] {
        try JSONDecoder().decode([StockNivel].self, from: Data(json.utf8))
    }

    private func catalogo(_ json: String) throws -> [ProductoCodigo] {
        try JSONDecoder().decode([ProductoCodigo].self, from: Data(json.utf8))
    }

    func testUnRenglonPorArticuloConLoQueHayEntreTodosLosAlmacenes() throws {
        let existencias = try niveles("""
        [
          {"id":21,"quantity":"1","product":{"id":2,"name":"Conector RJ45","sku":"C-2"},"warehouse":{"id":1,"code":"A1","name":"Almacén 1"}},
          {"id":11,"quantity":"600","product":{"id":1,"name":"Cable UTP","sku":"C-1","unitName":"metro"},"warehouse":{"id":1,"code":"A1","name":"Almacén 1"}},
          {"id":12,"quantity":"10","product":{"id":1,"name":"Cable UTP","sku":"C-1","unitName":"metro"},"warehouse":{"id":2,"code":"A2","name":"Almacén 2"}}
        ]
        """)
        let lista = EntradaSalidaReglas.deInventario(existencias, sale: false)
        XCTAssertEqual(lista.map(\.nombre), ["Cable UTP", "Conector RJ45"])
        XCTAssertEqual(lista[0].detalle, "Hay 610 metros")
        XCTAssertEqual(lista[0].clave, "C-1")
        XCTAssertEqual(lista[0].productId, 1)
        XCTAssertEqual(lista[1].detalle, "Hay 1")
        XCTAssertTrue(lista.allSatisfy { $0.bloqueo == nil })
    }

    func testEnUnaSalidaVaPrimeroLoQueSePuedeSacarYLoDemasDicePorQueNo() throws {
        let existencias = try niveles("""
        [
          {"id":11,"quantity":"0","product":{"id":1,"name":"Abrazadera","sku":"C-1"}},
          {"id":21,"quantity":"80","reservedQty":"80","product":{"id":2,"name":"Cable UTP","sku":"C-2"}},
          {"id":31,"quantity":"200","reservedQty":"50","product":{"id":3,"name":"Conector RJ45","sku":"C-3"}},
          {"id":41,"quantity":"10","product":{"id":4,"name":"Tornillo","sku":" "}},
          {"id":51,"quantity":"3","product":{"id":5,"name":"Zapata","sku":"C-5"}}
        ]
        """)
        let lista = EntradaSalidaReglas.deInventario(existencias, sale: true)
        XCTAssertEqual(lista.map(\.nombre), ["Conector RJ45", "Zapata", "Abrazadera", "Cable UTP", "Tornillo"])
        XCTAssertEqual(lista[0].detalle, "Hay 200 · 150 libres")
        XCTAssertNil(lista[0].bloqueo)
        XCTAssertEqual(lista[1].detalle, "Hay 3")
        XCTAssertEqual(lista[2].bloqueo, EntradaSalidaReglas.sinExistencia)
        // El renglón ya lo dice: no se repite al final.
        XCTAssertEqual(lista[2].detalle, "Sin existencia")
        XCTAssertNil(lista[2].motivoAlFinal)
        XCTAssertEqual(lista[3].detalle, "Hay 80")
        XCTAssertEqual(lista[3].motivoAlFinal, EntradaSalidaReglas.todoApartado)
        XCTAssertEqual(lista[4].motivoAlFinal, EntradaSalidaReglas.sinClave)
    }

    func testLoApartadoNoEstorbaAUnaEntrada() throws {
        let existencias = try niveles("""
        [
          {"id":21,"quantity":"80","reservedQty":"80","product":{"id":2,"name":"Cable UTP","sku":"C-2"}},
          {"id":11,"quantity":"0","product":{"id":1,"name":"Abrazadera","sku":"C-1"}}
        ]
        """)
        let lista = EntradaSalidaReglas.deInventario(existencias, sale: false)
        XCTAssertEqual(lista.map(\.nombre), ["Abrazadera", "Cable UTP"])
        XCTAssertEqual(lista[0].detalle, "Sin existencia")
        XCTAssertNil(lista[0].bloqueo)
        XCTAssertEqual(lista[1].detalle, "Hay 80")
        XCTAssertNil(lista[1].bloqueo)
    }

    func testSeBuscaPorNombreOPorClaveYElCatalogoNoRepiteLoQueYaEsta() throws {
        let existencias = try niveles("""
        [
          {"id":11,"quantity":"10","product":{"id":1,"name":"Cable UTP","sku":"CAB-6"}},
          {"id":21,"quantity":"10","product":{"id":2,"name":"Conector RJ45","sku":"CON-45"}}
        ]
        """)
        let propios = EntradaSalidaReglas.deInventario(existencias, sale: false)
        XCTAssertEqual(EntradaSalidaReglas.filtrar(propios, " cab-6 ").map(\.nombre), ["Cable UTP"])
        XCTAssertEqual(EntradaSalidaReglas.filtrar(propios, "rj").map(\.nombre), ["Conector RJ45"])
        XCTAssertEqual(EntradaSalidaReglas.filtrar(propios, "  ").count, 2)
        XCTAssertTrue(EntradaSalidaReglas.filtrar(propios, "domo").isEmpty)

        let encontrados = try catalogo("""
        [
          {"id":1,"sku":"CAB-6","name":"Cable UTP"},
          {"id":9,"sku":"cab-6","name":"El mismo con otra ficha"},
          {"id":7,"sku":"CAM-1","name":"Cámara domo"},
          {"id":8,"sku":" ","name":"Sin clave alguna"}
        ]
        """)
        let otros = EntradaSalidaReglas.delCatalogo(encontrados, yaEstan: propios)
        XCTAssertEqual(otros.map(\.nombre), ["Cámara domo", "Sin clave alguna"])
        XCTAssertEqual(otros[0].detalle, "Sin existencia · clave CAM-1")
        XCTAssertEqual(otros[0].clave, "CAM-1")
        XCTAssertNil(otros[0].bloqueo)
        XCTAssertEqual(otros[1].motivoAlFinal, EntradaSalidaReglas.sinClave)
    }

    func testLaListaVaciaDiceQueHacer() {
        XCTAssertEqual(EntradaSalidaReglas.titulo(sale: false), "¿Qué entra?")
        XCTAssertEqual(EntradaSalidaReglas.titulo(sale: true), "¿Qué sale?")
        XCTAssertTrue(EntradaSalidaReglas.vacio(sale: true, consulta: "").hasPrefix("Todavía no hay nada en el almacén"))
        XCTAssertEqual(EntradaSalidaReglas.vacio(sale: true, consulta: " xyz "), "Nada del almacén coincide con «xyz».")
        XCTAssertTrue(EntradaSalidaReglas.vacio(sale: false, consulta: "").hasPrefix("El almacén todavía no tiene artículos"))
        XCTAssertTrue(EntradaSalidaReglas.vacio(sale: false, consulta: "x").hasPrefix("Escribe al menos dos letras"))
        XCTAssertEqual(EntradaSalidaReglas.vacio(sale: false, consulta: "xyz"), "Ningún artículo coincide con «xyz».")
        // Solo una entrada pregunta al catálogo, y no con una sola letra.
        XCTAssertTrue(EntradaSalidaReglas.buscaEnCatalogo(sale: false, consulta: "ca"))
        XCTAssertFalse(EntradaSalidaReglas.buscaEnCatalogo(sale: false, consulta: " c "))
        XCTAssertFalse(EntradaSalidaReglas.buscaEnCatalogo(sale: true, consulta: "cable"))
    }

    func testConMuchosArticulosSeDiceCuantosFaltanPorVer() {
        XCTAssertNil(EntradaSalidaReglas.losDeMas(EntradaSalidaReglas.aLaVista))
        XCTAssertEqual(
            EntradaSalidaReglas.losDeMas(EntradaSalidaReglas.aLaVista + 1),
            "Hay 1 más. Escribe el nombre o la clave para encontrarlo."
        )
        XCTAssertEqual(
            EntradaSalidaReglas.losDeMas(EntradaSalidaReglas.aLaVista + 12),
            "Hay 12 más. Escribe el nombre o la clave para encontrarlos."
        )
    }
}
