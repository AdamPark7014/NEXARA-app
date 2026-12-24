import XCTest
@testable import NexaraApp

/// Ventas (9.1, 9.2) y los prospectos de Operativo (5.4). Mismas expectativas que `VentasRulesTest.kt` de Android.
final class VentasTests: XCTestCase {
    private let cliente = ClienteReconocido(vertiente: "proyecto", id: 7, nombre: "IPADE", por: "correo")
    private let servicio = ClienteReconocido(vertiente: "servicio", id: 9, nombre: "TaskUs", por: "dominio")

    private func prospecto(
        estado: String = "NURTURING", lleva: PersonaVenta? = PersonaVenta(id: 1, nombre: "Ana"), mio: Bool = true,
        yaEsCliente: [ClienteReconocido] = []
    ) -> ProspectoVenta {
        ProspectoVenta(id: 5, nombre: "Ana Ruiz", empresa: "TaskUs", estado: estado, tomadoPor: lleva, mio: mio, yaEsCliente: yaEsCliente)
    }

    func testLoQueNadieLlevaSoloSeToma() {
        let a = VentasReglas.acciones(prospecto(estado: "NEW", lleva: nil, mio: false), veEquipo: false, puedes: nil)
        XCTAssertEqual(a, VentasReglas.Acciones(tomar: true))
    }

    func testLoMioSeConvierteSeAgendaSePierdeYSeMandaSoloADondeMiPuestoPuede() {
        let p = prospecto(yaEsCliente: [cliente, servicio])
        let a = VentasReglas.acciones(p, veEquipo: false, puedes: PuedesMandar(proyecto: true, servicio: false))
        XCTAssertEqual(a, VentasReglas.Acciones(convertir: true, agendar: true, mandar: [cliente], perder: true))
        XCTAssertEqual(VentasReglas.textoMandar(cliente), "Mandar a proyecto de IPADE")
    }

    func testLoDeOtroSoloDiceQuienLoLlevaSalvoAQuienVeAlEquipo() {
        let ajeno = prospecto(lleva: PersonaVenta(id: 2, nombre: "Iván"), mio: false)
        let vendedor = VentasReglas.acciones(ajeno, veEquipo: false, puedes: nil)
        XCTAssertFalse(vendedor.alguna)
        XCTAssertEqual(vendedor.loLleva, "Iván")
        XCTAssertTrue(VentasReglas.acciones(ajeno, veEquipo: true, puedes: nil).convertir)
    }

    func testUnPerdidoSeReabreYUnConvertidoYaNoTieneBotones() {
        XCTAssertTrue(VentasReglas.acciones(prospecto(estado: "LOST"), veEquipo: false, puedes: nil).reabrir)
        XCTAssertFalse(VentasReglas.acciones(prospecto(estado: "CONVERTED"), veEquipo: false, puedes: nil).alguna)
    }

    func testSinDuenoSoloEnProspectosYEquipoSoloAQuienLoVe() {
        XCTAssertEqual(VentasReglas.vistas(.prospectos, veEquipo: false), [.mios, .sinDueno])
        XCTAssertEqual(VentasReglas.vistas(.embudo, veEquipo: true), [.mios, .equipo])
        XCTAssertEqual(VentasReglas.vistaDelEmbudo(.sinDueno), .mios)
        XCTAssertEqual(VentasReglas.vistaInicial(soloSupervisa: true), .equipo)
    }

    func testElAltaPideLoMismoQueElServidorYConSusPalabras() {
        func falta(_ nombre: String, _ empresa: String, _ telefono: String, _ correo: String) -> String? {
            VentasReglas.faltaEnProspecto(NuevoProspecto(nombre: nombre, empresa: empresa, telefono: telefono, correo: correo))
        }
        XCTAssertEqual(falta(" ", "", "5512345678", ""), "Escribe el nombre de la persona o de la empresa.")
        XCTAssertEqual(falta("Ana", "", "", ""), "Deja un teléfono o un correo para poder buscarlo.")
        XCTAssertEqual(falta("Ana", "", "", "ana@correo"), "El correo no se ve bien escrito.")
        XCTAssertEqual(falta("Ana", "", "55-12", ""), "El teléfono lleva al menos 7 dígitos.")
        XCTAssertNil(falta("", "TaskUs", "", "compras@taskus.com"))
    }

    func testMontoYOportunidad() {
        XCTAssertEqual(VentasReglas.monto("$125,000.50"), 125_000.5)
        XCTAssertEqual(VentasReglas.monto(""), 0)
        XCTAssertNil(VentasReglas.monto("-5"))
        XCTAssertEqual(VentasReglas.montoEditable(12_500), "12500")
        XCTAssertEqual(VentasReglas.montoEditable(1_234.5), "1234.5")
        XCTAssertEqual(VentasReglas.montoEditable(0), "")
        XCTAssertEqual(VentasReglas.faltaEnOportunidad(titulo: " ", valor: "100"), "Escribe de qué es la oportunidad.")
        XCTAssertNil(VentasReglas.faltaEnOportunidad(titulo: "CCTV", valor: ""))
        XCTAssertEqual(VentasReglas.faltaEnMandar("proyecto", titulo: ""), "Escribe el nombre del proyecto.")
        XCTAssertEqual(VentasReglas.faltaEnMandar("servicio", titulo: ""), "Escribe qué pide el cliente.")
    }

    func testTextosDeLaFila() {
        XCTAssertEqual(VentasReglas.etiquetaOrigen("contacto-web"), "Sitio web")
        XCTAssertEqual(VentasReglas.etiquetaOrigen("redes"), "Redes sociales")
        XCTAssertEqual(VentasReglas.etiquetaOrigen(nil), "Sin origen")
        XCTAssertEqual(VentasReglas.quienEs(prospecto()), "Ana Ruiz · TaskUs")
        XCTAssertEqual(VentasReglas.quienEs(ProspectoVenta(id: 1, correo: "ana@x.mx")), "ana@x.mx")
        // Escribió a las 21:00 de México del 15, que en UTC ya es 16.
        XCTAssertEqual(VentasReglas.diaCorto("2026-12-16T03:00:00.000Z"), "15 dic")
    }

    func testElTituloSugeridoEsLaPrimeraFraseSinCortarPalabras() {
        XCTAssertEqual(
            VentasReglas.tituloSugerido("Necesito cotizar 12 cámaras para la bodega. Es urgente."), "Necesito cotizar 12 cámaras para la bodega"
        )
        XCTAssertEqual(VentasReglas.tituloSugerido(nil), "")
        let largo = "Queremos " + String(repeating: "renovar todo el sistema de videovigilancia ", count: 4)
        let t = VentasReglas.tituloSugerido(largo)
        XCTAssertLessThanOrEqual(t.count, 80)
        XCTAssertTrue(largo.hasPrefix(t + " "))
    }

    func testElCierreDiceSiYaSePaso() {
        XCTAssertEqual(VentasReglas.textoCierre("2027-01-20T12:00:00.000Z", hoy: "2026-12-16").texto, "Cierra 20 ene")
        let vencida = VentasReglas.textoCierre("2026-12-10T12:00:00.000Z", hoy: "2026-12-16")
        XCTAssertEqual(vencida.texto, "Debió cerrar 10 dic")
        XCTAssertTrue(vencida.vencida)
        XCTAssertEqual(VentasReglas.textoCierre(nil, hoy: "2026-12-16").texto, "Sin fecha de cierre")
        XCTAssertEqual(VentasReglas.pesos(12_499.6), "$12,500")
    }

    func testCuandoTocaSeCuentaEnDiasDeMexico() {
        func toca(_ dia: String) -> String? { VentasReglas.cuandoToca(dia: dia, hoy: "2026-12-24")?.texto }
        XCTAssertEqual(toca("2026-12-24"), "hoy")
        XCTAssertEqual(toca("2026-12-25"), "mañana")
        XCTAssertEqual(toca("2026-12-23"), "ayer")
        XCTAssertEqual(toca("2026-12-18"), "hace 6 días")
        XCTAssertEqual(toca("2026-12-28"), "lun 28")
        XCTAssertEqual(toca("2027-01-04"), "4 ene")
    }

    func testElSeguimientoDiceQueYCuando() {
        func texto(_ tipo: String, _ dia: String) -> String? {
            VentasReglas.textoSeguimiento(
                SeguimientoVenta(id: 1, tipo: tipo, cuando: VentasReglas.instante(dia: dia, hora: "20:00")), hoy: "2026-12-24"
            )?.texto
        }
        // Las 20:00 de México ya son otro día en UTC.
        XCTAssertEqual(texto("llamada", "2026-12-24"), "Llamar hoy")
        XCTAssertEqual(texto("otro", "2026-12-25"), "Seguir mañana")
        XCTAssertEqual(texto("visita", "2026-12-23"), "Venció ayer")
        XCTAssertNil(VentasReglas.textoSeguimiento(nil, hoy: "2026-12-24"))
        XCTAssertEqual(VentasReglas.instante(dia: "2026-12-26", hora: ""), "2026-12-26T12:00:00-06:00")
        XCTAssertEqual(VentasReglas.diaEn(7, hoy: "2026-12-28"), "2027-01-04")
        XCTAssertEqual(VentasReglas.faltaEnDia("2026-12-23", hoy: "2026-12-24"), "Ese día ya pasó.")
        XCTAssertNil(VentasReglas.faltaEnDia("2026-12-24", hoy: "2026-12-24"))
    }

    func testAlMandarElAvisoDiceQueSeAbrio() {
        XCTAssertEqual(VentasReglas.avisoMandado("proyecto", cliente: "IPADE", folio: nil), "Proyecto abierto para IPADE.")
        XCTAssertEqual(VentasReglas.avisoMandado("servicio", cliente: "TaskUs", folio: "SV-0042"), "Ticket SV-0042 levantado para TaskUs.")
        XCTAssertEqual(VentasReglas.avisoMandado("servicio", cliente: "TaskUs", folio: nil), "Ticket levantado para TaskUs.")
    }

    func testVentasEntraAlMenuConLaClaveDeLaNavegacion() {
        XCTAssertEqual(CoreExtraModule(rawValue: "erp-ventas"), .ventas)
        XCTAssertEqual(OperativoRules.area(de: .prospectos), .comercial)
    }

    func testLoQueFalteEnLaRespuestaNoTumbaLaPantalla() throws {
        let e = try JSONDecoder().decode(EmbudoVentas.self, from: Data(#"{"columnas":[{"etapa":"DISCOVERY","oportunidades":[{"id":1}]}]}"#.utf8))
        XCTAssertEqual(e.columnas?.first?.oportunidades?.first?.id, 1)
        XCTAssertNil(e.abierto)
    }
}
