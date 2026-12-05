import XCTest
@testable import NexaraApp

// MARK: - Margen general antes o después del IVA (decisión de Adam, 05-12-2026)
//
// La API manda `marginMode` en el detalle de la cotización: `ANTES_IVA` (las nuevas: subtotal, descuento, IVA, IEPS y
// retenciones ya traen el margen; subtotal - descuento + IVA + IEPS - retenciones = total) o `DESPUES_IVA` (las de
// siempre: subtotal e IVA sin margen y el margen se suma al final). Sin el campo (API vieja o cotización de antes) es
// `DESPUES_IVA`. La app no calcula nada: enseña las cifras tal como llegan. Estas pruebas cubren cómo se lee el modo,
// qué filas enseña el desglose en cada uno y que una respuesta vieja sigue leyéndose igual. Cada cifra está calculada
// a mano. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.
//
// Ejemplo base: partidas por $10,000.00 con 20 % de margen y IVA de 16 %.
//   - Antes del IVA:   subtotal $12,000.00 + IVA $1,920.00 = total $13,920.00.
//   - Después del IVA: subtotal $10,000.00 + IVA $1,600.00 = $11,600.00; con 20 % de margen, total $13,920.00.

final class CotizacionMargenModoTests: XCTestCase {

    // MARK: Datos de apoyo

    private func detalle(_ json: String) throws -> CotizacionDetalle {
        try JSONDecoder().decode(CotizacionDetalle.self, from: Data(json.utf8))
    }

    private let antesDelIva =
        #"{"marginMode":"ANTES_IVA","marginPercent":20,"subtotal":12000,"discountTotal":0,"taxTotal":1920,"iepsTotal":0,"retentionTotal":0,"total":13920,"conIva":true,"currency":"MXN","items":[{"tax":16}]}"#

    private let despuesDelIva =
        #"{"marginMode":"DESPUES_IVA","marginPercent":20,"subtotal":10000,"discountTotal":0,"taxTotal":1600,"total":13920,"conIva":true,"currency":"MXN","items":[{"tax":16}]}"#

    private func etiquetas(_ filas: [CotizacionEtapasRules.FilaDeTotales]) -> [String] {
        filas.map { $0.etiqueta }
    }

    private func valores(_ filas: [CotizacionEtapasRules.FilaDeTotales]) -> [String] {
        filas.map { $0.valor }
    }

    // MARK: El modo

    func testElModoSeLeeComoLoManda() {
        XCTAssertEqual(CotizacionMargenModo.desdeApi("ANTES_IVA"), .antesIva)
        XCTAssertEqual(CotizacionMargenModo.desdeApi("DESPUES_IVA"), .despuesIva)
    }

    func testSinModoOConUnoDesconocidoEsDespuesDelIVA() {
        // Igual que `margenModoGuardado` de la API: solo «ANTES_IVA» exacto es lo nuevo.
        XCTAssertEqual(CotizacionMargenModo.desdeApi(nil), .despuesIva)
        XCTAssertEqual(CotizacionMargenModo.desdeApi(""), .despuesIva)
        XCTAssertEqual(CotizacionMargenModo.desdeApi("antes_iva"), .despuesIva)
        XCTAssertEqual(CotizacionMargenModo.desdeApi("MITAD_Y_MITAD"), .despuesIva)
    }

    func testLosTextosYElValorQueViajaSonLosAcordados() {
        XCTAssertEqual(CotizacionMargenModo.antesIva.etiqueta, "Margen antes del IVA")
        XCTAssertEqual(CotizacionMargenModo.despuesIva.etiqueta, "Margen después del IVA")
        // Lo que se manda a la API en `marginMode` es la clave, no el texto.
        XCTAssertEqual(CotizacionMargenModo.allCases.map { $0.rawValue }, ["ANTES_IVA", "DESPUES_IVA"])
        XCTAssertEqual(CotizacionMargenModo.antesIva.notaDelDato, "Antes del IVA")
        XCTAssertEqual(CotizacionMargenModo.despuesIva.notaDelDato, "Sobre el total con IVA")
    }

    func testElDetalleLeeElModoYLasCifrasNuevas() throws {
        let d = try detalle(#"{"id":4,"marginMode":"ANTES_IVA","iepsTotal":"216.00","retentionTotal":108,"marginSubtotalAmount":2000}"#)
        XCTAssertEqual(d.marginMode, "ANTES_IVA")
        XCTAssertEqual(d.modoMargen, .antesIva)
        XCTAssertEqual(CotizacionesRules.centavos(d.iepsTotal), 21_600)
        XCTAssertEqual(CotizacionesRules.centavos(d.retentionTotal), 10_800)
        XCTAssertEqual(CotizacionesRules.centavos(d.marginSubtotalAmount), 200_000)
    }

    func testUnaRespuestaViejaSinLosCamposNuevosSigueLeyendose() throws {
        let d = try detalle(#"{"id":4,"estado":"ENVIADA","marginPercent":10,"subtotal":10000,"taxTotal":1600,"total":12760}"#)
        XCTAssertNil(d.marginMode)
        XCTAssertNil(d.iepsTotal)
        XCTAssertNil(d.retentionTotal)
        XCTAssertNil(d.marginSubtotalAmount)
        XCTAssertEqual(d.modoMargen, .despuesIva)
        XCTAssertEqual(d.id, 4)
        XCTAssertEqual(CotizacionesRules.centavos(d.total), 1_276_000)
    }

    func testUnModoConOtraFormaNoTumbaLaFichaYSeLeeComoDespuesDelIVA() throws {
        let d = try detalle(#"{"id":4,"marginMode":{"a":1},"iepsTotal":[1],"retentionTotal":{"x":2},"marginSubtotalAmount":[]}"#)
        XCTAssertEqual(d.id, 4)
        XCTAssertNil(d.marginMode)
        XCTAssertNil(d.iepsTotal)
        XCTAssertNil(d.retentionTotal)
        XCTAssertNil(d.marginSubtotalAmount)
        XCTAssertEqual(d.modoMargen, .despuesIva)
    }

    // MARK: Desglose antes del IVA

    func testAntesDelIVAElDesgloseTraeElMargenEnElSubtotalYNoSumaOtro() throws {
        let desglose = CotizacionEtapasRules.desglose(try detalle(antesDelIva))
        XCTAssertEqual(desglose.modoMargen, .antesIva)
        XCTAssertEqual(desglose.subtotalCentavos, 1_200_000)
        XCTAssertEqual(desglose.ivaCentavos, 192_000)
        XCTAssertEqual(desglose.totalCentavos, 1_392_000)
        // Subtotal + IVA = total: no queda un ajuste que sea «el margen» sumado otra vez.
        XCTAssertNil(desglose.ajusteCentavos)
        XCTAssertEqual(etiquetas(desglose.filas), ["Subtotal (con margen 20 %)", "IVA 16 %", "Total con IVA"])
        XCTAssertEqual(valores(desglose.filas), ["$12,000.00", "$1,920.00", "$13,920.00"])
        XCTAssertEqual(desglose.filas.map { $0.destacada }, [false, false, true])
    }

    func testAntesDelIVALaLineaTenueDiceCuantoIncluyeElMargen() throws {
        // Sin la cifra del servidor, solo el porcentaje: la app no la inventa.
        XCTAssertEqual(CotizacionEtapasRules.desglose(try detalle(antesDelIva)).notaDeMargen, "Incluye margen 20 %")
        let conCifra = #"{"marginMode":"ANTES_IVA","marginPercent":20,"marginSubtotalAmount":2000,"subtotal":12000,"taxTotal":1920,"total":13920}"#
        XCTAssertEqual(
            CotizacionEtapasRules.desglose(try detalle(conCifra)).notaDeMargen,
            "Incluye margen 20 %: $2,000.00"
        )
        // Un cero no es una cifra que enseñar.
        let enCero = #"{"marginMode":"ANTES_IVA","marginPercent":20,"marginSubtotalAmount":0,"subtotal":12000,"taxTotal":1920,"total":13920}"#
        XCTAssertEqual(CotizacionEtapasRules.desglose(try detalle(enCero)).notaDeMargen, "Incluye margen 20 %")
    }

    func testAntesDelIVAEnsenaDescuentoIEPSYRetencionesTalComoLosManda() throws {
        // Base $10,000 con 20 % de margen: subtotal $12,000; descuento $1,000 -> $1,200; IVA 16 % de $10,800 = $1,728;
        // IEPS 2 % = $216; retención 1 % = $108. Total = 12,000 - 1,200 + 1,728 + 216 - 108 = $12,636.
        let json = #"{"marginMode":"ANTES_IVA","marginPercent":20,"subtotal":12000,"discountTotal":1200,"taxTotal":1728,"iepsTotal":216,"retentionTotal":108,"total":12636,"conIva":true,"items":[{"tax":16}]}"#
        let desglose = CotizacionEtapasRules.desglose(try detalle(json))
        XCTAssertNil(desglose.ajusteCentavos)
        XCTAssertEqual(
            etiquetas(desglose.filas),
            ["Subtotal (con margen 20 %)", "Descuento", "IVA 16 %", "IEPS", "Retenciones", "Total con IVA"]
        )
        XCTAssertEqual(
            valores(desglose.filas),
            ["$12,000.00", "-$1,200.00", "$1,728.00", "$216.00", "-$108.00", "$12,636.00"]
        )
    }

    func testAntesDelIVAElDescuentoElIEPSYLasRetencionesEnCeroNoSeEnsenan() throws {
        let desglose = CotizacionEtapasRules.desglose(try detalle(antesDelIva))
        XCTAssertFalse(etiquetas(desglose.filas).contains("Descuento"))
        XCTAssertFalse(etiquetas(desglose.filas).contains("IEPS"))
        XCTAssertFalse(etiquetas(desglose.filas).contains("Retenciones"))
    }

    func testAntesDelIVASiLasCifrasNoCuadranSeDiceComoAjuste() throws {
        // Una cotización mal guardada no esconde la diferencia: el total manda y la diferencia se ve.
        let json = #"{"marginMode":"ANTES_IVA","marginPercent":20,"subtotal":12000,"taxTotal":1920,"total":14000}"#
        let desglose = CotizacionEtapasRules.desglose(try detalle(json))
        XCTAssertEqual(desglose.ajusteCentavos, 8_000)
        XCTAssertEqual(etiquetas(desglose.filas), ["Subtotal (con margen 20 %)", "IVA", "Ajuste", "Total con IVA"])
        XCTAssertEqual(valores(desglose.filas).last, "$14,000.00")
    }

    func testAntesDelIVASinMargenElSubtotalNoDiceMargen() throws {
        let json = #"{"marginMode":"ANTES_IVA","marginPercent":0,"subtotal":10000,"taxTotal":1600,"total":11600}"#
        let desglose = CotizacionEtapasRules.desglose(try detalle(json))
        XCTAssertEqual(desglose.subtotalEtiqueta, "Subtotal")
        XCTAssertNil(desglose.notaDeMargen)
        XCTAssertNil(CotizacionEtapasRules.desglose(try detalle(#"{"marginMode":"ANTES_IVA","subtotal":1,"total":1}"#)).notaDeMargen)
    }

    func testAntesDelIVASinFacturaNoCobraIVAYLlamaTotalAlTotal() throws {
        let json = #"{"marginMode":"ANTES_IVA","marginPercent":10,"subtotal":11000,"taxTotal":0,"total":11000,"conIva":false,"currency":"usd"}"#
        let desglose = CotizacionEtapasRules.desglose(try detalle(json))
        XCTAssertFalse(desglose.conIva)
        XCTAssertNil(desglose.ajusteCentavos)
        XCTAssertEqual(etiquetas(desglose.filas), ["Subtotal (con margen 10 %)", "IVA", "Total"])
        XCTAssertEqual(valores(desglose.filas), ["$11,000.00", "Sin IVA (sin factura)", "$11,000.00 USD"])
    }

    // MARK: Desglose después del IVA (como siempre)

    func testDespuesDelIVAElDesgloseEsElDeSiempre() throws {
        let desglose = CotizacionEtapasRules.desglose(try detalle(despuesDelIva))
        XCTAssertEqual(desglose.modoMargen, .despuesIva)
        XCTAssertEqual(desglose.subtotalCentavos, 1_000_000)
        XCTAssertEqual(desglose.ivaCentavos, 160_000)
        XCTAssertEqual(desglose.totalCentavos, 1_392_000)
        // El margen sale como la diferencia que se suma al final: $11,600.00 -> $13,920.00.
        XCTAssertEqual(desglose.ajusteCentavos, 232_000)
        XCTAssertEqual(etiquetas(desglose.filas), ["Subtotal", "IVA 16 %", "Ajuste", "Total con IVA"])
        XCTAssertEqual(valores(desglose.filas), ["$10,000.00", "$1,600.00", "$2,320.00", "$13,920.00"])
        XCTAssertNil(desglose.notaDeMargen)
    }

    func testSinModoElDesgloseEsElDeSiempreAunqueHayaMargen() throws {
        let desglose = CotizacionEtapasRules.desglose(
            try detalle(#"{"subtotal":10000,"taxTotal":1600,"total":12760,"marginPercent":10}"#)
        )
        XCTAssertEqual(desglose.modoMargen, .despuesIva)
        XCTAssertEqual(desglose.ajusteCentavos, 116_000)
        XCTAssertEqual(etiquetas(desglose.filas), ["Subtotal", "IVA", "Ajuste", "Total con IVA"])
        XCTAssertEqual(valores(desglose.filas), ["$10,000.00", "$1,600.00", "$1,160.00", "$12,760.00"])
        XCTAssertNil(desglose.notaDeMargen)
        XCTAssertEqual(desglose.subtotalEtiqueta, "Subtotal")
    }

    func testDespuesDelIVAElDescuentoYElIEPSSiguenDentroDelAjusteComoHoy() throws {
        // En la forma de siempre no hay filas de descuento, IEPS ni retenciones: lo que sobra es «Ajuste».
        let conDescuento = CotizacionEtapasRules.desglose(
            try detalle(#"{"marginMode":"DESPUES_IVA","subtotal":10000,"taxTotal":1440,"total":10440,"discountTotal":1000}"#)
        )
        XCTAssertEqual(conDescuento.ajusteCentavos, -100_000)
        XCTAssertEqual(etiquetas(conDescuento.filas), ["Subtotal", "IVA", "Ajuste", "Total con IVA"])
        let conIeps = CotizacionEtapasRules.desglose(
            try detalle(#"{"marginMode":"DESPUES_IVA","subtotal":1000,"taxTotal":160,"iepsTotal":80,"total":1240}"#)
        )
        XCTAssertEqual(conIeps.ajusteCentavos, 8_000)
        XCTAssertFalse(etiquetas(conIeps.filas).contains("IEPS"))
        XCTAssertEqual(valores(conIeps.filas), ["$1,000.00", "$160.00", "$80.00", "$1,240.00"])
    }

    func testSinCifrasElDesgloseNoInventaNada() throws {
        let vacio = CotizacionEtapasRules.desglose(try detalle(#"{}"#))
        XCTAssertEqual(vacio.modoMargen, .despuesIva)
        XCTAssertNil(vacio.ajusteCentavos)
        XCTAssertEqual(etiquetas(vacio.filas), ["Subtotal", "IVA", "Total con IVA"])
        XCTAssertEqual(valores(vacio.filas), ["—", "—", "—"])
        let vacioAntes = CotizacionEtapasRules.desglose(try detalle(#"{"marginMode":"ANTES_IVA"}"#))
        XCTAssertNil(vacioAntes.ajusteCentavos)
        XCTAssertEqual(valores(vacioAntes.filas), ["—", "—", "—"])
    }

    // MARK: El total es el mismo en los dos modos

    func testElTotalEsElMismoNumeroEnLosDosModos() throws {
        let antes = CotizacionEtapasRules.desglose(try detalle(antesDelIva))
        let despues = CotizacionEtapasRules.desglose(try detalle(despuesDelIva))
        XCTAssertEqual(antes.totalCentavos, despues.totalCentavos)
        XCTAssertEqual(antes.filas.last, despues.filas.last)
        // La cabecera y su frase dicen lo mismo en los dos.
        XCTAssertEqual(
            CotizacionEtapasRules.totalCentavos(try detalle(antesDelIva)),
            CotizacionEtapasRules.totalCentavos(try detalle(despuesDelIva))
        )
    }

    // MARK: Para decidir

    func testElMargenDiceDondeSeAplico() throws {
        let antes = CotizacionEtapasRules.datosParaDecidir(try detalle(#"{"marginMode":"ANTES_IVA","marginPercent":12.5}"#))
        XCTAssertEqual(antes.first?.etiqueta, "Margen")
        XCTAssertEqual(antes.first?.valor, "12.5 %")
        XCTAssertEqual(antes.first?.nota, "Antes del IVA")
        let despues = CotizacionEtapasRules.datosParaDecidir(try detalle(#"{"marginMode":"DESPUES_IVA","marginPercent":12.5}"#))
        XCTAssertEqual(despues.first?.nota, "Sobre el total con IVA")
        // Una cotización de antes (sin `marginMode`) se queda como estaba.
        let vieja = CotizacionEtapasRules.datosParaDecidir(try detalle(#"{"marginPercent":12.5}"#))
        XCTAssertEqual(vieja.first?.nota, "Sobre el total con IVA")
    }

    func testUnMargenEnCeroNoEsUnDatoEnNingunModo() throws {
        let json = #"{"marginMode":"ANTES_IVA","marginPercent":0}"#
        XCTAssertTrue(CotizacionEtapasRules.datosParaDecidir(try detalle(json)).isEmpty)
    }

    // MARK: Retomar no pisa el modo

    func testRetomarComoBorradorSoloMandaElEstadoYNoTocaElModo() throws {
        // `PUT cotizaciones/:id` parcial: sin `marginMode` la API conserva el guardado.
        let datos = try JSONEncoder().encode(CotizacionRetomarCuerpo())
        let mapa = try XCTUnwrap(JSONSerialization.jsonObject(with: datos) as? [String: Any])
        XCTAssertEqual(Set(mapa.keys), ["status"])
        XCTAssertEqual(mapa["status"] as? String, "BORRADOR")
    }
}
