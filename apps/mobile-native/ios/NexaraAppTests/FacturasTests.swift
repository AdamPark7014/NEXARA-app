import XCTest
@testable import NexaraApp

/// Espejo de `FacturasRulesTest.kt`: las dos apps dicen y permiten lo mismo.
final class FacturasTests: XCTestCase {
    private typealias R = FacturasReglas

    private let borrador = Factura(
        id: 1, invoiceNumber: "FAC-1", type: "ACCOUNTS_RECEIVABLE", status: "DRAFT", issueDate: "2026-12-24T00:00:00.000Z",
        totalAmount: "1160", paidAmount: "0", satPaymentMethod: "PUE", receptorName: "Cliente de prueba", receptorRfc: "XAXX010101000"
    )
    private let egreso = Factura(id: 6, type: "ACCOUNTS_PAYABLE", status: "DRAFT", totalAmount: "500.5", paidAmount: "100", emisorName: "Proveedor")

    private func con(_ f: Factura, _ cambio: (inout Factura) -> Void) -> Factura {
        var copia = f
        cambio(&copia)
        return copia
    }

    private var timbrada: Factura {
        con(borrador) {
            $0.id = 2
            $0.status = "SENT"
            $0.cfdiUuid = "uuid"
            $0.satPaymentMethod = "PPD"
        }
    }
    private var cancelada: Factura {
        con(timbrada) {
            $0.id = 3
            $0.status = "CANCELLED"
            $0.isCancelled = true
        }
    }
    private var pagada: Factura {
        con(timbrada) {
            $0.id = 4
            $0.status = "PAID"
            $0.paidAmount = "1160"
        }
    }
    private var nota: Factura {
        con(timbrada) {
            $0.id = 5
            $0.esNotaCredito = true
        }
    }

    private func concepto(cantidad: String = "1", precio: String = "1000") -> R.Concepto {
        R.Concepto(clave: 1, descripcion: "Servicio", cantidad: cantidad, precio: precio)
    }

    func testUnaFacturaEnDolaresDiceQueSonDolares() {
        XCTAssertEqual(R.importe(borrador), "$1,160.00")
        XCTAssertEqual(R.importe(con(borrador) { $0.currency = "MXN" }), "$1,160.00")
        XCTAssertEqual(R.importe(con(borrador) { $0.currency = "usd" }), "$1,160.00 USD")
    }

    func testElEstadoDiceLoFiscalHastaQueSeTimbraYLuegoElCobro() {
        XCTAssertEqual(R.estadoDeFila(borrador).texto, "Sin timbrar")
        XCTAssertEqual(R.estadoDeFila(con(borrador) { $0.faltaParaTimbrar = ["uso de CFDI"] }).texto, "Faltan datos")
        XCTAssertEqual(R.estadoDeFila(timbrada).texto, "Enviada")
        XCTAssertEqual(R.estadoFiscal(timbrada).texto, "Timbrada · PPD")
        XCTAssertEqual(R.estadoDeFila(cancelada).texto, "Cancelada")
        XCTAssertEqual(R.estadoDeFila(con(timbrada) { $0.cancelRequestedAt = "2026-12-24T10:00:00Z" }).texto, "Cancelación en espera")
        XCTAssertEqual(R.estadoDeFila(con(timbrada) { $0.vencida = true }).texto, "Vencida")
        XCTAssertEqual(R.estadoDeFila(nota).texto, "Nota de crédito")
        // Un egreso no se timbra aquí: no le falta nada fiscal.
        XCTAssertEqual(R.estadoDeFila(egreso).texto, "Borrador")
    }

    func testLasFechasDeCalendarioNoSeRecorrenUnDia() {
        XCTAssertEqual(R.fechaLarga("2026-12-24T00:00:00.000Z"), "24 de diciembre de 2026")
        XCTAssertEqual(R.fecha(nil), "—")
    }

    func testCadaFiltroEnsenaLoSuyo() {
        let todas = [borrador, timbrada, cancelada, pagada, nota, egreso]
        func ids(_ f: R.Filtro, _ q: String = "") -> [Int] { R.aplicar(todas, f, q).compactMap { $0.id } }
        XCTAssertEqual(ids(.todas).count, 6)
        XCTAssertEqual(ids(.porTimbrar), [1])
        XCTAssertEqual(ids(.porCobrar), [2])
        XCTAssertEqual(ids(.pagadas), [4])
        XCTAssertEqual(ids(.notas), [5])
        XCTAssertEqual(ids(.egresos), [6])
        XCTAssertEqual(ids(.canceladas), [3])
        XCTAssertEqual(ids(.todas, "  proveedor "), [6])
        XCTAssertTrue(ids(.todas, "nadie").isEmpty)
    }

    func testLoEnviadoSinCfdiAquiSiSeDebeYElBorradorNo() {
        let enviada = con(borrador) {
            $0.id = 7
            $0.status = "SENT"
            $0.vencida = true
        }
        XCTAssertEqual(R.estadoDeFila(enviada).texto, "Vencida")
        XCTAssertTrue(R.cumple(enviada, .porCobrar))
        XCTAssertFalse(R.cumple(enviada, .porTimbrar))
        XCTAssertTrue(R.puedePagar(enviada))
        XCTAssertFalse(R.puedePagar(borrador))
        XCTAssertFalse(R.cumple(borrador, .porCobrar))
    }

    func testDiceQueFaltaParaTimbrar() {
        XCTAssertNil(R.faltaParaTimbrar(borrador))
        XCTAssertEqual(R.faltaParaTimbrar(con(borrador) { $0.faltaParaTimbrar = ["RFC del receptor"] }), "Del cliente: RFC.")
        XCTAssertEqual(
            R.faltaParaTimbrar(con(borrador) { $0.faltaParaTimbrar = ["RFC del receptor", "CP fiscal del receptor (CFDI 4.0)", "uso de CFDI", "RFC del emisor"] }),
            "Del cliente: RFC y CP fiscal.\nDe la factura: uso de CFDI.\nDe tu empresa: RFC."
        )
        XCTAssertNil(R.faltaParaTimbrar(con(timbrada) { $0.faltaParaTimbrar = ["RFC del receptor"] }))
    }

    func testSoloSeOfreceLoQueSePuede() {
        XCTAssertTrue(R.puedeTimbrar(borrador))
        XCTAssertFalse(R.puedeTimbrar(con(borrador) { $0.status = "STAMPING" }))
        XCTAssertTrue(R.puedeTimbrar(con(borrador) {
            $0.status = "STAMPING"
            $0.timbradoAtorado = true
        }))
        XCTAssertFalse(R.puedeTimbrar(timbrada))
        XCTAssertFalse(R.puedeTimbrar(egreso))

        XCTAssertTrue(R.puedePagar(timbrada))
        XCTAssertTrue(R.puedePagar(egreso))
        XCTAssertFalse(R.puedePagar(pagada))
        XCTAssertFalse(R.puedePagar(nota))
        XCTAssertFalse(R.puedePagar(con(egreso) {
            $0.purchaseOrderId = 3
            $0.matchStatus = "VARIANCE"
        }))
        XCTAssertTrue(R.puedePagar(con(egreso) {
            $0.purchaseOrderId = 3
            $0.matchStatus = "WAIVED"
        }))

        XCTAssertTrue(R.puedeAcreditar(timbrada))
        XCTAssertFalse(R.puedeAcreditar(nota))
        XCTAssertFalse(R.puedeAcreditar(cancelada))
        XCTAssertTrue(R.puedeCancelar(timbrada))
        XCTAssertFalse(R.puedeCancelar(con(timbrada) { $0.cancelRequestedAt = "2026-12-24" }))
        XCTAssertFalse(R.puedeEliminar(timbrada))
    }

    func testLaListaDiceQueLeFaltaALaFactura() {
        func falta(_ datos: [String]) -> String? { R.queFalta(con(borrador) { $0.faltaParaTimbrar = datos }) }
        XCTAssertNil(falta([]))
        XCTAssertEqual(falta(["uso de CFDI"]), "falta uso de CFDI")
        XCTAssertEqual(falta(["RFC del receptor", "CP fiscal del receptor (CFDI 4.0)", "RFC del emisor"]), "falta RFC y CP fiscal")
        XCTAssertEqual(falta(["RFC del receptor", "CP fiscal del receptor (CFDI 4.0)", "uso de CFDI"]), "falta RFC, CP fiscal y 1 más")
    }

    func testLaVencidaDiceCuantoLlevaYNoCuandoSeEmitio() {
        let ahora = Date(timeIntervalSince1970: 1_798_653_600) // 30 dic 2026, 12:00 en México
        let vencida = con(timbrada) {
            $0.vencida = true
            $0.dueDate = "2026-11-24T00:00:00.000Z"
        }
        XCTAssertEqual(R.secundario(vencida, ahora: ahora), "FAC-1 · venció hace 36 días")
        XCTAssertEqual(R.secundario(con(vencida) { $0.dueDate = "2026-12-29" }, ahora: ahora), "FAC-1 · venció ayer")
        XCTAssertEqual(R.secundario(con(vencida) { $0.dueDate = nil }, ahora: ahora), "FAC-1 · 24 dic")
        XCTAssertNil(R.vencio(con(timbrada) { $0.dueDate = "2026-11-24" }, ahora: ahora))
    }

    func testElBotonGrandeSigueElCaminoDeLaFactura() {
        XCTAssertEqual(R.principal(borrador, edita: true), .timbrar)
        XCTAssertEqual(R.principal(timbrada, edita: true), .enviar)
        XCTAssertEqual(R.principal(con(timbrada) { $0.emailSentAt = "2026-12-24" }, edita: true), .pagar)
        XCTAssertNil(R.principal(cancelada, edita: true))
        XCTAssertNil(R.principal(borrador, edita: false))
    }

    func testFaltaElComplementoSoloEnParcialidades() {
        let pago = FacturaPago(id: 1, amount: "100")
        XCTAssertTrue(R.faltaComplemento(timbrada, pago))
        XCTAssertFalse(R.faltaComplemento(timbrada, FacturaPago(id: 1, amount: "100", cfdiPaymentUuid: "u")))
        XCTAssertFalse(R.faltaComplemento(con(timbrada) { $0.satPaymentMethod = "PUE" }, pago))
    }

    func testSinAccesoNoSeTimbraConElProveedorCaidoSeDejaIntentar() {
        XCTAssertFalse(R.timbradoBloqueado(nil))
        XCTAssertFalse(R.timbradoBloqueado(FacturasConexion(estado: "conectado")))
        XCTAssertFalse(R.timbradoBloqueado(FacturasConexion(estado: "sin_respuesta")))
        XCTAssertTrue(R.timbradoBloqueado(FacturasConexion(estado: "credenciales")))
        XCTAssertEqual(R.textoDeTimbrado(FacturasConexion(ambiente: "produccion", proveedor: "facturama")), "Timbra con Facturama")
        XCTAssertTrue(R.textoDeTimbrado(FacturasConexion(ambiente: "pruebas", proveedor: "facturama")).hasSuffix("no son fiscales"))
    }

    func testElPagoDiceSiElComplementoQuedo() {
        XCTAssertEqual(R.avisoDePago(FacturaPagoRespuesta()), "Pago registrado")
        XCTAssertEqual(
            R.avisoDePago(FacturaPagoRespuesta(complement: FacturaComplemento(cfdiPaymentUuid: "u"))), "Pago registrado y complemento timbrado"
        )
        XCTAssertTrue(R.avisoDePago(FacturaPagoRespuesta(complementStampWarning: "sin saldo")).contains("no se timbró: sin saldo"))
    }

    func testElTotalAdelantaLoMismoQueCobraElServidor() {
        XCTAssertEqual(R.total([concepto()]), 116_000)
        XCTAssertEqual(R.total([concepto(precio: "1999.99")]), 231_999)
        // Honorarios: IVA 16, ISR 10 e IVA retenido 10.6667.
        var honorarios = concepto()
        honorarios.retIsr = 10
        honorarios.retIva = 10.6667
        XCTAssertEqual(R.total([honorarios]), 95_333)
        var conDescuento = concepto()
        conDescuento.descuento = 100
        XCTAssertEqual(R.total([conDescuento]), 104_400)
        // Un número absurdo no tira la app.
        XCTAssertGreaterThan(R.importe(concepto(cantidad: "999999999999", precio: "999999999999")), 0)
    }

    func testSeDiceLoPrimeroQueFalta() {
        var b = R.Borrador(emision: "2026-12-24", vencimiento: "2027-01-23")
        XCTAssertEqual(R.falta(b)?.contains("cliente"), true)
        b.nombre = "Cliente"
        b.cp = "72"
        XCTAssertEqual(R.falta(b), "El código postal fiscal lleva 5 dígitos")
        XCTAssertEqual(R.faltaDespues(b), "Para timbrar falta: RFC.")
        b.faltaDeEmpresa = ["RFC", "CP fiscal"]
        XCTAssertEqual(R.faltaDespues(b), "Para timbrar falta: RFC.\nDe tu empresa falta: RFC y CP fiscal.")
        b.faltaDeEmpresa = []
        b.cp = "72000"
        XCTAssertEqual(R.falta(b), "Agrega al menos un concepto")
        b.conceptos = [concepto(precio: "")]
        XCTAssertEqual(R.falta(b), "El precio debe ser mayor a cero.")
        b.conceptos = [concepto(), concepto(cantidad: "0")]
        XCTAssertEqual(R.falta(b)?.hasPrefix("Concepto 2:"), true)
        b.conceptos = [concepto()]
        XCTAssertNil(R.falta(b))
    }

    func testLoQueSeMandaRespetaAlSat() {
        var b = R.Borrador(
            contraparteId: 7, nombre: " Cliente ", rfc: "xaxx010101000", cp: "72000", metodo: "PPD", emision: "2026-12-24",
            vencimiento: "2027-01-23", conceptos: [concepto(precio: "1,500.50")]
        )
        let nueva = R.cuerpo(b, nueva: true)
        XCTAssertEqual(nueva.type, "ACCOUNTS_RECEIVABLE")
        XCTAssertEqual(nueva.clientId, 7)
        XCTAssertEqual(nueva.satPaymentForm, "99")
        XCTAssertEqual(nueva.receptorRfc, "XAXX010101000")
        XCTAssertEqual(nueva.receptorName, "Cliente")
        XCTAssertEqual(nueva.items?.first?.unitPrice, 1500.5)
        // Al editar no se cambia de tipo ni de cliente.
        let edicion = R.cuerpo(b, nueva: false)
        XCTAssertNil(edicion.type)
        XCTAssertNil(edicion.clientId)
        b.metodo = "PUE"
        XCTAssertEqual(R.cuerpo(b, nueva: true).satPaymentForm, "03")
    }

    func testUnBorradorGuardadoVuelveSinPerderNada() throws {
        // Los importes llegan como texto o como número.
        let json = #"{"id":1,"type":"ACCOUNTS_RECEIVABLE","status":"DRAFT","satPaymentMethod":"PUE","satPaymentForm":"FP01","#
            + #""receptorRegime":"R626","items":[{"description":"Cámara","quantity":2,"unitPrice":"1500.50","taxRate":"8.00","#
            + #""isrRetRate":"1.25","ivaRetRate":"0"}]}"#
        let b = R.borrador(de: try JSONDecoder().decode(Factura.self, from: Data(json.utf8)))
        XCTAssertEqual(b.regimen, "626")
        XCTAssertEqual(b.forma, "01")
        let c = try XCTUnwrap(b.conceptos.first)
        XCTAssertEqual(c.cantidad, "2")
        XCTAssertEqual(c.precio, "1500.5")
        XCTAssertEqual(c.iva, "8")
        XCTAssertEqual(c.retIsr, 1.25)
        XCTAssertNil(c.retIva)
    }

    func testCorreosYMotivos() {
        XCTAssertEqual(R.correos("a@b.mx; c@d.mx, a@b.mx"), ["a@b.mx", "c@d.mx"])
        XCTAssertTrue(R.correoValido("pagos@empresa.com.mx"))
        XCTAssertFalse(R.correoValido("pagos@empresa"))
        XCTAssertNil(R.problemaDeCancelacion("02", ""))
        XCTAssertNotNil(R.problemaDeCancelacion("01", "corto"))
        XCTAssertNil(R.problemaDeCancelacion("01", "ad662d33-6934-459c-a128-bdf0393e0f44"))
    }

    func testLosNumerosSeTecleanOSePeganComoSalgan() {
        XCTAssertEqual(R.decimal("1,500.00"), "1500.00")
        XCTAssertEqual(R.decimal("1500,50"), "1500.50")
        XCTAssertEqual(R.decimal("2.1234567"), "2.123456")
        XCTAssertEqual(R.decimal("a12"), "12")
    }

    func testFacturanLosMismosPuestosQueEnLaWeb() {
        func con(_ rol: String, superAdmin: Bool = false) -> SessionUser {
            var u = SessionUser(
                id: "7", nombre: "Prueba", email: "prueba@demo.invalid", role: rol, department: nil, token: "t", permissions: [],
                isSuperAdmin: superAdmin, isClient: false, isBranchUser: false, clientId: nil, branchId: nil
            )
            u.roleKey = rol
            return u
        }
        for rol in ["ceo", "dir_admin", "contabilidad", "administrativo"] { XCTAssertTrue(R.puedeFacturar(con(rol)), rol) }
        for rol in ["rh", "coord_admin", "arquitecto", "tecnico"] { XCTAssertFalse(R.puedeFacturar(con(rol)), rol) }
        XCTAssertTrue(R.puedeFacturar(con("rh", superAdmin: true)))
        XCTAssertFalse(R.puedeCrearSeries(con("administrativo")))
        XCTAssertTrue(R.puedeCrearSeries(con("contabilidad")))
        XCTAssertFalse(R.puedeFacturar(nil))
    }

    func testLaLigaAbreEsaFacturaEnLaApp() {
        let esperado = DeepLinkDestination.core(CoreLink(module: .actividades, entityId: 12, extra: .facturas))
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/invoicing/12"), esperado)
        XCTAssertEqual(ChatLigas.destino("/erp/invoicing/12", usuarioActualId: 1), .app(esperado))
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/invoicing"), .core(CoreLink(module: .actividades, extra: .facturas)))
    }

    func testNadaFiscalEsperaEnLaColaYElSatTieneTiempo() {
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: false, path: "accounting/invoices/7/stamp"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "PATCH", soloEnLinea: false, path: "accounting/invoices/7/cancel"))
        XCTAssertTrue(ApiClient.esperaAlSat(path: "accounting/invoices/7/stamp", method: "POST"))
        XCTAssertTrue(ApiClient.esperaAlSat(path: "accounting/invoices/7/sat-status", method: "GET"))
        XCTAssertFalse(ApiClient.esperaAlSat(path: "accounting/invoices/7", method: "GET"))
    }

    func testElDescuentoYLasRetencionesSeCapturanEnElConcepto() {
        XCTAssertEqual(FacturasReglas.claveDeTasa(nil), "")
        XCTAssertEqual(FacturasReglas.claveDeTasa(10), "10")
        XCTAssertEqual(FacturasReglas.claveDeTasa(10.6667), "10.6667")
        XCTAssertEqual(FacturasReglas.conLaActual(FacturasReglas.retencionesIsr, 1.25).count, 3)
        XCTAssertEqual(FacturasReglas.conLaActual(FacturasReglas.retencionesIva, 6).last?.texto, "6 %")
        var c = FacturasReglas.Concepto(clave: 1, descripcion: "Servicio", precio: "100")
        c.descuento = 99.99
        XCTAssertNil(FacturasReglas.problemaDeConcepto(c))
        c.descuento = 100
        XCTAssertEqual(FacturasReglas.problemaDeConcepto(c), "El descuento debe ser menor que el importe.")
    }

    func testUnaFacturaConSoloSuImporteAbreElEditorConElMismoTotal() {
        let b = R.borrador(de: borrador)
        XCTAssertEqual(b.conceptos.map(\.precio), ["1000"])
        XCTAssertEqual(R.total(b.conceptos), 116_000)
        XCTAssertEqual(R.total(R.borrador(de: con(borrador) { $0.totalAmount = "10672.00" }).conceptos), 1_067_200)
        // Sin tocar el renglón del importe se pueden guardar los datos del cliente, y no se mandan conceptos.
        XCTAssertNil(R.falta(b))
        XCTAssertNil(R.cuerpo(b, nueva: false).items)
        XCTAssertTrue(R.borrador(de: con(borrador) { $0.totalAmount = "0" }).conceptos.isEmpty)
    }

    func testUnaFacturaEnDolaresLlevaSuTipoDeCambioYUnaEnPesosNo() throws {
        let json = #"{"id":1,"type":"ACCOUNTS_RECEIVABLE","status":"DRAFT","currency":"USD","exchangeRate":"18.4300","receptorName":"Cliente","receptorZipCode":"72000"}"#
        var b = R.borrador(de: try JSONDecoder().decode(Factura.self, from: Data(json.utf8)))
        XCTAssertEqual(b.moneda, "USD")
        XCTAssertEqual(b.tipoCambio, "18.43")
        b.tipoCambio = "18.4321"
        XCTAssertEqual(R.cuerpo(b, nueva: false).exchangeRate, 18.4321)
        b.tipoCambio = "18.43215"
        XCTAssertEqual(R.falta(b), "El tipo de cambio lleva hasta 4 decimales")
        b.moneda = "MXN"
        XCTAssertNil(R.cuerpo(b, nueva: false).exchangeRate)
        XCTAssertNil(R.tipoDeCambio("0"))
    }
}
