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

    // MARK: El demo

    func testElDemoTraeUnaEnviadaQueVenceEnDosDiasYElPeriodoAntes() throws {
        let respuesta = DemoStore.shared.route(method: "GET", path: "cotizaciones/core", query: [:], body: nil)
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
}
