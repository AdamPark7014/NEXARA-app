import XCTest
@testable import NexaraApp

// MARK: - Pruebas de la ficha de cotización v2
//
// Las etapas reales y cuál es la actual por estado, qué falta para avanzar, los botones del flujo por estado y
// permiso, los datos para decidir, el importe de cada partida («cantidad × precio», no `lineTotal`, que ya trae el
// IVA), los totales y «Vence en N días». Son reglas puras de `CotizacionEtapasRules`: no dependen de la pantalla ni
// de la zona del simulador (el «hoy» se pasa fijo: viernes 4 de diciembre de 2026). Cada expectativa está calculada
// a mano. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class CotizacionEtapasTests: XCTestCase {

    // MARK: Datos de apoyo

    /// Viernes 4 de diciembre de 2026.
    private var viernes: CotizacionesRules.Dia { CotizacionesRules.Dia(anio: 2026, mes: 12, dia: 4) }

    private func detalle(_ json: String) throws -> CotizacionDetalle {
        try JSONDecoder().decode(CotizacionDetalle.self, from: Data(json.utf8))
    }

    private func partida(_ json: String) throws -> CotizacionPartida {
        try JSONDecoder().decode(CotizacionPartida.self, from: Data(json.utf8))
    }

    private func estados(_ etapas: [CotizacionEtapasRules.Etapa]) -> [CotizacionEtapasRules.EstadoDeEtapa] {
        etapas.map { $0.estado }
    }

    private func etapa(_ id: String, en etapas: [CotizacionEtapasRules.Etapa]) throws -> CotizacionEtapasRules.Etapa {
        try XCTUnwrap(etapas.first { $0.id == id }, "no hay etapa \(id)")
    }

    /// Una cotización con una partida y el cliente dado de alta: lo mínimo para que un borrador pueda salir.
    private let borradorListo =
        #"{"estado":"BORRADOR","salesClientId":5,"grupos":[{"grupo":"EQUIPOS","etiqueta":"Equipos","subtotal":100,"partidas":[{"id":1,"name":"Cámara","qty":1,"unitPrice":100}]}]}"#

    private let hiloEnCurso =
        #""hilo":{"proyecto":{"id":7,"title":"Torre A","status":"ACTIVE"},"factura":{"estado":"SIN_FACTURA","id":null,"folio":null},"cobro":{"estado":"PENDIENTE"}}"#

    // MARK: Vistas

    func testLaFichaTieneTresVistasYAbreEnEtapas() {
        XCTAssertEqual(CotizacionEtapasRules.Vista.allCases.count, 3)
        XCTAssertEqual(CotizacionEtapasRules.Vista.titulos, ["Etapas", "Partidas", "Historial"])
        XCTAssertEqual(CotizacionEtapasRules.Vista(rawValue: 0), .etapas)
        XCTAssertNil(CotizacionEtapasRules.Vista(rawValue: 3))
    }

    // MARK: Etapas por estado

    func testUnBorradorEstaEnLaPrimeraEtapa() throws {
        let etapas = CotizacionEtapasRules.etapas(try detalle(#"{"id":1,"estado":"BORRADOR"}"#), hoy: viernes)
        XCTAssertEqual(etapas.map { $0.id }, ["borrador", "enviada", "ganada", "proyecto", "factura"])
        XCTAssertEqual(etapas.map { $0.titulo }, ["Borrador", "Enviada", "Ganada", "Proyecto", "Facturada"])
        XCTAssertEqual(estados(etapas), [.actual, .pendiente, .pendiente, .pendiente, .pendiente])
        XCTAssertEqual(CotizacionEtapasRules.etapaActual(etapas)?.id, "borrador")
    }

    func testUnaEnviadaTieneHechoElBorradorYActualLaEnviada() throws {
        let enviada = try detalle(#"{"estado":"ENVIADA","sentAt":"2026-12-02T16:00:00.000Z"}"#)
        let etapas = CotizacionEtapasRules.etapas(enviada, hoy: viernes)
        XCTAssertEqual(estados(etapas), [.hecha, .actual, .pendiente, .pendiente, .pendiente])
        XCTAssertEqual(CotizacionEtapasRules.etapaActual(etapas)?.id, "enviada")
    }

    func testUnaGanadaSinProyectoMarcaElProyectoComoLoQueSigue() throws {
        let ganada = try detalle(#"{"estado":"APROBADA","sentAt":"2026-12-02"}"#)
        let etapas = CotizacionEtapasRules.etapas(ganada, hoy: viernes)
        // Nadie quedó «en curso»: la primera que falta pasa a serlo.
        XCTAssertEqual(estados(etapas), [.hecha, .hecha, .hecha, .actual, .pendiente])
        XCTAssertEqual(CotizacionEtapasRules.etapaActual(etapas)?.id, "proyecto")
        XCTAssertEqual(try etapa("proyecto", en: etapas).detalle, "Aún sin proyecto")
    }

    func testConProyectoEnCursoEsaEtapaEsLaActualYDiceSuEstado() throws {
        let ganada = try detalle(#"{"estado":"APROBADA","sentAt":"2026-12-02",\#(hiloEnCurso)}"#)
        let etapas = CotizacionEtapasRules.etapas(ganada, hoy: viernes)
        XCTAssertEqual(estados(etapas), [.hecha, .hecha, .hecha, .actual, .pendiente])
        XCTAssertEqual(try etapa("proyecto", en: etapas).detalle, "Torre A · En curso")
        XCTAssertNil(try etapa("factura", en: etapas).detalle)
    }

    func testConProyectoTerminadoSinFacturaLaFacturaEsLaQueSigue() throws {
        let json = #"{"estado":"APROBADA","sentAt":"2026-12-02","hilo":{"proyecto":{"id":7,"title":"Torre A","status":"COMPLETED"},"factura":{"estado":"SIN_FACTURA"},"cobro":{"estado":"PENDIENTE"}}}"#
        let etapas = CotizacionEtapasRules.etapas(try detalle(json), hoy: viernes)
        XCTAssertEqual(estados(etapas), [.hecha, .hecha, .hecha, .hecha, .actual])
        XCTAssertEqual(try etapa("proyecto", en: etapas).detalle, "Torre A · Terminado")
    }

    func testTodoHechoNoDejaNingunaEtapaEnCurso() throws {
        let json = #"{"estado":"APROBADA","sentAt":"2026-12-02","hilo":{"proyecto":{"id":7,"title":"Torre A","status":"COMPLETED"},"factura":{"estado":"FACTURADA","id":9,"folio":"A-1205"},"cobro":{"estado":"PARCIAL"}}}"#
        let etapas = CotizacionEtapasRules.etapas(try detalle(json), hoy: viernes)
        XCTAssertEqual(estados(etapas), [.hecha, .hecha, .hecha, .hecha, .hecha])
        XCTAssertNil(CotizacionEtapasRules.etapaActual(etapas))
        XCTAssertEqual(try etapa("factura", en: etapas).detalle, "Factura A-1205 · cobro parcial")
    }

    func testUnaPerdidaSeQuedaEnTresEtapasYLaUltimaEsLaMala() throws {
        let perdida = try detalle(
            #"{"estado":"RECHAZADA","sentAt":"2026-11-20","rejectedReason":"Muy caro","rejectedByName":"Ana"}"#
        )
        let etapas = CotizacionEtapasRules.etapas(perdida, hoy: viernes)
        XCTAssertEqual(etapas.map { $0.titulo }, ["Borrador", "Enviada", "Perdida"])
        XCTAssertEqual(estados(etapas), [.hecha, .hecha, .mala])
        XCTAssertEqual(etapas[2].tono, .peligro)
        XCTAssertEqual(etapas[2].detalle, "Ana la marcó como perdida: Muy caro")
        XCTAssertNil(CotizacionEtapasRules.etapaActual(etapas))
    }

    func testUnaQueNuncaSalioSeDescartaSinPasarPorEnviada() throws {
        let descartada = try detalle(#"{"estado":"RECHAZADA"}"#)
        let etapas = CotizacionEtapasRules.etapas(descartada, hoy: viernes)
        XCTAssertEqual(etapas.map { $0.titulo }, ["Borrador", "Enviada", "Descartada"])
        XCTAssertEqual(estados(etapas), [.hecha, .pendiente, .mala])
    }

    func testUnaVencidaCierraEnAmbarConLaFechaEnQueVencio() throws {
        let vencida = try detalle(#"{"estado":"VENCIDA","sentAt":"2026-11-01","validUntil":"2026-11-16"}"#)
        let etapas = CotizacionEtapasRules.etapas(vencida, hoy: viernes)
        XCTAssertEqual(etapas.map { $0.titulo }, ["Borrador", "Enviada", "Vencida"])
        XCTAssertEqual(estados(etapas), [.hecha, .hecha, .mala])
        XCTAssertEqual(etapas[2].tono, .aviso)
        XCTAssertEqual(etapas[2].detalle, "Venció el 16 nov")
    }

    func testUnEstadoQueLaAppNoConoceNoInventaEtapas() throws {
        XCTAssertTrue(CotizacionEtapasRules.etapas(try detalle(#"{"estado":"???"}"#), hoy: viernes).isEmpty)
        XCTAssertTrue(CotizacionEtapasRules.etapas(try detalle(#"{}"#), hoy: viernes).isEmpty)
        XCTAssertNil(CotizacionEtapasRules.siguientePaso(try detalle(#"{}"#), esDireccion: true, hoy: viernes))
    }

    func testCadaEtapaDiceLoQueSabeDeSuMomento() throws {
        let json = #"{"estado":"ENVIADA","elaboro":{"nombre":"Ana López"},"issueDate":"2026-12-01","sentAt":"2026-12-02T16:00:00.000Z","sentToEmail":"lucia@hotel.example","validUntil":"2026-12-18"}"#
        let etapas = CotizacionEtapasRules.etapas(try detalle(json), hoy: viernes)
        XCTAssertEqual(try etapa("borrador", en: etapas).detalle, "Elaboró Ana López · 1 dic")
        // 16:00 UTC del 2 es las 10:00 del 2 en México: sigue siendo el 2.
        XCTAssertEqual(
            try etapa("enviada", en: etapas).detalle,
            "Enviada 2 dic a lucia@hotel.example · vigente hasta 18 dic"
        )
        XCTAssertNil(try etapa("ganada", en: etapas).detalle)
    }

    func testUnaGanadaDiceQuienLaAproboYCuando() throws {
        let json = #"{"estado":"APROBADA","sentAt":"2026-11-20","aceptadaAt":"2026-11-25T18:00:00.000Z","participantes":[{"nombre":"Ana López","rol":"ELABORO","at":"2026-11-19T15:00:00.000Z"},{"nombre":"Christian Pozo","rol":"APROBO","at":"2026-11-26T15:00:00.000Z"}]}"#
        let etapas = CotizacionEtapasRules.etapas(try detalle(json), hoy: viernes)
        XCTAssertEqual(try etapa("ganada", en: etapas).detalle, "Aprobó Christian Pozo · 26 nov")
        // Sin quien aprobó, queda al menos cuándo se aceptó.
        let sinNombre = try detalle(#"{"estado":"APROBADA","sentAt":"2026-11-20","aceptadaAt":"2026-11-25T18:00:00.000Z"}"#)
        XCTAssertEqual(
            try etapa("ganada", en: CotizacionEtapasRules.etapas(sinNombre, hoy: viernes)).detalle,
            "25 nov"
        )
    }

    func testVoiceOverLeeLaEtapaConSuPosicionYSuSituacion() throws {
        let etapas = CotizacionEtapasRules.etapas(try detalle(#"{"estado":"BORRADOR"}"#), hoy: viernes)
        XCTAssertEqual(
            CotizacionEtapasRules.hablado(etapas[0], posicion: 1, de: 5),
            "Etapa 1 de 5: Borrador, etapa actual."
        )
        XCTAssertEqual(
            CotizacionEtapasRules.hablado(etapas[1], posicion: 2, de: 5),
            "Etapa 2 de 5: Enviada, pendiente."
        )
    }

    // MARK: Qué falta para pasar a la siguiente

    func testAUnBorradorIncompletoLeFaltaLoQueLeFalta() throws {
        let paso = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(try detalle(#"{"estado":"BORRADOR"}"#), esDireccion: false, hoy: viernes)
        )
        XCTAssertEqual(paso.titulo, "Para enviarla")
        XCTAssertEqual(
            paso.texto,
            "Falta al menos una partida y elegir o crear el cliente. Eso se completa desde la computadora."
        )
        XCTAssertFalse(paso.urgente)
    }

    func testUnBorradorCompletoEstaListoParaEnviar() throws {
        let paso = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(try detalle(borradorListo), esDireccion: false, hoy: viernes)
        )
        XCTAssertEqual(paso.titulo, "Lista para enviar")
        XCTAssertFalse(paso.urgente)
    }

    func testUnaEnviadaEsperaAlClienteYAvisaSiSeAcabaElTiempo() throws {
        let porVencer = try detalle(#"{"estado":"ENVIADA","sentAt":"2026-12-01","validUntil":"2026-12-06"}"#)
        let direccion = try XCTUnwrap(CotizacionEtapasRules.siguientePaso(porVencer, esDireccion: true, hoy: viernes))
        XCTAssertEqual(direccion.titulo, "Esperando al cliente")
        XCTAssertEqual(direccion.texto, "Cuando el cliente responda, marca si la ganamos o la perdimos. Vence en 2 días.")
        XCTAssertTrue(direccion.urgente)

        let personal = try XCTUnwrap(CotizacionEtapasRules.siguientePaso(porVencer, esDireccion: false, hoy: viernes))
        XCTAssertEqual(personal.titulo, "Esperando al cliente")
        XCTAssertEqual(personal.texto, "Dirección marca si la ganamos o la perdimos cuando el cliente responda. Vence en 2 días.")

        let conTiempo = try detalle(#"{"estado":"ENVIADA","sentAt":"2026-12-01","validUntil":"2026-12-30"}"#)
        let tranquila = try XCTUnwrap(CotizacionEtapasRules.siguientePaso(conTiempo, esDireccion: true, hoy: viernes))
        XCTAssertEqual(tranquila.texto, "Cuando el cliente responda, marca si la ganamos o la perdimos.")
        XCTAssertFalse(tranquila.urgente)
    }

    func testUnaGanadaPideProyectoLuegoFacturaYLuegoCobro() throws {
        let sinProyecto = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(
                try detalle(#"{"estado":"APROBADA","sentAt":"2026-12-02"}"#), esDireccion: true, hoy: viernes
            )
        )
        XCTAssertEqual(sinProyecto.titulo, "Falta crear el proyecto")
        XCTAssertTrue(sinProyecto.urgente)

        let enCurso = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(
                try detalle(#"{"estado":"APROBADA",\#(hiloEnCurso)}"#), esDireccion: true, hoy: viernes
            )
        )
        XCTAssertEqual(enCurso.titulo, "Proyecto en curso")
        XCTAssertEqual(enCurso.texto, "Torre A · En curso. Cuando termine, falta facturar.")

        let sinFactura = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(
                try detalle(#"{"estado":"APROBADA","hilo":{"proyecto":{"id":7,"title":"Torre A","status":"COMPLETED"}}}"#),
                esDireccion: true, hoy: viernes
            )
        )
        XCTAssertEqual(sinFactura.titulo, "Falta facturar")

        let porCobrar = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(
                try detalle(#"{"estado":"APROBADA","hilo":{"proyecto":{"id":7,"status":"COMPLETED"},"factura":{"estado":"FACTURADA","folio":"A-1205"},"cobro":{"estado":"PENDIENTE"}}}"#),
                esDireccion: true, hoy: viernes
            )
        )
        XCTAssertEqual(porCobrar.titulo, "Falta el cobro")
        XCTAssertEqual(porCobrar.texto, "Factura A-1205: por cobrar.")

        let cerrada = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(
                try detalle(#"{"estado":"APROBADA","hilo":{"proyecto":{"id":7,"status":"COMPLETED"},"factura":{"estado":"FACTURADA"},"cobro":{"estado":"PAGADA"}}}"#),
                esDireccion: true, hoy: viernes
            )
        )
        XCTAssertEqual(cerrada.titulo, "Todo cerrado")
        XCTAssertFalse(cerrada.urgente)
    }

    func testLasQueSeCerraronSinGanarseSeRetomanDesdeLaComputadora() throws {
        let perdida = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(
                try detalle(#"{"estado":"RECHAZADA","sentAt":"2026-11-20"}"#), esDireccion: true, hoy: viernes
            )
        )
        XCTAssertEqual(perdida.titulo, "Se perdió")
        let descartada = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(try detalle(#"{"estado":"RECHAZADA"}"#), esDireccion: true, hoy: viernes)
        )
        XCTAssertEqual(descartada.titulo, "Se descartó")
        let vencida = try XCTUnwrap(
            CotizacionEtapasRules.siguientePaso(try detalle(#"{"estado":"VENCIDA"}"#), esDireccion: true, hoy: viernes)
        )
        XCTAssertEqual(vencida.titulo, "Venció sin respuesta")
        XCTAssertTrue(vencida.texto.contains("computadora"))
    }

    // MARK: Botones del flujo

    func testUnBorradorListoSeMarcaComoEnviadaSinImportarElRol() throws {
        let listo = try detalle(borradorListo)
        for direccion in [true, false] {
            let botones = CotizacionEtapasRules.botones(listo, esDireccion: direccion)
            XCTAssertEqual(botones.accion, .marcarEnviada)
            XCTAssertTrue(botones.mostrarBoton)
            XCTAssertFalse(botones.pdfEsPrincipal)
        }
    }

    func testUnBorradorIncompletoDiceQueFaltaPeroNoOfreceElBoton() throws {
        let botones = CotizacionEtapasRules.botones(try detalle(#"{"estado":"BORRADOR"}"#), esDireccion: true)
        XCTAssertEqual(botones.accion, .marcarEnviada)
        XCTAssertFalse(botones.mostrarBoton)
        XCTAssertFalse(botones.pdfEsPrincipal)
    }

    func testSoloDireccionDiceSiLaGanamosOLaPerdimosDeUnaEnviada() throws {
        let enviada = try detalle(#"{"estado":"ENVIADA","sentAt":"2026-12-01"}"#)
        let direccion = CotizacionEtapasRules.botones(enviada, esDireccion: true)
        XCTAssertEqual(direccion.accion, .ganar)
        XCTAssertTrue(direccion.mostrarBoton)
        XCTAssertTrue(direccion.puedePerder)
        XCTAssertFalse(direccion.pdfEsPrincipal)

        let personal = CotizacionEtapasRules.botones(enviada, esDireccion: false)
        XCTAssertNil(personal.accion)
        XCTAssertFalse(personal.mostrarBoton)
        XCTAssertFalse(personal.puedePerder)
        // Sin nada que decidir, el PDF final es el botón principal.
        XCTAssertTrue(personal.pdfEsPrincipal)
    }

    func testLoCerradoNoOfreceNingunaDecision() throws {
        for estado in ["APROBADA", "RECHAZADA", "VENCIDA", "", "NO_SE"] {
            let cerrada = try detalle(#"{"estado":"\#(estado)","sentAt":"2026-12-01"}"#)
            let botones = CotizacionEtapasRules.botones(cerrada, esDireccion: true)
            XCTAssertNil(botones.accion, "estado \(estado)")
            XCTAssertTrue(botones.pdfEsPrincipal, "estado \(estado)")
        }
    }

    // MARK: «Vence en N días»

    func testElAvisoDeVigenciaDiceLoMismoQueLaLista() {
        XCTAssertEqual(CotizacionEtapasRules.vigenciaTexto(dias: -5), "Venció hace 5 días")
        XCTAssertEqual(CotizacionEtapasRules.vigenciaTexto(dias: -1), "Venció ayer")
        XCTAssertEqual(CotizacionEtapasRules.vigenciaTexto(dias: 0), "Vence hoy")
        XCTAssertEqual(CotizacionEtapasRules.vigenciaTexto(dias: 1), "Vence mañana")
        XCTAssertEqual(CotizacionEtapasRules.vigenciaTexto(dias: 2), "Vence en 2 días")
        XCTAssertEqual(CotizacionEtapasRules.vigenciaTexto(dias: 7), "Vence en 7 días")
        // A partir de ocho días todavía hay tiempo: no se avisa.
        XCTAssertNil(CotizacionEtapasRules.vigenciaTexto(dias: 8))
    }

    func testSoloUnaEnviadaTieneVigenciaQueAvisar() throws {
        let enDos = try XCTUnwrap(
            CotizacionEtapasRules.vigencia(try detalle(#"{"estado":"ENVIADA","validUntil":"2026-12-06"}"#), hoy: viernes)
        )
        XCTAssertEqual(enDos.texto, "Vence en 2 días")
        XCTAssertEqual(enDos.tono, .aviso)

        let hoy = try XCTUnwrap(
            CotizacionEtapasRules.vigencia(try detalle(#"{"estado":"ENVIADA","validUntil":"2026-12-04"}"#), hoy: viernes)
        )
        XCTAssertEqual(hoy.texto, "Vence hoy")
        XCTAssertEqual(hoy.tono, .peligro)

        let ayer = try XCTUnwrap(
            CotizacionEtapasRules.vigencia(try detalle(#"{"estado":"ENVIADA","validUntil":"2026-12-03"}"#), hoy: viernes)
        )
        XCTAssertEqual(ayer.texto, "Venció ayer")
        XCTAssertEqual(ayer.tono, .peligro)

        XCTAssertNil(CotizacionEtapasRules.vigencia(try detalle(#"{"estado":"APROBADA","validUntil":"2026-12-05"}"#), hoy: viernes))
        XCTAssertNil(CotizacionEtapasRules.vigencia(try detalle(#"{"estado":"ENVIADA"}"#), hoy: viernes))
        XCTAssertNil(CotizacionEtapasRules.vigencia(try detalle(#"{"estado":"ENVIADA","validUntil":"2026-12-30"}"#), hoy: viernes))
    }

    func testLaCabeceraAvisaLaVigenciaYElProyectoQueFalta() throws {
        let porVencer = try detalle(#"{"estado":"ENVIADA","validUntil":"2026-12-06"}"#)
        let avisos = CotizacionEtapasRules.avisosDeCabecera(porVencer, hoy: viernes)
        XCTAssertEqual(avisos.map { $0.texto }, ["Vence en 2 días"])
        XCTAssertEqual(avisos.map { $0.tono }, [.aviso])

        let sinProyecto = CotizacionEtapasRules.avisosDeCabecera(
            try detalle(#"{"estado":"APROBADA","validUntil":"2026-12-06"}"#), hoy: viernes
        )
        XCTAssertEqual(sinProyecto.map { $0.texto }, ["Falta crear el proyecto"])

        let conProyecto = CotizacionEtapasRules.avisosDeCabecera(
            try detalle(#"{"estado":"APROBADA",\#(hiloEnCurso)}"#), hoy: viernes
        )
        XCTAssertTrue(conProyecto.isEmpty)
        XCTAssertTrue(CotizacionEtapasRules.avisosDeCabecera(try detalle(#"{"estado":"BORRADOR"}"#), hoy: viernes).isEmpty)
    }

    // MARK: Cabecera

    func testElClienteEsLaEmpresaYSinEllaElContacto() throws {
        XCTAssertEqual(
            CotizacionEtapasRules.clienteTexto(try detalle(#"{"clientCompany":"Hotel Atlixco","clientName":"Lucía"}"#)),
            "Hotel Atlixco"
        )
        XCTAssertEqual(CotizacionEtapasRules.clienteTexto(try detalle(#"{"clientName":" Lucía "}"#)), "Lucía")
        XCTAssertEqual(CotizacionEtapasRules.clienteTexto(try detalle(#"{}"#)), "Sin cliente")
    }

    func testElFolioDiceLaRevisionSoloSiNoEsLaPrimera() throws {
        XCTAssertEqual(CotizacionEtapasRules.folioTexto(try detalle(#"{"folio":"NEX-7","revision":2}"#)), "NEX-7 · revisión 2")
        XCTAssertEqual(CotizacionEtapasRules.folioTexto(try detalle(#"{"folio":"NEX-7","revision":1}"#)), "NEX-7")
        XCTAssertEqual(CotizacionEtapasRules.folioTexto(try detalle(#"{}"#)), "Sin folio")
    }

    func testElMontoDiceLaMonedaYElIVA() throws {
        XCTAssertEqual(
            CotizacionEtapasRules.notaDelMonto(try detalle(#"{"currency":"usd","taxTotal":160,"conIva":true}"#)),
            "USD · IVA incluido ($160.00)"
        )
        XCTAssertEqual(CotizacionEtapasRules.notaDelMonto(try detalle(#"{"conIva":false}"#)), "MXN · Sin IVA")
        XCTAssertEqual(CotizacionEtapasRules.notaDelMonto(try detalle(#"{}"#)), "MXN · IVA incluido")
        // El total llega como número y se lee sin perder centavos; sin cifra legible no se inventa un cero.
        XCTAssertEqual(CotizacionEtapasRules.totalCentavos(try detalle(#"{"total":51063.2}"#)), 5_106_320)
        XCTAssertNil(CotizacionEtapasRules.totalCentavos(try detalle(#"{"total":"abc"}"#)))
        XCTAssertNil(CotizacionEtapasRules.totalCentavos(try detalle(#"{}"#)))
    }

    func testLaCabeceraSeLeeEnUnaSolaFrase() throws {
        let json = #"{"estado":"ENVIADA","estadoEtiqueta":"Enviada","clientCompany":"Hotel Atlixco","folio":"NEX-7","total":1160,"currency":"MXN","validUntil":"2026-12-05"}"#
        XCTAssertEqual(
            CotizacionEtapasRules.cabeceraHablada(try detalle(json), hoy: viernes),
            "Hotel Atlixco, folio NEX-7, total $1,160.00 MXN, Enviada, Vence mañana"
        )
    }

    // MARK: Datos para decidir

    func testLosDatosParaDecidirSalenEnSuOrdenYSoloLosQueHay() throws {
        let json = #"{"estado":"ENVIADA","marginPercent":12.5,"discountTotal":250,"depositPercent":50,"validUntil":"2026-12-06","opciones":{"condiciones":{"formaPago":"Transferencia","tiempoEntrega":"10 días hábiles"}}}"#
        let datos = CotizacionEtapasRules.datosParaDecidir(try detalle(json), hoy: viernes)
        XCTAssertEqual(
            datos.map { $0.etiqueta },
            ["Margen", "Descuento", "Anticipo", "Forma de pago", "Entrega", "Vigencia"]
        )
        XCTAssertEqual(datos.map { $0.valor }, ["12.5 %", "$250.00", "50 %", "Transferencia", "10 días hábiles", "Hasta el 6 dic"])
        XCTAssertEqual(datos[0].nota, "Sobre el total con IVA")
        XCTAssertEqual(datos[1].nota, "Antes de IVA")
        // La vigencia que se acaba lleva su aviso y su tono.
        XCTAssertEqual(datos[5].nota, "Vence en 2 días")
        XCTAssertEqual(datos[5].tono, .aviso)
        XCTAssertNil(datos[0].tono)
    }

    func testUnCeroNoEsUnDatoParaDecidir() throws {
        let json = #"{"estado":"BORRADOR","marginPercent":0,"discountTotal":0,"depositPercent":0}"#
        XCTAssertTrue(CotizacionEtapasRules.datosParaDecidir(try detalle(json), hoy: viernes).isEmpty)
        XCTAssertTrue(CotizacionEtapasRules.datosParaDecidir(try detalle(#"{"estado":"BORRADOR"}"#), hoy: viernes).isEmpty)
    }

    func testLaFormaDePagoYLaEntregaSalenDeLosTerminosSiNoHayCondiciones() throws {
        let json = #"{"terminos":{"partes":[{"clave":"PAGO","titulo":"Forma de pago","texto":"50 % de anticipo"},{"clave":"entrega","titulo":"Entrega","texto":"De 3 a 5 días"}]}}"#
        let d = try detalle(json)
        XCTAssertEqual(CotizacionEtapasRules.formaDePago(d), "50 % de anticipo")
        XCTAssertEqual(CotizacionEtapasRules.tiempoDeEntrega(d), "De 3 a 5 días")

        // El tiempo de entrega de siempre pisa al término; las condiciones comerciales pisan a los dos.
        let antiguo = try detalle(#"{"deliveryTime":"Inmediata","terminos":{"partes":[{"clave":"entrega","texto":"De 3 a 5 días"}]}}"#)
        XCTAssertEqual(CotizacionEtapasRules.tiempoDeEntrega(antiguo), "Inmediata")
        let propio = try detalle(#"{"deliveryTime":"Inmediata","opciones":{"condiciones":{"tiempoEntrega":"2 semanas","formaPago":" "}}}"#)
        XCTAssertEqual(CotizacionEtapasRules.tiempoDeEntrega(propio), "2 semanas")
        XCTAssertNil(CotizacionEtapasRules.formaDePago(propio))
    }

    func testLosDatosDeLaCotizacionNoRepitenAlClienteYOmitenLoVacio() throws {
        let json = #"{"estado":"ENVIADA","clientCompany":"Hotel Atlixco","clientName":"Lucía Ferrer","projectName":"Renovación de climas","segmentoEtiqueta":"Servicio","issueDate":"2026-12-01","sentAt":"2026-12-02T16:00:00.000Z","sentToEmail":"lucia@hotel.example","elaboro":{"nombre":"Ana López"},"asignadoA":{"nombre":"Luis García","puesto":"Coordinador"},"asignadoPor":{"nombre":"Ana López"},"asignadoNota":"Revisa el precio"}"#
        let datos = CotizacionEtapasRules.datosDeLaCotizacion(try detalle(json), hoy: viernes)
        XCTAssertEqual(
            datos.map { $0.etiqueta },
            ["Le toca a", "Contacto", "Proyecto", "Segmento", "Emisión", "Enviada", "Al correo", "Elaboró"]
        )
        XCTAssertEqual(
            datos.map { $0.valor },
            ["Luis García (Coordinador)", "Lucía Ferrer", "Renovación de climas", "Servicio", "1 dic", "2 dic", "lucia@hotel.example", "Ana López"]
        )
        XCTAssertEqual(datos[0].nota, "Se la pasó Ana López · «Revisa el precio»")

        // Sin empresa, el contacto ya es el título: no se repite. Sin envío, el correo del cliente.
        let sinEmpresa = try detalle(#"{"clientName":"Lucía Ferrer","clientEmail":"lucia@hotel.example"}"#)
        let otros = CotizacionEtapasRules.datosDeLaCotizacion(sinEmpresa, hoy: viernes)
        XCTAssertEqual(otros.map { $0.etiqueta }, ["Correo"])
    }

    // MARK: Importe de una partida

    func testElImporteEsCantidadPorPrecio() throws {
        // 6 × $14,850.00 = $89,100.00
        XCTAssertEqual(
            CotizacionEtapasRules.importeCentavos(try partida(#"{"name":"Minisplit","unit":"pza","qty":6,"unitPrice":14850}"#)),
            8_910_000
        )
        // 2.5 × $100.50 = $251.25
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(try partida(#"{"qty":2.5,"unitPrice":100.5}"#)), 25_125)
    }

    func testElImporteNoSaleDelLineTotalPorqueEseYaTraeElIVA() throws {
        // 3 × $1,200.00 = $3,600.00. El `lineTotal` de la API es $4,176.00 (con 16 % de IVA) y NO es el importe.
        let p = try partida(#"{"name":"Cámara","unit":"pza","qty":3,"unitPrice":1200,"lineTotal":4176}"#)
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(p), 360_000)
        XCTAssertEqual(CotizacionEtapasRules.renglon(p, id: "a").importeTexto, "$3,600.00")
        // Y lo que se lee debajo del concepto cuadra con ese importe.
        XCTAssertEqual(CotizacionEtapasRules.renglon(p, id: "a").cantidadTexto, "3 pza × $1,200.00")
    }

    func testElDescuentoSeRestaDelImporte() throws {
        // 3 × $1,200.00 = $3,600.00; menos 10 % = $3,240.00
        let p = try partida(#"{"qty":3,"unitPrice":1200,"discount":10}"#)
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(p), 324_000)
        XCTAssertEqual(CotizacionEtapasRules.descuentoTexto(p), "Descuento 10 %")
        XCTAssertNil(CotizacionEtapasRules.descuentoTexto(try partida(#"{"qty":3,"unitPrice":1200,"discount":0}"#)))
    }

    func testLaManoDeObraSeSumaAntesDelDescuento() throws {
        // 1 × $1,000.00 + 2 h × $350.00 = $1,700.00
        let conObra = try partida(#"{"qty":1,"unitPrice":1000,"laborHours":2,"laborRate":350}"#)
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(conObra), 170_000)
        XCTAssertEqual(CotizacionEtapasRules.manoDeObraTexto(conObra), "Mano de obra: 2 h × $350.00")
        // Con 10 % de descuento: $1,700.00 - $170.00 = $1,530.00
        let conDescuento = try partida(#"{"qty":1,"unitPrice":1000,"laborHours":2,"laborRate":350,"discount":"10"}"#)
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(conDescuento), 153_000)
        // Solo mano de obra también cuenta.
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(try partida(#"{"laborHours":4,"laborRate":250}"#)), 100_000)
        XCTAssertNil(CotizacionEtapasRules.manoDeObraTexto(try partida(#"{"qty":1,"unitPrice":1000}"#)))
    }

    func testSinConQueCalcularNoHayImporteNiUnCeroFingido() throws {
        let sinPrecio = try partida(#"{"name":"Cámara","qty":3}"#)
        XCTAssertNil(CotizacionEtapasRules.importeCentavos(sinPrecio))
        XCTAssertEqual(CotizacionEtapasRules.renglon(sinPrecio, id: "a").importeTexto, "—")
        XCTAssertNil(CotizacionEtapasRules.importeCentavos(try partida(#"{"name":"Algo"}"#)))
        XCTAssertNil(CotizacionEtapasRules.importeCentavos(try partida(#"{"qty":"muchas","unitPrice":10}"#)))
    }

    func testElImporteSeRedondeaAlCentavoHaciaArribaEnElMedio() throws {
        // 3 × $0.335 = $1.005 → $1.01
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(try partida(#"{"qty":3,"unitPrice":0.335}"#)), 101)
    }

    func testElRenglonJuntaConceptoMarcaYCantidad() throws {
        let p = try partida(#"{"name":"Cámara domo","brand":"Hikvision","model":"DS-2CD2143","unit":"pza","qty":2,"unitPrice":1000,"description":"4 MP"}"#)
        let renglon = CotizacionEtapasRules.renglon(p, id: "0-EQUIPOS-0")
        XCTAssertEqual(renglon.concepto, "Cámara domo")
        XCTAssertEqual(renglon.detalle, "Hikvision · DS-2CD2143")
        XCTAssertEqual(renglon.descripcion, "4 MP")
        XCTAssertEqual(renglon.cantidadTexto, "2 pza × $1,000.00")
        XCTAssertEqual(renglon.importeTexto, "$2,000.00")
        XCTAssertEqual(renglon.hablado, "Cámara domo, Hikvision · DS-2CD2143, 2 pza × $1,000.00, importe $2,000.00")
        XCTAssertNil(CotizacionEtapasRules.renglon(try partida(#"{"name":"Cable","qty":1,"unitPrice":5}"#), id: "x").detalle)
    }

    // MARK: Partidas agrupadas y totales

    private let conGrupos =
        #"{"estado":"BORRADOR","grupos":[{"grupo":"EQUIPOS","etiqueta":"Equipos","subtotal":999,"partidas":[{"id":1,"name":"Cámara","unit":"pza","qty":2,"unitPrice":1000,"lineTotal":2320},{"id":2,"name":"NVR","unit":"pza","qty":1,"unitPrice":5000,"lineTotal":5800}]},{"grupo":"MANO_DE_OBRA","etiqueta":"Mano de obra","subtotal":1,"partidas":[{"id":3,"name":"Instalación","unit":"serv","qty":1,"unitPrice":3000,"lineTotal":3480}]}],"items":[{"id":1,"name":"Cámara","brand":"Hikvision","model":"DS-2CD","unit":"pza","qty":2,"unitPrice":1000,"discount":10,"tax":16,"lineTotal":2088},{"id":2,"name":"NVR","unit":"pza","qty":1,"unitPrice":5000,"discount":0,"tax":16,"lineTotal":5800},{"id":3,"name":"Instalación","unit":"serv","qty":1,"unitPrice":3000,"discount":0,"tax":16,"lineTotal":3480}]}"#

    func testLasPartidasVanEnSusGruposConElImporteBienCalculado() throws {
        let grupos = CotizacionEtapasRules.gruposDeRenglones(try detalle(conGrupos))
        XCTAssertEqual(grupos.map { $0.titulo }, ["Equipos", "Mano de obra"])
        XCTAssertEqual(grupos.map { $0.id }, ["0-EQUIPOS", "1-MANO_DE_OBRA"])
        XCTAssertEqual(grupos.map { $0.conceptosTexto }, ["2 conceptos", "1 concepto"])

        // La cámara trae su descuento de las partidas capturadas: 2 × $1,000.00 - 10 % = $1,800.00.
        let equipos = grupos[0]
        XCTAssertEqual(equipos.renglones.map { $0.importeCentavos }, [180_000, 500_000])
        XCTAssertEqual(equipos.renglones[0].detalle, "Hikvision · DS-2CD")
        XCTAssertEqual(equipos.renglones[0].descuentoTexto, "Descuento 10 %")
        XCTAssertEqual(equipos.renglones[0].cantidadTexto, "2 pza × $1,000.00")
        // El subtotal del grupo lo suma la app con esos importes (no el del servidor, que trae el IVA).
        XCTAssertEqual(equipos.subtotalCentavos, 680_000)
        XCTAssertEqual(equipos.subtotalTexto, "$6,800.00")
        XCTAssertEqual(grupos[1].subtotalCentavos, 300_000)
        XCTAssertEqual(CotizacionEtapasRules.totalDePartidas(try detalle(conGrupos)), 3)
    }

    func testSinGruposLasPartidasCapturadasVanJuntas() throws {
        let json = #"{"estado":"BORRADOR","items":[{"id":1,"name":"A","qty":1,"unitPrice":100},{"id":2,"name":"B","qty":2,"unitPrice":50}]}"#
        let grupos = CotizacionEtapasRules.gruposDeRenglones(try detalle(json))
        XCTAssertEqual(grupos.map { $0.titulo }, ["Partidas"])
        XCTAssertEqual(grupos[0].renglones.count, 2)
        XCTAssertEqual(grupos[0].subtotalCentavos, 20_000)
    }

    func testSinPartidasNoHayGrupos() throws {
        XCTAssertTrue(CotizacionEtapasRules.gruposDeRenglones(try detalle(#"{"estado":"BORRADOR"}"#)).isEmpty)
        XCTAssertEqual(CotizacionEtapasRules.totalDePartidas(try detalle(#"{"grupos":[{"grupo":"EQUIPOS","partidas":[]}]}"#)), 0)
    }

    func testUnaPartidaSinImporteNoSumaAlSubtotalDelGrupo() throws {
        let json = #"{"grupos":[{"grupo":"MATERIALES","partidas":[{"name":"Cable","qty":2,"unitPrice":10},{"name":"Algo sin precio","qty":1}]}]}"#
        let grupo = try XCTUnwrap(CotizacionEtapasRules.gruposDeRenglones(try detalle(json)).first)
        XCTAssertEqual(grupo.renglones.map { $0.importeCentavos }, [2_000, nil])
        XCTAssertEqual(grupo.subtotalCentavos, 2_000)
        XCTAssertEqual(grupo.titulo, "Materiales")
    }

    func testLosTotalesSalenDeLoQueCalculoElServidor() throws {
        let json = #"{"subtotal":10000,"taxTotal":1600,"total":11600,"conIva":true,"currency":"mxn","items":[{"tax":16},{"tax":"16.00"}]}"#
        let desglose = CotizacionEtapasRules.desglose(try detalle(json))
        XCTAssertEqual(desglose.subtotalCentavos, 1_000_000)
        XCTAssertEqual(desglose.ivaCentavos, 160_000)
        XCTAssertEqual(desglose.totalCentavos, 1_160_000)
        XCTAssertNil(desglose.ajusteCentavos)
        XCTAssertEqual(desglose.tasaIva, "16")
        XCTAssertEqual(desglose.ivaEtiqueta, "IVA 16 %")
        XCTAssertTrue(desglose.conIva)
        XCTAssertEqual(desglose.moneda, "MXN")
    }

    func testUnMargenOUnDescuentoSeVenComoAjuste() throws {
        // Subtotal $10,000 + IVA $1,600 = $11,600; con 10 % de margen el total es $12,760: ajuste de +$1,160.
        let conMargen = CotizacionEtapasRules.desglose(
            try detalle(#"{"subtotal":10000,"taxTotal":1600,"total":12760,"marginPercent":10}"#)
        )
        XCTAssertEqual(conMargen.ajusteCentavos, 116_000)
        // Con $1,000 de descuento el IVA baja a $1,440 y el total es $10,440: ajuste de -$1,000.
        let conDescuento = CotizacionEtapasRules.desglose(
            try detalle(#"{"subtotal":10000,"taxTotal":1440,"total":10440,"discountTotal":1000}"#)
        )
        XCTAssertEqual(conDescuento.ajusteCentavos, -100_000)
        // Un centavo de diferencia es redondeo, no un ajuste.
        let redondeo = CotizacionEtapasRules.desglose(try detalle(#"{"subtotal":100,"taxTotal":16,"total":116.01}"#))
        XCTAssertNil(redondeo.ajusteCentavos)
    }

    func testLaTasaDeIVASoloSeDiceSiEsLaMismaEnTodasLasPartidas() throws {
        let mixtas = CotizacionEtapasRules.desglose(try detalle(#"{"items":[{"tax":16},{"tax":8}]}"#))
        XCTAssertNil(mixtas.tasaIva)
        XCTAssertEqual(mixtas.ivaEtiqueta, "IVA")
        // Una partida sin tasa cuenta como 16 %, igual que la web.
        let sinTasa = CotizacionEtapasRules.desglose(try detalle(#"{"items":[{"tax":16},{"name":"X"}]}"#))
        XCTAssertEqual(sinTasa.tasaIva, "16")
        XCTAssertNil(CotizacionEtapasRules.desglose(try detalle(#"{}"#)).tasaIva)
    }

    func testSinIVAElDesgloseLoDiceYNoInventaCifras() throws {
        let desglose = CotizacionEtapasRules.desglose(try detalle(#"{"subtotal":5000,"taxTotal":0,"total":5000,"conIva":false}"#))
        XCTAssertFalse(desglose.conIva)
        XCTAssertNil(desglose.ajusteCentavos)
        XCTAssertEqual(desglose.totalCentavos, 500_000)
        let vacio = CotizacionEtapasRules.desglose(try detalle(#"{}"#))
        XCTAssertNil(vacio.subtotalCentavos)
        XCTAssertNil(vacio.totalCentavos)
        XCTAssertNil(vacio.ajusteCentavos)
    }

    // MARK: Historial compacto

    private func fila(_ id: String) -> HistorialFila {
        HistorialFila(
            id: id, iniciales: "AL", delSistema: false, quien: "Ana López", titulo: "cambió la entrega",
            hora: "09:00", campos: [], comentario: nil, detalle: nil, origen: nil, enCola: false, hablado: id
        )
    }

    func testElHistorialCompactoConservaLosEncabezadosDeDiaYCortaLoQueSobra() {
        let secciones = [
            HistorialSeccion(id: "hoy", titulo: "Hoy", filas: [fila("a"), fila("b"), fila("c")]),
            HistorialSeccion(id: "ayer", titulo: "Ayer", filas: [fila("d"), fila("e")]),
        ]
        let cuatro = CotizacionEtapasRules.recortar(secciones, maximo: 4)
        XCTAssertEqual(cuatro.map { $0.titulo }, ["Hoy", "Ayer"])
        XCTAssertEqual(cuatro.map { $0.filas.map { $0.id } }, [["a", "b", "c"], ["d"]])

        let dos = CotizacionEtapasRules.recortar(secciones, maximo: 2)
        XCTAssertEqual(dos.map { $0.titulo }, ["Hoy"])
        XCTAssertEqual(dos[0].filas.map { $0.id }, ["a", "b"])

        XCTAssertEqual(CotizacionEtapasRules.recortar(secciones, maximo: 10), secciones)
        XCTAssertTrue(CotizacionEtapasRules.recortar(secciones, maximo: 0).isEmpty)
        XCTAssertTrue(CotizacionEtapasRules.recortar([], maximo: 5).isEmpty)
    }

    // MARK: Lo que manda la API

    func testElDetalleLeeLoNuevoTalComoLoManda() throws {
        let json = #"{"id":9,"estado":"APROBADA","marginPercent":20,"discountTotal":0,"atencion":"Arq. Lucía","deliveryTime":"10 días","aceptadaAt":"2026-11-25T18:00:00.000Z","updatedAt":"2026-11-26T10:00:00.000Z","hilo":{"proyecto":{"id":7,"title":"Torre A","status":"ACTIVE"},"factura":{"estado":"FACTURADA","id":3,"folio":"A-1"},"cobro":{"estado":"PAGADA"}},"opciones":{"condiciones":{"formaPago":"Contado","tiempoEntrega":"Una semana","garantia":"1 año","vigencia":""}},"items":[{"id":1,"partida":"1.1","name":"Cámara","brand":"Hikvision","model":"DS","qty":2,"unitPrice":1000,"discount":"10.00","tax":"16.00","lineTotal":2088}]}"#
        let d = try detalle(json)
        XCTAssertEqual(CotizacionesRules.numeroTexto(d.marginPercent), "20")
        XCTAssertEqual(d.atencion, "Arq. Lucía")
        XCTAssertEqual(d.deliveryTime, "10 días")
        XCTAssertEqual(d.hilo?.proyecto?.id, 7)
        XCTAssertEqual(d.hilo?.proyecto?.status, "ACTIVE")
        XCTAssertEqual(d.hilo?.factura?.folio, "A-1")
        XCTAssertEqual(d.hilo?.cobro?.estado, "PAGADA")
        XCTAssertEqual(d.opciones?.condiciones?.formaPago, "Contado")
        XCTAssertEqual(d.opciones?.condiciones?.garantia, "1 año")
        XCTAssertEqual(d.items?.count, 1)
        XCTAssertEqual(d.items?.first?.partida, "1.1")
        XCTAssertEqual(d.items?.first?.brand, "Hikvision")
        // «10.00» de la base se lee como 10 %.
        XCTAssertEqual(CotizacionesRules.numeroTexto(d.items?.first?.discount), "10")
        XCTAssertEqual(CotizacionEtapasRules.importeCentavos(try XCTUnwrap(d.items?.first)), 180_000)
    }

    func testUnCampoNuevoConOtroTipoNoTumbaLaFicha() throws {
        // El resto sigue leyéndose aunque `hilo` y `items` lleguen con una forma inesperada.
        let d = try detalle(#"{"id":9,"estado":"ENVIADA","hilo":"nada","items":{"x":1},"opciones":[1],"marginPercent":{"a":1}}"#)
        XCTAssertEqual(d.id, 9)
        XCTAssertEqual(CotizacionesRules.estado(d.estado), .enviada)
        // Lo que llega con otra forma queda vacío, sin proyecto, sin condiciones y sin partidas inventadas.
        XCTAssertNil(d.hilo?.proyecto)
        XCTAssertNil(d.hilo?.factura)
        XCTAssertNil(d.opciones?.condiciones)
        XCTAssertNil(d.items)
        XCTAssertNil(d.marginPercent)
        XCTAssertEqual(CotizacionEtapasRules.etapas(d, hoy: viernes).count, 5)
    }

    // MARK: El demo

    func testElDemoTraeUnaGanadaConSuProyectoEnCursoYLaOtraYaFacturada() throws {
        let enCurso = try demo(7307)
        XCTAssertEqual(CotizacionesRules.estado(enCurso.estado), .aprobada)
        let etapas = CotizacionEtapasRules.etapas(enCurso, hoy: CotizacionesRules.hoyEnMexico(DemoStore.shared.epoch))
        XCTAssertEqual(estados(etapas), [.hecha, .hecha, .hecha, .actual, .pendiente])
        XCTAssertEqual(try etapa("proyecto", en: etapas).detalle, "Mantenimiento preventivo de clima · En curso")

        let facturada = try demo(7305)
        let todas = CotizacionEtapasRules.etapas(facturada, hoy: CotizacionesRules.hoyEnMexico(DemoStore.shared.epoch))
        XCTAssertEqual(estados(todas), [.hecha, .hecha, .hecha, .hecha, .hecha])
        XCTAssertEqual(try etapa("factura", en: todas).detalle, "Factura A-1205 · cobro parcial")
    }

    func testElDemoCuadraSusPartidasConSuTotal() throws {
        // 7307: 1 lote × $6,200.00 + 14 equipos × $1,150.00 = $22,300.00; IVA $3,568.00; total $25,868.00.
        let d = try demo(7307)
        let grupos = CotizacionEtapasRules.gruposDeRenglones(d)
        XCTAssertEqual(grupos.map { $0.titulo }, ["Materiales", "Mano de obra"])
        XCTAssertEqual(grupos.map { $0.subtotalCentavos }, [620_000, 1_610_000])
        let desglose = CotizacionEtapasRules.desglose(d)
        XCTAssertEqual(desglose.subtotalCentavos, 2_230_000)
        XCTAssertEqual(desglose.ivaCentavos, 356_800)
        XCTAssertEqual(desglose.totalCentavos, 2_586_800)
        XCTAssertNil(desglose.ajusteCentavos)
        XCTAssertEqual(desglose.tasaIva, "16")
        // La suma de los importes de las partidas es el subtotal que el servidor mandó.
        let sumaDeGrupos: Int = grupos.reduce(0) { $0 + $1.subtotalCentavos }
        XCTAssertEqual(sumaDeGrupos, desglose.subtotalCentavos)
    }

    private func demo(_ id: Int) throws -> CotizacionDetalle {
        let respuesta = DemoStore.shared.route(method: "GET", path: "cotizaciones/core/\(id)", query: [:], body: nil)
        XCTAssertEqual(respuesta.status, 200)
        return try JSONDecoder().decode(CotizacionDetalle.self, from: respuesta.data)
    }
}
