import XCTest
@testable import NexaraApp

// MARK: - Pruebas de Cotizaciones v2 (dirección v2, punto 7)
//
// Los periodos fijos «Esta semana» / «Antes», el monto de la fila sin «MXN», las cifras de la tira, qué fila se
// desliza, lo que lee VoiceOver y que el demo traiga una enviada que «Vence en 2 días». Son reglas puras de
// `CotizacionesRules` (extensión en `CotizacionesV2Rules`): no dependen de la pantalla ni de la zona del simulador.
// No tocan las pruebas de `PantallasRonda1Tests`: ninguna de esas reglas cambió. Escritas sin Mac; las corre el
// trabajo «iOS · pruebas unitarias» del CI.

final class CotizacionesV2Tests: XCTestCase {

    private func cotizacion(_ json: String) throws -> CotizacionResumen {
        try JSONDecoder().decode(CotizacionResumen.self, from: Data(json.utf8))
    }

    /// Viernes 4 de diciembre de 2026: el lunes de esa semana es el 30 de noviembre.
    private var viernes: CotizacionesRules.Dia { CotizacionesRules.Dia(anio: 2026, mes: 12, dia: 4) }

    // MARK: Periodos

    func testElLunesDeLaSemanaSaleDeCualquierDia() {
        let lunes = CotizacionesRules.Dia(anio: 2026, mes: 11, dia: 30)
        XCTAssertEqual(CotizacionesRules.lunesDeLaSemana(viernes), lunes)
        XCTAssertEqual(CotizacionesRules.lunesDeLaSemana(lunes), lunes)
        // El domingo cuenta para la semana que termina.
        XCTAssertEqual(CotizacionesRules.lunesDeLaSemana(CotizacionesRules.Dia(anio: 2026, mes: 12, dia: 6)), lunes)
        // El lunes siguiente abre otra semana.
        let siguiente = CotizacionesRules.Dia(anio: 2026, mes: 12, dia: 7)
        XCTAssertEqual(CotizacionesRules.lunesDeLaSemana(siguiente), siguiente)
        // Cruza el cambio de año.
        XCTAssertEqual(
            CotizacionesRules.lunesDeLaSemana(CotizacionesRules.Dia(anio: 2027, mes: 1, dia: 1)),
            CotizacionesRules.Dia(anio: 2026, mes: 12, dia: 28)
        )
    }

    func testLaSemanaVaDeLunesAHoy() throws {
        let martes = try cotizacion(#"{"id": 1, "estado": "ENVIADA", "sentAt": "2026-12-01T16:00:00.000Z"}"#)
        let lunesDia = try cotizacion(#"{"id": 2, "estado": "ENVIADA", "sentAt": "2026-11-30"}"#)
        let domingo = try cotizacion(#"{"id": 3, "estado": "ENVIADA", "sentAt": "2026-11-29"}"#)
        XCTAssertEqual(CotizacionesRules.seccionDe(martes, hoy: viernes), .estaSemana)
        XCTAssertEqual(CotizacionesRules.seccionDe(lunesDia, hoy: viernes), .estaSemana)
        XCTAssertEqual(CotizacionesRules.seccionDe(domingo, hoy: viernes), .antes)
    }

    func testUnInstanteSeLeeEnLaHoraDeMexicoNoEnUTC() throws {
        // 05:59 UTC del lunes 30 todavía es el domingo 29 a las 23:59 en México.
        let domingoNoche = try cotizacion(#"{"id": 1, "estado": "ENVIADA", "sentAt": "2026-11-30T05:59:59.000Z"}"#)
        // 06:00 UTC ya es el lunes 30 a las 00:00.
        let lunesMadrugada = try cotizacion(#"{"id": 2, "estado": "ENVIADA", "sentAt": "2026-11-30T06:00:00.000Z"}"#)
        XCTAssertEqual(CotizacionesRules.seccionDe(domingoNoche, hoy: viernes), .antes)
        XCTAssertEqual(CotizacionesRules.seccionDe(lunesMadrugada, hoy: viernes), .estaSemana)
    }

    func testUnBorradorSeUbicaPorCuandoSeCreoYUnaEnviadaPorCuandoSalio() throws {
        let borrador = try cotizacion(
            #"{"id": 1, "estado": "BORRADOR", "createdAt": "2026-12-02T16:00:00.000Z", "sentAt": "2026-10-01"}"#
        )
        let enviada = try cotizacion(
            #"{"id": 2, "estado": "ENVIADA", "createdAt": "2026-12-02T16:00:00.000Z", "sentAt": "2026-10-01"}"#
        )
        let sinSalida = try cotizacion(#"{"id": 3, "estado": "ENVIADA", "createdAt": "2026-12-02T16:00:00.000Z"}"#)
        let sinFecha = try cotizacion(#"{"id": 4, "estado": "ENVIADA"}"#)
        XCTAssertEqual(CotizacionesRules.seccionDe(borrador, hoy: viernes), .estaSemana)
        XCTAssertEqual(CotizacionesRules.seccionDe(enviada, hoy: viernes), .antes)
        // Sin fecha de salida cae a la de creación; sin ninguna, «Antes».
        XCTAssertEqual(CotizacionesRules.seccionDe(sinSalida, hoy: viernes), .estaSemana)
        XCTAssertEqual(CotizacionesRules.seccionDe(sinFecha, hoy: viernes), .antes)
    }

    func testLosPeriodosVanEnOrdenSinLosVaciosYRespetandoElOrdenRecibido() throws {
        let filas = [
            try cotizacion(#"{"id": 1, "estado": "BORRADOR", "createdAt": "2026-12-03"}"#),
            try cotizacion(#"{"id": 2, "estado": "ENVIADA", "sentAt": "2026-11-20"}"#),
            try cotizacion(#"{"id": 3, "estado": "BORRADOR", "createdAt": "2026-12-04"}"#),
        ]
        let grupos = CotizacionesRules.porSemana(filas, hoy: viernes)
        XCTAssertEqual(grupos.map { $0.seccion }, [.estaSemana, .antes])
        XCTAssertEqual(grupos[0].filas.map { $0.id }, [1, 3])
        XCTAssertEqual(grupos[1].filas.map { $0.id }, [2])

        let soloEstaSemana = CotizacionesRules.porSemana([filas[0]], hoy: viernes)
        XCTAssertEqual(soloEstaSemana.map { $0.seccion }, [.estaSemana])
        XCTAssertTrue(CotizacionesRules.porSemana([], hoy: viernes).isEmpty)
    }

    func testLosEncabezadosFijosSeLlamanComoEnAndroid() {
        XCTAssertEqual(CotizacionesRules.Seccion.allCases.map { $0.titulo }, ["Esta semana", "Antes"])
    }

    // MARK: Dinero

    func testElMontoDeLaFilaNoLlevaMXNPeroOtraMonedaSi() throws {
        let pesos = try cotizacion(#"{"id": 1, "total": 51063.2, "currency": "MXN"}"#)
        let sinMoneda = try cotizacion(#"{"id": 2, "total": "25868"}"#)
        let dolares = try cotizacion(#"{"id": 3, "total": "1200", "currency": "usd"}"#)
        let sinCifra = try cotizacion(#"{"id": 4, "currency": "MXN"}"#)
        XCTAssertEqual(CotizacionesRules.montoDeFila(pesos), "$51,063.20")
        XCTAssertEqual(CotizacionesRules.montoDeFila(sinMoneda), "$25,868.00")
        XCTAssertEqual(CotizacionesRules.montoDeFila(dolares), "$1,200.00 USD")
        XCTAssertEqual(CotizacionesRules.montoDeFila(sinCifra), "—")
    }

    func testMXNSeDiceUnaVezSoloSiTodasEstanEnPesos() throws {
        let mxn = try cotizacion(#"{"id": 1, "total": 10, "currency": "MXN"}"#)
        let sin = try cotizacion(#"{"id": 2, "total": 10}"#)
        let usd = try cotizacion(#"{"id": 3, "total": 10, "currency": "USD"}"#)
        XCTAssertTrue(CotizacionesRules.todasEnPesos([mxn, sin]))
        XCTAssertFalse(CotizacionesRules.todasEnPesos([mxn, usd]))
        XCTAssertTrue(CotizacionesRules.todasEnPesos([]))
    }

    func testLasCifrasDeLaTiraPartenElImporteEnEnteroYCentavos() {
        let a = CotizacionesRules.partesDeImporte(29_713_400)
        XCTAssertEqual(a.entero, "$297,134")
        XCTAssertEqual(a.decimales, ".00")
        let b = CotizacionesRules.partesDeImporte(15_459_320)
        XCTAssertEqual(b.entero, "$154,593")
        XCTAssertEqual(b.decimales, ".20")
        let c = CotizacionesRules.partesDeImporte(5)
        XCTAssertEqual(c.entero, "$0")
        XCTAssertEqual(c.decimales, ".05")
        XCTAssertEqual(CotizacionesRules.partesDeImporte(0).entero, "$0")
    }

    // MARK: Deslizar y VoiceOver

    func testSoloUnBorradorSePuedeMarcarComoEnviadaDesdeLaFila() throws {
        for estado in ["ENVIADA", "APROBADA", "RECHAZADA", "VENCIDA", ""] {
            let fila = try cotizacion("{\"id\": 1, \"estado\": \"\(estado)\"}")
            XCTAssertFalse(CotizacionesRules.puedeMarcarEnviada(fila), "«\(estado)» no se marca como enviada")
        }
        XCTAssertTrue(CotizacionesRules.puedeMarcarEnviada(try cotizacion(#"{"id": 2, "estado": "BORRADOR"}"#)))
        XCTAssertTrue(CotizacionesRules.puedeMarcarEnviada(try cotizacion(#"{"id": 3, "estado": "DRAFT"}"#)))
    }

    func testLaFilaEnteraSeLeeEnUnaSolaFraseConLaVigenciaSiUrge() throws {
        let urgente = try cotizacion(
            #"{"id": 1, "estado": "ENVIADA", "clienteEmpresa": "Hotel Casa Azul", "projectName": "Videovigilancia IP","#
                + #""segmentoEtiqueta": "Servicio", "total": 142540.8, "currency": "MXN","#
                + #""validUntil": "2026-12-06T12:00:00.000Z"}"#
        )
        XCTAssertEqual(CotizacionesRules.vigenciaTexto(urgente, hoy: viernes), "Vence en 2 días")
        XCTAssertFalse(CotizacionesRules.vigenciaVencida(urgente, hoy: viernes))
        XCTAssertEqual(
            CotizacionesRules.etiquetaAccesible(urgente, hoy: viernes),
            "Hotel Casa Azul, Videovigilancia IP · Servicio, $142,540.80 MXN, Enviada, Vence en 2 días"
        )

        // Un borrador con la misma vigencia no grita: la alarma es solo de las enviadas.
        let borrador = try cotizacion(
            #"{"id": 2, "estado": "BORRADOR", "clienteNombre": "Dra. Elena Pacheco", "total": 51063.2,"#
                + #""validUntil": "2026-12-06T12:00:00.000Z"}"#
        )
        XCTAssertNil(CotizacionesRules.vigenciaTexto(borrador, hoy: viernes))
        XCTAssertEqual(
            CotizacionesRules.etiquetaAccesible(borrador, hoy: viernes),
            "Dra. Elena Pacheco, $51,063.20 MXN, Borrador"
        )
    }

    // MARK: Glosario único (SISTEMA-APPS, ronda 5): los nombres de la web

    private func detalle(_ json: String) throws -> CotizacionDetalle {
        try JSONDecoder().decode(CotizacionDetalle.self, from: Data(json.utf8))
    }

    func testLosEstadosSeLlamanComoEnLaWeb() throws {
        XCTAssertEqual(CotizacionesRules.Estado.borrador.etiqueta, "Borrador")
        XCTAssertEqual(CotizacionesRules.Estado.enviada.etiqueta, "Enviada")
        XCTAssertEqual(CotizacionesRules.Estado.aprobada.etiqueta, "Ganada")
        XCTAssertEqual(CotizacionesRules.Estado.rechazada.etiqueta, "Perdida")
        XCTAssertEqual(CotizacionesRules.Estado.vencida.etiqueta, "Vencida")
        // Aunque un servidor viejo diga «Aprobada», la app dice «Ganada»: un término por concepto.
        let ganada = try cotizacion(#"{"id": 1, "estado": "APROBADA", "estadoEtiqueta": "Aprobada"}"#)
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(ganada), "Ganada")
        let enEnum = try cotizacion(#"{"id": 2, "estado": "APPROVED"}"#)
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(enEnum), "Ganada")
    }

    func testUnaRechazadaEsPerdidaSiSalioYDescartadaSiNuncaSalio() throws {
        let salio = try cotizacion(#"{"id": 1, "estado": "RECHAZADA", "sentAt": "2026-11-20T16:00:00.000Z"}"#)
        let nuncaSalio = try cotizacion(#"{"id": 2, "estado": "RECHAZADA"}"#)
        let sinFecha = try cotizacion(#"{"id": 3, "estado": "RECHAZADA", "sentAt": null}"#)
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(salio), "Perdida")
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(nuncaSalio), "Descartada")
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(sinFecha), "Descartada")
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(try detalle(#"{"estado":"RECHAZADA","sentAt":"2026-12-01"}"#)), "Perdida")
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(try detalle(#"{"estado":"RECHAZADA"}"#)), "Descartada")
        // Un estado que la app no conoce usa la etiqueta del servidor; sin ella, «Sin estado».
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(try cotizacion(#"{"id": 4, "estado": "OTRO", "estadoEtiqueta": "En revisión"}"#)), "En revisión")
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(try cotizacion(#"{"id": 5, "estado": "OTRO"}"#)), "Sin estado")
    }

    func testLosFiltrosSonPorCerrarBorradoresGanadasYPerdidas() throws {
        XCTAssertEqual(
            CotizacionesRules.Filtro.allCases.map { $0.etiqueta },
            ["Todas", "Por cerrar", "Borradores", "Ganadas", "Perdidas"]
        )
        let filas = [
            try cotizacion(#"{"id": 1, "estado": "BORRADOR"}"#),
            try cotizacion(#"{"id": 2, "estado": "ENVIADA"}"#),
            try cotizacion(#"{"id": 3, "estado": "APROBADA"}"#),
            try cotizacion(#"{"id": 4, "estado": "RECHAZADA", "sentAt": "2026-11-20"}"#),
            try cotizacion(#"{"id": 5, "estado": "RECHAZADA"}"#),
            try cotizacion(#"{"id": 6, "estado": "VENCIDA"}"#),
        ]
        let conteos = CotizacionesRules.conteos(filas)
        XCTAssertEqual(conteos[.todas], 6)
        XCTAssertEqual(conteos[.porCerrar], 1)
        XCTAssertEqual(conteos[.borradores], 1)
        XCTAssertEqual(conteos[.ganadas], 1)
        // Perdidas = las dos rechazadas (una descartada) y la vencida.
        XCTAssertEqual(conteos[.perdidas], 3)
        XCTAssertEqual(CotizacionesRules.aplicar(filas, filtro: .ganadas, consulta: "").map { $0.id }, [3])
    }

    func testLasCifrasDeArribaDicenLoQueEstaPorCerrarYLoGanado() throws {
        let filas = [
            try cotizacion(#"{"id": 1, "estado": "ENVIADA", "total": 1000}"#),
            try cotizacion(#"{"id": 2, "estado": "APROBADA", "total": 2500.5}"#),
            try cotizacion(#"{"id": 3, "estado": "RECHAZADA", "total": 9999}"#),
        ]
        XCTAssertEqual(
            CotizacionesRules.cifras(filas),
            CotizacionesRules.Cifras(porCerrarCentavos: 100_000, porCerrar: 1, ganadoCentavos: 250_050, ganadas: 1)
        )
        let dolares = try cotizacion(#"{"id": 4, "estado": "ENVIADA", "total": 300, "currency": "USD"}"#)
        let mezcla = CotizacionesRules.cifras(filas + [dolares])
        XCTAssertEqual(mezcla.porCerrarCentavos, 100_000)
        XCTAssertEqual(mezcla.otras, [CotizacionesRules.OtraMoneda(moneda: "USD", porCerrarCentavos: 30_000, ganadoCentavos: 0)])
        // Dinero siempre con dos decimales, nunca «$297k».
        XCTAssertEqual(Dinero.pesos(250_050), "$2,500.50")
        XCTAssertEqual(CotizacionesRules.partesDeImporte(25_005_000).entero + CotizacionesRules.partesDeImporte(25_005_000).decimales, "$250,050.00")
    }

    func testLaFichaDiceElMontoConDosDecimalesYLaMonedaUnaVez() throws {
        let d = try detalle(#"{"estado":"ENVIADA","total":51063.2,"taxTotal":7042.2,"conIva":true,"currency":"MXN"}"#)
        let partes = CotizacionesRules.partesDeImporte(CotizacionEtapasRules.totalCentavos(d) ?? 0)
        XCTAssertEqual(partes.entero + partes.decimales, "$51,063.20")
        XCTAssertEqual(CotizacionEtapasRules.notaDelMonto(d), "MXN · IVA incluido ($7,042.20)")
    }

    // MARK: «La ganamos» y «La perdimos» (no «Aprobar»)

    func testLaGanamosSoloSeOfreceAUnaEnviada() throws {
        for estado in ["BORRADOR", "APROBADA", "RECHAZADA", "VENCIDA", "", "OTRO"] {
            let d = try detalle("{\"estado\":\"\(estado)\",\"sentAt\":\"2026-12-01\"}")
            XCTAssertFalse(CotizacionesRules.puedeGanar(d), "estado «\(estado)»")
            XCTAssertFalse(CotizacionesRules.puedePerder(d), "estado «\(estado)»")
        }
        let enviada = try detalle(#"{"estado":"ENVIADA","sentAt":"2026-12-01"}"#)
        XCTAssertTrue(CotizacionesRules.puedeGanar(enviada))
        XCTAssertTrue(CotizacionesRules.puedePerder(enviada))
        // En inglés de la base también es una enviada.
        XCTAssertTrue(CotizacionesRules.puedeGanar(try detalle(#"{"estado":"SENT"}"#)))
    }

    func testLosBotonesDelFlujoSonLaGanamosYLaPerdimos() throws {
        let enviada = try detalle(#"{"estado":"ENVIADA","sentAt":"2026-12-01"}"#)
        let botones = CotizacionEtapasRules.botones(enviada)
        XCTAssertEqual(botones.accion, .ganar)
        XCTAssertTrue(botones.puedePerder)
        // Un borrador listo o incompleto sigue siendo «marcar como enviada», sin «La perdimos».
        let borrador = CotizacionEtapasRules.botones(try detalle(#"{"estado":"BORRADOR"}"#))
        XCTAssertEqual(borrador.accion, .marcarEnviada)
        XCTAssertFalse(borrador.puedePerder)
    }

    func testLosMotivosDeUnToqueYElCuerpoDeLaPerdida() throws {
        XCTAssertEqual(
            CotizacionesRules.motivosDePerdida,
            ["Por precio", "Se fue con otro", "Por tiempo de entrega", "Ya no lo necesita", "Dejó de contestar"]
        )
        XCTAssertTrue(CotizacionesRules.motivosDePerdida.allSatisfy { CotizacionesRules.motivoDePerdidaValido($0) })
        XCTAssertTrue(CotizacionesRules.motivoDePerdidaValido("12345"))
        XCTAssertFalse(CotizacionesRules.motivoDePerdidaValido("1234"))
        XCTAssertFalse(CotizacionesRules.motivoDePerdidaValido("     "))

        let datos = try JSONEncoder().encode(CotizacionPerderCuerpo(motivo: "Por precio"))
        let objeto = try JSONSerialization.jsonObject(with: datos)
        XCTAssertEqual((objeto as? [String: Any])?["motivo"] as? String, "Por precio")
    }

    func testElCuerpoDeGanarLlevaComoAceptoElClienteSoloSiSeElige() throws {
        XCTAssertEqual(
            CotizacionesRules.MedioAceptacion.allCases.map { $0.rawValue },
            ["FIRMA", "WHATSAPP", "CORREO", "EN_PERSONA"]
        )
        XCTAssertEqual(
            CotizacionesRules.MedioAceptacion.allCases.map { $0.etiqueta },
            ["Firmó el enlace", "Por WhatsApp", "Por correo", "En persona"]
        )
        let conMedio = try JSONEncoder().encode(CotizacionGanarCuerpo(via: .whatsapp))
        let objeto = try JSONSerialization.jsonObject(with: conMedio)
        XCTAssertEqual((objeto as? [String: Any])?["via"] as? String, "WHATSAPP")
        let sinMedio = try JSONEncoder().encode(CotizacionGanarCuerpo(via: nil))
        XCTAssertEqual(String(data: sinMedio, encoding: .utf8), "{}")
    }

    func testLaRespuestaDeGanarDiceSiSeCreoElProyecto() {
        let creado = CotizacionGanadaResultado(
            datos: Data(#"{"cotizacionId":7,"proyecto":{"id":55,"title":"Torre A"},"errorProyecto":null}"#.utf8)
        )
        XCTAssertEqual(creado.proyectoId, 55)
        XCTAssertEqual(creado.proyectoTitulo, "Torre A")
        XCTAssertNil(creado.errorProyecto)
        XCTAssertEqual(CotizacionesRules.avisoDeGanada(errorProyecto: creado.errorProyecto), "Cotización ganada. Se creó su proyecto.")

        let sinProyecto = CotizacionGanadaResultado(
            datos: Data(#"{"cotizacionId":7,"proyecto":null,"errorProyecto":"La cotización no tiene un cliente del padrón"}"#.utf8)
        )
        XCTAssertNil(sinProyecto.proyectoId)
        XCTAssertEqual(sinProyecto.errorProyecto, "La cotización no tiene un cliente del padrón")
        XCTAssertEqual(
            CotizacionesRules.avisoDeGanada(errorProyecto: sinProyecto.errorProyecto),
            "Cotización ganada, pero el proyecto no se pudo crear: La cotización no tiene un cliente del padrón"
        )

        // Una respuesta ilegible no tumba nada: la cotización ya quedó ganada en el servidor.
        let rara = CotizacionGanadaResultado(datos: Data("[]".utf8))
        XCTAssertNil(rara.proyectoId)
        XCTAssertNil(rara.errorProyecto)
    }

    func testPerdidaYDescartadaDicenQuienYPorQue() throws {
        let perdida = try detalle(#"{"estado":"RECHAZADA","sentAt":"2026-12-01","rejectedReason":"Por precio","rejectedByName":"Valeria"}"#)
        XCTAssertEqual(CotizacionesRules.rechazoTexto(perdida), "Valeria la marcó como perdida: Por precio")
        let descartada = try detalle(#"{"estado":"RECHAZADA","rejectedReason":"Duplicada","rejectedByName":"Valeria"}"#)
        XCTAssertEqual(CotizacionesRules.rechazoTexto(descartada), "Valeria la marcó como descartada: Duplicada")
        XCTAssertEqual(CotizacionesRules.rechazoTexto(try detalle(#"{"estado":"RECHAZADA","sentAt":"2026-12-01","rejectedReason":"Por precio"}"#)), "Motivo: Por precio")
        XCTAssertEqual(CotizacionesRules.rechazoTexto(try detalle(#"{"estado":"RECHAZADA","sentAt":"2026-12-01"}"#)), "Perdida sin motivo registrado.")
        XCTAssertEqual(CotizacionesRules.rechazoTexto(try detalle(#"{"estado":"RECHAZADA"}"#)), "Descartada sin motivo registrado.")
        XCTAssertNil(CotizacionesRules.rechazoTexto(try detalle(#"{"estado":"ENVIADA"}"#)))
    }

    func testLaPantallaNoLlamaAprobarALoQueEsGanar() {
        XCTAssertFalse(CotizacionesRules.limite.localizedCaseInsensitiveContains("apru"))
        XCTAssertTrue(CotizacionesRules.limite.contains("ganamos"))
        XCTAssertFalse(CotizacionesRules.vacioSinRegistros(esDireccion: true).localizedCaseInsensitiveContains("apru"))
    }

    // MARK: Secciones (Adam, 30-12-2026: el módulo con todas divididas; cada sala, solo las suyas)

    private func filasPorSeccion() throws -> [CotizacionResumen] {
        let json = #"[{"id":1,"seccion":"OPERATIVO"},{"id":2,"seccion":"PROYECTO"},{"id":3},{"id":4,"seccion":"PROYECTO"},{"id":5,"seccion":"ALGO_NUEVO"}]"#
        return try JSONDecoder().decode([CotizacionResumen].self, from: Data(json.utf8))
    }

    func testSinElegirSalenTodasDivididasYSinLasVacias() throws {
        let filas = try filasPorSeccion()
        XCTAssertEqual(CotizacionesRules.deArea(filas, nil).count, 5)
        let grupos = CotizacionesRules.grupos(filas, area: nil)
        XCTAssertEqual(grupos.map(\.titulo), ["Sin destino · 2", "Proyectos · 2", "Comercial · 1"])
        XCTAssertEqual(grupos[0].filas.map(\.id), [3, 5], "una sección que la app no conoce no se pierde")
    }

    func testCadaSalaSoloTraeLasSuyas() throws {
        let filas = try filasPorSeccion()
        XCTAssertEqual(CotizacionesRules.deArea(filas, .proyecto).map(\.id), [2, 4])
        XCTAssertTrue(CotizacionesRules.deArea(filas, .servicio).isEmpty)
        XCTAssertEqual(CotizacionesRules.conteosPorArea(filas), [.operativo: 1, .proyecto: 2, .sinDestino: 2])
        XCTAssertEqual(CotizacionesRules.Area.elegibles.map(\.etiqueta), ["Proyectos", "Servicios", "Comercial"])
    }

    func testDentroDeUnaSeccionSeVuelveALosPeriodos() throws {
        let grupos = CotizacionesRules.grupos(CotizacionesRules.deArea(try filasPorSeccion(), .proyecto), area: .proyecto)
        XCTAssertEqual(grupos.map(\.titulo), ["Antes"])
    }

    // MARK: El demo

    func testElDemoTraeUnaEnviadaQueVenceEnDosDiasYElPeriodoAntes() throws {
        let respuesta = DemoStore.shared.route(method: "GET", path: "cotizaciones/todas", query: [:], body: nil)
        XCTAssertEqual(respuesta.status, 200)
        let filas = try JSONDecoder().decode([CotizacionResumen].self, from: respuesta.data)
        XCTAssertFalse(filas.isEmpty)

        // El «hoy» del demo es el de su propio reloj (no el real, que podría haber cruzado la medianoche).
        let hoy = CotizacionesRules.hoyEnMexico(DemoStore.shared.epoch)
        let urgentes = filas.filter { CotizacionesRules.vigenciaTexto($0, hoy: hoy) == "Vence en 2 días" }
        XCTAssertEqual(urgentes.count, 1, "el demo debe enseñar «Vence en 2 días» una vez")
        XCTAssertEqual(CotizacionesRules.estadoDe(urgentes[0]), .enviada)
        XCTAssertEqual(CotizacionesRules.seccionDe(urgentes[0], hoy: hoy), .antes)

        let grupos = CotizacionesRules.porSemana(filas, hoy: hoy)
        XCTAssertTrue(grupos.contains { $0.seccion == .antes })
        XCTAssertTrue(CotizacionesRules.todasEnPesos(filas))
    }

    func testElDemoHablaConLosNombresDeLaWeb() throws {
        let respuesta = DemoStore.shared.route(method: "GET", path: "cotizaciones/todas", query: [:], body: nil)
        let filas = try JSONDecoder().decode([CotizacionResumen].self, from: respuesta.data)
        let ganada = try XCTUnwrap(filas.first { $0.id == 7307 })
        let perdida = try XCTUnwrap(filas.first { $0.id == 7304 })
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(ganada), "Ganada")
        XCTAssertEqual(CotizacionesRules.etiquetaEstado(perdida), "Perdida")
        XCTAssertEqual(ganada.estadoEtiqueta, "Ganada")
        XCTAssertEqual(perdida.estadoEtiqueta, "Perdida")
    }

    /// Solo los caminos que no cambian el estado del demo (las otras pruebas cuentan con la enviada de siempre).
    func testElDemoRechazaGanarOPerderLoQueNoSePuede() throws {
        let store = DemoStore.shared
        let ganarBorrador = store.route(method: "POST", path: "cotizaciones/7310/ganar", query: [:], body: Data("{}".utf8))
        XCTAssertEqual(ganarBorrador.status, 400)
        XCTAssertTrue(String(decoding: ganarBorrador.data, as: UTF8.self).contains("No se puede pasar de Borrador a Ganada."))

        let ganarVencida = store.route(method: "POST", path: "cotizaciones/7302/ganar", query: [:], body: Data("{}".utf8))
        XCTAssertEqual(ganarVencida.status, 400)

        let motivoCorto = store.route(
            method: "POST", path: "cotizaciones/7310/rechazar", query: [:], body: Data(#"{"motivo":"no"}"#.utf8)
        )
        XCTAssertEqual(motivoCorto.status, 400)
        XCTAssertTrue(String(decoding: motivoCorto.data, as: UTF8.self).contains("al menos 5 caracteres"))
    }
}
