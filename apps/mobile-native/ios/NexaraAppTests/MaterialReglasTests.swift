import XCTest
@testable import NexaraApp

/// Gemelo de `MaterialRulesTest.kt` y `material.spec.tsx`: textos y pasos iguales en web, Android y iPhone.
final class MaterialReglasTests: XCTestCase {
    private typealias M = MaterialReglas
    private let cable = RenglonMaterial(id: 1, productId: 10, nombre: "Cable UTP", unidad: "m", pedida: 40)
    private let tubo = RenglonMaterial(id: 2, productId: 11, nombre: "Tubo", unidad: "pz", pedida: 12)

    private func con(_ r: RenglonMaterial, apartada: Double, usada: Double? = nil, devuelta: Double? = nil) -> RenglonMaterial {
        var x = r
        x.apartada = apartada
        x.usada = usada
        x.devuelta = devuelta
        return x
    }

    private func solicitud(_ estatus: String, _ items: [RenglonMaterial] = []) -> SolicitudMaterial {
        SolicitudMaterial(id: 5, estatus: estatus, usuario: MaterialPersona(id: 7, nombre: "Marco"), items: items)
    }

    func testCadaQuienVeSoloElPasoQueLeToca() {
        func a(_ estatus: String, _ yo: Int, _ opera: Bool) -> [M.Accion] { M.acciones(solicitud(estatus), miId: yo, opera: opera) }
        XCTAssertEqual(a("PENDIENTE", 1, true), [.aprobar, .rechazar])
        XCTAssertEqual(a("PENDIENTE", 7, false), [.cancelar])
        // Nadie aprueba lo suyo, aunque opere el almacén.
        XCTAssertEqual(a("PENDIENTE", 7, true), [.cancelar])
        XCTAssertEqual(a("APARTADO", 1, true), [.entregar, .cancelar])
        XCTAssertEqual(a("APARTADO", 7, false), [])
        XCTAssertEqual(a("ENTREGADO", 7, false), [.comprobar])
        XCTAssertEqual(a("ENTREGADO", 1, true), [])
        XCTAssertEqual(a("POR_DEVOLVER", 1, true), [.recibir])
        for cerrado in ["CERRADO", "RECHAZADO", "CANCELADO", "ALGO_NUEVO"] { XCTAssertEqual(a(cerrado, 7, true), []) }
    }

    func testAlmacenDiceLoQueEsperaRespuesta() {
        XCTAssertEqual(M.enEspera([solicitud("PENDIENTE"), solicitud("ENTREGADO")], miId: 1), "1 por aprobar")
        XCTAssertEqual(M.enEspera([solicitud("PENDIENTE"), solicitud("PENDIENTE")], miId: 1), "2 por aprobar")
        XCTAssertEqual(M.enEspera([solicitud("PENDIENTE"), solicitud("APARTADO")], miId: 1), "1 por entregar · 1 por aprobar")
        XCTAssertEqual(M.enEspera([solicitud("APARTADO"), solicitud("APARTADO"), solicitud("ENTREGADO")], miId: 1), "2 por entregar")
        XCTAssertNil(M.enEspera([solicitud("ENTREGADO")], miId: 1))
        XCTAssertNil(M.enEspera([], miId: 1))
        // Nadie aprueba lo suyo; entregar lo ya apartado sí espera.
        XCTAssertNil(M.enEspera([solicitud("PENDIENTE")], miId: 7))
        XCTAssertEqual(M.enEspera([solicitud("PENDIENTE"), solicitud("APARTADO")], miId: 7), "1 por entregar")
    }

    func testSoloLosMetrosLlevanFraccion() {
        XCTAssertEqual(M.cantidad("12,5", unidad: "m"), 12.5)
        XCTAssertNil(M.cantidad("12.5", unidad: "pz"))
        XCTAssertEqual(M.cantidad(" 12 ", unidad: "pz"), 12)
        for malo in ["", "-1", "1.234", "doce"] { XCTAssertNil(M.cantidad(malo, unidad: "m")) }
        XCTAssertEqual(M.conUnidad(1200, "pz"), "1,200 pz")
        XCTAssertEqual(M.conUnidad(2, "Caja"), "2 cajas")
        XCTAssertEqual(M.comoTexto(1200), "1200")
        XCTAssertEqual(M.comoTexto(30.5), "30.5")
    }

    func testComoVaCadaRenglonEnUnaLinea() {
        XCTAssertEqual(M.comoVa(cable), "40 m")
        XCTAssertEqual(M.comoVa(con(cable, apartada: 0)), "pidió 40 m, no se surtió")
        XCTAssertEqual(M.comoVa(con(cable, apartada: 30.5)), "30.5 m de 40 m")
        XCTAssertEqual(M.comoVa(con(cable, apartada: 30.5, usada: 25)), "30.5 m de 40 m · usó 25 m, regresa 5.5 m")
        XCTAssertEqual(M.comoVa(con(cable, apartada: 40, usada: 25, devuelta: 15)), "40 m · usó 25 m, regresó 15 m")
        XCTAssertEqual(M.comoVa(con(tubo, apartada: 12, usada: 12)), "12 pz · se usó todo")
    }

    func testAsignarNoDejaPasarDeLoQueHayYPedirSi() {
        XCTAssertEqual(M.problemaAlElegir("11", unidad: "pz", disponible: 10, asigna: true), "Solo hay 10 pz")
        XCTAssertNil(M.problemaAlElegir("11", unidad: "pz", disponible: 10, asigna: false))
        XCTAssertEqual(M.problemaAlElegir("1.5", unidad: "pz", disponible: 10, asigna: false), "Va por pieza completa")
        XCTAssertEqual(M.problemaAlElegir("x", unidad: "m", disponible: 10, asigna: false), "Escribe metros, ej. 12.5")
        XCTAssertEqual(M.problemaAlElegir("0", unidad: "m", disponible: 10, asigna: false), "Tiene que ser más de cero")
        XCTAssertNil(M.problemaAlElegir("", unidad: "m", disponible: 10, asigna: true))
    }

    func testAprobarProponeLoQueAlcanzaYNoDejaSurtirNada() {
        var x = solicitud("PENDIENTE", [cable, tubo])
        x.disponibles = ["10": 30, "11": 50]
        XCTAssertEqual(M.propuesta(.aprobar, cable, x), 30)
        XCTAssertEqual(M.propuesta(.aprobar, tubo, x), 12)
        XCTAssertEqual(M.detalle(.aprobar, cable, x), "Pide 40 m · hay 30 m")
        XCTAssertNil(M.falta(.aprobar, x, valores: [1: "30", 2: "0"], fotos: 0))
        XCTAssertEqual(M.falta(.aprobar, x, valores: [1: "31", 2: "0"], fotos: 0), "Cable UTP: son 30 m como máximo.")
        XCTAssertEqual(M.falta(.aprobar, x, valores: [1: "30", 2: "1.5"], fotos: 0), "Tubo: va por pieza completa.")
        XCTAssertEqual(M.falta(.aprobar, x, valores: [1: "0", 2: "0"], fotos: 0), "Surte al menos un artículo, o recházala.")
    }

    func testEntregarYComprobarPidenFotoYSaltanLoQueNoSeSurtio() {
        let x = solicitud("APARTADO", [con(cable, apartada: 30.5), con(tubo, apartada: 0)])
        XCTAssertEqual(M.renglones(.entregar, x).map(\.id), [1])
        XCTAssertEqual(M.falta(.entregar, x, valores: [:], fotos: 0), "Falta una foto.")
        XCTAssertNil(M.falta(.entregar, x, valores: [:], fotos: 1))
        XCTAssertEqual(M.falta(.comprobar, x, valores: [1: "25"], fotos: 0), "Falta una foto.")
        XCTAssertNil(M.falta(.comprobar, x, valores: [1: "25"], fotos: 1))
    }

    func testAlRecibirEntraSoloLoQueFaltaPorRegresar() {
        let resto = con(cable, apartada: 30.5, usada: 25)
        let x = solicitud("POR_DEVOLVER", [resto, con(tubo, apartada: 12, usada: 12)])
        XCTAssertEqual(M.renglones(.recibir, x).map(\.id), [1])
        XCTAssertEqual(M.detalle(.recibir, resto, x), "Debe regresar 5.5 m")
        XCTAssertNil(M.falta(.recibir, x, valores: [1: "5.5"], fotos: 0))
    }

    func testLasVistasDependenDeQuienOpera() {
        XCTAssertEqual(M.vistas(opera: false, pide: true), [.mio])
        XCTAssertEqual(M.vistas(opera: true, pide: true), [.abiertas, .todas, .mio])
        XCTAssertEqual(M.vistas(opera: true, pide: false), [.abiertas, .todas])
    }

    func testLosTextosDicenDeQuienEsYQueSigue() {
        var x = solicitud("APARTADO")
        x.asignadoPor = MaterialPersona(id: 1, nombre: "Hugo")
        x.actividad = MaterialActividad(titulo: "Cámaras norte")
        x.para = "Operativo"
        XCTAssertEqual(M.quienAsigno(x, miId: 7), "Te lo asignó Hugo")
        XCTAssertEqual(M.quienAsigno(x, miId: 1), "Lo asignó Hugo")
        XCTAssertEqual(M.trabajo(x), "Cámaras norte")
        x.actividad = nil
        XCTAssertEqual(M.trabajo(x), "Operativo")
        XCTAssertEqual(M.queSigue(x, miId: 7, opera: false), "Pasa por él al almacén.")
        XCTAssertNil(M.queSigue(x, miId: 1, opera: true))
        XCTAssertEqual(M.queSigue(solicitud("PENDIENTE"), miId: 7, opera: true), "Lo pediste tú: lo aprueba dirección.")
    }

    func testLoQueMandaElServidorSeEntiende() throws {
        let json = """
        [{"id":5,"estatus":"APARTADO","usuario":{"id":7,"nombre":"Marco"},"asignadoPor":null,"disponibles":{"10":30.5},"campoNuevo":1,
          "entregaFotos":[],"items":[{"id":1,"productId":10,"nombre":"Cable","unidad":"m","pedida":40,"apartada":30.5,"usada":null}]}]
        """
        let lista = try JSONDecoder().decode([SolicitudMaterial].self, from: Data(json.utf8))
        XCTAssertEqual(lista.first?.items?.first?.apartada, 30.5)
        XCTAssertEqual(lista.first?.disponibles?["10"], 30.5)
    }

    func testNingunPasoSeEncolaSinSenal() {
        for ruta in ["stock/material", "stock/material/asignar", "stock/material/5/entregar", "tool-requests/asignar", "tool-requests/5/comprobar"] {
            XCTAssertTrue(ApiClient.isNeverQueued(path: ruta), ruta)
        }
    }
}
