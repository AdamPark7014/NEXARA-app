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

    func testElPieDeLaTarjetaLlevaElFolioDespuesDelClienteYSinSiglas() throws {
        let conTodo = try cotizacion(
            #"{"id": 7, "folio": "NEX-VM75100126-0010", "revision": 2,"#
                + #""elaboro": {"id": 3, "nombre": "Mariana López Herrera", "siglas": "MLH"}}"#
        )
        XCTAssertEqual(
            CotizacionesRules.pieTexto(conTodo),
            "NEX-VM75100126-0010 · Elaboró Mariana López Herrera · revisión 2"
        )
        let sinFolio = try cotizacion(#"{"id": 8, "elaboro": {"id": 3, "nombre": "Mariana López Herrera"}}"#)
        XCTAssertEqual(CotizacionesRules.pieTexto(sinFolio), "Elaboró Mariana López Herrera")
        XCTAssertNil(CotizacionesRules.pieTexto(try cotizacion(#"{"id": 9}"#)))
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

    func testLasFechasDelProyectoSonLegiblesYNuncaISO() throws {
        // Un año que nunca es el actual: lleva año; y nunca sale «2020-05-07».
        XCTAssertEqual(ProyectosRules.fechaLegible("2020-05-07"), "7 may 2020")
        XCTAssertNil(ProyectosRules.fechaLegible("no es fecha"))
        XCTAssertNil(ProyectosRules.fechaLegible(nil))

        func etapa(_ json: String) throws -> ProyectoEtapa {
            try JSONDecoder().decode(ProyectoEtapa.self, from: Data(json.utf8))
        }
        let cumplida = try etapa(#"{"id": 1, "name": "Levantamiento", "status": "CUMPLIDO", "plannedDate": "2020-05-01", "actualDate": "2020-05-07"}"#)
        XCTAssertEqual(ProyectoDetalleRules.fechaDeEtapa(cumplida), "Terminó el 7 may 2020")
        let pendiente = try etapa(#"{"id": 2, "name": "Entrega", "status": "PENDIENTE", "plannedDate": "2020-05-01"}"#)
        // Pendiente con la fecha ya pasada: se dice que venció (como la cronología de la web).
        XCTAssertEqual(ProyectoDetalleRules.fechaDeEtapa(pendiente), "Venció el 1 may 2020")
        let futura = try etapa(#"{"id": 3, "name": "Cierre", "status": "PENDIENTE", "plannedDate": "2099-05-01"}"#)
        XCTAssertEqual(ProyectoDetalleRules.fechaDeEtapa(futura), "Prevista el 1 may 2099")
        XCTAssertEqual(ProyectoDetalleRules.tonoEtapa("CUMPLIDO"), .success)
        XCTAssertEqual(ProyectoDetalleRules.tonoEstado("ACTIVE"), .brand)
    }

    func testLaEtapaActualEsLaQueEstaEnCursoOLaPrimeraQueFalta() throws {
        func etapa(_ id: Int, _ nombre: String, _ orden: Int, _ estado: String) throws -> ProyectoEtapa {
            try JSONDecoder().decode(ProyectoEtapa.self, from: Data(#"{"id": \#(id), "name": "\#(nombre)", "orden": \#(orden), "status": "\#(estado)"}"#.utf8))
        }
        let etapas = [
            try etapa(1, "Levantamiento", 1, "CUMPLIDO"),
            try etapa(2, "Planos", 2, "PENDIENTE"),
            try etapa(3, "Ejecución", 3, "EN_CURSO"),
            try etapa(4, "Extra", 4, "CANCELADO"),
        ]
        XCTAssertEqual(ProyectoDetalleRules.nombreDeEtapaActual(etapas), "Ejecución")
        XCTAssertEqual(ProyectoDetalleRules.conteoDeEtapas(etapas), "1 de 3 cumplidas")
        XCTAssertEqual(ProyectoDetalleRules.nombreDeEtapaActual(etapas.filter { $0.id != 3 }), "Planos")
        XCTAssertEqual(ProyectoDetalleRules.nombreDeEtapaActual([etapas[0]]), "Todas cumplidas")
        XCTAssertNil(ProyectoDetalleRules.nombreDeEtapaActual([]))
        XCTAssertNil(ProyectoDetalleRules.conteoDeEtapas(nil))
    }

    // MARK: Mesa de viáticos de la gestora (13-12-2026)

    func testLaMesaDeViaticosHablaComoLaWeb() throws {
        let json = #"{"items": [{"clave": "via:7", "urgencia": "viatico", "entidadId": 7, "accion": "Enviar a Christian", "puedeRevisar": true, "monto": "rara"}, {"clave": "ticket_pend:3", "urgencia": "ticket_hoy", "entidadId": 3, "venceHoy": true}, {"clave": "multa:1", "urgencia": "multa", "entidadId": 1}]}"#
        let filas = try JSONDecoder().decode(BandejaMesa.self, from: Data(json.utf8)).items
        XCTAssertEqual(filas.count, 3)
        XCTAssertNil(filas[0].monto)
        XCTAssertEqual(MesaViaticosRules.porRevisar(filas).map(\.clave), ["ticket_pend:3"])
        XCTAssertEqual(MesaViaticosRules.accion(filas[0]), .autorizarViatico)
        XCTAssertEqual(MesaViaticosRules.accion(filas[1]), .revisarTicket)
        XCTAssertEqual(MesaViaticosRules.accion(filas[2]), .ninguna)
        XCTAssertEqual(MesaViaticosRules.textoAprobar(filas[0]), "Enviar a Christian")
        XCTAssertEqual(MesaViaticosRules.avisoAprobado(filas[1]), "Ticket aprobado; pasó a la contadora.")
        XCTAssertEqual(MesaViaticosRules.etiqueta("ticket_hoy"), "Vence hoy")
        XCTAssertTrue(MesaViaticosRules.abreViatico(filas[0]))
        XCTAssertFalse(MesaViaticosRules.abreViatico(filas[1]))
    }

    // MARK: Lista de proyectos con los focos de la web (13-12-2026)

    func testLosFocosDeLaListaSonLosDeLaWeb() throws {
        XCTAssertEqual(
            ProyectosRules.Filtro.allCases.map(\.etiqueta),
            ["Vigentes", "En riesgo", "Atrasados", "Datos por llenar", "Terminados", "Todos"]
        )
        let atrasado = try proyecto(#"{"id": 1, "title": "A", "resumen": {"salud": "RETRASADO", "enRiesgo": true}}"#)
        let bandera = try proyecto(#"{"id": 2, "title": "B", "resumen": {"salud": "EN_TIEMPO", "enRiesgo": true}}"#)
        let cancelado = try proyecto(#"{"id": 3, "title": "C", "status": "CANCELLED", "resumen": {"salud": "CANCELADO"}}"#)
        let sinFicha = try proyecto(#"{"id": 4, "title": "D", "resumen": {"salud": "EN_TIEMPO", "completitud": {"fichaOk": false, "planOk": true}}}"#)
        let enCursoSinPlan = try proyecto(#"{"id": 5, "title": "E", "status": "ACTIVE", "resumen": {"salud": "EN_TIEMPO", "completitud": {"fichaOk": true, "planOk": false}}}"#)
        XCTAssertTrue(ProyectosRules.cumple(atrasado, .enRiesgo))
        XCTAssertTrue(ProyectosRules.cumple(bandera, .enRiesgo))
        XCTAssertFalse(ProyectosRules.cumple(bandera, .atrasados))
        XCTAssertFalse(ProyectosRules.cumple(cancelado, .vigentes))
        XCTAssertTrue(ProyectosRules.cumple(cancelado, .todos))
        XCTAssertTrue(ProyectosRules.cumple(sinFicha, .porLlenar))
        XCTAssertTrue(ProyectosRules.cumple(enCursoSinPlan, .porLlenar))
        XCTAssertFalse(ProyectosRules.cumple(atrasado, .porLlenar))
    }

    func testLosClientesDeProyectoPonenPrimeroLoQueVaEnRiesgo() throws {
        let lista = [
            try proyecto(#"{"id": 1, "title": "A", "client": {"id": 1, "name": "Bravo"}, "resumen": {"salud": "EN_TIEMPO"}}"#),
            try proyecto(#"{"id": 2, "title": "B", "client": {"id": 1, "name": "Bravo"}, "resumen": {"salud": "EN_TIEMPO"}}"#),
            try proyecto(#"{"id": 3, "title": "C", "client": {"id": 2, "name": "Zeta"}, "resumen": {"salud": "RETRASADO"}}"#),
            try proyecto(#"{"id": 4, "title": "D", "client": {"id": 3, "name": "Alfa"}, "resumen": {"salud": "TERMINADO"}}"#),
            try proyecto(#"{"id": 5, "title": "E", "resumen": {"salud": "EN_TIEMPO"}}"#),
        ]
        let clientes = ProyectosRules.clientes(lista)
        XCTAssertEqual(clientes.map(\.nombre), ["Zeta", "Bravo", "Alfa"])
        XCTAssertEqual(ProyectosRules.resumenCliente(clientes[0]), "1 abierto · 1 en riesgo")
        XCTAssertEqual(ProyectosRules.resumenCliente(clientes[2]), "Sin proyectos abiertos")
        XCTAssertEqual(ProyectosRules.aplicar(lista, filtro: .vigentes, consulta: "", clienteId: 1).map(\.id), [1, 2])
    }

    // MARK: Ficha del proyecto como la web (13-12-2026)

    private func ficha(_ json: String) throws -> ProyectoDetalle {
        try JSONDecoder().decode(ProyectoDetalle.self, from: Data(json.utf8))
    }

    func testLaCronologiaMarcaHechaActualYVencida() throws {
        func etapa(_ json: String) throws -> ProyectoEtapa {
            try JSONDecoder().decode(ProyectoEtapa.self, from: Data(json.utf8))
        }
        let etapas = [
            try etapa(#"{"id": 1, "name": "Levantamiento", "orden": 1, "status": "CUMPLIDO", "actualDate": "2026-12-01"}"#),
            try etapa(#"{"id": 2, "name": "Planos", "orden": 2, "status": "PENDIENTE", "plannedDate": "2026-12-10"}"#),
            try etapa(#"{"id": 3, "name": "Planeación", "orden": 3, "status": "PENDIENTE", "plannedDate": "2026-12-30"}"#),
            try etapa(#"{"id": 4, "name": "Extra", "orden": 4, "status": "CANCELADO"}"#),
        ]
        XCTAssertTrue(ProyectoDetalleRules.tieneCronologia(etapas))
        let pasos = ProyectoDetalleRules.cronologia(etapas, hoy: "2026-12-13")
        XCTAssertEqual(pasos.map(\.etiqueta), ["Levantamiento", "Planos", "Planeación"])
        XCTAssertEqual(pasos.map(\.estado), [.hecho, .actual, .pendiente])
        XCTAssertTrue(pasos[0].pista.hasPrefix("Cumplida el"))
        XCTAssertTrue(pasos[1].pista.hasPrefix("Venció el"))
        XCTAssertFalse(ProyectoDetalleRules.cronologia(etapas, hoy: "2026-12-13", cerrado: true).contains { $0.estado == .actual })
        XCTAssertFalse(ProyectoDetalleRules.tieneCronologia([etapas[0]]))
    }

    func testLosBotonesDeEstadoSonLosDeLaWeb() {
        let planeado = ProyectoDetalleRules.accionesDeEstado("PLANNED")
        XCTAssertEqual(planeado.map(\.etiqueta), ["Arrancar proyecto", "Poner en pausa", "Cancelar proyecto"])
        XCTAssertEqual(ProyectoDetalleRules.accionPrincipal(planeado, desde: "PLANNED", hayPaso: false)?.hacia, "ACTIVE")
        // El único botón lleno es el del paso; arrancar queda en «⋯».
        XCTAssertNil(ProyectoDetalleRules.accionPrincipal(planeado, desde: "PLANNED", hayPaso: true))
        XCTAssertEqual(ProyectoDetalleRules.accionPrincipal(ProyectoDetalleRules.accionesDeEstado("ON_HOLD"), desde: "ON_HOLD", hayPaso: true)?.etiqueta, "Reanudar")
        XCTAssertTrue(planeado.last!.pideMotivo && planeado.last!.peligro)
        let enCurso = ProyectoDetalleRules.accionesDeEstado("ACTIVE")
        XCTAssertNil(ProyectoDetalleRules.accionPrincipal(enCurso, desde: "ACTIVE", hayPaso: false))
        XCTAssertTrue(enCurso.first { $0.hacia == "COMPLETED" }!.pideFechaDeEntrega)
        XCTAssertEqual(ProyectoDetalleRules.accionesDeEstado("COMPLETED").map(\.etiqueta), ["Reabrir"])
        XCTAssertTrue(ProyectoDetalleRules.accionesDeEstado(nil).isEmpty)
    }

    func testElSiguientePasoYLoQueFaltaSiguenALaWeb() throws {
        let sinActividades = try ficha(#"{"id": 1, "status": "PLANNED"}"#)
        XCTAssertEqual(ProyectoDetalleRules.siguientePaso(sinActividades)?.accion, .actividad)
        XCTAssertEqual(ProyectoDetalleRules.siguientePaso(sinActividades)?.texto, "Falta decidir quién hace qué y cuándo.")
        XCTAssertEqual(
            ProyectoDetalleRules.faltantes(sinActividades).map(\.etiqueta),
            ["Fecha de entrega", "Equipo de trabajo", "Requerimientos del sitio"]
        )
        let conActividad = try ficha(#"{"id": 1, "status": "PLANNED", "activities": [{"id": 9}]}"#)
        XCTAssertEqual(ProyectoDetalleRules.siguientePaso(conActividad)?.titulo, "Siguiente paso: arrancar")
        XCTAssertNil(ProyectoDetalleRules.siguientePaso(try ficha(#"{"id": 1, "status": "ACTIVE", "activities": [{"id": 9}]}"#)))
        let entregado = try ficha(#"{"id": 1, "status": "COMPLETED", "cotizacion": {"id": 7, "quoteNumber": "COT-7"}}"#)
        XCTAssertEqual(ProyectoDetalleRules.siguientePaso(entregado)?.accion, .facturar)
        XCTAssertTrue(ProyectoDetalleRules.faltantes(entregado).isEmpty)
        let facturado = try ficha(#"{"id": 1, "status": "COMPLETED", "cotizacion": {"id": 7}, "factura": {"estado": "FACTURADA"}}"#)
        XCTAssertNil(ProyectoDetalleRules.siguientePaso(facturado))
        XCTAssertNil(ProyectoDetalleRules.siguientePaso(try ficha(#"{"id": 1, "status": "CANCELLED"}"#)))
    }

    func testLoQueFaltaPorLlenarSeDiceUnaVezYEnElChip() throws {
        let p = try proyecto(#"{"id": 7005, "title": "Cableado", "resumen": {"salud": "INCOMPLETO", "etiqueta": "Faltan datos", "motivo": "Faltan 3 datos"}}"#)
        XCTAssertEqual(ProyectosRules.etiquetaChip(p), "Faltan 3 datos")
        XCTAssertNil(ProyectosRules.lineaDeFechas(p))
    }

    func testElChipCuentaLoMismoQueLaFichaDelProyecto() throws {
        let p = try proyecto(#"{"id": 7006, "title": "Cableado", "resumen": {"salud": "INCOMPLETO", "etiqueta": "Faltan datos", "motivo": "Faltan 2 datos", "completitud": {"faltantes": [{"clave": "alcance", "etiqueta": "Alcance"}, {"clave": "cronograma", "etiqueta": "Cronograma"}, {"clave": "acta", "etiqueta": "Acta"}]}}}"#)
        XCTAssertEqual(ProyectosRules.etiquetaChip(p), "Faltan 3 datos")
        // El chip dice cuántos y la línea, cuáles.
        XCTAssertEqual(ProyectosRules.lineaDeFechas(p), "alcance, cronograma y 1 más")
    }

    func testUnProyectoTerminadoNoCuentaPlazo() throws {
        let p = try proyecto(#"{"id": 7004, "title": "Cableado de planta textil", "resumen": {"salud": "TERMINADO", "etiqueta": "Terminado"}}"#)
        XCTAssertEqual(ProyectosRules.etiquetaChip(p), "Terminado")
        XCTAssertNil(ProyectosRules.lineaDeFechas(p))
    }

    // MARK: Desempeño

    func testLaConfianzaBajaSeLlamaPocosDatos() {
        XCTAssertEqual(KpisEquipoRules.Confianza.baja.etiqueta, "pocos datos")
        // Ronda 2: nada de «confianza alta/media»; con datos suficientes se dice así.
        XCTAssertEqual(KpisEquipoRules.Confianza.media.etiqueta, "con datos suficientes")
        XCTAssertEqual(KpisEquipoRules.Confianza.alta.etiqueta, "con datos suficientes")
    }

    func testLasHorasDelDesempenoUsanMinYNuncaM() {
        XCTAssertEqual(KpisEquipoRules.horas(27), "27 min")
        XCTAssertEqual(KpisEquipoRules.horas(90), "1 h 30 min")
        XCTAssertEqual(KpisEquipoRules.horas(780), "13 h")
        XCTAssertEqual(KpisEquipoRules.horas(nil), "—")
    }

    func testElIndiceNoDiceProvisionalNiConfianza() {
        // Sin totales no hay nada que decir; con un índice, «pocos datos» o «con datos suficientes».
        XCTAssertEqual(KpisEquipoRules.indicePie(nil), "Sin datos que medir")
    }

    func testLaFraseDelEquipoEsUnaSolaYUsaElPrimerMotivo() {
        XCTAssertEqual(
            KpisEquipoRules.fraseDelEquipo(["10 retardos (140 min tarde)", "74 de 93 entregas a tiempo"]),
            "Lo que más pesa: 10 retardos (140 min tarde)."
        )
        XCTAssertEqual(KpisEquipoRules.fraseDelEquipo(["Uniforme 80 %"]), "Lo que más pesa: uniforme 80 %.")
        XCTAssertNil(KpisEquipoRules.fraseDelEquipo([]))
    }

    func testLaNotaDelPieEsUnaSola() {
        XCTAssertEqual(KpisEquipoRules.notaAlPie(porCumplimiento: false), KpisEquipoRules.limite)
        XCTAssertTrue(KpisEquipoRules.notaAlPie(porCumplimiento: true).hasPrefix(KpisEquipoRules.limite))
    }

    // MARK: Periodo de Desempeño

    /// Viernes 4 dic 2026, 09:41 en México.
    private var viernes: Date { ISO8601DateFormatter().date(from: "2026-12-04T15:41:00Z")! }

    func testElPeriodoEnCursoLlegaHastaHoyYNoDejaIrAdelante() {
        let semana = DesempenoPeriodo(rango: .semana, atras: 0)
        XCTAssertEqual(semana.fechasApi(hoy: viernes).desde, "2026-11-30")
        XCTAssertEqual(semana.fechasApi(hoy: viernes).hasta, "2026-12-04")
        XCTAssertEqual(semana.titulo(hoy: viernes), "Esta semana")
        XCTAssertEqual(semana.subtitulo(hoy: viernes), "30 nov – 4 dic")
        XCTAssertFalse(semana.puedeIrAdelante)
        XCTAssertEqual(semana.motivoAdelante, "Es la semana más reciente")

        let mes = DesempenoPeriodo(rango: .mes, atras: 0)
        XCTAssertEqual(mes.fechasApi(hoy: viernes).desde, "2026-12-01")
        XCTAssertEqual(mes.fechasApi(hoy: viernes).hasta, "2026-12-04")
        XCTAssertEqual(mes.subtitulo(hoy: viernes), "1 – 4 dic")

        let hoy = DesempenoPeriodo(rango: .hoy, atras: 0)
        XCTAssertEqual(hoy.fechasApi(hoy: viernes).desde, "2026-12-04")
        XCTAssertEqual(hoy.fechasApi(hoy: viernes).hasta, "2026-12-04")
        XCTAssertEqual(hoy.titulo(hoy: viernes), "Hoy")
    }

    func testLosPeriodosAnterioresVanCompletos() {
        let semanaPasada = DesempenoPeriodo(rango: .semana, atras: 1)
        XCTAssertEqual(semanaPasada.fechasApi(hoy: viernes).desde, "2026-11-23")
        XCTAssertEqual(semanaPasada.fechasApi(hoy: viernes).hasta, "2026-11-29")
        XCTAssertEqual(semanaPasada.titulo(hoy: viernes), "Semana pasada")
        XCTAssertTrue(semanaPasada.puedeIrAdelante)
        XCTAssertNil(semanaPasada.motivoAdelante)

        let mesPasado = DesempenoPeriodo(rango: .mes, atras: 1)
        XCTAssertEqual(mesPasado.fechasApi(hoy: viernes).desde, "2026-11-01")
        XCTAssertEqual(mesPasado.fechasApi(hoy: viernes).hasta, "2026-11-30")
        XCTAssertEqual(mesPasado.titulo(hoy: viernes), "Mes pasado")
        XCTAssertEqual(DesempenoPeriodo(rango: .mes, atras: 2).titulo(hoy: viernes), "Octubre")
    }

    func testLaFlechaDeAtrasTambienSeApagaConMotivo() {
        let limite = DesempenoPeriodo(rango: .semana, atras: 12)
        XCTAssertFalse(limite.puedeIrAtras)
        XCTAssertNotNil(limite.motivoAtras)
        XCTAssertTrue(DesempenoPeriodo(rango: .semana, atras: 11).puedeIrAtras)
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
        flujo: String = "Aprobación de órdenes de compra",
        importe: String = "$48,720.50",
        importeCentavos: Int? = 4_872_050
    ) -> AprobacionesRules.Pendiente {
        AprobacionesRules.Pendiente(
            aprobacionId: 1, instanciaId: 1, tipo: titulo, titulo: titulo, folio: folio, flujo: flujo,
            paso: "Paso 2 de 3 · Dirección de Operaciones", pasoNumeros: "2 de 3",
            pasoNombre: "Dirección de Operaciones", cierraElFlujo: false, solicita: "Andrea Salgado Núñez",
            solicitaRol: "Encargada de Almacén", importe: importe, importeCentavos: importeCentavos,
            recibida: "Hoy, 11:42", horasEsperando: 3, atrasada: false, esperaTexto: "Lleva 3 h sin resolver",
            cadena: []
        )
    }

    func testElFolioLlevaSuEtiqueta() {
        let p = pendiente()
        XCTAssertEqual(p.titulo, "Orden de compra")
        XCTAssertEqual(p.tituloCompleto, "Orden de compra · Folio 1187")
        XCTAssertEqual(p.subtitulo, "Folio 1187 · Aprobación de órdenes de compra")

        // Sin número y con el flujo llamándose igual que el tipo: nada que repetir.
        let sinFolio = pendiente(folio: nil, flujo: "Orden de compra")
        XCTAssertEqual(sinFolio.tituloCompleto, "Orden de compra")
        XCTAssertEqual(sinFolio.subtitulo, "")

        // La línea de la tarjeta: de quién y el folio, sin monoespaciada ni siglas sueltas.
        XCTAssertEqual(p.solicitaYFolio, "Andrea Salgado Núñez · Folio 1187")
        XCTAssertEqual(sinFolio.solicitaYFolio, "Andrea Salgado Núñez")
    }

    func testElResumenSumaEnPesosConMXNYDiceLoQueDejoFuera() {
        // Dos de $48,720.50: la suma lleva la moneda y no repite cuántas son (eso lo dicen los chips).
        XCTAssertEqual(AprobacionesRules.resumenImporte([pendiente(), pendiente()]), "Suman $97,441.00 MXN")

        // Lo que está en otra moneda o no trae importe no entra en la suma, y se dice.
        let mezcla = [
            pendiente(),
            pendiente(importe: "US$2,340.00", importeCentavos: nil),
            pendiente(importe: AprobacionesRules.sinImporte, importeCentavos: nil),
        ]
        XCTAssertEqual(
            AprobacionesRules.resumenImporte(mezcla),
            "Suman $48,720.50 MXN (sin contar 1 en otra moneda y 1 sin importe)"
        )

        // Sin ningún importe en pesos no hay resumen que inventar; y nunca «Importe —».
        XCTAssertNil(AprobacionesRules.resumenImporte([pendiente(importe: AprobacionesRules.sinImporte, importeCentavos: nil)]))
        XCTAssertNil(AprobacionesRules.resumenImporte([]))
        XCTAssertEqual(AprobacionesRules.sinImporte, "Sin importe")
        XCTAssertFalse(pendiente(importe: AprobacionesRules.sinImporte, importeCentavos: nil).traeImporte)
        XCTAssertTrue(pendiente().traeImporte)
    }

    func testLosPuestosVanEnMinusculaSalvoLaPrimeraLetra() {
        XCTAssertEqual(AprobacionesRules.oracion("Encargada de Almacén"), "Encargada de almacén")
        XCTAssertEqual(AprobacionesRules.oracion("Dirección de Operaciones"), "Dirección de operaciones")
        XCTAssertEqual(AprobacionesRules.oracion("jefe directo"), "Jefe directo")
        // Las siglas se respetan.
        XCTAssertEqual(AprobacionesRules.oracion("Técnico de CCTV"), "Técnico de CCTV")
    }

    func testLosFiltrosSeNombranSinJerga() {
        XCTAssertEqual(AprobacionesRules.Filtro.todas.etiqueta, "Todas")
        XCTAssertEqual(AprobacionesRules.Filtro.atrasadas.etiqueta, "Atrasadas")
        XCTAssertEqual(AprobacionesRules.Filtro.cierran.etiqueta, "Tu aprobación es la última")
    }

    func testElChipDeEsperaEsUnoSoloYDiceAtrasadaSiPasoElPlazo() {
        // 74 h = 3 días: la alarma, en rojo.
        let tarde = AprobacionesRules.chipEspera(minutos: 4_440, atrasada: true)
        XCTAssertEqual(tarde.texto, "Atrasada · 3 días")
        XCTAssertEqual(tarde.tono, .danger)
        // Lo que no pasó el plazo dice cuánto lleva, en gris.
        XCTAssertEqual(AprobacionesRules.chipEspera(minutos: 40, atrasada: false).texto, "Hace 40 min")
        XCTAssertEqual(AprobacionesRules.chipEspera(minutos: 16 * 60 + 31, atrasada: false).texto, "Hace 16 h")
        XCTAssertEqual(AprobacionesRules.chipEspera(minutos: 26 * 60, atrasada: false).texto, "Hace 1 día")
        XCTAssertEqual(AprobacionesRules.chipEspera(minutos: 0, atrasada: false).texto, "Recién llegó")
        XCTAssertEqual(AprobacionesRules.chipEspera(minutos: nil, atrasada: false).texto, "Sin fecha")
        XCTAssertEqual(AprobacionesRules.chipEspera(minutos: 40, atrasada: false).tono, .neutral)
    }

    func testLaHojaDelLoteDiceCuantasYPorQueEstaApagada() {
        XCTAssertEqual(BandejaRules.tituloHojaLote(1), "Aprobar 1 evidencia")
        XCTAssertEqual(BandejaRules.tituloHojaLote(28), "Aprobar 28 evidencias")
        XCTAssertEqual(
            BandejaRules.faltaParaLote(estrellas: 0, nota: BandejaRules.notaLote),
            "Elige una calificación de 1 a 5 estrellas"
        )
        XCTAssertEqual(BandejaRules.faltaParaLote(estrellas: 4, nota: "ok"), "Escribe una nota de al menos 5 letras")
        XCTAssertNil(BandejaRules.faltaParaLote(estrellas: 4, nota: BandejaRules.notaLote))
    }
}
