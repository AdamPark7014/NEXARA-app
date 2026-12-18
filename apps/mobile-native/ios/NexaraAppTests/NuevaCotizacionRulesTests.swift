import XCTest
@testable import NexaraApp

// MARK: - «Nueva cotización» desde el iPhone (espejo de `NuevaCotizacionRulesTest.kt` de Android)
//
// Cubre los valores con que abre (y su respaldo), el filtro del padrón, el alta de un cliente, las partidas, lo que falta
// para guardar, el cuerpo que viaja a `POST cotizaciones` y los renglones de totales en los dos modos del margen. Cada
// cifra está calculada a mano. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class NuevaCotizacionRulesTests: XCTestCase {
    typealias R = NuevaCotizacionRules

    // MARK: Valores

    func testValoresSinRespuestaUsanElRespaldo() {
        let v = R.valoresDe(nil)
        XCTAssertEqual(v, R.Valores.respaldo)
        XCTAssertEqual(v.vigenciaDias, 15)
        XCTAssertEqual(v.anticipoPct, 50)
        XCTAssertNil(v.modoMargen)
    }

    func testValoresFueraDeRangoCaenEnSuRespaldo() {
        let dto = CotizacionValoresDto(marginPercent: 2000, marginMode: "RARO", depositPercent: 150, validityDays: 0,
                                       taxPercent: 8, conIva: false, currency: "USD")
        let v = R.valoresDe(dto)
        XCTAssertEqual(v.margenPct, 20)
        XCTAssertEqual(v.anticipoPct, 50)
        XCTAssertEqual(v.vigenciaDias, 15)
        XCTAssertEqual(v.ivaPct, 8)
        XCTAssertFalse(v.conIva)
        XCTAssertEqual(v.moneda, "MXN", "La app solo cotiza en pesos")
        XCTAssertNil(v.modoMargen)
    }

    func testValoresConModoConocido() {
        let v = R.valoresDe(CotizacionValoresDto(marginPercent: 25, marginMode: "DESPUES_IVA"))
        XCTAssertEqual(v.margenPct, 25)
        XCTAssertEqual(v.modoMargen, .despuesIva)
        XCTAssertEqual(R.modoDe(R.Borrador(), v), .despuesIva)
        XCTAssertEqual(R.modoDe(R.Borrador()), .antesIva, "Sin sugerencia de la API nace antes del IVA")
    }

    func testElegirElMismoModoNoPideOtroCalculo() {
        let b = R.Borrador()
        XCTAssertNil(R.conModoMargen(b, .antesIva))
        XCTAssertEqual(R.conModoMargen(b, .despuesIva)?.modoMargen, .despuesIva)
    }

    // MARK: Cliente

    private let padron = [
        CotizacionClienteDto(id: 1, name: "Hotel Casa Azul", legalName: "Operadora Hotelera Casa Azul"),
        CotizacionClienteDto(id: 2, name: "Clínica Santa Elena"),
        CotizacionClienteDto(id: 3, name: "Colegio Montebello", status: "Inactivo"),
    ]

    func testFiltrarSinAcentosYSoloActivos() {
        XCTAssertEqual(R.filtrarClientes(padron, consulta: "clinica").map(\.id), [2])
        XCTAssertEqual(R.filtrarClientes(padron, consulta: "operadora").map(\.id), [1])
        XCTAssertEqual(R.filtrarClientes(padron, consulta: "").map(\.id), [2, 1], "Alfabético y sin inactivos")
        XCTAssertTrue(R.filtrarClientes(padron, consulta: "montebello").isEmpty)
    }

    func testSoloNombreSinRepetirUnoDelPadron() {
        XCTAssertTrue(R.puedeUsarSoloNombre("Farmacias del Sur", padron))
        XCTAssertFalse(R.puedeUsarSoloNombre("hotel casa  azul", padron))
        XCTAssertFalse(R.puedeUsarSoloNombre("F", padron))
        let c = R.clienteSoloNombre("  Farmacias   del Sur ")
        XCTAssertEqual(c.nombre, "Farmacias del Sur")
        XCTAssertTrue(c.sinAlta)
    }

    func testClienteDelPadronCopiaSoloUnCorreoValido() {
        let c = R.clienteDe(CotizacionClienteDto(id: 9, name: " ", billingEmail: "compras@", billingPhone: "222 123 4567"))
        XCTAssertEqual(c.nombre, "Cliente #9")
        XCTAssertNil(c.correo)
        XCTAssertEqual(c.telefono, "222 123 4567")
        XCTAssertFalse(c.sinAlta)
    }

    func testProblemaDeAltaDeCliente() {
        XCTAssertEqual(R.problemaDeAltaDeCliente(nombre: "A", correo: "", telefono: ""), "Escribe el nombre (mínimo 2 letras)")
        XCTAssertEqual(R.problemaDeAltaDeCliente(nombre: "Acme", correo: "acme@", telefono: ""), "Revisa el correo: parece incompleto")
        XCTAssertEqual(R.problemaDeAltaDeCliente(nombre: "Acme", correo: "", telefono: "123"), "Revisa el teléfono: faltan dígitos")
        XCTAssertNil(R.problemaDeAltaDeCliente(nombre: "Acme", correo: "a@acme.mx", telefono: "+52 (222) 123-4567"))
    }

    // MARK: Partidas

    func testPartidaManual() {
        let p = R.partidaManual(clave: 1, nombre: " Cámara  domo ", cantidad: "3", precio: "1,250.50")
        XCTAssertEqual(p?.nombre, "Cámara domo")
        XCTAssertEqual(p?.cantidad, 3)
        XCTAssertEqual(p?.precioCentavos, 125_050)
        XCTAssertEqual(p?.importeCentavos, 375_150)
        XCTAssertNil(R.partidaManual(clave: 1, nombre: "", cantidad: "1", precio: "10"))
        XCTAssertNil(R.partidaManual(clave: 1, nombre: "Cable", cantidad: "0", precio: "10"))
        XCTAssertNil(R.partidaManual(clave: 1, nombre: "Cable", cantidad: "1", precio: "diez"))
    }

    func testPartidaDeFrecuenteYCantidadesConTope() {
        let f = PartidaFrecuenteDto(name: "NVR 16 canales", brand: "Hikvision", unit: " ", unitCost: "4200", unitPrice: "5890.5", veces: 4)
        let p = R.partidaDeFrecuente(f, clave: 7)
        XCTAssertEqual(p.unidad, "Pieza")
        XCTAssertEqual(p.precioCentavos, 589_050)
        XCTAssertEqual(p.costoCentavos, 420_000)
        var lista = [p]
        lista = R.conCantidad(lista, clave: 7, cantidad: 0)
        XCTAssertEqual(lista[0].cantidad, 1)
        lista = R.conCantidad(lista, clave: 7, cantidad: 1_000_000)
        XCTAssertEqual(lista[0].cantidad, R.maxCantidad)
        XCTAssertEqual(R.siguienteClave(lista), 8)
        XCTAssertTrue(R.sinPartida(lista, clave: 7).isEmpty)
    }

    // MARK: Guardar

    func testFaltanteYBoton() {
        var b = R.Borrador()
        XCTAssertEqual(R.faltante(b), "Elige el cliente")
        b.cliente = R.Cliente(id: 2, nombre: "Clínica Santa Elena")
        XCTAssertEqual(R.faltante(b), "Agrega al menos una partida")
        b.partidas = [R.Partida(clave: 1, nombre: "Cable UTP", precioCentavos: 100)]
        XCTAssertNil(R.faltante(b))
        XCTAssertEqual(R.textoBoton(b), "Guardar borrador")
        b.revisorId = 101
        XCTAssertEqual(R.textoBoton(b), "Guardar y pedir revisión")
    }

    func testCuerpoDeCrear() {
        var b = R.Borrador()
        b.cliente = R.clienteSoloNombre("Farmacias del Sur")
        b.proyecto = "  "
        b.partidas = [R.Partida(clave: 1, nombre: "Cámara domo", cantidad: 2, precioCentavos: 125_050, costoCentavos: 90_000)]
        // 4 de diciembre de 2026, 18:00 UTC = 12:00 en México.
        let ahora = Date(timeIntervalSince1970: 1_796_407_200)
        let cuerpo = R.cuerpo(b, ahora: ahora)
        XCTAssertEqual(cuerpo?.segmento, "COMERCIAL")
        XCTAssertNil(cuerpo?.salesClientId)
        XCTAssertEqual(cuerpo?.clienteSinAlta, true)
        XCTAssertNil(cuerpo?.projectName)
        XCTAssertEqual(cuerpo?.issueDate, "2026-12-04")
        XCTAssertEqual(cuerpo?.validUntil, "2026-12-19")
        XCTAssertNil(cuerpo?.marginMode, "Sin elegir ni sugerencia no se manda: la API usa antes del IVA")
        XCTAssertEqual(cuerpo?.items.first?.qty, 2)
        XCTAssertEqual(cuerpo?.items.first?.unitPrice ?? 0, 1250.5, accuracy: 0.001)
        XCTAssertEqual(cuerpo?.items.first?.unitCost ?? 0, 900, accuracy: 0.001)
        XCTAssertEqual(cuerpo?.items.first?.tax, 16)
        XCTAssertNil(R.cuerpo(R.Borrador()))
        XCTAssertNil(R.cuerpoVistaPrevia(R.Borrador()))
    }

    // MARK: Totales

    func testTotalesAntesDelIva() {
        // Base 1,000 + 20 % = 1,200; IVA 192; total 1,392; anticipo 50 % = 696.
        let v = VistaPreviaDto(conIva: true, subtotal: "1200.00", discountTotal: "0", taxTotal: "192.00", marginPercent: "20",
                               marginAmount: "200.00", total: "1392.00", depositPercent: 50, depositAmount: "696.00",
                               marginMode: "ANTES_IVA", marginSubtotalAmount: "200.00")
        let filas = R.filasDeTotales(v) ?? []
        XCTAssertEqual(filas.map(\.etiqueta), ["Subtotal (con margen 20 %)", "IVA 16 %", "Total", "Anticipo 50 %", "Incluye margen 20 %"])
        XCTAssertEqual(filas.first(where: \.destacada)?.centavos, 139_200)
        XCTAssertEqual(filas.last?.tenue, true)
    }

    func testTotalesDespuesDelIva() {
        // Base 1,000; IVA 160; margen 20 % de 1,160 = 232; total 1,392 (el mismo).
        let v = VistaPreviaDto(conIva: true, subtotal: "1000", taxTotal: "160", marginPercent: "20", marginAmount: "232",
                               total: "1392", depositPercent: 0, depositAmount: "0", marginMode: "DESPUES_IVA")
        let filas = R.filasDeTotales(v) ?? []
        XCTAssertEqual(filas.map(\.etiqueta), ["Subtotal", "IVA 16 %", "Margen 20 %", "Total"])
        XCTAssertEqual(filas.map(\.centavos), [100_000, 16_000, 23_200, 139_200])
        XCTAssertNil(R.filasDeTotales(nil))
        XCTAssertNil(R.filasDeTotales(VistaPreviaDto(subtotal: "10")))
    }

    func testPorcentaje() {
        XCTAssertEqual(R.porcentaje(20), "20")
        XCTAssertEqual(R.porcentaje(20.5), "20.5")
    }

    // Adam, 18-12-2026: «para hacer una cotización se debe de iniciar la actividad de la cotización».
    func testLaCotizacionViajaConSuActividadYLaActividadNuevaEsComercial() {
        var b = R.Borrador(cliente: R.Cliente(id: 5, nombre: "IPADE"))
        b.activityId = 77
        XCTAssertEqual(R.cuerpo(b)?.activityId, 77)
        XCTAssertEqual(R.tituloActividad(" cámaras para IPADE "), "Cotización cámaras para IPADE")
        XCTAssertEqual(R.tituloActividad("Cotización CCTV Tox"), "Cotización CCTV Tox")
        XCTAssertFalse(R.puedeCrearActividad("cct"))
        let a = R.cuerpoActividad("cámaras para IPADE")
        XCTAssertEqual(a["coreKind"], .string("comercial"))
        XCTAssertEqual(a["titulo"], .string("Cotización cámaras para IPADE"))
    }
}
