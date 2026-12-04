import XCTest
@testable import NexaraApp

// MARK: - Pruebas de las reglas de texto de Clientes, Cotizaciones, Proyectos, Desempeño y Aprobaciones
//
// Ronda 1 del capataz de diseño (03-12-2026): lo que cambió en las tarjetas (moneda junto al total, UN solo
// texto de estado en Proyectos, «pocos datos», «Folio 1187», «sin resolver», 24 h) y que el semáforo del
// demo de Desempeño cuadre con la cifra. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias»
// del CI. No dependen de la zona del simulador: las fechas se arman en la hora de México.

final class PantallasRonda1Tests: XCTestCase {

    // MARK: Cotizaciones

    private func cotizacion(_ json: String) throws -> CotizacionResumen {
        try JSONDecoder().decode(CotizacionResumen.self, from: Data(json.utf8))
    }

    func testElMontoLlevaLaMonedaDelDato() throws {
        let pesos = try cotizacion(#"{"id": 1, "total": 51063.2, "currency": "MXN"}"#)
        XCTAssertEqual(CotizacionesRules.montoPartes(pesos).monto, "$51,063.20")
        XCTAssertEqual(CotizacionesRules.montoPartes(pesos).moneda, "MXN")
        XCTAssertEqual(CotizacionesRules.montoTexto(pesos), "$51,063.20 MXN")

        let dolares = try cotizacion(#"{"id": 2, "total": "1200", "currency": "usd"}"#)
        XCTAssertEqual(CotizacionesRules.montoTexto(dolares), "$1,200.00 USD")
    }

    func testSinMonedaEsPesoMexicanoYSinCifraNoInventaNada() throws {
        let sinMoneda = try cotizacion(#"{"id": 3, "total": "25868"}"#)
        XCTAssertEqual(CotizacionesRules.montoTexto(sinMoneda), "$25,868.00 MXN")

        let sinCifra = try cotizacion(#"{"id": 4, "currency": "MXN"}"#)
        XCTAssertEqual(CotizacionesRules.montoPartes(sinCifra).monto, "—")
        XCTAssertNil(CotizacionesRules.montoPartes(sinCifra).moneda)
        XCTAssertEqual(CotizacionesRules.montoTexto(sinCifra), "—")
    }

    func testClienteConceptoYAutoriaEnUnaLinea() throws {
        let c = try cotizacion(
            #"{"id": 5, "clienteEmpresa": "Hotel Casa Azul", "clienteNombre": "Arq. Lucía Ferrer","#
                + #""projectName": "Renovación de climas", "segmentoEtiqueta": "Servicio", "revision": 2,"#
                + #""elaboro": {"id": 3, "nombre": "Mariana López Herrera", "siglas": "MLH"}}"#
        )
        XCTAssertEqual(CotizacionesRules.clientePrincipal(c), "Hotel Casa Azul")
        XCTAssertEqual(CotizacionesRules.conceptoTexto(c), "Renovación de climas · Servicio")
        XCTAssertEqual(CotizacionesRules.autoriaTexto(c), "Elaboró Mariana López Herrera · revisión 2")

        let soloContacto = try cotizacion(#"{"id": 6, "clienteNombre": "Dra. Elena Pacheco"}"#)
        XCTAssertEqual(CotizacionesRules.clientePrincipal(soloContacto), "Dra. Elena Pacheco")
        XCTAssertNil(CotizacionesRules.conceptoTexto(soloContacto))
    }

    func testLaFechaCortaLlevaAnioSoloSiNoEsElActual() {
        let hoy = CotizacionesRules.Dia(anio: 2026, mes: 12, dia: 3)
        XCTAssertEqual(CotizacionesRules.fechaCorta("2026-12-02", hoy: hoy), "2 dic")
        XCTAssertEqual(CotizacionesRules.fechaCorta("2025-09-25", hoy: hoy), "25 sep 2025")
        XCTAssertNil(CotizacionesRules.fechaCorta("no es fecha", hoy: hoy))
    }

    // MARK: Proyectos

    private func proyecto(_ json: String) throws -> ProyectoResumenFila {
        try JSONDecoder().decode(ProyectoResumenFila.self, from: Data(json.utf8))
    }

    func testUnProyectoRetrasadoTieneUnSoloTextoDeEstado() throws {
        let p = try proyecto(
            #"{"id": 7003, "title": "Ampliación de aulas", "resumen": {"salud": "RETRASADO", "etiqueta": "Retrasado","#
                + #""enRiesgo": true, "diasDeRetraso": 6, "avance": {"total": 9, "cerradas": 3, "porcentaje": 33}},"#
                + #""proximoHito": {"id": 1, "name": "Cimentación de aulas", "plannedDate": "2026-12-06"}}"#
        )
        XCTAssertEqual(ProyectosRules.etiquetaChip(p), "Retrasado 6 días")
        // El atraso ya va en el chip: la línea de fechas no lo repite.
        XCTAssertEqual(ProyectosRules.lineaDeFechas(p), "Próximo: Cimentación de aulas · 6 dic")
    }

    func testUnProyectoEnRiesgoDiceElPlazoYElHito() throws {
        let p = try proyecto(
            #"{"id": 7002, "title": "Remodelación del lobby", "resumen": {"salud": "EN_RIESGO", "etiqueta": "En riesgo","#
                + #""diasRestantes": 9}, "proximoHito": {"id": 2, "name": "Entrega de acabados", "plannedDate": "2026-12-05"}}"#
        )
        XCTAssertEqual(ProyectosRules.etiquetaChip(p), "En riesgo")
        XCTAssertEqual(ProyectosRules.lineaDeFechas(p), "Quedan 9 días · Próximo: Entrega de acabados · 5 dic")
    }

    func testUnProyectoTerminadoNoCuentaPlazo() throws {
        let p = try proyecto(#"{"id": 7004, "title": "Cableado de planta textil", "resumen": {"salud": "TERMINADO", "etiqueta": "Terminado"}}"#)
        XCTAssertEqual(ProyectosRules.etiquetaChip(p), "Terminado")
        XCTAssertNil(ProyectosRules.lineaDeFechas(p))
    }

    // MARK: Desempeño

    func testLaConfianzaBajaSeLlamaPocosDatos() {
        XCTAssertEqual(KpisEquipoRules.Confianza.baja.etiqueta, "pocos datos")
        XCTAssertEqual(KpisEquipoRules.Confianza.media.etiqueta, "confianza media")
        XCTAssertEqual(KpisEquipoRules.Confianza.alta.etiqueta, "confianza alta")
    }

    func testPersonasEnElPeriodoConcuerda() {
        XCTAssertEqual(KpisEquipoRules.personasEnElPeriodo(1), "1 persona en el periodo")
        XCTAssertEqual(KpisEquipoRules.personasEnElPeriodo(9), "9 personas en el periodo")
    }

    /// El demo de Desempeño: la palabra del semáforo sale del índice con los mismos cortes que la app usa para
    /// el punto de la cifra (antes salía «Mal» con un índice de 89) y las cifras ya no son las mismas para todos.
    func testElSemaforoDelDemoCuadraConLaCifra() throws {
        let json = DemoStore.shared.fxKpis(desde: "2026-11-30", hasta: "2026-12-02")
        let personas = try XCTUnwrap(json["personas"] as? [DemoJSON])
        XCTAssertFalse(personas.isEmpty)

        var indices = Set<Int>()
        for persona in personas {
            let totales = try XCTUnwrap(persona["totales"] as? DemoJSON)
            let pct = totales["cumplimientoPct"] as? Int
            let semaforo = CoreExtrasSemaforo(persona["semaforo"] as? String)
            XCTAssertEqual(semaforo, KpisEquipoRules.tonoCumplimiento(pct.map { Double($0) }), "persona con índice \(String(describing: pct))")
            if let pct { indices.insert(pct) }
        }
        XCTAssertGreaterThanOrEqual(indices.count, 4, "las cifras de las personas no pueden ser casi todas iguales")

        let equipo = try XCTUnwrap(json["equipo"] as? DemoJSON)
        let totalesEquipo = try XCTUnwrap(equipo["totales"] as? DemoJSON)
        let pctEquipo = totalesEquipo["cumplimientoPct"] as? Int
        XCTAssertEqual(
            CoreExtrasSemaforo(equipo["semaforo"] as? String),
            KpisEquipoRules.tonoCumplimiento(pctEquipo.map { Double($0) })
        )
    }

    // MARK: Aprobaciones

    /// México no tiene horario de verano desde 2022: GMT-6 todo el año.
    private func instante(_ iso: String) -> Date {
        ISO8601DateFormatter().date(from: iso)!
    }

    func testElTiempoSinResolverUsaLasPalabrasDelSistema() {
        XCTAssertEqual(AprobacionesRules.esperaTexto(nil), "Sin fecha de solicitud")
        XCTAssertEqual(AprobacionesRules.esperaTexto(0), "Llegó hace un momento")
        XCTAssertEqual(AprobacionesRules.esperaTexto(1), "Lleva 1 h sin resolver")
        XCTAssertEqual(AprobacionesRules.esperaTexto(5), "Lleva 5 h sin resolver")
        XCTAssertEqual(AprobacionesRules.esperaTexto(30), "Lleva 1 día sin resolver")
        XCTAssertEqual(AprobacionesRules.esperaTexto(80), "Lleva 3 días sin resolver")
    }

    func testRecibidaVaEn24HorasYZonaDeMexico() {
        // 3 dic 2026, 12:00 en México.
        let ahora = instante("2026-12-03T18:00:00Z")
        XCTAssertEqual(AprobacionesRules.recibidaTexto("2026-12-03T17:42:00Z", ahora: ahora), "Hoy, 11:42")
        XCTAssertEqual(AprobacionesRules.recibidaTexto("2026-12-03T01:21:00Z", ahora: ahora), "Ayer, 19:21")
        let antigua = AprobacionesRules.recibidaTexto("2026-11-30T01:21:00Z", ahora: ahora)
        XCTAssertTrue(antigua.hasSuffix(", 19:21"), antigua)
        XCTAssertFalse(antigua.lowercased().contains("m."), antigua)
        XCTAssertEqual(AprobacionesRules.recibidaTexto(nil, ahora: ahora), "—")
    }

    private func pendiente(
        titulo: String = "Orden de compra",
        folio: String? = "Folio 1187",
        flujo: String = "Autorización de órdenes de compra",
        importeCentavos: Int? = 4_872_050
    ) -> AprobacionesRules.Pendiente {
        AprobacionesRules.Pendiente(
            aprobacionId: 1, instanciaId: 1, tipo: titulo, titulo: titulo, folio: folio, flujo: flujo,
            paso: "Paso 2 de 3 · Dirección de Operaciones", pasoNumeros: "2 de 3",
            pasoNombre: "Dirección de Operaciones", cierraElFlujo: false, solicita: "Andrea Salgado Núñez",
            solicitaRol: "Encargada de Almacén", importe: "$48,720.50", importeCentavos: importeCentavos,
            recibida: "Hoy, 11:42", horasEsperando: 3, atrasada: false, esperaTexto: "Lleva 3 h sin resolver",
            cadena: []
        )
    }

    func testElFolioLlevaSuEtiqueta() {
        let p = pendiente()
        XCTAssertEqual(p.titulo, "Orden de compra")
        XCTAssertEqual(p.tituloCompleto, "Orden de compra · Folio 1187")
        XCTAssertEqual(p.subtitulo, "Folio 1187 · Autorización de órdenes de compra")

        // Sin número y con el flujo llamándose igual que el tipo: nada que repetir.
        let sinFolio = pendiente(folio: nil, flujo: "Orden de compra")
        XCTAssertEqual(sinFolio.tituloCompleto, "Orden de compra")
        XCTAssertEqual(sinFolio.subtitulo, "")
    }

    func testLaTiraEsDeUnaSolaFilaYLosFiltrosSeNombranSinJerga() {
        let celdas = AprobacionesRules.metricas([pendiente(), pendiente()])
        XCTAssertEqual(celdas.map(\.etiqueta), ["Pendientes", "Importe"])
        XCTAssertEqual(celdas.first?.pista, "esperan tu aprobación")
        XCTAssertEqual(celdas.last?.pista, "suma de todas")

        let sinImporte = AprobacionesRules.metricas([pendiente(importeCentavos: nil)])
        XCTAssertEqual(sinImporte.map(\.etiqueta), ["Pendientes"])

        XCTAssertEqual(AprobacionesRules.Filtro.cierran.etiqueta, "Tu firma es la última")
        XCTAssertTrue(AprobacionesRules.metricas([]).isEmpty)
    }
}
