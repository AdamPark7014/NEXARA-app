import XCTest
import UIKit
@testable import NexaraApp

// Recibos de nómina firmados (docs/RECIBOS-NOMINA.md, 20-12-2026): estado, lectura tolerante del DTO, texto de
// conformidad, validación de la firma, comprobantes, deep links, ligas del chat y las respuestas de la demostración.
// Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI. Mismas expectativas que `RecibosNominaTest.kt`.

final class RecibosNominaTests: XCTestCase {

    // MARK: - Ayudas

    private func recibo(
        _ id: Int, estado: String, emitido: String = "2026-12-14T15:00:00.000Z", userId: Int = 7
    ) -> ReciboNomina {
        ReciboNomina(
            id: id, folio: String(format: "RN-2026-%05d", id), estado: estado, userId: userId, nombre: "Ana Pérez",
            semana: "2026-12-07", fin: "2026-12-13", total: 4150, totalLetra: "Cuatro mil ciento cincuenta pesos 00/100 M.N.",
            emitidoAt: emitido
        )
    }

    private func correo(estado: String?, modo: String?) -> ReciboCorreo {
        ReciboCorreo(id: 1, tipo: "EMITIDO", para: "ana@example.com", modo: modo, estado: estado)
    }

    // MARK: - Estado

    func testEstadoSeLeeDelServidorSinImportarMayusculasNiEspacios() {
        XCTAssertEqual(RecibosNominaRules.estado("PENDIENTE_FIRMA"), .pendienteFirma)
        XCTAssertEqual(RecibosNominaRules.estado(" firmado "), .firmado)
        XCTAssertEqual(RecibosNominaRules.estado("ANULADO"), .anulado)
        XCTAssertEqual(RecibosNominaRules.estado(nil), .desconocido)
        XCTAssertEqual(RecibosNominaRules.estado("OTRA_COSA"), .desconocido)
    }

    func testEstadoSeDiceEnPalabrasDeLaPersona() {
        XCTAssertEqual(EstadoRecibo.pendienteFirma.etiqueta, "Por firmar")
        XCTAssertEqual(EstadoRecibo.firmado.etiqueta, "Firmado")
        XCTAssertEqual(EstadoRecibo.anulado.etiqueta, "Anulado")
        XCTAssertEqual(EstadoRecibo.desconocido.etiqueta, "Sin estado")
    }

    func testPorFirmarCuentaSoloLosPendientes() {
        let lista = [
            recibo(1, estado: "PENDIENTE_FIRMA"), recibo(2, estado: "FIRMADO"),
            recibo(3, estado: "PENDIENTE_FIRMA"), recibo(4, estado: "ANULADO"),
        ]
        XCTAssertEqual(RecibosNominaRules.porFirmar(lista), 2)
        XCTAssertEqual(RecibosNominaRules.porFirmar([]), 0)
    }

    func testOrdenPonePrimeroLoQuePideAccionYLuegoLoMasReciente() {
        let lista = [
            recibo(1, estado: "FIRMADO", emitido: "2026-12-14T15:00:00.000Z"),
            recibo(2, estado: "PENDIENTE_FIRMA", emitido: "2026-12-01T15:00:00.000Z"),
            recibo(3, estado: "FIRMADO", emitido: "2026-12-20T15:00:00.000Z"),
            recibo(4, estado: "PENDIENTE_FIRMA", emitido: "2026-12-08T15:00:00.000Z"),
        ]
        XCTAssertEqual(RecibosNominaRules.ordenar(lista).map(\.id), [4, 2, 3, 1])
    }

    // MARK: - Correos

    func testCorreoEnModoPruebaSeDiceClaro() {
        XCTAssertEqual(RecibosNominaRules.etiquetaCorreo(correo(estado: "ENTREGADO", modo: "prueba")), "Entregado · modo prueba")
        XCTAssertEqual(RecibosNominaRules.etiquetaCorreo(correo(estado: "ABIERTO", modo: "real")), "Abierto")
        XCTAssertEqual(RecibosNominaRules.etiquetaCorreo(correo(estado: "REBOTADO", modo: nil)), "Rebotado")
        XCTAssertTrue(RecibosNominaRules.esModoPrueba(correo(estado: nil, modo: " PRUEBA ")))
        XCTAssertFalse(RecibosNominaRules.esModoPrueba(correo(estado: nil, modo: "real")))
    }

    func testEstadoDeCorreoYTipo() {
        XCTAssertEqual(RecibosNominaRules.estadoCorreo("NO_ENVIADO").etiqueta, "No enviado")
        XCTAssertEqual(RecibosNominaRules.estadoCorreo("???").etiqueta, "Sin dato")
        XCTAssertEqual(RecibosNominaRules.tipoCorreo("EMITIDO"), "Recibo para firma")
        XCTAssertEqual(RecibosNominaRules.tipoCorreo("FIRMADO"), "Recibo firmado")
        XCTAssertEqual(RecibosNominaRules.tipoCorreo(nil), "Correo del recibo")
    }

    // MARK: - Dinero y periodo

    func testDineroSinCifraEsRayaNuncaCero() {
        XCTAssertEqual(RecibosNominaRules.dinero(nil), "—")
        XCTAssertEqual(RecibosNominaRules.dinero(.nan), "—")
        XCTAssertTrue(RecibosNominaRules.dinero(1234.5).contains("1,234.50"))
    }

    func testPeriodoLargoComoElApi() {
        XCTAssertEqual(RecibosNominaRules.periodoLargo(inicio: "2026-12-14", fin: "2026-12-20"), "14 al 20 de diciembre de 2026")
        XCTAssertEqual(
            RecibosNominaRules.periodoLargo(inicio: "2026-12-28", fin: "2027-01-03"),
            "28 de diciembre de 2026 al 3 de enero de 2027"
        )
        XCTAssertEqual(
            RecibosNominaRules.periodoLargo(inicio: "2026-10-26", fin: "2026-11-01"),
            "26 de octubre al 1 de noviembre de 2026"
        )
    }

    func testPeriodoCortoParaLaLista() {
        XCTAssertEqual(RecibosNominaRules.periodoCorto(inicio: "2026-12-14", fin: "2026-12-20"), "14–20 dic 2026")
        XCTAssertEqual(RecibosNominaRules.periodoCorto(inicio: nil, fin: nil), "—")
    }

    // MARK: - Conformidad y firma

    func testTextoDeConformidadEsElDelApi() {
        let texto = RecibosNominaRules.textoConformidad(
            nombre: "Ana Pérez", total: "$4,150.00", totalLetra: "(Cuatro mil ciento cincuenta pesos 00/100 M.N.)",
            periodo: "7 al 13 de diciembre de 2026"
        )
        XCTAssertEqual(
            texto,
            "Yo, Ana Pérez, recibí de NEXARA la cantidad de $4,150.00 (Cuatro mil ciento cincuenta pesos 00/100 M.N.) "
                + "por concepto de mi pago de nómina del periodo 7 al 13 de diciembre de 2026, con el detalle de este recibo. "
                + "Estoy de acuerdo con el importe y lo firmo de conformidad."
        )
    }

    func testTextoDeConformidadDelReciboUsaNombrePeriodoYEmpresaPorOmision() {
        let texto = RecibosNominaRules.textoConformidad(recibo(5, estado: "PENDIENTE_FIRMA"))
        XCTAssertTrue(texto.hasPrefix("Yo, Ana Pérez, recibí de \(RecibosNominaRules.empresaPorOmision) la cantidad de "))
        XCTAssertTrue(texto.contains("7 al 13 de diciembre de 2026"))
        XCTAssertTrue(texto.contains("(Cuatro mil ciento cincuenta pesos 00/100 M.N.)"))
        XCTAssertTrue(texto.hasSuffix("lo firmo de conformidad."))
    }

    func testAlFirmarSeEnseñaElTextoDelServidorTalCual() {
        var r = recibo(5, estado: "PENDIENTE_FIRMA")
        r.empresa = "Nexara Sistemas SA de CV"
        r.conformidad = "  Yo, Ana Pérez, recibí de Nexara Sistemas SA de CV la cantidad de $4,150.00 (X).  "
        XCTAssertEqual(
            RecibosNominaRules.textoConformidad(r),
            "Yo, Ana Pérez, recibí de Nexara Sistemas SA de CV la cantidad de $4,150.00 (X)."
        )
        // Sin `conformidad` (API anterior) se arma igual, con la empresa del recibo si la trae.
        r.conformidad = nil
        XCTAssertTrue(RecibosNominaRules.textoConformidad(r).hasPrefix("Yo, Ana Pérez, recibí de Nexara Sistemas SA de CV la cantidad de "))
        r.empresa = nil
        XCTAssertTrue(RecibosNominaRules.textoConformidad(r).hasPrefix("Yo, Ana Pérez, recibí de NEXARA la cantidad de "))
        r.conformidad = "   "
        XCTAssertTrue(RecibosNominaRules.textoConformidad(r).hasPrefix("Yo, Ana Pérez, recibí de NEXARA la cantidad de "))
    }

    func testEmpresaYConformidadSonOpcionalesEnElDto() throws {
        let sin = try JSONDecoder().decode(ReciboNomina.self, from: Data(#"{"id":1}"#.utf8))
        XCTAssertNil(sin.empresa)
        XCTAssertNil(sin.conformidad)
        let con = try JSONDecoder().decode(
            ReciboNomina.self,
            from: Data(#"{"id":1,"empresa":"NEXARA","conformidad":"Yo, Ana, recibí…"}"#.utf8)
        )
        XCTAssertEqual(con.empresa, "NEXARA")
        XCTAssertEqual(con.conformidad, "Yo, Ana, recibí…")
    }

    private func pngDe(bytes: Int) -> Data {
        var datos = Data([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
        datos.append(Data(repeating: 0x01, count: max(0, bytes - datos.count)))
        return datos
    }

    func testValidarFirmaPideAceptarTrazarYPng() {
        let buena = pngDe(bytes: 5_000)
        XCTAssertNil(RecibosNominaRules.validarFirma(png: buena, acepto: true))
        XCTAssertEqual(RecibosNominaRules.validarFirma(png: buena, acepto: false), "Para firmar hay que aceptar que recibiste el pago")
        XCTAssertEqual(RecibosNominaRules.validarFirma(png: nil, acepto: true), "Falta tu firma")
        XCTAssertEqual(RecibosNominaRules.validarFirma(png: Data(), acepto: true), "Falta tu firma")
        XCTAssertEqual(RecibosNominaRules.validarFirma(png: pngDe(bytes: 100), acepto: true), "La firma está vacía; traza tu firma")
        XCTAssertEqual(
            RecibosNominaRules.validarFirma(png: pngDe(bytes: RecibosNominaRules.firmaMaxBytes + 1), acepto: true),
            "La firma pesa más de 1 MB"
        )
        XCTAssertEqual(
            RecibosNominaRules.validarFirma(png: Data(repeating: 0xFF, count: 5_000), acepto: true),
            "La firma debe llegar como imagen PNG"
        )
    }

    func testEsPngPorSusBytes() {
        XCTAssertTrue(RecibosNominaRules.esPng(pngDe(bytes: 20)))
        XCTAssertFalse(RecibosNominaRules.esPng(Data([0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0])))
        XCTAssertFalse(RecibosNominaRules.esPng(Data([0x89, 0x50])))
        XCTAssertFalse(RecibosNominaRules.esPng(nil))
    }

    func testLaFirmaDelDedoSoloValeConTrazoDeVerdad() {
        XCTAssertFalse(FirmaRender.hayFirma([]))
        // Un toque suelto (un solo punto) no es firma.
        XCTAssertFalse(FirmaRender.hayFirma([[CGPoint(x: 10, y: 10)]]))
        XCTAssertFalse(FirmaRender.hayFirma([[CGPoint(x: 10, y: 10), CGPoint(x: 14, y: 12)]]))
        let raya = [[CGPoint(x: 10, y: 50), CGPoint(x: 120, y: 80), CGPoint(x: 240, y: 40)]]
        XCTAssertTrue(FirmaRender.hayFirma(raya))
        XCTAssertGreaterThan(FirmaRender.tinta(raya), FirmaRender.tintaMinima)
    }

    func testElPngDeLaFirmaCumpleLoQuePideElApi() throws {
        let lienzo = CGSize(width: 300, height: 160)
        XCTAssertNil(FirmaRender.png(trazos: [], lienzo: lienzo))
        XCTAssertNil(FirmaRender.png(trazos: [[CGPoint(x: 1, y: 1)]], lienzo: lienzo))
        XCTAssertNil(FirmaRender.png(trazos: [[CGPoint(x: 1, y: 1), CGPoint(x: 200, y: 90)]], lienzo: CGSize(width: 4, height: 4)))

        let raya = [[CGPoint(x: 10, y: 50), CGPoint(x: 120, y: 80), CGPoint(x: 240, y: 40)]]
        let png = try XCTUnwrap(FirmaRender.png(trazos: raya, lienzo: lienzo))
        XCTAssertTrue(RecibosNominaRules.esPng(png))
        XCTAssertNil(RecibosNominaRules.validarFirma(png: png, acepto: true))
        let imagen = try XCTUnwrap(UIImage(data: png))
        XCTAssertEqual(Int((imagen.size.width * imagen.scale).rounded()), 1200)
        XCTAssertGreaterThanOrEqual(Int((imagen.size.height * imagen.scale).rounded()), RecibosNominaRules.firmaAlto)
    }

    // MARK: - Dirección

    func testVigenteIgnoraLosAnuladosYTomaElMasReciente() {
        let lista = [
            recibo(1, estado: "ANULADO", emitido: "2026-12-15T10:00:00.000Z", userId: 7),
            recibo(2, estado: "PENDIENTE_FIRMA", emitido: "2026-12-14T10:00:00.000Z", userId: 7),
            recibo(3, estado: "FIRMADO", emitido: "2026-12-16T10:00:00.000Z", userId: 8),
        ]
        XCTAssertEqual(RecibosNominaRules.vigente(de: 7, en: lista)?.id, 2)
        XCTAssertEqual(RecibosNominaRules.vigente(de: 8, en: lista)?.id, 3)
        XCTAssertNil(RecibosNominaRules.vigente(de: 9, en: lista))
        XCTAssertNil(RecibosNominaRules.vigente(de: 7, en: [lista[0]]))
    }

    func testEmitirSoloConRolSemanaPagadaYSinReciboVigente() {
        let vigente = recibo(2, estado: "PENDIENTE_FIRMA")
        XCTAssertTrue(RecibosNominaRules.puedeEmitir(puedeEmitirRol: true, estadoPago: "pagado", reciboVigente: nil))
        XCTAssertFalse(RecibosNominaRules.puedeEmitir(puedeEmitirRol: false, estadoPago: "pagado", reciboVigente: nil))
        XCTAssertFalse(RecibosNominaRules.puedeEmitir(puedeEmitirRol: true, estadoPago: "parcial", reciboVigente: nil))
        XCTAssertFalse(RecibosNominaRules.puedeEmitir(puedeEmitirRol: true, estadoPago: "por_pagar", reciboVigente: nil))
        XCTAssertFalse(RecibosNominaRules.puedeEmitir(puedeEmitirRol: true, estadoPago: "pagado", reciboVigente: vigente))
    }

    func testAnularPideMotivoDeCincoLetras() {
        XCTAssertFalse(RecibosNominaRules.motivoValido(""))
        XCTAssertFalse(RecibosNominaRules.motivoValido("  mal "))
        XCTAssertTrue(RecibosNominaRules.motivoValido("Monto mal capturado"))
    }

    // MARK: - Lectura del DTO

    func testElDtoDelApiSeLeeCompleto() throws {
        let json = """
        {"id":12,"folio":"RN-2026-00012","estado":"PENDIENTE_FIRMA","userId":7,"nombre":"Ana Pérez","puesto":"Técnico",
         "semana":"2026-12-07","fin":"2026-12-13","total":"4150.00","totalLetra":"Cuatro mil ciento cincuenta pesos 00/100 M.N.",
         "moneda":"MXN",
         "renglones":[{"concepto":"Sueldo de la semana","detalle":"5 días","importe":3850},{"concepto":"Ajuste","importe":"300"}],
         "pagos":[{"fecha":"2026-12-11","monto":4150,"forma":"transferencia","conComprobante":true,"registroId":55}],
         "emitidoAt":"2026-12-14T15:00:00.000Z","emitidoPor":"Luis","firmadoAt":null,"firmaEmpleadoUrl":null,
         "anuladoAt":null,"motivoAnulacion":null,"huella":"A1B2C3D4",
         "correos":[{"id":3,"tipo":"EMITIDO","para":"ana@example.com","asunto":"Falta tu firma","modo":"prueba",
                     "estado":"ENTREGADO","enviadoAt":"2026-12-14T15:00:05.000Z","entregadoAt":null,"abiertoAt":null,"error":null}],
         "puedeFirmar":true,"puedeAnular":false,"puedeReenviar":false}
        """
        let r = try JSONDecoder().decode(ReciboNomina.self, from: Data(json.utf8))
        XCTAssertEqual(r.id, 12)
        XCTAssertEqual(r.folio, "RN-2026-00012")
        XCTAssertEqual(RecibosNominaRules.estado(r), .pendienteFirma)
        XCTAssertEqual(r.total, 4150)
        XCTAssertEqual(r.renglones.count, 2)
        XCTAssertEqual(r.renglones[1].importe, 300)
        XCTAssertEqual(r.pagos.first?.conComprobante, true)
        XCTAssertEqual(r.pagos.first?.registroId, 55)
        XCTAssertNil(r.firmadoAt)
        XCTAssertEqual(r.correos.first?.id, 3)
        XCTAssertTrue(r.puedeFirmar)
        XCTAssertFalse(r.puedeAnular)
        XCTAssertEqual(RecibosNominaRules.periodo(r), "7 al 13 de diciembre de 2026")
        // Un API anterior no manda ni empresa ni texto de conformidad: se arma en la app.
        XCTAssertNil(r.empresa)
        XCTAssertNil(r.conformidad)
    }

    func testUnCampoQueFaltaNoTumbaLaPantalla() throws {
        let r = try JSONDecoder().decode(ReciboNomina.self, from: Data(#"{"id":4}"#.utf8))
        XCTAssertEqual(r.id, 4)
        XCTAssertNil(r.total)
        XCTAssertEqual(RecibosNominaRules.dinero(r.total), "—")
        XCTAssertTrue(r.renglones.isEmpty)
        XCTAssertTrue(r.correos.isEmpty)
        XCTAssertFalse(r.puedeFirmar)
        XCTAssertEqual(RecibosNominaRules.estado(r), .desconocido)
    }

    func testMisRecibosSinContadorLoCalculaDeLaLista() throws {
        let json = #"{"items":[{"id":1,"estado":"PENDIENTE_FIRMA"},{"id":2,"estado":"FIRMADO"},{"id":3,"estado":"PENDIENTE_FIRMA"}]}"#
        let mios = try JSONDecoder().decode(MisRecibosNomina.self, from: Data(json.utf8))
        XCTAssertEqual(mios.items.count, 3)
        XCTAssertEqual(mios.pendientes, 2)
        let conContador = try JSONDecoder().decode(MisRecibosNomina.self, from: Data(#"{"items":[],"pendientes":5}"#.utf8))
        XCTAssertEqual(conContador.pendientes, 5)
    }

    func testRecibosDeLaSemanaTraenSiSePuedeEmitir() throws {
        let semana = try JSONDecoder().decode(RecibosDeSemana.self, from: Data(#"{"items":[{"id":1}],"puedeEmitir":true}"#.utf8))
        XCTAssertEqual(semana.items.count, 1)
        XCTAssertTrue(semana.puedeEmitir)
        let sin = try JSONDecoder().decode(RecibosDeSemana.self, from: Data("{}".utf8))
        XCTAssertFalse(sin.puedeEmitir)
    }

    // MARK: - Rutas y folios

    func testRutaYFolio() {
        XCTAssertEqual(RecibosNominaRules.rutaWeb(4), "/erp/recibos-nomina/4")
        XCTAssertTrue(RecibosNominaRules.esFolio("RN-2026-00012"))
        XCTAssertTrue(RecibosNominaRules.esFolio("rn-2026-12"))
        XCTAssertFalse(RecibosNominaRules.esFolio("RN-26-00012"))
        XCTAssertFalse(RecibosNominaRules.esFolio("AN-0031"))
        XCTAssertTrue(RecibosNominaRules.esTipoDeRecibo("NominaRecibo"))
        XCTAssertFalse(RecibosNominaRules.esTipoDeRecibo("Viatic"))
        XCTAssertFalse(RecibosNominaRules.esTipoDeRecibo(nil))
    }

    // MARK: - Deep links y avisos

    func testLaRutaDelReciboAbreEseReciboEnElPerfil() {
        XCTAssertEqual(
            DeepLinkParser.parseWebPath("/erp/recibos-nomina/4"),
            .core(CoreLink(module: .perfil, tab: "recibos", reciboNominaId: 4))
        )
        XCTAssertEqual(
            DeepLinkParser.parseWebPath("/erp/recibos-nomina"),
            .core(CoreLink(module: .perfil, tab: "recibos"))
        )
        // Un id que no es número abre la lista, no un recibo inventado.
        XCTAssertEqual(
            DeepLinkParser.parseWebPath("/erp/recibos-nomina/abc"),
            .core(CoreLink(module: .perfil, tab: "recibos"))
        )
    }

    func testElAvisoDelReciboAbreElRecibo() {
        let esperado = DeepLinkDestination.core(CoreLink(module: .perfil, tab: "recibos", reciboNominaId: 9))
        XCTAssertEqual(
            NotificationDeepLinkResolver.resolve(relatedUrl: "/erp/recibos-nomina/9", entityType: nil, relatedEntityId: nil, category: "nomina"),
            esperado
        )
        // Sin URL: por el tipo de entidad y su id.
        XCTAssertEqual(
            NotificationDeepLinkResolver.resolve(relatedUrl: nil, entityType: "NominaRecibo", relatedEntityId: 9, category: nil),
            esperado
        )
        // El push de APNs/FCM trae la ruta en `url`.
        XCTAssertEqual(NotificationDeepLinkResolver.resolve(userInfo: ["url": "/erp/recibos-nomina/9"]), esperado)
        // Sin id, la lista.
        XCTAssertEqual(
            NotificationDeepLinkResolver.resolve(relatedUrl: nil, entityType: "NominaRecibo", relatedEntityId: nil, category: nil),
            .core(CoreLink(module: .perfil, tab: "recibos"))
        )
    }

    // MARK: - Chat

    func testLaLigaDelReciboSeReconoce() {
        XCTAssertEqual(ChatLigas.parsearLiga("/erp/recibos-nomina/4"), ChatLigaParseada(tipo: .recibo, id: 4))
        XCTAssertNil(ChatLigas.parsearLiga("/erp/recibos-nomina"))
        XCTAssertNil(ChatLigas.parsearLiga("/erp/recibos-nomina/abc"))
        XCTAssertNil(ChatLigas.parsearLiga("/erp/recibos-nomina/4/pdf"))
    }

    func testElFolioDelReciboEscritoSueltoSeDetecta() {
        let folios = ChatLigas.detectarFolios("Ya salió RN-2026-00012, firma y luego revisa AN-0031.")
        XCTAssertEqual(folios.map(\.tipo), [.recibo, .actividad])
        XCTAssertEqual(folios.first?.folio, "RN-2026-00012")
        // Pegado a otras letras o números no es un folio.
        XCTAssertTrue(ChatLigas.detectarFolios("XRN-2026-00012 y RN-2026-0001234567").isEmpty)
    }

    func testElMensajeConFolioPideLaTarjetaPorFolio() {
        let refs = ChatLigas.refsDelMensaje("Mi recibo RN-2026-00012 ya está")
        XCTAssertEqual(refs.count, 1)
        XCTAssertEqual(refs.first?.ref, "folio:RN-2026-00012")
        XCTAssertEqual(refs.first?.tipo, .recibo)
        XCTAssertEqual(refs.first?.folio, "RN-2026-00012")
    }

    func testLaPastillaDelReciboNoSeRepiteComoFolioSuelto() {
        let refs = ChatLigas.refsDelMensaje("[RN-2026-00012 · Recibo de Ana](/erp/recibos-nomina/4) listo")
        XCTAssertEqual(refs.count, 1)
        XCTAssertEqual(refs.first?.ref, "/erp/recibos-nomina/4")
        XCTAssertEqual(refs.first?.tipo, .recibo)
        XCTAssertEqual(refs.first?.folio, "RN-2026-00012")
    }

    func testElReciboEsUnTipoDeLigaConSuSelectorYSuDestino() {
        XCTAssertEqual(ChatTipoLiga.recibo.etiqueta, "Recibo de nómina")
        XCTAssertEqual(ChatTipoLiga.recibo.systemImage, "banknote")
        XCTAssertEqual(ChatTipoLiga.recibo.lista, "/erp/recibos-nomina")
        XCTAssertEqual(ChatLigas.tipoDeKind("PAYROLL_RECEIPT"), .recibo)
        XCTAssertEqual(ChatLigas.tipoDeKind("payroll_receipt"), .recibo)
        XCTAssertEqual(ChatLigas.etiquetaDeKind("PAYROLL_RECEIPT"), "Recibo de nómina")
        let pestana = ChatLigas.pestanas.first { $0.kind == "PAYROLL_RECEIPT" }
        XCTAssertEqual(pestana?.etiqueta, "Recibos")
        XCTAssertEqual(pestana?.systemImage, "banknote")
        XCTAssertEqual(
            ChatLigas.destino("/erp/recibos-nomina/4", usuarioActualId: 1),
            .app(.core(CoreLink(module: .perfil, tab: "recibos", reciboNominaId: 4)))
        )
    }

    func testLaTarjetaDelReciboQueNoCargoDiceSuTipo() {
        let tarjeta = ChatLigas.tarjetaSinCargar("folio:RN-2026-00012")
        XCTAssertEqual(tarjeta.tipo, "recibo")
        XCTAssertEqual(tarjeta.titulo, "Recibo de nómina RN-2026-00012")
        XCTAssertEqual(tarjeta.href, "/erp/recibos-nomina")
        XCTAssertFalse(tarjeta.acceso)
    }

    // MARK: - Comprobante

    private func bytes(_ cabecera: [UInt8], total: Int = 64) -> Data {
        var datos = Data(cabecera)
        datos.append(Data(repeating: 0x20, count: max(0, total - cabecera.count)))
        return datos
    }

    func testElComprobanteSeReconocePorSusPrimerosBytes() {
        XCTAssertEqual(ComprobanteReglas.formato(de: bytes(Array("%PDF-1.7".utf8))), .pdf)
        XCTAssertEqual(ComprobanteReglas.formato(de: bytes([0xFF, 0xD8, 0xFF, 0xE0])), .jpeg)
        XCTAssertEqual(ComprobanteReglas.formato(de: bytes([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])), .png)
        var webp = Array("RIFF".utf8)
        webp += [0, 0, 0, 0]
        webp += Array("WEBP".utf8)
        XCTAssertEqual(ComprobanteReglas.formato(de: bytes(webp)), .webp)
        XCTAssertNil(ComprobanteReglas.formato(de: bytes(Array("hola".utf8))))
        XCTAssertNil(ComprobanteReglas.formato(de: Data([0x25, 0x50])))
    }

    func testElComprobanteValidaTamanoYFormato() {
        XCTAssertNil(ComprobanteReglas.validar(bytes(Array("%PDF-1.7".utf8))))
        XCTAssertEqual(ComprobanteReglas.validar(Data()), "El archivo está vacío")
        XCTAssertEqual(
            ComprobanteReglas.validar(bytes(Array("%PDF-1.7".utf8), total: ComprobanteReglas.maxBytes + 1)),
            "El comprobante pesa más de 10 MB"
        )
        XCTAssertEqual(
            ComprobanteReglas.validar(bytes(Array("MZ..".utf8))),
            "El comprobante debe ser PDF o imagen (JPG, PNG o WebP)"
        )
    }

    func testElNombreDelComprobanteSeLimpiaYLlevaLaExtensionReal() {
        XCTAssertEqual(ComprobanteReglas.nombreSeguro("Transferencia 12/12.png", formato: .pdf), "Transferencia-12-12.pdf")
        XCTAssertEqual(ComprobanteReglas.nombreSeguro(nil, formato: .jpeg), "comprobante.jpg")
        XCTAssertEqual(ComprobanteReglas.nombreSeguro("  ", formato: .png), "comprobante.png")
        XCTAssertEqual(ComprobanteReglas.formato(de: bytes([0xFF, 0xD8, 0xFF])), .jpeg)
    }

    func testUnPdfPasaTalCualComoParteDelFormulario() throws {
        let pdf = bytes(Array("%PDF-1.7".utf8), total: 2_048)
        let adjunto = try ComprobanteReglas.armar(data: pdf, nombre: "SPEI.pdf").get()
        XCTAssertTrue(adjunto.esPdf)
        XCTAssertEqual(adjunto.mimeType, "application/pdf")
        XCTAssertNil(adjunto.miniatura)
        XCTAssertEqual(adjunto.data, pdf)
        let parte = adjunto.parte(campo: "comprobante")
        XCTAssertEqual(parte.field, "comprobante")
        XCTAssertEqual(parte.fileName, "SPEI.pdf")
        XCTAssertEqual(parte.mimeType, "application/pdf")
        if case .success = ComprobanteReglas.armar(data: Data(), nombre: nil) { XCTFail("Un archivo vacío no sirve") }
        if case .success = ComprobanteReglas.armar(data: bytes(Array("MZ..".utf8)), nombre: nil) { XCTFail("Un ejecutable no sirve") }
    }

    func testElPesoSeDiceLegible() {
        XCTAssertEqual(ComprobanteReglas.pesoLegible(500), "1 KB")
        XCTAssertEqual(ComprobanteReglas.pesoLegible(20 * 1024), "20 KB")
        XCTAssertEqual(ComprobanteReglas.pesoLegible(3 * 1024 * 1024), "3.0 MB")
    }

    // MARK: - Demostración

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ respuesta: DemoReply) throws -> T {
        try JSONDecoder().decode(T.self, from: respuesta.data)
    }

    /// Una sola prueba con todo el recorrido: la demostración guarda lo que se firma, así que se cuenta de una vez.
    func testLaDemostracionTraeUnReciboPorFirmarYUnoFirmadoYSePuedeFirmar() throws {
        let tienda = DemoStore.shared
        let lista = try decodificar(MisRecibosNomina.self, tienda.route(method: "GET", path: "me/recibos-nomina", query: [:], body: nil))
        XCTAssertEqual(lista.items.count, 2)
        XCTAssertEqual(lista.pendientes, 1)
        XCTAssertEqual(lista.items.filter { RecibosNominaRules.estado($0) == .firmado }.count, 1)
        let pendiente = try XCTUnwrap(lista.items.first { RecibosNominaRules.estado($0) == .pendienteFirma })
        XCTAssertTrue(RecibosNominaRules.esFolio(pendiente.folio ?? ""))

        // El detalle trae los correos, uno de ellos en modo prueba.
        let detalle = try decodificar(
            ReciboNomina.self, tienda.route(method: "GET", path: "me/recibos-nomina/\(pendiente.id)", query: [:], body: nil)
        )
        XCTAssertTrue(detalle.puedeFirmar)
        XCTAssertTrue(detalle.correos.contains { RecibosNominaRules.esModoPrueba($0) })
        XCTAssertTrue((detalle.conformidad ?? "").hasPrefix("Yo, "))
        XCTAssertEqual(detalle.empresa, RecibosNominaRules.empresaPorOmision)
        let correoId = try XCTUnwrap(detalle.correos.first?.id)

        // El PDF es un PDF de verdad y el correo es HTML.
        let pdf = tienda.route(method: "GET", path: "me/recibos-nomina/\(pendiente.id)/pdf", query: [:], body: nil)
        XCTAssertEqual(pdf.status, 200)
        XCTAssertEqual(ComprobanteReglas.formato(de: pdf.data), .pdf)
        let html = tienda.route(method: "GET", path: "me/recibos-nomina/\(pendiente.id)/correos/\(correoId)/html", query: [:], body: nil)
        XCTAssertEqual(html.status, 200)
        XCTAssertTrue(String(decoding: html.data, as: UTF8.self).contains("RN-"))

        // Firmar lo pasa a «Firmado» con su firma; firmarlo otra vez es un 409.
        let firmado = tienda.route(method: "POST", path: "me/recibos-nomina/\(pendiente.id)/firmar", query: [:], body: nil)
        XCTAssertEqual(firmado.status, 200)
        let recibo = try decodificar(ReciboNomina.self, firmado)
        XCTAssertEqual(RecibosNominaRules.estado(recibo), .firmado)
        XCTAssertFalse(recibo.puedeFirmar)
        XCTAssertNotNil(recibo.firmadoAt)
        XCTAssertTrue((recibo.firmaEmpleadoUrl ?? "").hasPrefix("data:image/png;base64,"))
        XCTAssertEqual(tienda.route(method: "POST", path: "me/recibos-nomina/\(pendiente.id)/firmar", query: [:], body: nil).status, 409)

        let despues = try decodificar(MisRecibosNomina.self, tienda.route(method: "GET", path: "me/recibos-nomina", query: [:], body: nil))
        XCTAssertEqual(despues.pendientes, 0)
    }

    func testLaDemostracionDeDireccionListaLaSemanaYPideMotivoParaAnular() throws {
        let tienda = DemoStore.shared
        let lista = try decodificar(MisRecibosNomina.self, tienda.route(method: "GET", path: "me/recibos-nomina", query: [:], body: nil))
        let semana = try XCTUnwrap(lista.items.compactMap(\.semana).max())
        let deLaSemana = try decodificar(
            RecibosDeSemana.self,
            tienda.route(method: "GET", path: "employee-payments/control-semanal/recibos", query: ["semana": semana], body: nil)
        )
        XCTAssertTrue(deLaSemana.puedeEmitir)
        XCTAssertFalse(deLaSemana.items.isEmpty)
        let ajeno = try XCTUnwrap(deLaSemana.items.first { $0.userId != DemoMode.meId })
        XCTAssertTrue(ajeno.puedeAnular)

        let sinMotivo = tienda.route(
            method: "POST", path: "employee-payments/control-semanal/recibos/\(ajeno.id)/anular", query: [:],
            body: Data(#"{"motivo":"no"}"#.utf8)
        )
        XCTAssertEqual(sinMotivo.status, 400)
    }
}
