import XCTest
@testable import NexaraApp

// MARK: - Pruebas de «Tus aprobaciones» (dirección v2, punto 6)
//
// El JSON del contrato (`direccion-v2/API-v2.md` §2, `GET workflow/mi-firma`) se lee con el mismo DTO de la app; la
// frase de esta semana, el tiempo de respuesta, las barras por semana, el resumen de las últimas dos semanas
// («24 aprobaciones · $184,500.50»), el pie obligatorio, el glosario (aprobación, nunca firma; dinero con dos
// decimales) y cuándo el bloque no se pinta (todo en ceros, 403, 404). Reglas puras: no dependen de la pantalla ni
// de la hora. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias».

final class TuFirmaTests: XCTestCase {

    // MARK: Datos

    private let jsonDelContrato = """
    {
      "desde": "2026-10-12",
      "hasta": "2026-12-06",
      "fuentes": ["workflow"],
      "truncado": false,
      "semanas": [
        {
          "semana": "2026-11-30",
          "hasta": "2026-12-06",
          "aprobadas": 12,
          "rechazadas": 2,
          "montoAprobado": 184500.50,
          "montoRechazado": 9300.00,
          "sinMonto": 3,
          "otraMoneda": 0,
          "enNombreDe": 4,
          "personasDestrabadas": 7,
          "esperaPromedioHoras": 5.2
        }
      ],
      "totales": {
        "semana": "2026-10-12",
        "hasta": "2026-12-06",
        "aprobadas": 12,
        "rechazadas": 2,
        "montoAprobado": 184500.50,
        "montoRechazado": 9300.00,
        "sinMonto": 3,
        "otraMoneda": 0,
        "enNombreDe": 4,
        "personasDestrabadas": 7,
        "esperaPromedioHoras": 5.2
      }
    }
    """

    private func semana(
        _ lunes: String,
        _ domingo: String,
        aprobadas: Int = 0,
        rechazadas: Int = 0,
        monto: Double = 0,
        sinMonto: Int = 0,
        otraMoneda: Int = 0,
        enNombreDe: Int = 0,
        personas: Int = 0,
        horas: Double? = nil
    ) -> MiFirmaSemana {
        MiFirmaSemana(
            semana: lunes,
            hasta: domingo,
            aprobadas: aprobadas,
            rechazadas: rechazadas,
            montoAprobado: monto,
            sinMonto: sinMonto,
            otraMoneda: otraMoneda,
            enNombreDe: enNombreDe,
            personasDestrabadas: personas,
            esperaPromedioHoras: horas
        )
    }

    private let lunes = ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]
    private let domingos = ["2026-10-18", "2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06"]

    /// Las 8 semanas de la maqueta: esta semana 12 y 2 (7 personas, 5.2 h) y la anterior 12 y 1; entre las dos,
    /// 24 aprobaciones y $184,500.50.
    private var firmaDeLaMaqueta: MiFirma {
        let aprobadas = [7, 9, 6, 11, 8, 10, 12, 12]
        let rechazadas = [1, 0, 2, 1, 0, 2, 1, 2]
        let montos: [Double] = [41_200, 63_850.75, 28_400, 97_210.4, 52_300, 71_680.25, 88_200.25, 96_300.25]
        let sinMonto = [1, 2, 0, 3, 1, 2, 1, 2]
        let otraMoneda = [0, 0, 1, 0, 0, 0, 0, 1]
        let enNombreDe = [0, 0, 0, 2, 0, 0, 2, 2]
        let personas = [5, 6, 4, 8, 6, 7, 6, 7]
        let horas: [Double] = [6.5, 4, 7.2, 3.5, 5, 4.5, 4.8, 5.2]
        var semanas: [MiFirmaSemana] = []
        for indice in 0..<8 {
            semanas.append(
                semana(
                    lunes[indice], domingos[indice],
                    aprobadas: aprobadas[indice], rechazadas: rechazadas[indice], monto: montos[indice],
                    sinMonto: sinMonto[indice], otraMoneda: otraMoneda[indice], enNombreDe: enNombreDe[indice],
                    personas: personas[indice], horas: horas[indice]
                )
            )
        }
        return MiFirma(desde: "2026-10-12", hasta: "2026-12-06", semanas: semanas)
    }

    /// Ocho semanas sin una sola decisión: lo que contesta la API a quien no aprueba.
    private var firmaEnCeros: MiFirma {
        var semanas: [MiFirmaSemana] = []
        for indice in 0..<8 { semanas.append(semana(lunes[indice], domingos[indice])) }
        return MiFirma(desde: "2026-10-12", hasta: "2026-12-06", semanas: semanas, totales: semana("2026-10-12", "2026-12-06"))
    }

    // MARK: El JSON del contrato

    func testLeeElEjemploDelContratoConTodosSusCampos() throws {
        let firma = try PerfilV2Repository.leerMiFirma(Data(jsonDelContrato.utf8))
        XCTAssertEqual(firma.desde, "2026-10-12")
        XCTAssertEqual(firma.hasta, "2026-12-06")
        XCTAssertEqual(firma.fuentes, ["workflow"])
        XCTAssertFalse(firma.truncado)
        XCTAssertEqual(firma.semanas.count, 1)
        let leida = try XCTUnwrap(firma.semanas.first)
        XCTAssertEqual(leida.semana, "2026-11-30")
        XCTAssertEqual(leida.hasta, "2026-12-06")
        XCTAssertEqual(leida.aprobadas, 12)
        XCTAssertEqual(leida.rechazadas, 2)
        XCTAssertEqual(leida.montoAprobado, 184_500.50, accuracy: 0.001)
        XCTAssertEqual(leida.montoRechazado, 9_300.00, accuracy: 0.001)
        XCTAssertEqual(leida.sinMonto, 3)
        XCTAssertEqual(leida.otraMoneda, 0)
        XCTAssertEqual(leida.enNombreDe, 4)
        XCTAssertEqual(leida.personasDestrabadas, 7)
        XCTAssertEqual(try XCTUnwrap(leida.esperaPromedioHoras), 5.2, accuracy: 0.001)
        XCTAssertEqual(firma.totales?.aprobadas, 12)
    }

    func testToleraNumerosComoTextoCamposQueFaltanYSemanasMalas() throws {
        let json = """
        {"semanas": [
          {"semana": "2026-11-30", "hasta": "2026-12-06", "aprobadas": "12", "rechazadas": 2.0,
           "montoAprobado": "184500.50", "esperaPromedioHoras": null},
          5,
          {"semana": "2026-11-23", "hasta": "2026-11-29"}
        ]}
        """
        let firma = try PerfilV2Repository.leerMiFirma(Data(json.utf8))
        // La que no es un objeto se descarta; la que trae pocos campos se lee con ceros.
        XCTAssertEqual(firma.semanas.count, 2)
        XCTAssertEqual(firma.semanas[0].aprobadas, 12)
        XCTAssertEqual(firma.semanas[0].rechazadas, 2)
        XCTAssertEqual(firma.semanas[0].montoAprobado, 184_500.5, accuracy: 0.001)
        XCTAssertNil(firma.semanas[0].esperaPromedioHoras)
        XCTAssertEqual(firma.semanas[1].aprobadas, 0)
        XCTAssertEqual(firma.semanas[1].personasDestrabadas, 0)
        XCTAssertNil(firma.totales)
        XCTAssertFalse(firma.truncado)
    }

    func testUnaRespuestaVaciaSeLeeSinNada() throws {
        let firma = try PerfilV2Repository.leerMiFirma(Data("{}".utf8))
        XCTAssertTrue(firma.semanas.isEmpty)
        XCTAssertFalse(TuFirmaRules.hayActividad(firma))
    }

    // MARK: La frase de esta semana

    func testLaFraseDiceLoAprobadoLoRechazadoYAQuienesSeDestrabo() {
        let actual = semana("2026-11-30", "2026-12-06", aprobadas: 12, rechazadas: 2, personas: 7)
        XCTAssertEqual(TuFirmaRules.fraseSemana(actual), "Esta semana aprobaste 12 y rechazaste 2. Destrabaste a 7 personas.")
        // Una sola persona: singular.
        let una = semana("2026-11-30", "2026-12-06", aprobadas: 1, personas: 1)
        XCTAssertEqual(TuFirmaRules.fraseSemana(una), "Esta semana aprobaste 1. Destrabaste a 1 persona.")
        // Sin personas destrabadas no se inventa la segunda frase.
        let sinPersonas = semana("2026-11-30", "2026-12-06", aprobadas: 3, rechazadas: 1)
        XCTAssertEqual(TuFirmaRules.fraseSemana(sinPersonas), "Esta semana aprobaste 3 y rechazaste 1.")
        // Solo rechazó.
        let rechazo = semana("2026-11-30", "2026-12-06", rechazadas: 2)
        XCTAssertEqual(TuFirmaRules.fraseSemana(rechazo), "Esta semana rechazaste 2.")
        // Miles con coma.
        let muchas = semana("2026-11-30", "2026-12-06", aprobadas: 1_200)
        XCTAssertEqual(TuFirmaRules.fraseSemana(muchas), "Esta semana aprobaste 1,200.")
    }

    func testSinDecisionesEstaSemanaLaFraseNoInventaNada() {
        let cero = semana("2026-11-30", "2026-12-06", personas: 4)
        XCTAssertEqual(TuFirmaRules.fraseSemana(cero), "Esta semana aún no has decidido ninguna aprobación.")
        XCTAssertEqual(TuFirmaRules.fraseSemana(nil), "Esta semana aún no has decidido ninguna aprobación.")
    }

    func testEstaSemanaEsLaUltimaYLaAnteriorLaPenultima() {
        let firma = firmaDeLaMaqueta
        XCTAssertEqual(TuFirmaRules.estaSemana(firma)?.semana, "2026-11-30")
        XCTAssertEqual(TuFirmaRules.semanaAnterior(firma)?.semana, "2026-11-23")
        XCTAssertNil(TuFirmaRules.estaSemana(MiFirma()))
        XCTAssertNil(TuFirmaRules.semanaAnterior(MiFirma(semanas: [semana("2026-11-30", "2026-12-06")])))
    }

    // MARK: Tiempo de respuesta

    func testLaRespuestaSeDiceConHorasYMinutos() {
        XCTAssertEqual(TuFirmaRules.lineaRespuesta(horas: 5.0), "Tu respuesta tarda 5 h en promedio")
        XCTAssertEqual(TuFirmaRules.lineaRespuesta(horas: 5.2), "Tu respuesta tarda 5 h 12 min en promedio")
        XCTAssertEqual(TuFirmaRules.lineaRespuesta(horas: 0.5), "Tu respuesta tarda 30 min en promedio")
        XCTAssertEqual(TuFirmaRules.lineaRespuesta(horas: 26), "Tu respuesta tarda 26 h en promedio")
        XCTAssertEqual(TuFirmaRules.lineaRespuesta(horas: 0.001), "Tu respuesta tarda menos de 1 min en promedio")
    }

    func testSinTiempoValidoNoHayLineaDeRespuesta() {
        XCTAssertNil(TuFirmaRules.lineaRespuesta(horas: nil))
        XCTAssertNil(TuFirmaRules.lineaRespuesta(horas: -1))
        XCTAssertNil(TuFirmaRules.lineaRespuesta(horas: Double.nan))
    }

    // MARK: Resumen de esta semana y la anterior

    func testElResumenSumaLasDosUltimasSemanasYDiceLaMonedaUnaVez() {
        let resumen = TuFirmaRules.resumenDeDosSemanas(firmaDeLaMaqueta)
        XCTAssertEqual(resumen.semanasContadas, 2)
        XCTAssertEqual(resumen.aprobadas, 24)
        XCTAssertEqual(resumen.montoAprobado, 184_500.5, accuracy: 0.001)
        XCTAssertEqual(resumen.sinMonto, 3)
        XCTAssertEqual(resumen.otraMoneda, 1)
        XCTAssertEqual(resumen.enNombreDe, 4)

        XCTAssertEqual(TuFirmaRules.lineaAprobaciones(resumen), "24 aprobaciones · $184,500.50")
        XCTAssertEqual(TuFirmaRules.leyendaDeResumen(resumen), "Esta semana y la anterior · montos en MXN")
        XCTAssertEqual(TuFirmaRules.lineaDeSinImporte(resumen), "3 sin importe · 1 en otra moneda")
        XCTAssertEqual(TuFirmaRules.lineaEnNombreDe(resumen), "4 en nombre de otra persona")
    }

    func testSinImporteSoloSeDiceLaCuentaYSinMonedaEnLaLeyenda() {
        let firma = MiFirma(semanas: [
            semana("2026-11-23", "2026-11-29", aprobadas: 1),
            semana("2026-11-30", "2026-12-06", aprobadas: 6),
        ])
        let resumen = TuFirmaRules.resumenDeDosSemanas(firma)
        XCTAssertEqual(TuFirmaRules.lineaAprobaciones(resumen), "7 aprobaciones")
        XCTAssertEqual(TuFirmaRules.leyendaDeResumen(resumen), "Esta semana y la anterior")
        XCTAssertNil(TuFirmaRules.lineaDeSinImporte(resumen))
        XCTAssertNil(TuFirmaRules.lineaEnNombreDe(resumen))
    }

    func testUnaAprobacionYUnaSolaSemanaDelRango() {
        let firma = MiFirma(semanas: [semana("2026-11-30", "2026-12-06", aprobadas: 1, monto: 1_234.5)])
        let resumen = TuFirmaRules.resumenDeDosSemanas(firma)
        XCTAssertEqual(resumen.semanasContadas, 1)
        XCTAssertEqual(TuFirmaRules.lineaAprobaciones(resumen), "1 aprobación · $1,234.50")
        XCTAssertEqual(TuFirmaRules.leyendaDeResumen(resumen), "Esta semana · montos en MXN")
    }

    func testSoloLoQueNoEntraEnElDineroSeDiceAparte() {
        let solo = TuFirmaRules.Resumen(semanasContadas: 2, aprobadas: 1, montoAprobado: 0, sinMonto: 1, otraMoneda: 0, enNombreDe: 0)
        XCTAssertEqual(TuFirmaRules.lineaDeSinImporte(solo), "1 sin importe")
        let moneda = TuFirmaRules.Resumen(semanasContadas: 2, aprobadas: 1, montoAprobado: 0, sinMonto: 0, otraMoneda: 2, enNombreDe: 1)
        XCTAssertEqual(TuFirmaRules.lineaDeSinImporte(moneda), "2 en otra moneda")
        XCTAssertEqual(TuFirmaRules.lineaEnNombreDe(moneda), "1 en nombre de otra persona")
        let nada = TuFirmaRules.Resumen(semanasContadas: 2, aprobadas: 0, montoAprobado: 0, sinMonto: 0, otraMoneda: 0, enNombreDe: 0)
        XCTAssertNil(TuFirmaRules.lineaAprobaciones(nada))
    }

    // MARK: Barras por semana

    func testLasBarrasSonLasAprobadasDeCadaSemanaYLaDeEstaSemanaVaMarcada() {
        let barras = TuFirmaRules.barras(firmaDeLaMaqueta.semanas)
        XCTAssertEqual(barras.count, 8)
        XCTAssertEqual(barras.map { $0.valor }, [7, 9, 6, 11, 8, 10, 12, 12])
        XCTAssertEqual(barras.map { $0.esActual }, [false, false, false, false, false, false, false, true])
        // La más alta (12) llena la barra; 6 es la mitad; ninguna con aprobaciones queda invisible.
        XCTAssertEqual(barras[7].altura, 1, accuracy: 0.0001)
        XCTAssertEqual(barras[2].altura, 0.5, accuracy: 0.0001)
        XCTAssertEqual(barras[0].altura, 7.0 / 12.0, accuracy: 0.0001)
        // Lo de abajo de cada barra es el lunes de la semana.
        XCTAssertEqual(barras[0].etiqueta, "12")
        XCTAssertEqual(barras[7].etiqueta, "30")
        XCTAssertEqual(barras[7].semana, "2026-11-30")
    }

    func testCadaSemanaTieneSuRotuloYSuDescripcionParaVoiceOver() {
        let barras = TuFirmaRules.barras(firmaDeLaMaqueta.semanas)
        XCTAssertEqual(barras[7].rotulo, "Semana del 30 nov al 6 dic")
        XCTAssertEqual(barras[7].descripcion, "Semana del 30 nov al 6 dic: 12 aprobadas y 2 rechazadas")
        XCTAssertEqual(barras[0].rotulo, "Semana del 12 al 18 oct")
        XCTAssertEqual(barras[1].descripcion, "Semana del 19 al 25 oct: 9 aprobadas")
        XCTAssertEqual(barras[2].rotulo, "Semana del 26 oct al 1 nov")
        XCTAssertEqual(
            TuFirmaRules.descripcionDeSemana(semana("2026-11-23", "2026-11-29", aprobadas: 1)),
            "Semana del 23 al 29 nov: 1 aprobada"
        )
        XCTAssertEqual(
            TuFirmaRules.descripcionDeSemana(semana("2026-11-23", "2026-11-29", aprobadas: 1, rechazadas: 1)),
            "Semana del 23 al 29 nov: 1 aprobada y 1 rechazada"
        )
        XCTAssertEqual(
            TuFirmaRules.descripcionDeSemana(semana("2026-11-23", "2026-11-29")),
            "Semana del 23 al 29 nov: sin decisiones"
        )
    }

    func testUnaSemanaSinAprobacionesNoTieneBarraPeroSiLugar() {
        let barras = TuFirmaRules.barras([
            semana("2026-11-23", "2026-11-29"),
            semana("2026-11-30", "2026-12-06", aprobadas: 4),
        ])
        XCTAssertEqual(barras.count, 2)
        XCTAssertEqual(barras[0].altura, 0)
        XCTAssertEqual(barras[0].valor, 0)
        XCTAssertEqual(barras[1].altura, 1, accuracy: 0.0001)
        XCTAssertTrue(TuFirmaRules.barras([]).isEmpty)
    }

    func testSoloSeDibujanLasUltimasOchoSemanas() {
        var semanas = firmaDeLaMaqueta.semanas
        semanas.insert(semana("2026-10-05", "2026-10-11", aprobadas: 3), at: 0)
        semanas.insert(semana("2026-09-28", "2026-10-04", aprobadas: 2), at: 0)
        let barras = TuFirmaRules.barras(semanas)
        XCTAssertEqual(barras.count, TuFirmaRules.semanasEnGrafica)
        XCTAssertEqual(barras.first?.semana, "2026-10-12")
        XCTAssertEqual(barras.last?.semana, "2026-11-30")
    }

    func testLaLeyendaDeLaGraficaDiceElPeriodo() {
        let firma = firmaDeLaMaqueta
        let barras = TuFirmaRules.barras(firma.semanas)
        XCTAssertEqual(TuFirmaRules.leyendaDeGrafica(barras, firma: firma), "Aprobaciones por semana · del 12 oct al 6 dic")
        XCTAssertNil(TuFirmaRules.leyendaDeGrafica([], firma: MiFirma()))
    }

    // MARK: El pie obligatorio

    func testElPieDiceDeDondeSalenLasCifras() {
        XCTAssertEqual(TuFirmaRules.pie(truncado: false), "Decisiones del flujo de aprobaciones")
        XCTAssertEqual(
            TuFirmaRules.pie(truncado: true),
            "Decisiones del flujo de aprobaciones. Hay más de 5,000; se cuentan las más recientes."
        )
        XCTAssertEqual(TuFirmaRules.titulo, "Tus aprobaciones")
    }

    // MARK: Cuándo no se pinta

    func testQuienNoApruebaTodoEnCerosNoVeElBloque() {
        XCTAssertFalse(TuFirmaRules.hayActividad(firmaEnCeros))
        XCTAssertFalse(TuFirmaRules.seDibuja(.listo(firmaEnCeros), esDireccion: true))
        XCTAssertFalse(TuFirmaRules.seDibuja(.listo(firmaEnCeros), esDireccion: false))
        XCTAssertFalse(TuFirmaRules.hayActividad(MiFirma()))
    }

    func testBastaUnaDecisionEnElRangoParaQueSePinte() {
        // Una semana vieja con una decisión.
        var vieja = firmaEnCeros
        vieja.semanas[0] = semana(lunes[0], domingos[0], aprobadas: 1)
        XCTAssertTrue(TuFirmaRules.hayActividad(vieja))
        XCTAssertTrue(TuFirmaRules.seDibuja(.listo(vieja), esDireccion: false))
        // O solo los totales.
        var soloTotales = firmaEnCeros
        soloTotales.totales = semana("2026-10-12", "2026-12-06", rechazadas: 1)
        XCTAssertTrue(TuFirmaRules.hayActividad(soloTotales))
        XCTAssertTrue(TuFirmaRules.seDibuja(.listo(firmaDeLaMaqueta), esDireccion: false))
    }

    func testMientrasCargaOFallaSoloDireccionVeAlgoYConUn403ONadie() {
        XCTAssertTrue(TuFirmaRules.seDibuja(.cargando, esDireccion: true))
        XCTAssertFalse(TuFirmaRules.seDibuja(.cargando, esDireccion: false))
        XCTAssertTrue(TuFirmaRules.seDibuja(.error("Sin conexión"), esDireccion: true))
        XCTAssertFalse(TuFirmaRules.seDibuja(.error("Sin conexión"), esDireccion: false))
        XCTAssertFalse(TuFirmaRules.seDibuja(.oculto, esDireccion: true))
        XCTAssertTrue(TuFirmaRules.muestraBloque(esCliente: false, esSucursal: false))
        XCTAssertFalse(TuFirmaRules.muestraBloque(esCliente: true, esSucursal: false))
        XCTAssertFalse(TuFirmaRules.muestraBloque(esCliente: false, esSucursal: true))
    }

    func testUn403OUn404NoSonUnErrorYLoDemasSi() {
        XCTAssertTrue(TuFirmaRules.esSinDato(ApiError.http(403, nil)))
        XCTAssertTrue(TuFirmaRules.esSinDato(ApiError.http(404, nil)))
        XCTAssertFalse(TuFirmaRules.esSinDato(ApiError.http(500, nil)))
        XCTAssertEqual(TuFirmaRules.estado(trasError: ApiError.http(403, nil)), .oculto)
        XCTAssertEqual(TuFirmaRules.estado(trasError: ApiError.http(500, nil)), .error("Error del servidor, intenta más tarde."))
        XCTAssertEqual(
            TuFirmaRules.estado(trasError: ApiError.transport(URLError(.notConnectedToInternet))),
            .error(ApiError.noConnectionMessage)
        )
    }

    // MARK: Glosario y formato

    func testNuncaDiceFirmaNiMilNiPesosRedondos() {
        let firma = firmaDeLaMaqueta
        let resumen = TuFirmaRules.resumenDeDosSemanas(firma)
        let partes: [String] = [
            TuFirmaRules.titulo,
            TuFirmaRules.fraseSemana(TuFirmaRules.estaSemana(firma)),
            TuFirmaRules.lineaRespuesta(horas: TuFirmaRules.estaSemana(firma)?.esperaPromedioHoras) ?? "",
            TuFirmaRules.lineaAprobaciones(resumen) ?? "",
            TuFirmaRules.leyendaDeResumen(resumen),
            TuFirmaRules.lineaDeSinImporte(resumen) ?? "",
            TuFirmaRules.lineaEnNombreDe(resumen) ?? "",
            TuFirmaRules.pie(truncado: false),
            TuFirmaRules.descripcion(firma),
        ]
        let textos = partes.joined(separator: " ").lowercased()
        XCTAssertFalse(textos.contains("firma"))
        XCTAssertFalse(textos.contains("autoriz"))
        XCTAssertFalse(textos.contains(" mil"))
        XCTAssertFalse(textos.contains("184,501"))
        XCTAssertTrue(textos.contains("$184,500.50"))
    }

    func testVoiceOverLeeTodoElBloqueEnUnSoloTexto() {
        let texto = TuFirmaRules.descripcion(firmaDeLaMaqueta)
        XCTAssertTrue(texto.hasPrefix("Tus aprobaciones. Esta semana aprobaste 12 y rechazaste 2. Destrabaste a 7 personas."))
        XCTAssertTrue(texto.contains("Tu respuesta tarda 5 h 12 min en promedio"))
        XCTAssertTrue(texto.contains("Aprobaciones por semana: Semana del 12 al 18 oct: 7 aprobadas y 1 rechazada, Semana del 19 al 25 oct: 9 aprobadas"))
        XCTAssertTrue(texto.contains("Semana del 30 nov al 6 dic: 12 aprobadas y 2 rechazadas"))
        XCTAssertTrue(texto.contains("24 aprobaciones · $184,500.50, Esta semana y la anterior · montos en MXN"))
        XCTAssertTrue(texto.contains("3 sin importe · 1 en otra moneda"))
        XCTAssertTrue(texto.contains("4 en nombre de otra persona"))
        XCTAssertTrue(texto.hasSuffix("Decisiones del flujo de aprobaciones"))
    }

    // MARK: El demo

    func testElDemoContestaLasOchoSemanasYLaFraseDeLaMaqueta() throws {
        let respuesta = DemoStore.shared.route(method: "GET", path: "workflow/mi-firma", query: [:], body: nil)
        XCTAssertEqual(respuesta.status, 200)
        let firma = try PerfilV2Repository.leerMiFirma(respuesta.data)
        XCTAssertEqual(firma.fuentes, ["workflow"])
        XCTAssertFalse(firma.truncado)
        XCTAssertEqual(firma.semanas.count, 8)

        // Termina en la semana de hoy (lunes a domingo) y cada semana empieza siete días después de la anterior.
        let lunesDeHoy = PerfilV2Rules.claveDeDia(PerfilV2Rules.lunesDe(DemoClock.now))
        let ultima = try XCTUnwrap(firma.semanas.last)
        XCTAssertEqual(ultima.semana, lunesDeHoy)
        XCTAssertEqual(ultima.hasta, DiaMx.sumar(lunesDeHoy, dias: 6))
        XCTAssertEqual(firma.hasta, ultima.hasta)
        XCTAssertEqual(firma.desde, firma.semanas.first?.semana)
        for indice in 1..<firma.semanas.count {
            XCTAssertEqual(DiaMx.entre(firma.semanas[indice - 1].semana, firma.semanas[indice].semana), 7)
        }

        // Lo que dice el perfil: la frase, el tiempo y las dos semanas, igual que la maqueta.
        XCTAssertTrue(TuFirmaRules.hayActividad(firma))
        XCTAssertEqual(
            TuFirmaRules.fraseSemana(TuFirmaRules.estaSemana(firma)),
            "Esta semana aprobaste 12 y rechazaste 2. Destrabaste a 7 personas."
        )
        XCTAssertEqual(
            TuFirmaRules.lineaRespuesta(horas: TuFirmaRules.estaSemana(firma)?.esperaPromedioHoras),
            "Tu respuesta tarda 5 h 12 min en promedio"
        )
        let resumen = TuFirmaRules.resumenDeDosSemanas(firma)
        XCTAssertEqual(TuFirmaRules.lineaAprobaciones(resumen), "24 aprobaciones · $184,500.50")
        XCTAssertEqual(TuFirmaRules.lineaDeSinImporte(resumen), "3 sin importe · 1 en otra moneda")
        XCTAssertEqual(TuFirmaRules.lineaEnNombreDe(resumen), "4 en nombre de otra persona")

        // Los totales son la suma de las ocho semanas.
        XCTAssertEqual(firma.totales?.aprobadas, 75)
        XCTAssertEqual(firma.totales?.rechazadas, 9)
        XCTAssertEqual(try XCTUnwrap(firma.totales).montoAprobado, 539_141.90, accuracy: 0.01)
    }
}
