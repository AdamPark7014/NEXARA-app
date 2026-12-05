import XCTest
@testable import NexaraApp

// MARK: - Pruebas de aprobaciones por delegación, «en nombre de», glosario y dinero (API v2 §1.4, 05-12-2026)
//
// Lo que cambia en `workflow/my-pending` (`delegadoDe`) y en `workflow/approvals/:id/decide` (`enNombreDe` y los
// errores 400/403 nuevos), cómo se leen («Cubres a Luis · hasta el 14 dic», «Aprobada en nombre de Luis»), el
// glosario de los nombres que escribe la empresa («Autorización Dirección» → «Aprobación Dirección») y el formato
// único de dinero. Son reglas puras: no dependen de la pantalla ni de la red. Escritas sin Mac; las corre el trabajo
// «iOS · pruebas unitarias» del CI.

final class AprobacionesDelegadasTests: XCTestCase {

    // MARK: Datos de apoyo

    /// Viernes 4 dic 2026, 09:41 en México (= 15:41 UTC; México no cambia de horario).
    private let ahora: Date = ISO8601DateFormatter().date(from: "2026-12-04T15:41:00Z") ?? Date()

    /// Mitad de 2025: el año de «hoy» es otro que el de la delegación.
    private let ahoraDel2025: Date = ISO8601DateFormatter().date(from: "2025-07-01T18:00:00Z") ?? Date()

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    /// Tres filas de `my-pending`: un viático que cubres por delegación (con fecha), un gasto propio (`delegadoDe`
    /// nulo) y una cotización de dinero grande que cubres sin fecha.
    private let jsonFilas = """
    [
      {"id":8812,"createdAt":"2026-12-03T12:41:00Z",
       "step":{"id":88121,"stepNumber":1,"name":"Autorización Dirección"},
       "instance":{"id":512,"entityId":904,"entityType":"VIATIC","currentStep":1,
         "workflow":{"name":"Autorización de viáticos","entityType":"VIATIC",
           "steps":[{"id":88121,"stepNumber":1,"name":"Autorización Dirección"}]},
         "startedBy":{"id":102,"nombre":"Diego Ramírez Soto","role":{"nombre":"Ingeniero de campo"}}},
       "resumen":{"titulo":"Viáticos · Hotel Casa Azul","monto":3950,"moneda":"MXN"},
       "delegadoDe":{"id":1,"nombre":"Luis","delegacionId":101,"hasta":"2026-12-14"}},
      {"id":8811,"createdAt":"2026-12-04T10:41:00Z",
       "step":{"id":88112,"stepNumber":1,"name":"Dirección"},
       "instance":{"id":513,"entityId":3321,"entityType":"EXPENSE","currentStep":1,
         "workflow":{"name":"Aprobación de gasto operativo","entityType":"EXPENSE",
           "steps":[{"id":88112,"stepNumber":1,"name":"Dirección"}]},
         "startedBy":{"id":104,"nombre":"Javier Morales Ortega"}},
       "resumen":{"titulo":"Gasolina de la camioneta","monto":1284.5,"moneda":"MXN"},
       "delegadoDe":null},
      {"id":8803,"createdAt":"2026-12-04T15:01:00Z",
       "step":{"id":88031,"stepNumber":1,"name":"Dirección"},
       "instance":{"id":514,"entityId":7309,"entityType":"COTIZACION_MONTO","currentStep":1,
         "workflow":{"name":"Aprobación de dirección por monto","entityType":"COTIZACION_MONTO",
           "steps":[{"id":88031,"stepNumber":1,"name":"Dirección"}]},
         "startedBy":{"id":101,"nombre":"Mariana López Herrera"}},
       "resumen":{"titulo":"Alumbrado perimetral LED","monto":247312,"moneda":"MXN"},
       "delegadoDe":{"id":5,"nombre":"Mariana"}}
    ]
    """

    private func filas() throws -> [AprobacionPendiente] {
        try decodificar([AprobacionPendiente].self, jsonFilas)
    }

    // MARK: delegadoDe: presente, nulo y ausente

    func testDelegadoDePresenteNuloYAusenteSeDecodificanSinTumbarLaFila() throws {
        let lista = try filas()
        XCTAssertEqual(lista.count, 3)

        let cubierta = lista[0]
        XCTAssertEqual(cubierta.delegadoDe?.id, 1)
        XCTAssertEqual(cubierta.delegadoDe?.nombre, "Luis")
        XCTAssertEqual(cubierta.delegadoDe?.delegacionId, 101)
        XCTAssertEqual(cubierta.delegadoDe?.hasta, "2026-12-14")

        // `"delegadoDe": null`: la aprobación te toca por ti mismo.
        XCTAssertNil(lista[1].delegadoDe)
        XCTAssertEqual(lista[1].id, 8811, "la fila entera se lee igual")

        // Sin fecha: el resto de la delegación se conserva.
        XCTAssertEqual(lista[2].delegadoDe?.nombre, "Mariana")
        XCTAssertNil(lista[2].delegadoDe?.hasta)

        // Servidor anterior: el campo ni existe.
        let antiguo = try decodificar([AprobacionPendiente].self, """
        [{"id":7,"createdAt":"2026-12-04T10:41:00Z","step":{"id":71,"stepNumber":1,"name":"Dirección"}}]
        """)
        XCTAssertEqual(antiguo.count, 1)
        XCTAssertNil(antiguo[0].delegadoDe)
    }

    func testLosNumerosDeLaDelegacionPuedenLlegarComoTexto() throws {
        let fila = try decodificar(AprobacionPendiente.self, """
        {"id":9,"delegadoDe":{"id":"1","nombre":"Luis","delegacionId":"101","hasta":"2026-12-14"}}
        """)
        XCTAssertEqual(fila.delegadoDe?.id, 1)
        XCTAssertEqual(fila.delegadoDe?.delegacionId, 101)
    }

    // MARK: «Cubres a Luis · hasta el 14 dic»

    func testElTextoDeCubresConYSinAnio() {
        let luis = WfDelegadoDe(id: 1, nombre: "Luis", delegacionId: 101, hasta: "2026-12-14")
        // Mismo año que hoy: sin año.
        XCTAssertEqual(AprobacionesRules.cubresTexto(luis, ahora: ahora), "Cubres a Luis · hasta el 14 dic")
        // Otro año: el año va, para que no se lea mal.
        XCTAssertEqual(AprobacionesRules.cubresTexto(luis, ahora: ahoraDel2025), "Cubres a Luis · hasta el 14 dic 2026")
        let enero = WfDelegadoDe(nombre: "Luis", hasta: "2027-01-05")
        XCTAssertEqual(AprobacionesRules.cubresTexto(enero, ahora: ahora), "Cubres a Luis · hasta el 5 ene 2027")
    }

    func testElTextoDeCubresSinFechaSinNombreOSinDelegacion() {
        XCTAssertNil(AprobacionesRules.cubresTexto(nil, ahora: ahora), "te toca por ti mismo: no hay línea")
        XCTAssertEqual(AprobacionesRules.cubresTexto(WfDelegadoDe(nombre: "Luis"), ahora: ahora), "Cubres a Luis")
        XCTAssertEqual(
            AprobacionesRules.cubresTexto(WfDelegadoDe(nombre: "Luis", hasta: "fecha rara"), ahora: ahora),
            "Cubres a Luis"
        )
        XCTAssertEqual(
            AprobacionesRules.cubresTexto(WfDelegadoDe(nombre: "  ", hasta: "2026-12-14"), ahora: ahora),
            "Cubres a otra persona · hasta el 14 dic"
        )
        XCTAssertEqual(AprobacionesRules.cubresTexto(WfDelegadoDe(), ahora: ahora), "Cubres a otra persona")
    }

    func testElDiaCortoEsDeMexicoYNuncaIso() {
        XCTAssertEqual(AprobacionesRules.diaCorto("2026-12-14", ahora: ahora), "14 dic")
        XCTAssertEqual(AprobacionesRules.diaCorto("2026-01-02", ahora: ahora), "2 ene")
        XCTAssertEqual(AprobacionesRules.diaCorto("2026-12-14T00:00:00.000Z", ahora: ahora), "14 dic")
        XCTAssertEqual(AprobacionesRules.diaCorto("2025-03-09", ahora: ahora), "9 mar 2025")
        XCTAssertNil(AprobacionesRules.diaCorto(nil, ahora: ahora))
        XCTAssertNil(AprobacionesRules.diaCorto("", ahora: ahora))
        XCTAssertNil(AprobacionesRules.diaCorto("abc", ahora: ahora))
        XCTAssertNil(AprobacionesRules.diaCorto("2026-13-40", ahora: ahora))
    }

    func testLaFilaQueCubresTraeSuLineaYLaPropiaNo() throws {
        let lista = try filas()
        let cubierta = AprobacionesRules.aPendiente(lista[0], ahora: ahora)
        XCTAssertEqual(cubierta.cubresA, "Cubres a Luis · hasta el 14 dic")
        XCTAssertEqual(cubierta.delegadoNombre, "Luis")
        XCTAssertEqual(cubierta.solicitaId, 102)
        let propia = AprobacionesRules.aPendiente(lista[1], ahora: ahora)
        XCTAssertNil(propia.cubresA)
        XCTAssertNil(propia.delegadoNombre)
        let sinFecha = AprobacionesRules.aPendiente(lista[2], ahora: ahora)
        XCTAssertEqual(sinFecha.cubresA, "Cubres a Mariana")
    }

    func testLaEsperaDelInicioLlevaLoQueCubres() throws {
        let esperas = InicioV2Rules.esperas(aprobaciones: try filas(), revisiones: nil, pagos: nil, ahora: ahora)
        XCTAssertEqual(esperas.count, 3)
        let cubierta = try XCTUnwrap(esperas.first { $0.aprobacionId == 8812 })
        XCTAssertEqual(cubierta.cubresA, "Cubres a Luis · hasta el 14 dic")
        XCTAssertEqual(cubierta.delegadoNombre, "Luis")
        let propia = try XCTUnwrap(esperas.first { $0.aprobacionId == 8811 })
        XCTAssertNil(propia.cubresA)
        XCTAssertNil(propia.delegadoNombre)
    }

    /// Deslizar para aprobar NO cambia por delegar: sigue siendo solo con importe conocido bajo $5,000 (y el
    /// servidor tiene la última palabra con su 403).
    func testLoQueCubresSeDeslizaConLasMismasCondiciones() throws {
        let esperas = InicioV2Rules.esperas(aprobaciones: try filas(), revisiones: nil, pagos: nil, ahora: ahora)
        let viatico = try XCTUnwrap(esperas.first { $0.aprobacionId == 8812 })
        XCTAssertEqual(viatico.importeCentavos, 395_000)
        XCTAssertTrue(viatico.sePuedeDeslizar, "$3,950.00 y delegada: se desliza como cualquier otra")
        let cotizacion = try XCTUnwrap(esperas.first { $0.aprobacionId == 8803 })
        XCTAssertEqual(cotizacion.importeCentavos, 24_731_200)
        XCTAssertFalse(cotizacion.sePuedeDeslizar, "dinero grande: siempre la hoja, delegada o no")
    }

    // MARK: «Aprobada en nombre de Luis»

    func testLaRespuestaDeDecideTraeEnNombreDe() throws {
        let aprobada = try decodificar(DecisionRespuesta.self, """
        {"decided":true,"complete":true,"enNombreDe":{"id":1,"nombre":"Luis"}}
        """)
        XCTAssertEqual(aprobada.enNombreDe?.nombre, "Luis")
        XCTAssertEqual(aprobada.enNombreDe?.id, 1)

        let nulo = try decodificar(DecisionRespuesta.self, #"{"decided":true,"complete":true,"enNombreDe":null}"#)
        XCTAssertNil(nulo.enNombreDe)
        let ausente = try decodificar(DecisionRespuesta.self, #"{"decided":true,"complete":false,"nextStep":3}"#)
        XCTAssertNil(ausente.enNombreDe)
        XCTAssertEqual(ausente.nextStep, 3)
    }

    func testElAvisoDeDecisionDiceEnNombreDeCuandoDecidioUnDelegado() throws {
        let luis = WfPersona(id: 1, nombre: "Luis")
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(aprobado: true, respuesta: DecisionRespuesta(decided: true, enNombreDe: luis)),
            "Aprobada en nombre de Luis."
        )
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(
                aprobado: true,
                respuesta: DecisionRespuesta(decided: true, complete: true, enNombreDe: luis)
            ),
            "Aprobada en nombre de Luis: el flujo queda cerrado."
        )
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(
                aprobado: true,
                respuesta: DecisionRespuesta(decided: true, nextStep: 3, enNombreDe: luis)
            ),
            "Aprobada en nombre de Luis: pasa al paso 3."
        )
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(
                aprobado: false,
                respuesta: DecisionRespuesta(decided: true, complete: true, cancelled: true, enNombreDe: luis)
            ),
            "Rechazada en nombre de Luis: la solicitud queda cancelada y el solicitante ya fue avisado."
        )
    }

    func testSinDelegacionElAvisoDeDecisionQuedaComoSiempre() {
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(aprobado: true, respuesta: DecisionRespuesta(decided: true)),
            "Aprobada."
        )
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(aprobado: true, respuesta: DecisionRespuesta(decided: true, complete: true)),
            "Aprobada: el flujo queda cerrado."
        )
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(aprobado: true, respuesta: DecisionRespuesta(decided: true, nextStep: 2)),
            "Aprobada: pasa al paso 2."
        )
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(
                aprobado: false,
                respuesta: DecisionRespuesta(decided: true, complete: true, cancelled: true)
            ),
            "Rechazada: la solicitud queda cancelada y el solicitante ya fue avisado."
        )
        // Un nombre en blanco no inventa «en nombre de».
        XCTAssertEqual(
            AprobacionesRules.mensajeDeDecision(
                aprobado: true,
                respuesta: DecisionRespuesta(decided: true, enNombreDe: WfPersona(id: 1, nombre: "  "))
            ),
            "Aprobada."
        )
    }

    func testElRenglonRecienAprobadoDeslizandoDiceEnNombreDe() {
        XCTAssertEqual(AprobacionesRules.tituloDeAviso(enviando: false, enNombreDe: nil), "Aprobada")
        XCTAssertEqual(AprobacionesRules.tituloDeAviso(enviando: true, enNombreDe: nil), "Aprobando…")
        XCTAssertEqual(AprobacionesRules.tituloDeAviso(enviando: false, enNombreDe: "Luis"), "Aprobada en nombre de Luis")
        XCTAssertEqual(AprobacionesRules.tituloDeAviso(enviando: true, enNombreDe: "Luis"), "Aprobando en nombre de Luis…")
        XCTAssertEqual(AprobacionesRules.tituloDeAviso(enviando: false, enNombreDe: "  "), "Aprobada")
    }

    @MainActor
    func testAlAprobarDeslizandoUnaFilaQueCubresElAvisoLoSabe() {
        let modelo = InicioDirectorModelo()
        let cubierta = InicioV2Rules.Espera(
            clave: "aprobacion-8812",
            origen: .workflow,
            titulo: "Viáticos · Hotel Casa Azul",
            detalle: "x",
            importeCentavos: 395_000,
            aprobacionId: 8812,
            delegadoNombre: "Luis"
        )
        modelo.aprobarDeslizando(cubierta)
        XCTAssertEqual(modelo.avisos.map { $0.enNombreDe }, ["Luis"])
        XCTAssertFalse(modelo.avisos[0].enviando, "nada sale hasta que pasen los 5 s sin «Deshacer»")
        modelo.deshacer(8812)
        XCTAssertTrue(modelo.avisos.isEmpty)
    }

    // MARK: «Aprobó Sofía en nombre de Luis» en la cadena

    func testLaCadenaDiceEnNombreDeCuandoLoDecidioUnDelegado() throws {
        let dto = try decodificar(AprobacionPendiente.self, """
        {"id":9001,"createdAt":"2026-12-04T13:41:00Z",
         "step":{"id":90012,"stepNumber":2,"name":"Dirección"},
         "instance":{"id":700,"entityId":55,"entityType":"PURCHASE_ORDER","currentStep":2,
           "workflow":{"name":"Aprobación de órdenes de compra","entityType":"PURCHASE_ORDER",
             "steps":[{"id":90011,"stepNumber":1,"name":"Compras"},{"id":90012,"stepNumber":2,"name":"Dirección"}]},
           "startedBy":{"id":109,"nombre":"Andrea Salgado Núñez"},
           "approvals":[
             {"id":90010,"stepId":90011,"status":"APPROVED","decidedBy":{"id":3,"nombre":"Sofía"},
              "enNombreDeId":1,"delegacionId":101,"enNombreDe":{"id":1,"nombre":"Luis"}},
             {"id":9001,"stepId":90012,"status":"PENDING","decidedBy":null,
              "enNombreDeId":null,"delegacionId":null,"enNombreDe":null}]}}
        """)
        let cadena = AprobacionesRules.cadena(dto)
        XCTAssertEqual(cadena.count, 2)
        XCTAssertEqual(cadena[0].estado, .aprobado)
        XCTAssertEqual(cadena[0].decidioNombre, "Sofía")
        XCTAssertEqual(cadena[0].enNombreDe, "Luis")
        XCTAssertEqual(cadena[0].aproboTexto, "Aprobó Sofía en nombre de Luis")
        // El paso tuyo no está decidido: no hay «Aprobó…».
        XCTAssertTrue(cadena[1].esElTuyo)
        XCTAssertNil(cadena[1].enNombreDe)
        XCTAssertNil(cadena[1].aproboTexto)
    }

    func testAproboTextoSinDelegacionQuedaComoSiempre() {
        XCTAssertEqual(AprobacionesRules.aproboTexto(quien: "Sofía", enNombreDe: nil), "Aprobó Sofía")
        XCTAssertEqual(AprobacionesRules.aproboTexto(quien: "Sofía", enNombreDe: "  "), "Aprobó Sofía")
        XCTAssertEqual(AprobacionesRules.aproboTexto(quien: "Sofía", enNombreDe: "Luis"), "Aprobó Sofía en nombre de Luis")
    }

    // MARK: Errores nuevos de decide: el `message` del servidor, tal cual

    func testLosErroresDeDecideSeEnsenanTalCualYRecargan() {
        let rechazos403 = [
            "No puedes aprobar lo que tú mismo solicitaste.",
            "No puedes aprobar en nombre de Luis algo que Luis mismo solicitó.",
            "No se puede aprobar por delegación algo cuyo solicitante no se conoce.",
            "La delegación ya no está vigente.",
        ]
        for mensaje in rechazos403 {
            let cuerpo = "{\"statusCode\":403,\"message\":\"\(mensaje)\",\"error\":\"Forbidden\"}"
            let error = ApiError.http(403, cuerpo)
            XCTAssertEqual(error.toUserMessage(fallback: "No se pudo"), mensaje)
            XCTAssertTrue(AprobacionesRules.recargaTrasFallo(error), "tras un 403 la fila vuelve y se recarga: \(mensaje)")
        }
        let yaDecidida = ApiError.http(
            400,
            "{\"statusCode\":400,\"message\":\"Esta aprobación ya fue decidida\",\"error\":\"Bad Request\"}"
        )
        XCTAssertEqual(yaDecidida.toUserMessage(fallback: "No se pudo"), "Esta aprobación ya fue decidida")
        XCTAssertTrue(AprobacionesRules.recargaTrasFallo(yaDecidida))
    }

    func testSinSenalNiSesionVencidaNoSeRecargaEnVano() {
        XCTAssertFalse(AprobacionesRules.recargaTrasFallo(ApiError.transport(URLError(.notConnectedToInternet))))
        XCTAssertFalse(AprobacionesRules.recargaTrasFallo(ApiError.http(401, nil)))
        XCTAssertFalse(AprobacionesRules.recargaTrasFallo(ApiError.http(500, nil)))
        XCTAssertFalse(AprobacionesRules.recargaTrasFallo(URLError(.timedOut)))
    }

    // MARK: Una acción que todavía no se puede dice por qué

    func testNadieApruebaUnGastoSuyoNiAunPorDelegacion() throws {
        let gasto = AprobacionesRules.aPendiente(try filas()[1], ahora: ahora)
        XCTAssertEqual(gasto.tipo, "Gasto")
        XCTAssertEqual(
            AprobacionesRules.motivoNoAprobar(gasto, miUsuarioId: 104),
            "Nadie aprueba un gasto suyo: pídele a otra persona que lo apruebe."
        )
        XCTAssertNil(AprobacionesRules.motivoNoAprobar(gasto, miUsuarioId: 1))
        XCTAssertNil(AprobacionesRules.motivoNoAprobar(gasto, miUsuarioId: nil))
        // Lo que no es un gasto no cae en esta pista (el servidor decide).
        let viatico = AprobacionesRules.aPendiente(try filas()[0], ahora: ahora)
        XCTAssertNil(AprobacionesRules.motivoNoAprobar(viatico, miUsuarioId: 102))
    }

    // MARK: Glosario: «aprobación», no autorización

    func testNombreLegibleCambiaAutorizacionPorAprobacionRespetandoMayusculas() {
        XCTAssertEqual(AprobacionesRules.nombreLegible("Autorización Dirección"), "Aprobación Dirección")
        XCTAssertEqual(AprobacionesRules.nombreLegible("autorizar"), "aprobar")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Autorizar gastos"), "Aprobar gastos")
        XCTAssertEqual(AprobacionesRules.nombreLegible("AUTORIZACIÓN DIRECCIÓN"), "APROBACIÓN DIRECCIÓN")
        XCTAssertEqual(AprobacionesRules.nombreLegible("autorización de viáticos"), "aprobación de viáticos")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Autorizado por dirección"), "Aprobado por dirección")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Pre-autorización de gastos"), "Pre-aprobación de gastos")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Flujo (autorizado)"), "Flujo (aprobado)")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Autorizaciones"), "Aprobaciones")
    }

    func testNombreLegibleDejaTodoLoDemasIgual() {
        XCTAssertEqual(AprobacionesRules.nombreLegible("Aprobación de compras"), "Aprobación de compras")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Dirección de Operaciones"), "Dirección de Operaciones")
        XCTAssertEqual(AprobacionesRules.nombreLegible(""), "")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Paso 2 · OC-1187"), "Paso 2 · OC-1187")
        // Solo palabras completas: lo que apenas se parece no se toca.
        XCTAssertEqual(AprobacionesRules.nombreLegible("Autorizador"), "Autorizador")
        XCTAssertEqual(AprobacionesRules.nombreLegible("Reautorización"), "Reautorización")
    }

    func testLosFlujosYPasosDeLaEmpresaSeLeenConElGlosarioEnTodasLasPantallas() throws {
        let p = AprobacionesRules.aPendiente(try filas()[0], ahora: ahora)
        XCTAssertEqual(p.flujo, "Aprobación de viáticos")
        XCTAssertEqual(p.pasoNombre, "Aprobación dirección")
        XCTAssertEqual(p.paso, "Paso 1 de 1 · Aprobación dirección")
        XCTAssertEqual(p.subtitulo, "Folio 904 · Aprobación de viáticos")
        let cadena = AprobacionesRules.cadena(try filas()[0])
        XCTAssertEqual(cadena.map { $0.nombre }, ["Aprobación dirección"])
        // Lo que la empresa escribió sin esas palabras queda como estaba.
        XCTAssertEqual(AprobacionesRules.aPendiente(try filas()[1], ahora: ahora).flujo, "Aprobación de gasto operativo")
        XCTAssertEqual(AprobacionesRules.Filtro.cierran.etiqueta, "Tu aprobación es la última")
    }

    // MARK: Dinero: un solo formato

    func testElDineroDeLasAprobacionesVaEnElFormatoUnico() throws {
        XCTAssertEqual(AprobacionesRules.pesos("-1234.5"), "-$1,234.50")
        XCTAssertEqual(AprobacionesRules.pesos("0"), "$0.00")
        XCTAssertEqual(AprobacionesRules.pesos("1284310.55"), "$1,284,310.55")
        XCTAssertEqual(AprobacionesRules.pesos(nil), "—", "sin cifra, nunca un cero fingido")
        let lista = try filas()
        XCTAssertEqual(AprobacionesRules.importeTexto(lista[0]), "$3,950.00")
        XCTAssertEqual(AprobacionesRules.importeTexto(lista[1]), "$1,284.50")
        XCTAssertEqual(AprobacionesRules.importeTexto(lista[2]), "$247,312.00")
    }

    func testOtraMonedaSeAgregaALaCifra() throws {
        let dolares = try decodificar(AprobacionPendiente.self, """
        {"id":8806,"resumen":{"titulo":"OC-1192","monto":2340,"moneda":"USD"}}
        """)
        XCTAssertEqual(AprobacionesRules.importeTexto(dolares), "$2,340.00 USD")
        XCTAssertNil(AprobacionesRules.centavosDe(dolares), "no es pesos: no entra en la suma")
        let sinMoneda = try decodificar(AprobacionPendiente.self, """
        {"id":8807,"resumen":{"titulo":"Gasto","monto":"1284.5"}}
        """)
        XCTAssertEqual(AprobacionesRules.importeTexto(sinMoneda), "$1,284.50")
        let sinImporte = try decodificar(AprobacionPendiente.self, #"{"id":8808}"#)
        XCTAssertEqual(AprobacionesRules.importeTexto(sinImporte), "Sin importe")
    }

    func testElFormatoDeDineroDelBloqueDelInicio() {
        XCTAssertEqual(DineroInicioRules.monto(-123_450), "-$1,234.50")
        XCTAssertEqual(DineroInicioRules.monto(0), "$0.00")
        XCTAssertEqual(DineroInicioRules.monto(128_431_055), "$1,284,310.55")
        XCTAssertEqual(DineroInicioRules.monto(1_000, moneda: "USD"), "$10.00 USD")
        XCTAssertEqual(DineroInicioRules.monto(1_000, moneda: "MXN"), "$10.00")
    }
}
