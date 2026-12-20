import XCTest
@testable import NexaraApp

// «Editar» un gasto propio (tanda 2 de «funciones que faltan», 20-12-2026): qué trae la hoja al abrirse, cuándo hay
// cambios, qué le falta para guardar y qué viaja al servidor. Funciones puras: no tocan red ni pantalla. Escritas sin Mac;
// las corre el trabajo «iOS · pruebas unitarias» del CI (objetivo `NexaraAppTests`).

final class GastosEdicionTests: XCTestCase {

    /// 20-dic-2026 12:00 UTC = 06:00 en la Ciudad de México: «hoy» es el 20.
    private let hoy = Date(timeIntervalSince1970: 1_797_768_000)

    private func gasto(
        concepto: String? = "Casetas a Veracruz",
        monto: String? = "350.00",
        categoria: String? = "Material",
        fecha: String? = "2026-12-18T12:00:00.000Z",
        recurrente: Bool? = false
    ) -> Gasto {
        Gasto(
            idServidor: 7,
            concepto: concepto,
            categoria: categoria,
            montoSolicitado: monto,
            estatusPago: "Pendiente",
            fechaGasto: fecha,
            esRecurrente: recurrente
        )
    }

    // MARK: Lo que trae la hoja

    func testElBorradorEsElGastoComoEstaGuardado() {
        let b = GastosEdicionRules.borrador(de: gasto())
        XCTAssertEqual(b.concepto, "Casetas a Veracruz")
        XCTAssertEqual(b.importe, "350.00")
        XCTAssertEqual(b.categoria, "Material")
        XCTAssertFalse(b.recurrente)
        XCTAssertEqual(b.fecha, "2026-12-18")
    }

    func testElBorradorToleraLoQueFalta() {
        var g = Gasto(idServidor: 7, razonGasto: "Texto heredado", estatusPago: "Pendiente")
        g.fechaSolicitud = "2026-12-10T09:00:00.000Z"
        let b = GastosEdicionRules.borrador(de: g)
        XCTAssertEqual(b.concepto, "Texto heredado")
        XCTAssertEqual(b.importe, "")
        XCTAssertEqual(b.categoria, "Otro")
        XCTAssertEqual(b.fecha, "2026-12-10")
        XCTAssertEqual(GastosEdicionRules.borrador(de: Gasto(idServidor: 7)).fecha, "")
    }

    func testLaCategoriaDesconocidaCaeEnOtroYLaConocidaIgnoraMayusculas() {
        XCTAssertEqual(GastosEdicionRules.categoriaVigente("material"), "Material")
        XCTAssertEqual(GastosEdicionRules.categoriaVigente("NÓMINA"), "Nómina")
        XCTAssertEqual(GastosEdicionRules.categoriaVigente("Cosas raras"), "Otro")
        XCTAssertEqual(GastosEdicionRules.categoriaVigente(nil), "Otro")
    }

    // MARK: Cambios

    func testSinTocarNadaNoHayCambios() {
        let original = GastosEdicionRules.borrador(de: gasto())
        XCTAssertFalse(GastosEdicionRules.hayCambios(original, original: original, fotoNueva: false))
    }

    func testUnImporteIgualEscritoDeOtraFormaNoCuentaComoCambio() {
        let original = GastosEdicionRules.borrador(de: gasto())
        var nuevo = original
        nuevo.importe = "350"
        XCTAssertFalse(GastosEdicionRules.hayCambios(nuevo, original: original, fotoNueva: false))
        nuevo.importe = "$350.0"
        XCTAssertFalse(GastosEdicionRules.hayCambios(nuevo, original: original, fotoNueva: false))
        nuevo.concepto = "  Casetas a Veracruz  "
        XCTAssertFalse(GastosEdicionRules.hayCambios(nuevo, original: original, fotoNueva: false))
    }

    func testCualquierDatoCambiadoOUnaFotoNuevaSonCambios() {
        let original = GastosEdicionRules.borrador(de: gasto())
        var nuevo = original
        nuevo.importe = "360.00"
        XCTAssertTrue(GastosEdicionRules.hayCambios(nuevo, original: original, fotoNueva: false))
        nuevo = original
        nuevo.categoria = "Servicios"
        XCTAssertTrue(GastosEdicionRules.hayCambios(nuevo, original: original, fotoNueva: false))
        nuevo = original
        nuevo.recurrente = true
        XCTAssertTrue(GastosEdicionRules.hayCambios(nuevo, original: original, fotoNueva: false))
        nuevo = original
        nuevo.fecha = "2026-12-19"
        XCTAssertTrue(GastosEdicionRules.hayCambios(nuevo, original: original, fotoNueva: false))
        XCTAssertTrue(GastosEdicionRules.hayCambios(original, original: original, fotoNueva: true))
    }

    // MARK: Qué le falta para guardar

    func testLoQueFaltaSigueElOrdenDelFormulario() {
        let original = GastosEdicionRules.borrador(de: gasto())
        var nuevo = original
        nuevo.importe = ""
        XCTAssertEqual(GastosEdicionRules.falta(nuevo, original: original, fotoNueva: false), "Captura cuánto se gastó")
        nuevo.importe = "abc"
        XCTAssertEqual(GastosEdicionRules.falta(nuevo, original: original, fotoNueva: false), "Ese importe no se entiende")
        nuevo.importe = "0"
        XCTAssertEqual(GastosEdicionRules.falta(nuevo, original: original, fotoNueva: false), "El importe tiene que ser mayor que cero")
        nuevo.importe = "360"
        nuevo.concepto = "   "
        XCTAssertEqual(GastosEdicionRules.falta(nuevo, original: original, fotoNueva: false), "Di en qué se gastó")
    }

    func testSinCambiosNoSePuedeGuardarYConCambiosSi() {
        let original = GastosEdicionRules.borrador(de: gasto())
        XCTAssertEqual(
            GastosEdicionRules.falta(original, original: original, fotoNueva: false),
            "Cambia algún dato para guardar"
        )
        var nuevo = original
        nuevo.importe = "360.00"
        XCTAssertNil(GastosEdicionRules.falta(nuevo, original: original, fotoNueva: false))
        // Solo la foto nueva ya es un cambio.
        XCTAssertNil(GastosEdicionRules.falta(original, original: original, fotoNueva: true))
    }

    // MARK: La fecha que viaja

    func testLaFechaSoloViajaSiCambio() {
        let original = GastosEdicionRules.borrador(de: gasto())
        XCTAssertNil(GastosEdicionRules.fechaParaEnviar(original, original: original))
        var nuevo = original
        nuevo.fecha = "2026-12-19"
        XCTAssertEqual(GastosEdicionRules.fechaParaEnviar(nuevo, original: original), "2026-12-19")
        nuevo.fecha = "  "
        XCTAssertNil(GastosEdicionRules.fechaParaEnviar(nuevo, original: original))
    }

    // MARK: Los días que ofrece la hoja

    func testUnGastoRecienteOfreceLosMismosDiasQueElAlta() {
        let original = GastosEdicionRules.borrador(de: gasto(fecha: "2026-12-18T12:00:00.000Z"))
        let dias = GastosEdicionRules.opcionesDeFecha(original: original, hoy: hoy)
        XCTAssertEqual(dias.map(\.valorApi), ["2026-12-20", "2026-12-19", "2026-12-18", "2026-12-17"])
    }

    func testUnGastoMasViejoConservaSuDiaActualAlPrincipio() {
        let original = GastosEdicionRules.borrador(de: gasto(fecha: "2026-12-01T12:00:00.000Z"))
        let dias = GastosEdicionRules.opcionesDeFecha(original: original, hoy: hoy)
        XCTAssertEqual(dias.count, 5)
        XCTAssertEqual(dias.first?.valorApi, "2026-12-01")
        XCTAssertTrue(dias.first?.etiqueta.hasSuffix("la actual") ?? false)
        XCTAssertEqual(dias.dropFirst().map(\.valorApi), ["2026-12-20", "2026-12-19", "2026-12-18", "2026-12-17"])
    }

    func testSinFechaLegibleSeOfrecenLosDiasDelAlta() {
        let original = GastosEdicionRules.borrador(de: Gasto(idServidor: 7, montoSolicitado: "10.00", estatusPago: "Pendiente"))
        XCTAssertEqual(GastosEdicionRules.opcionesDeFecha(original: original, hoy: hoy).count, GastosRules.diasDeAlta)
    }
}
