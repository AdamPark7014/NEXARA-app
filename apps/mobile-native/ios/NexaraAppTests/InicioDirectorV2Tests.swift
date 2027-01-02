import XCTest
@testable import NexaraApp

// MARK: - Pruebas del Inicio de DIRECCIÓN v2 (dirección v2, punto 3)
//
// Las reglas puras de `InicioV2Rules` (qué se aprueba deslizando, la frase del día, las comparaciones, el equipo por
// excepción), el JSON de `accounting/dinero` y sus textos, y el «Deshacer» de 5 s del modelo. Espejo de
// `InicioV2RulesTest` de Android. No dependen de la pantalla ni de la red. Escritas sin Mac; las corre el trabajo
// «iOS · pruebas unitarias» del CI.

final class InicioDirectorV2Tests: XCTestCase {

    // MARK: Datos de apoyo

    /// Hoy 09:41 en México = 15:41 UTC (México no cambia de horario).
    private let ahora: Date = ISO8601DateFormatter().date(from: "2026-12-04T15:41:00Z") ?? Date()

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    private func espera(
        origen: InicioV2Rules.Origen = .workflow,
        centavos: Int?,
        id: Int? = 1,
        tipo: String? = nil,
        solicitaId: Int? = nil
    ) -> InicioV2Rules.Espera {
        InicioV2Rules.Espera(
            clave: "c",
            origen: origen,
            titulo: "Gasto 1",
            detalle: "x",
            importeCentavos: centavos,
            aprobacionId: id,
            tipo: tipo,
            solicitaId: solicitaId
        )
    }

    private let nbsp = "\u{00A0}"

    // MARK: Lo que se aprueba deslizando

    func testSoloSeDeslizaBajoCincoMilConImporteConocido() {
        XCTAssertTrue(espera(centavos: 499_999).sePuedeDeslizar, "$4,999.99 sí")
        XCTAssertTrue(espera(centavos: 100_000).sePuedeDeslizar)
        XCTAssertFalse(espera(centavos: 500_000).sePuedeDeslizar, "$5,000.00 exactos ya van por la hoja")
        XCTAssertFalse(espera(centavos: 15_000_000).sePuedeDeslizar)
        XCTAssertFalse(espera(centavos: nil).sePuedeDeslizar, "sin importe, siempre la hoja")
        XCTAssertFalse(espera(origen: .pagos, centavos: 10_000, id: nil).sePuedeDeslizar)
        XCTAssertFalse(espera(origen: .evidencias, centavos: nil, id: nil).sePuedeDeslizar)
        XCTAssertFalse(espera(centavos: 100, id: nil).sePuedeDeslizar, "sin id de aprobación no hay a quién decidir")
        XCTAssertEqual(InicioV2Rules.umbralDeslizarCentavos / 100, 5_000)
    }

    func testElPlazoDeDeshacerEsDeCincoSegundos() {
        XCTAssertEqual(InicioV2Rules.plazoDeshacerMs, 5_000)
        XCTAssertEqual(InicioV2Rules.plazoDeshacer, 5.0, accuracy: 0.0001)
    }

    func testLaCuentaRegresivaDelDeshacer() {
        let inicio = ahora
        XCTAssertEqual(InicioV2Rules.segundosRestantes(inicio: inicio, ahora: inicio), 5.0, accuracy: 0.0001)
        XCTAssertEqual(InicioV2Rules.segundosRestantes(inicio: inicio, ahora: inicio.addingTimeInterval(2)), 3.0, accuracy: 0.0001)
        XCTAssertEqual(InicioV2Rules.segundosRestantes(inicio: inicio, ahora: inicio.addingTimeInterval(10)), 0.0, accuracy: 0.0001, "nunca negativo")
        XCTAssertEqual(InicioV2Rules.segundosVisibles(5.0), 5)
        XCTAssertEqual(InicioV2Rules.segundosVisibles(4.01), 5)
        XCTAssertEqual(InicioV2Rules.segundosVisibles(2.2), 3)
        XCTAssertEqual(InicioV2Rules.segundosVisibles(0.0), 1, "mientras haya plazo se ve 1, nunca 0")
    }

    func testNadieApruebaUnGastoSuyoNiLoDeMasDeCincoMilSinDireccion() {
        let miGasto = espera(centavos: 100_000, tipo: "Gasto", solicitaId: 104)
        XCTAssertEqual(
            InicioV2Rules.motivoParaNoAprobar(miGasto, miUsuarioId: 104),
            "Nadie aprueba un gasto suyo: pídele a otra persona que lo apruebe."
        )
        XCTAssertNil(InicioV2Rules.motivoParaNoAprobar(miGasto, miUsuarioId: 105))
        XCTAssertNil(InicioV2Rules.motivoParaNoAprobar(miGasto, miUsuarioId: nil))
        // La regla es de gastos: una orden de compra propia no cae aquí.
        let miOrden = espera(centavos: 100_000, tipo: "Orden de compra", solicitaId: 104)
        XCTAssertNil(InicioV2Rules.motivoParaNoAprobar(miOrden, miUsuarioId: 104))
        let grande = espera(centavos: 600_000, tipo: "Gasto", solicitaId: 7)
        XCTAssertEqual(
            InicioV2Rules.motivoParaNoAprobar(grande, miUsuarioId: 8, esDireccion: false),
            "Los gastos de más de $5,000 los aprueba dirección."
        )
        XCTAssertNil(InicioV2Rules.motivoParaNoAprobar(grande, miUsuarioId: 8, esDireccion: true))
    }

    func testNoSeDeslizaLoQueLaPersonaNoPuedeAprobar() {
        let propio = espera(centavos: 100_000, tipo: "Gasto", solicitaId: 7)
        XCTAssertFalse(InicioV2Rules.puedeDeslizar(propio, miUsuarioId: 7))
        XCTAssertTrue(InicioV2Rules.puedeDeslizar(propio, miUsuarioId: 8))
        XCTAssertFalse(InicioV2Rules.puedeDeslizar(espera(centavos: 500_000, tipo: "Gasto"), miUsuarioId: 8))
    }

    // MARK: La frase del día

    func testLaFraseDelDia() {
        XCTAssertEqual(InicioV2Rules.resumenDelDia([]), "Nada espera tu aprobación")
        XCTAssertEqual(InicioV2Rules.resumenDelDia([espera(centavos: nil)]), "1 aprobación espera")
        XCTAssertEqual(
            InicioV2Rules.resumenDelDia([espera(centavos: 10_000), espera(centavos: nil)]),
            "2 aprobaciones esperan",
            "solo se suma si TODAS traen importe"
        )
        XCTAssertEqual(
            InicioV2Rules.resumenDelDia([espera(centavos: 100_000), espera(centavos: 50_000)]),
            "2 aprobaciones esperan · $1,500.00"
        )
        // 48,720.50 + 247,312.00 + 1,284.50 + 3,950.00 + 4,000.00 + 465.50 = 305,732.50
        let seis = [4_872_050, 24_731_200, 128_450, 395_000, 400_000, 46_550].map { espera(centavos: $0) }
        XCTAssertEqual(InicioV2Rules.resumenDelDia(seis), "6 aprobaciones esperan · $305,732.50")
    }

    func testLoQueLlevaEsperandoSeDiceCorto() {
        XCTAssertNil(InicioV2Rules.esperaCorta(nil))
        XCTAssertEqual(InicioV2Rules.esperaCorta(0), "ahora")
        XCTAssertEqual(InicioV2Rules.esperaCorta(5), "hace 5 h")
        XCTAssertEqual(InicioV2Rules.esperaCorta(23), "hace 23 h")
        XCTAssertEqual(InicioV2Rules.esperaCorta(24), "hace 1 día")
        XCTAssertEqual(InicioV2Rules.esperaCorta(30), "hace 1 día")
        XCTAssertEqual(InicioV2Rules.esperaCorta(48), "hace 2 días")
        XCTAssertEqual(InicioV2Rules.esperaCorta(24 * 3 + 2), "hace 3 días")
    }

    func testCadaCosaQueSeAutorizaTieneSuClase() {
        XCTAssertEqual(InicioV2Rules.claseDe("Gasto"), .gasto)
        XCTAssertEqual(InicioV2Rules.claseDe("  GASTO "), .gasto)
        XCTAssertEqual(InicioV2Rules.claseDe("Viático"), .viatico)
        XCTAssertEqual(InicioV2Rules.claseDe("viatico"), .viatico)
        XCTAssertEqual(InicioV2Rules.claseDe("Orden de compra"), .compra)
        XCTAssertEqual(InicioV2Rules.claseDe("Requisición"), .compra)
        XCTAssertEqual(InicioV2Rules.claseDe("Cotización"), .cotizacion)
        XCTAssertEqual(InicioV2Rules.claseDe("Descuento"), .cotizacion)
        XCTAssertEqual(InicioV2Rules.claseDe("Contratación"), .general)
        XCTAssertEqual(InicioV2Rules.claseDe(nil), .general)
    }

    // MARK: Comparaciones

    func testLasComparacionesDeEnteros() {
        let sube = InicioV2Rules.comparar(86, 82)
        XCTAssertEqual(sube?.texto, "▲ 4 vs semana pasada")
        XCTAssertEqual(sube?.sube, true)
        XCTAssertEqual(sube?.leido, "Sube 4 vs semana pasada")
        let baja = InicioV2Rules.comparar(80, 82)
        XCTAssertEqual(baja?.texto, "▼ 2 vs semana pasada")
        XCTAssertEqual(baja?.sube, false)
        XCTAssertEqual(baja?.leido, "Baja 2 vs semana pasada")
        let igual = InicioV2Rules.comparar(80, 80)
        XCTAssertEqual(igual?.texto, "Igual que la semana pasada")
        XCTAssertNil(igual?.sube)
        XCTAssertEqual(igual?.leido, "Igual que la semana pasada")
        XCTAssertNil(InicioV2Rules.comparar(80, nil), "sin dato anterior no hay comparación")
        XCTAssertNil(InicioV2Rules.comparar(nil, 80))
        XCTAssertNil(InicioV2Rules.comparar(80, 0), "la semana pasada nadie midió")
        XCTAssertEqual(InicioV2Rules.comparar(5, 3, contra: "ayer")?.texto, "▲ 2 vs ayer")
    }

    func testLasComparacionesEnPorcentaje() {
        XCTAssertEqual(InicioV2Rules.compararPorcentaje(112, 100)?.texto, "▲ 12\(nbsp)% vs semana pasada")
        XCTAssertEqual(InicioV2Rules.compararPorcentaje(112, 100)?.sube, true)
        XCTAssertEqual(InicioV2Rules.compararPorcentaje(90, 100)?.texto, "▼ 10\(nbsp)% vs semana pasada")
        XCTAssertEqual(InicioV2Rules.compararPorcentaje(90, 100)?.sube, false)
        XCTAssertEqual(InicioV2Rules.compararPorcentaje(100, 100)?.texto, "Igual que la semana pasada")
        // Como `roundToInt` de Kotlin: la mitad sube (−12.5 → −12).
        XCTAssertEqual(InicioV2Rules.compararPorcentaje(87.5, 100)?.texto, "▼ 12\(nbsp)% vs semana pasada")
        XCTAssertNil(InicioV2Rules.compararPorcentaje(10, 0), "con anterior en cero no hay con qué comparar")
        XCTAssertNil(InicioV2Rules.compararPorcentaje(nil, 5))
        XCTAssertNil(InicioV2Rules.compararPorcentaje(5, nil))
    }

    func testLasComparacionesEnPuntos() {
        XCTAssertEqual(InicioV2Rules.compararPuntos(94.4, 91.0)?.texto, "▲ 3\(nbsp)pts vs semana pasada")
        XCTAssertEqual(InicioV2Rules.compararPuntos(90.0, 94.0)?.texto, "▼ 4\(nbsp)pts vs semana pasada")
        XCTAssertEqual(InicioV2Rules.compararPuntos(90.0, 94.0)?.sube, false)
        // 80.2 y 79.6 se leen 80 y 80: igual.
        XCTAssertEqual(InicioV2Rules.compararPuntos(80.2, 79.6)?.texto, "Igual que la semana pasada")
        XCTAssertNil(InicioV2Rules.compararPuntos(80, nil))
    }

    func testLasCifrasDelEquipoConSuComparacion() throws {
        let actual = try decodificar(KpisEquipoResumen.self, """
        {"equipo":{"totales":{"cumplimientoPct":86.4,"entregas":{"medidas":18,"aTiempo":17,"pctATiempo":94.4}}}}
        """)
        let anterior = try decodificar(KpisEquipoResumen.self, """
        {"equipo":{"totales":{"cumplimientoPct":82.2,"entregas":{"medidas":20,"aTiempo":18,"pctATiempo":90.0}}}}
        """)
        let cifras = InicioV2Rules.cifrasDelEquipo(actual: actual, anterior: anterior)
        XCTAssertEqual(cifras.map { $0.clave }, ["indice", "a-tiempo"])
        XCTAssertEqual(cifras[0].valor, "86")
        XCTAssertEqual(cifras[0].comparacion?.texto, "▲ 4 vs semana pasada")
        XCTAssertEqual(cifras[1].valor, "94\(nbsp)%")
        XCTAssertEqual(cifras[1].pie, "17 de 18 a tiempo")
        XCTAssertEqual(cifras[1].comparacion?.texto, "▲ 4\(nbsp)pts vs semana pasada")
        // Con una sola medida se dice la cuenta: «1 de 1» no es un «100 %» en verde.
        let una = try decodificar(KpisEquipoResumen.self, """
        {"equipo":{"totales":{"entregas":{"medidas":1,"aTiempo":1,"pctATiempo":100}}}}
        """)
        let pocas = InicioV2Rules.cifrasDelEquipo(actual: una, anterior: anterior).first { $0.clave == "a-tiempo" }
        XCTAssertEqual(pocas?.valor, "1 de 1")
        XCTAssertEqual(pocas?.pie, "Aún son pocas para sacar porcentaje")
        XCTAssertEqual(pocas?.tono, .normal)
        XCTAssertNil(pocas?.comparacion)
        // Sin la semana anterior las cifras salen, sin flecha.
        let sinAnterior = InicioV2Rules.cifrasDelEquipo(actual: actual, anterior: nil)
        XCTAssertEqual(sinAnterior.count, 2)
        XCTAssertNil(sinAnterior[0].comparacion)
        XCTAssertNil(sinAnterior[1].comparacion)
        // Sin dato del periodo no hay cifras.
        XCTAssertTrue(InicioV2Rules.cifrasDelEquipo(actual: nil, anterior: anterior).isEmpty)
    }

    func testLaSemanaAnteriorEsLaDeLosSieteDiasAntesDeEstos() {
        // Hoy viernes 4 dic: estos 7 días van del 28 nov al 4 dic y los anteriores, del 21 al 27 nov.
        let estos = InicioCeoRules.rangoSieteDias(hoy: ahora)
        XCTAssertEqual(estos.desde, "2026-11-28")
        XCTAssertEqual(estos.hasta, "2026-12-04")
        let anteriores = InicioCeoRules.rangoSemanaAnterior(hoy: ahora)
        XCTAssertEqual(anteriores.desde, "2026-11-21")
        XCTAssertEqual(anteriores.hasta, "2026-11-27")
    }

    // MARK: Lo que espera la firma, desde el JSON de la API

    private let jsonAprobaciones = """
    [
      {"id":8811,"createdAt":"2026-12-04T10:41:00Z",
       "step":{"id":88112,"stepNumber":2,"name":"Dirección"},
       "instance":{"id":3,"entityId":3321,"entityType":"EXPENSE","currentStep":2,
         "workflow":{"name":"Aprobación de gasto operativo","entityType":"EXPENSE",
           "steps":[{"id":88111,"stepNumber":1,"name":"Coordinación"},{"id":88112,"stepNumber":2,"name":"Dirección"}]},
         "startedBy":{"id":104,"nombre":"Javier Morales Ortega","role":{"nombre":"Técnico instalador"}}},
       "resumen":{"titulo":"Gasolina de la camioneta","monto":1284.5,"moneda":"MXN"}},
      {"id":8802,"createdAt":"2026-12-01T13:21:00Z",
       "step":{"id":88022,"stepNumber":2,"name":"Dirección de Operaciones"},
       "instance":{"id":4,"entityId":1187,"entityType":"PURCHASE_ORDER","currentStep":2,
         "workflow":{"name":"Aprobación de órdenes de compra","entityType":"PURCHASE_ORDER",
           "steps":[{"id":88021,"stepNumber":1,"name":"Compras"},{"id":88022,"stepNumber":2,"name":"Dirección de Operaciones"},{"id":88023,"stepNumber":3,"name":"Finanzas"}]},
         "startedBy":{"id":109,"nombre":"Andrea Salgado Núñez"}},
       "resumen":{"titulo":"OC-1187 · Distribuidora Eléctrica del Valle","monto":"48720.50","moneda":"MXN"}}
    ]
    """

    private let jsonRevisiones = """
    [
      {"activityId":5144,"anNumber":"AN-0144","titulo":"Soporte remoto","estatus":"Por Validar",
       "persona":{"id":103,"nombre":"Fernanda Cruz Molina"},"enviadaAt":"2026-12-04T14:41:00Z","correccion":false,"paraTi":true},
      {"activityId":5147,"anNumber":"AN-0147","titulo":"Alta de expediente","estatus":"Por Validar",
       "persona":{"id":107,"nombre":"Paola Jiménez Castro"},"enviadaAt":"2026-12-04T14:11:00Z","correccion":false,"paraTi":false}
    ]
    """

    private let jsonPagos = """
    [
      {"id":1,"status":"Borrador","amount":"1500.50"},
      {"id":2,"status":"Borrador","amount":"500.00"},
      {"id":3,"status":"Pagado","amount":"9999.00"}
    ]
    """

    func testLasEsperasSalenDeLasTresFuentesLasMasViejasPrimero() throws {
        let aprobaciones = try decodificar([AprobacionPendiente].self, jsonAprobaciones)
        let revisiones = try decodificar([RevisionPendiente].self, jsonRevisiones)
        let pagos = try decodificar([PagoEmpleado].self, jsonPagos)
        let esperas = InicioV2Rules.esperas(aprobaciones: aprobaciones, revisiones: revisiones, pagos: pagos, ahora: ahora)
        XCTAssertEqual(esperas.map { $0.clave }, ["aprobacion-8802", "aprobacion-8811", "evidencias", "pagos"])

        // La orden de compra de hace 74 h: atrasada, dinero grande, por la hoja.
        let orden = esperas[0]
        XCTAssertEqual(orden.origen, .workflow)
        XCTAssertEqual(orden.titulo, "OC-1187 · Distribuidora Eléctrica del Valle")
        XCTAssertEqual(orden.importeCentavos, 4_872_050)
        XCTAssertEqual(orden.importeTexto, "$48,720.50")
        XCTAssertEqual(orden.espera, "hace 3 días")
        XCTAssertTrue(orden.atrasada)
        XCTAssertEqual(orden.solicita, "Andrea Salgado Núñez")
        XCTAssertEqual(orden.solicitaId, 109)
        XCTAssertEqual(InicioV2Rules.claseDe(orden.tipo), .compra)
        XCTAssertFalse(orden.sePuedeDeslizar)

        // El gasto de hace 5 h: rutinario, se desliza.
        let gasto = esperas[1]
        XCTAssertEqual(gasto.aprobacionId, 8811)
        XCTAssertEqual(gasto.titulo, "Gasolina de la camioneta")
        XCTAssertEqual(gasto.importeCentavos, 128_450)
        XCTAssertEqual(gasto.importeTexto, "$1,284.50")
        XCTAssertEqual(gasto.espera, "hace 5 h")
        XCTAssertFalse(gasto.atrasada)
        XCTAssertEqual(gasto.solicitaId, 104)
        XCTAssertEqual(InicioV2Rules.claseDe(gasto.tipo), .gasto)
        XCTAssertTrue(gasto.sePuedeDeslizar)
        XCTAssertFalse(InicioV2Rules.puedeDeslizar(gasto, miUsuarioId: 104), "es su propio gasto")
        XCTAssertTrue(InicioV2Rules.puedeDeslizar(gasto, miUsuarioId: 1))

        // Evidencias: solo las que le tocan (la otra la revisa su jefe directo).
        let evidencias = esperas[2]
        XCTAssertEqual(evidencias.origen, .evidencias)
        XCTAssertEqual(evidencias.titulo, "Evidencias por aprobar · 1")
        XCTAssertEqual(evidencias.detalle, "La más vieja, de hace 1 h")
        XCTAssertNil(evidencias.importeCentavos)
        XCTAssertFalse(evidencias.sePuedeDeslizar)

        // Pagos: solo los borradores, con su suma.
        let nomina = esperas[3]
        XCTAssertEqual(nomina.origen, .pagos)
        XCTAssertEqual(nomina.titulo, "Pagos por aprobar · 2")
        XCTAssertEqual(nomina.importeCentavos, 200_050)
        XCTAssertEqual(nomina.importeTexto, "$2,000.50")
        XCTAssertFalse(nomina.sePuedeDeslizar)

        // Con evidencias en la lista no hay suma (una suma parcial sería una cifra falsa).
        XCTAssertEqual(InicioV2Rules.resumenDelDia(esperas), "4 aprobaciones esperan")
        let conImporte = esperas.filter { $0.origen != .evidencias }
        XCTAssertEqual(InicioV2Rules.resumenDelDia(conImporte), "3 aprobaciones esperan · $52,005.50")
    }

    func testSinFuentesNoHayEsperas() {
        XCTAssertTrue(InicioV2Rules.esperas(aprobaciones: nil, revisiones: nil, pagos: nil, ahora: ahora).isEmpty)
        XCTAssertTrue(InicioV2Rules.esperas(aprobaciones: [], revisiones: [], pagos: [], ahora: ahora).isEmpty)
    }

    func testUnImporteEnDolaresSeEnseñaPeroNoSeDesliza() throws {
        let json = """
        [{"id":8806,"createdAt":"2026-12-03T23:10:00Z",
          "step":{"id":88061,"stepNumber":1,"name":"Dirección de Operaciones"},
          "instance":{"id":5,"entityId":1192,"entityType":"PURCHASE_ORDER","currentStep":1,
            "workflow":{"name":"Aprobación de órdenes de compra","steps":[{"id":88061,"stepNumber":1,"name":"Dirección de Operaciones"}]},
            "startedBy":{"id":108,"nombre":"Luis Fernando Torres"}},
          "resumen":{"titulo":"OC-1192 · Access points importados","monto":2340,"moneda":"USD"}}]
        """
        let aprobaciones = try decodificar([AprobacionPendiente].self, json)
        let esperas = InicioV2Rules.esperas(aprobaciones: aprobaciones, revisiones: nil, pagos: nil, ahora: ahora)
        XCTAssertEqual(esperas.count, 1)
        XCTAssertNil(esperas[0].importeCentavos, "no es pesos: no entra en la suma ni se desliza")
        // Otra moneda se agrega a la cifra, en el formato único de dinero (no «US$2,340.00»).
        XCTAssertEqual(esperas[0].importeTexto, "$2,340.00 USD")
        XCTAssertFalse(esperas[0].sePuedeDeslizar)
    }

    // MARK: Equipo por excepción

    func testSoloQuienNecesitaAlgoSaleEnLasExcepciones() throws {
        let usuarios = try decodificar([TeamBoardUser].self, """
        [
          {"id":1,"nombre":"Javier Morales Ortega","status":"atrasado","currentLateMinutes":45,"currentLateReason":"tope",
           "entradaHoyAt":"2026-12-04T14:55:00Z","salidaHoyAt":null},
          {"id":2,"nombre":"Fernanda Cruz Molina","status":"sin_actividad",
           "entradaHoyAt":"2026-12-04T14:46:00Z","salidaHoyAt":null,"idleSinceAt":"2026-12-04T14:21:00Z"},
          {"id":3,"nombre":"Ricardo Hernández Vega","status":"sin_actividad","entradaHoyAt":null,"salidaHoyAt":null},
          {"id":4,"nombre":"Mariana López Herrera","status":"activo","entradaHoyAt":"2026-12-04T14:47:00Z","salidaHoyAt":null},
          {"id":5,"nombre":"Sofía Martínez Ruiz","status":"libre","entradaHoyAt":"2026-12-04T15:05:00Z","salidaHoyAt":null},
          {"id":6,"nombre":"Paola Jiménez Castro","status":"sin_actividad",
           "entradaHoyAt":"2026-12-04T14:45:00Z","salidaHoyAt":"2026-12-04T15:30:00Z"}
        ]
        """)
        let equipo = InicioV2Rules.equipoPorExcepcion(usuarios, ahora: ahora)
        XCTAssertEqual(equipo.total, 6)
        XCTAssertEqual(equipo.excepciones.map { $0.persona.id }, [1, 2, 3])
        XCTAssertEqual(equipo.excepciones.map { $0.motivo }, [.atrasada, .sinActividad, .sinEntrada])
        // Quien ya salió no pide nada ni cuenta entre los que van bien.
        XCTAssertEqual(equipo.vanBien.map { $0.id }, [4, 5])

        let textos = equipo.excepciones.map { InicioV2Rules.detalleExcepcion($0.motivo, $0.detalle) }
        XCTAssertEqual(textos[0], "Atrasada · 45 min · pasó su hora límite")
        XCTAssertEqual(textos[1], "Sin actividad · 1 h 20 min")
        XCTAssertEqual(textos[2], "Sin entrada")
        XCTAssertFalse(textos.contains(where: { $0.hasPrefix("Atrasada · Atrasada") }))

        XCTAssertEqual(InicioV2Rules.encabezadoEquipo(equipo), "3 necesitan atención")
        let una = InicioV2Rules.EquipoExcepcion(excepciones: [equipo.excepciones[0]], vanBien: equipo.vanBien, total: 3)
        XCTAssertEqual(InicioV2Rules.encabezadoEquipo(una), "1 necesita atención")
        let ninguna = InicioV2Rules.EquipoExcepcion(excepciones: [], vanBien: equipo.vanBien, total: 2)
        XCTAssertEqual(InicioV2Rules.encabezadoEquipo(ninguna), "Nadie atrasado ni sin actividad")
        let descanso = InicioV2Rules.EquipoExcepcion(excepciones: [], vanBien: [], total: 17)
        XCTAssertEqual(InicioV2Rules.encabezadoEquipo(descanso), "Nadie en jornada ahora")
        XCTAssertEqual([33.3, 75, 92].map(InicioV2Rules.tonoATiempo), [.mal, .normal, .bien])
    }

    func testEnDiaDeDescansoNadieSaleSinEntrada() throws {
        let usuarios = try decodificar([TeamBoardUser].self, """
        [
          {"id":1,"nombre":"Javier Morales Ortega","status":"atrasado","currentLateMinutes":45,"currentLateReason":"tope",
           "entradaHoyAt":"2026-12-04T14:55:00Z","salidaHoyAt":null},
          {"id":3,"nombre":"Ricardo Hernández Vega","status":"sin_actividad","entradaHoyAt":null,"salidaHoyAt":null},
          {"id":4,"nombre":"Mariana López Herrera","status":"activo","entradaHoyAt":"2026-12-04T14:47:00Z","salidaHoyAt":null}
        ]
        """)
        let laboral = InicioV2Rules.equipoPorExcepcion(usuarios, ahora: ahora, descanso: false)
        XCTAssertEqual(InicioV2Rules.filasIndividuales(laboral).map { $0.persona.id }, [1])
        XCTAssertEqual(InicioV2Rules.sinEntrada(laboral).map(\.id), [3])
        XCTAssertEqual(InicioV2Rules.textoSinEntrada(1), "1 sin entrada")

        let domingo = InicioV2Rules.equipoPorExcepcion(usuarios, ahora: ahora, descanso: true)
        XCTAssertEqual(domingo.excepciones.map { $0.persona.id }, [1])
        XCTAssertTrue(InicioV2Rules.sinEntrada(domingo).isEmpty)
        XCTAssertEqual(domingo.vanBien.map(\.id), [4])

        // 20-12-2026 23:03 en México fue domingo; el viernes 4 no.
        XCTAssertTrue(InicioV2Rules.esDiaDeDescanso(ISO8601DateFormatter().date(from: "2026-12-21T05:03:00Z")!))
        XCTAssertFalse(InicioV2Rules.esDiaDeDescanso(ahora))
    }

    func testLasVertientesDelInicioSonTresSinComercial() {
        XCTAssertEqual(InicioVertientesRules.cifra("0 en obra · 2 por cerrar"), "2 por cerrar")
        XCTAssertNil(InicioVertientesRules.cifra("0 en obra"))
        XCTAssertEqual(InicioVertientesRules.frase(.operativo), "Tareas de la oficina")
    }

    func testQuienSoloLlevaClientesComercialesVeComercialPrimero() {
        let todas = ModulosRules.vertientes(visibles: ModulosRules.visibles(extras: [.proyectos, .servicios, .operativo], tieneClientes: false))
        XCTAssertEqual(InicioVertientesRules.cuadros(todas).map(\.vertiente), [.proyectos, .servicios, .operativo])
        XCTAssertEqual(InicioVertientesRules.cuadros(todas, comercialPrimero: true).map(\.vertiente), [.comercial, .proyectos, .servicios])
        // Las pruebas arrancan en modo demo, donde cualquier correo cuenta como dirección: aquí se prueba la cuenta real.
        let eraDemo = DemoMode.isActive
        DemoMode.isActive = false
        defer { DemoMode.isActive = eraDemo }
        XCTAssertTrue(ClientSector.soloComercial(CoreOrg.danielaEmail))
        XCTAssertFalse(ClientSector.soloComercial(CoreOrg.davidEmail))
        XCTAssertFalse(ClientSector.soloComercial(nil))
    }

    func testElMotivoDelEquipoSeDiceUnaSolaVez() {
        let atrasada = InicioV2Rules.MotivoExcepcion.atrasada
        XCTAssertEqual(InicioV2Rules.detalleExcepcion(atrasada, "Atrasada · 45 min"), "Atrasada · 45 min")
        XCTAssertEqual(InicioV2Rules.detalleExcepcion(atrasada, "45 min"), "Atrasada · 45 min")
        XCTAssertEqual(InicioV2Rules.detalleExcepcion(atrasada, nil), "Atrasada")
        XCTAssertEqual(InicioV2Rules.detalleExcepcion(atrasada, "Atrasada"), "Atrasada")
        XCTAssertEqual(InicioV2Rules.detalleExcepcion(atrasada, "atrasada - 12 min"), "Atrasada · 12 min")
        // Una palabra completa, no un pedazo: «Sin actividad» no se come «Sin actividades terminadas».
        let sin = InicioV2Rules.MotivoExcepcion.sinActividad
        XCTAssertEqual(
            InicioV2Rules.detalleExcepcion(sin, "Sin actividades terminadas hoy"),
            "Sin actividad · Sin actividades terminadas hoy"
        )
        XCTAssertEqual(
            InicioV2Rules.detalleExcepcion(sin, "Sin actividad · desde las 10:10"),
            "Sin actividad · desde las 10:10"
        )
        XCTAssertEqual(InicioV2Rules.detalleExcepcion(.sinEntrada, "   "), "Sin entrada")
    }

    func testLoQueSeCuentaDeAlguienSinActividad() {
        XCTAssertEqual(InicioV2Rules.detalleSinNada(minutos: 80, entrada: "Entró 09:02"), "1 h 20 min")
        XCTAssertEqual(InicioV2Rules.detalleSinNada(minutos: 0, entrada: "Entró 09:02"), "Entró 09:02")
        XCTAssertEqual(InicioV2Rules.detalleSinNada(minutos: nil, entrada: "Entró 09:02"), "Entró 09:02")
        XCTAssertNil(InicioV2Rules.detalleSinNada(minutos: nil, entrada: nil))
    }

    func testLosNombresYLosQueVanBien() {
        XCTAssertEqual(InicioV2Rules.nombreCorto("Mariana López Herrera"), "Mariana López")
        XCTAssertEqual(InicioV2Rules.nombreCorto("Diego"), "Diego")
        XCTAssertEqual(InicioV2Rules.nombreCorto("   "), "Sin nombre")
        XCTAssertEqual(InicioV2Rules.nombreCorto(nil), "Sin nombre")
        XCTAssertEqual(InicioV2Rules.textoVanBien(6), "6 sin actividades atrasadas")
        XCTAssertEqual(InicioV2Rules.textoVanBien(1), "1 sin actividades atrasadas")
    }

    // MARK: Dinero

    private let jsonDinero = """
    {"hoy":"2026-12-04",
     "caja":{"total":1284310.55,"cuentas":[
       {"id":1,"nombre":"BBVA · Operación","saldo":912450.2,"moneda":"MXN"},
       {"id":2,"nombre":"Santander · Nómina","saldo":371860.35,"moneda":"MXN"}]},
     "porCobrar":612480,
     "porPagar":{"proveedores":188200.4,"nomina":96350,"gastos":14800,"viaticos":7350,"total":306700.4},
     "capitalDeTrabajo":1590090.15,
     "flujo13":[{"desde":"2026-11-30","hasta":"2026-12-06","entra":148300,"sale":118500,"neto":29800,"acumulado":1314110.55}],
     "alerta":"La caja no alcanza la semana del 2026-12-14"}
    """

    func testElJsonDeDineroSeLeeEnCentavos() throws {
        let d = try decodificar(DineroResumen.self, jsonDinero)
        XCTAssertEqual(d.hoy, "2026-12-04")
        XCTAssertEqual(d.cajaCentavos, 128_431_055)
        XCTAssertEqual(d.cuentas, 2)
        XCTAssertEqual(d.porCobrarCentavos, 61_248_000)
        XCTAssertEqual(d.porPagar.proveedoresCentavos, 18_820_040)
        XCTAssertEqual(d.porPagar.nominaCentavos, 9_635_000)
        XCTAssertEqual(d.porPagar.gastosCentavos, 1_480_000)
        XCTAssertEqual(d.porPagar.viaticosCentavos, 735_000)
        XCTAssertEqual(d.porPagar.totalCentavos, 30_670_040)
        XCTAssertEqual(d.capitalDeTrabajoCentavos, 159_009_015)
        XCTAssertEqual(d.alerta, "La caja no alcanza la semana del 2026-12-14")
    }

    func testElImporteDeDineroPuedeLlegarComoTexto() throws {
        let d = try decodificar(DineroResumen.self, """
        {"caja":{"total":"1000.50"},"porCobrar":"200","porPagar":{"total":"50.25"},"alerta":null}
        """)
        XCTAssertEqual(d.cajaCentavos, 100_050)
        XCTAssertEqual(d.cuentas, 0)
        XCTAssertEqual(d.porCobrarCentavos, 20_000)
        XCTAssertEqual(d.porPagar.totalCentavos, 5_025)
        XCTAssertNil(d.porPagar.nominaCentavos)
        XCTAssertNil(d.alerta)
    }

    func testSinDatoDeDineroNoSeInventaUnBloque() throws {
        let vacio = try decodificar(DineroResumen.self, "{}")
        let ilegible = try decodificar(DineroResumen.self, #"{"caja":{"total":"abc"},"porCobrar":null}"#)
        XCTAssertNil(DineroInicioRules.resumen(nil))
        XCTAssertNil(DineroInicioRules.resumen(vacio))
        XCTAssertNil(DineroInicioRules.resumen(ilegible))
    }

    func testLoQueSePintaDeDinero() throws {
        let d = try decodificar(DineroResumen.self, jsonDinero)
        let r = try XCTUnwrap(DineroInicioRules.resumen(d))
        XCTAssertEqual(r.cajaCentavos, 128_431_055)
        XCTAssertEqual(r.porCobrarCentavos, 61_248_000)
        XCTAssertEqual(r.porPagarCentavos, 30_670_040)
        XCTAssertEqual(r.cuentas, 2)
        XCTAssertEqual(r.componentesPorPagar, ["Proveedores", "Nómina", "Gastos", "Viáticos"])
        XCTAssertEqual(DineroInicioRules.textoPorPagar(r.componentesPorPagar), "proveedores, nómina y 2 más")
        XCTAssertEqual(DineroInicioRules.alertaLegible(r.alerta), "La caja no alcanza la semana del 14 dic")
        // Con empate, el orden de siempre; lo que está en cero no se nombra.
        let empate = DineroResumen(cajaCentavos: 1, porPagar: .init(proveedoresCentavos: 0, nominaCentavos: nil, gastosCentavos: 100, viaticosCentavos: 100, totalCentavos: 200))
        XCTAssertEqual(DineroInicioRules.resumen(empate)?.componentesPorPagar, ["Gastos", "Viáticos"])
    }

    func testLosTextosDelDinero() {
        XCTAssertEqual(DineroInicioRules.textoCuentas(0), "sin cuentas")
        XCTAssertEqual(DineroInicioRules.textoCuentas(1), "1 cuenta")
        XCTAssertEqual(DineroInicioRules.textoCuentas(3), "3 cuentas")
        XCTAssertEqual(DineroInicioRules.textoPorPagar([]), "nada pendiente")
        XCTAssertEqual(DineroInicioRules.textoPorPagar(["Nómina"]), "nómina")
        XCTAssertEqual(DineroInicioRules.textoPorPagar(["Proveedores", "Nómina"]), "proveedores y nómina")
        XCTAssertEqual(DineroInicioRules.textoPorPagar(["Nómina", "Gastos", "Viáticos"]), "nómina, gastos y 1 más")
        XCTAssertNil(DineroInicioRules.alertaLegible(nil))
        XCTAssertNil(DineroInicioRules.alertaLegible("   "))
        XCTAssertEqual(DineroInicioRules.alertaLegible("Sin fecha"), "Sin fecha")
        XCTAssertEqual(DineroInicioRules.alertaLegible("Fecha imposible 2026-13-40"), "Fecha imposible 2026-13-40")
        XCTAssertEqual(
            DineroInicioRules.alertaLegible("Del 2026-12-14 al 2026-12-20"),
            "Del 14 dic al 20 dic"
        )
    }

    /// Dinero, un solo formato (SISTEMA-APPS, ronda 5): coma de miles, DOS decimales siempre, signo antes del peso;
    /// nunca «$1.28 M», «$297k» ni pesos sin centavos.
    func testElDineroTieneUnSoloFormatoCompletoConDosDecimales() {
        XCTAssertEqual(DineroInicioRules.monto(0), "$0.00")
        XCTAssertEqual(DineroInicioRules.monto(5), "$0.05")
        XCTAssertEqual(DineroInicioRules.monto(29_713_400), "$297,134.00")
        XCTAssertEqual(DineroInicioRules.monto(99_999_999), "$999,999.99")
        XCTAssertEqual(DineroInicioRules.monto(100_000_000), "$1,000,000.00")
        XCTAssertEqual(DineroInicioRules.monto(125_000_050), "$1,250,000.50")
        XCTAssertEqual(DineroInicioRules.monto(128_431_055), "$1,284,310.55")
        XCTAssertEqual(DineroInicioRules.monto(-1_230_000), "-$12,300.00")
        XCTAssertEqual(DineroInicioRules.monto(-123_450), "-$1,234.50")
        for centavos in [0, 29_713_400, 100_000_000, 128_431_055, -1_230_000] {
            let texto = DineroInicioRules.monto(centavos)
            XCTAssertFalse(texto.contains(" M"), texto)
            XCTAssertFalse(texto.contains("k"), texto)
            XCTAssertEqual(texto.split(separator: ".").last?.count, 2, "siempre dos decimales: \(texto)")
        }
    }

    /// La moneda se dice una vez (en el encabezado «Dinero · MXN»): la cifra en pesos va sola y otra moneda se agrega.
    func testLaMonedaSeAgregaSoloSiNoEsPesos() {
        XCTAssertEqual(DineroInicioRules.monto(123_450, moneda: "MXN"), "$1,234.50")
        XCTAssertEqual(DineroInicioRules.monto(123_450, moneda: "mxn"), "$1,234.50")
        XCTAssertEqual(DineroInicioRules.monto(123_450, moneda: nil), "$1,234.50")
        XCTAssertEqual(DineroInicioRules.monto(123_450, moneda: "  "), "$1,234.50")
        XCTAssertEqual(DineroInicioRules.monto(1_000, moneda: "USD"), "$10.00 USD")
        XCTAssertEqual(DineroInicioRules.monto(1_000, moneda: " usd "), "$10.00 USD")
        XCTAssertEqual(DineroInicioRules.monto(-1_000, moneda: "USD"), "-$10.00 USD")
        XCTAssertEqual(DineroInicioRules.monto(234_000, moneda: "EUR"), "$2,340.00 EUR")
    }

    func testLasTresCifrasDelBloqueDeDineroVanCompletas() throws {
        let d = try decodificar(DineroResumen.self, jsonDinero)
        let r = try XCTUnwrap(DineroInicioRules.resumen(d))
        XCTAssertEqual(DineroInicioRules.monto(r.cajaCentavos), "$1,284,310.55")
        XCTAssertEqual(DineroInicioRules.monto(r.porCobrarCentavos), "$612,480.00")
        XCTAssertEqual(DineroInicioRules.monto(r.porPagarCentavos), "$306,700.40")
        // Una caja en rojo lleva el signo antes del peso.
        let enRojo = DineroResumen(cajaCentavos: -123_450, porCobrarCentavos: 0)
        XCTAssertEqual(DineroInicioRules.resumen(enRojo).map { DineroInicioRules.monto($0.cajaCentavos) }, "-$1,234.50")
    }

    func testSoloQuienTienePermisoDeContabilidadVeElDinero() {
        func sesion(permisos: [String], superAdmin: Bool = false, cliente: Bool = false) -> SessionUser {
            SessionUser(
                id: "1",
                nombre: "Valeria Montes",
                email: "valeria@aurora.example",
                token: "t",
                permissions: permisos,
                isSuperAdmin: superAdmin,
                isClient: cliente,
                isBranchUser: false
            )
        }
        XCTAssertTrue(DineroInicioRules.puedeVer(sesion(permisos: ["contabilidad.view"])))
        XCTAssertTrue(DineroInicioRules.puedeVer(sesion(permisos: ["chat.view", " Accounting.View "])))
        XCTAssertTrue(DineroInicioRules.puedeVer(sesion(permisos: ["contabilidad.manage"])))
        XCTAssertFalse(DineroInicioRules.puedeVer(sesion(permisos: ["chat.view", "activities.view"])))
        XCTAssertTrue(DineroInicioRules.puedeVer(sesion(permisos: [], superAdmin: true)))
        XCTAssertFalse(DineroInicioRules.puedeVer(sesion(permisos: ["contabilidad.view"], cliente: true)))
        XCTAssertFalse(DineroInicioRules.puedeVer(nil))
    }

    // MARK: «Deshacer» de 5 s: lo aprobado deslizando no sale mientras se pueda deshacer

    @MainActor
    func testAlDeshacerLaFilaVuelveYNoSaleNada() {
        let modelo = InicioDirectorModelo()
        let fila = espera(centavos: 128_450, id: 8811, tipo: "Gasto")
        modelo.aprobarDeslizando(fila)
        XCTAssertEqual(modelo.avisos.map { $0.id }, [8811])
        XCTAssertTrue(modelo.ocultas.contains(8811), "la fila se quita al instante")
        XCTAssertFalse(modelo.avisos[0].enviando, "todavía no ha salido nada")
        // Aprobar dos veces la misma no duplica el aviso.
        modelo.aprobarDeslizando(fila)
        XCTAssertEqual(modelo.avisos.count, 1)
        modelo.deshacer(8811)
        XCTAssertTrue(modelo.avisos.isEmpty)
        XCTAssertFalse(modelo.ocultas.contains(8811), "la fila vuelve")
        // Deshacer lo que no existe no hace nada.
        modelo.deshacer(9999)
        XCTAssertTrue(modelo.avisos.isEmpty)
    }

    @MainActor
    func testNoSeDeslizaLoQueNoTieneAprobacion() {
        let modelo = InicioDirectorModelo()
        modelo.aprobarDeslizando(espera(origen: .pagos, centavos: 100_000, id: nil))
        XCTAssertTrue(modelo.avisos.isEmpty)
        XCTAssertTrue(modelo.ocultas.isEmpty)
    }
}
