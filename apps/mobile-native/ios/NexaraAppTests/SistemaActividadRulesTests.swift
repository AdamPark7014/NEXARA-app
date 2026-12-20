import XCTest
@testable import NexaraApp

/// Campo «Sistema» de la actividad y «Otro…» con texto libre (Adam, 20-12-2026; API 96ec38a97): lo que dice el catálogo,
/// cómo se arma, se avisa y se guarda el valor, y que una API vieja (sin `pideSistema`) se siga leyendo.
final class SistemaActividadRulesTests: XCTestCase {

    // MARK: Catálogo de la API

    private static let jsonNuevo = """
    {"areas":[{"clave":"proyectos","nombre":"Proyectos","ayuda":""},{"clave":"servicios","nombre":"Servicios","ayuda":""}],
     "tipos":[
       {"clave":"proyectos.cableado","area":"proyectos","nombre":"Cableado y canalización","ayuda":"Tender cable.","coreKind":"obra","ticketType":"INSTALACION","ticketTypeCustom":null,"titulo":"Cableado y canalización: ","pide":["proyecto","horario","equipos"],"cierre":"Fotos de la ruta","lugar":"campo","pideSistema":true},
       {"clave":"proyectos.configuracion","area":"proyectos","nombre":"Configuración y programación","ayuda":"","coreKind":"proyecto","ticketType":"OTRO","ticketTypeCustom":"Configuración y soporte remoto","titulo":"Configuración: ","pide":["proyecto","horario","equipos"],"cierre":"Captura","lugar":"campo","pideSistema":true},
       {"clave":"proyectos.capacitacion","area":"proyectos","nombre":"Capacitación al cliente","ayuda":"","coreKind":"proyecto","ticketType":"OTRO","ticketTypeCustom":"Capacitación","titulo":"Capacitación al cliente: ","pide":["proyecto","horario"],"cierre":"Lista","lugar":"campo","pideSistema":true},
       {"clave":"proyectos.supervision","area":"proyectos","nombre":"Supervisión de obra","ayuda":"","coreKind":"proyecto","ticketType":"OTRO","ticketTypeCustom":"Supervisión de obra","titulo":"Supervisión de obra: ","pide":["proyecto","horario"],"cierre":"Fotos","lugar":"campo","pideSistema":false},
       {"clave":"proyectos.retiro","area":"proyectos","nombre":"Retiro o reubicación de equipo","ayuda":"","coreKind":"obra","ticketType":"INSTALACION","ticketTypeCustom":null,"titulo":"Retiro o reubicación: ","pide":["proyecto","horario","equipos"],"cierre":"Fotos","lugar":"campo","pideSistema":true},
       {"clave":"servicios.preventivo","area":"servicios","nombre":"Preventivo","ayuda":"","coreKind":"servicio","ticketType":"PREVENTIVO","ticketTypeCustom":null,"titulo":null,"pide":["clienteServicio","horario","equipos"],"cierre":"Hoja","lugar":"campo","pideSistema":true}
     ],
     "sistemas":["Cámaras (CCTV)","Control de acceso","Red y cableado","Alarma e intrusión","Detección de incendio","Videoportero e interfon","Audio y voceo","Energía y UPS"],
     "sistemaOtro":{"prefijo":"Otro: ","etiqueta":"Otro…","min":3,"max":60}}
    """

    private static let jsonViejo = """
    {"areas":[{"clave":"proyectos","nombre":"Proyectos","ayuda":""}],
     "tipos":[{"clave":"proyectos.instalacion","area":"proyectos","nombre":"Instalación","ayuda":"","coreKind":"obra","ticketType":"INSTALACION","ticketTypeCustom":null,"titulo":null,"pide":["proyecto"],"cierre":"Fotos"}]}
    """

    private func nuevo() throws -> CatalogoTipos {
        try JSONDecoder().decode(CatalogoTipos.self, from: Data(Self.jsonNuevo.utf8))
    }

    func testElCatalogoNuevoTraeSistemasYElOtro() throws {
        let c = try nuevo()
        XCTAssertEqual(c.sistemas?.count, 8)
        XCTAssertEqual(c.sistemas?.first, "Cámaras (CCTV)")
        XCTAssertEqual(c.sistemaOtro?.prefijo, "Otro: ")
        XCTAssertEqual(c.sistemaOtro?.etiqueta, "Otro…")
        XCTAssertEqual(c.sistemaOtro?.min, 3)
        XCTAssertEqual(c.sistemaOtro?.max, 60)
    }

    func testCadaTipoDiceSiPideSistema() throws {
        let c = try nuevo()
        func pide(_ clave: String) -> Bool? { c.tipos.first { $0.clave == clave }?.pideSistema }
        XCTAssertEqual(pide("proyectos.cableado"), true)
        XCTAssertEqual(pide("servicios.preventivo"), true)
        XCTAssertEqual(pide("proyectos.supervision"), false)
    }

    func testUnaApiVieja_SinPideSistema_SeSigueLeyendo() throws {
        let c = try JSONDecoder().decode(CatalogoTipos.self, from: Data(Self.jsonViejo.utf8))
        XCTAssertEqual(c.tipos.count, 1)
        XCTAssertFalse(c.tipos[0].pideSistema)
        XCTAssertNil(c.sistemas)
        XCTAssertNil(c.sistemaOtro)
        // Sin lista de la API se usa el respaldo, con los mismos ocho.
        XCTAssertEqual(SistemasActividadRules.lista(c), SistemasActividadRules.respaldo)
        XCTAssertEqual(SistemasActividadRules.respaldo.count, 8)
    }

    func testLosCincoTiposNuevosDeProyectosNoSeEscondenAlFiltrarPorLoQuePuedeRecibir() throws {
        let c = try nuevo()
        let p = TiposActividadRules.permitidos(c, kinds: [.obra, .proyecto])
        let claves = Set(p.tipos.map(\.clave))
        for clave in ["proyectos.cableado", "proyectos.configuracion", "proyectos.capacitacion", "proyectos.supervision", "proyectos.retiro"] {
            XCTAssertTrue(claves.contains(clave), clave)
        }
        XCTAssertEqual(p.areas.map(\.clave), ["proyectos"])
    }

    func testLaListaYLosLimitesSalenDelCatalogoOCaenAlRespaldo() throws {
        let c = try nuevo()
        XCTAssertEqual(SistemasActividadRules.lista(c).count, 8)
        XCTAssertEqual(SistemasActividadRules.minimo(c), 3)
        XCTAssertEqual(SistemasActividadRules.maximo(c), 60)
        XCTAssertEqual(SistemasActividadRules.prefijo(c), "Otro: ")
        XCTAssertEqual(SistemasActividadRules.etiquetaOtro(c), "Otro…")
        XCTAssertEqual(SistemasActividadRules.lista(nil), SistemasActividadRules.respaldo)
        XCTAssertEqual(SistemasActividadRules.minimo(nil), 3)
        XCTAssertEqual(SistemasActividadRules.maximo(nil), 60)
        XCTAssertEqual(SistemasActividadRules.prefijo(nil), "Otro: ")
        XCTAssertEqual(SistemasActividadRules.etiquetaOtro(nil), "Otro…")
    }

    func testLosLimitesDeLaApiManda() throws {
        let json = """
        {"areas":[],"tipos":[],"sistemas":["A","B"],"sistemaOtro":{"prefijo":"Otro: ","etiqueta":"Otro…","min":4,"max":40}}
        """
        let c = try JSONDecoder().decode(CatalogoTipos.self, from: Data(json.utf8))
        XCTAssertEqual(SistemasActividadRules.lista(c), ["A", "B"])
        XCTAssertEqual(SistemasActividadRules.minimo(c), 4)
        XCTAssertEqual(SistemasActividadRules.maximo(c), 40)
    }

    // MARK: Armar el valor

    func testOtroConTextoSeGuardaConElPrefijo() {
        XCTAssertEqual(
            SistemasActividadRules.armar(opcion: SistemasActividadRules.opcionOtro, textoOtro: "  Cercas   eléctricas "),
            "Otro: Cercas eléctricas"
        )
        XCTAssertEqual(SistemasActividadRules.deOtro("Cercas eléctricas"), "Otro: Cercas eléctricas")
    }

    func testUnSistemaDeLaListaSeGuardaTalCualYSinSistemaVaVacio() {
        XCTAssertEqual(SistemasActividadRules.armar(opcion: "Red y cableado", textoOtro: "lo que sea"), "Red y cableado")
        XCTAssertEqual(SistemasActividadRules.armar(opcion: "", textoOtro: "lo que sea"), "")
    }

    func testOtroSinTextoNoSeConfundeConSinSistema() {
        let valor = SistemasActividadRules.armar(opcion: SistemasActividadRules.opcionOtro, textoOtro: "")
        XCTAssertNotEqual(valor, "")
        XCTAssertTrue(SistemasActividadRules.esOtro(valor))
        XCTAssertEqual(SistemasActividadRules.validar(valor), "Escribe qué sistema es (al menos 3 caracteres)")
        XCTAssertNil(SistemasActividadRules.paraGuardar(valor))
    }

    // MARK: Avisar antes de mandar

    func testValidarPideEntreTresYSesentaCaracteresSoloEnOtro() {
        XCTAssertNil(SistemasActividadRules.validar(nil))
        XCTAssertNil(SistemasActividadRules.validar(""))
        XCTAssertNil(SistemasActividadRules.validar("Cámaras (CCTV)"))
        XCTAssertNil(SistemasActividadRules.validar("Otro: Cercas eléctricas"))
        XCTAssertNil(SistemasActividadRules.validar("Otro: abc"))
        XCTAssertEqual(SistemasActividadRules.validar("Otro: ab"), "Escribe qué sistema es (al menos 3 caracteres)")
        XCTAssertEqual(SistemasActividadRules.validar("Otro"), "Escribe qué sistema es (al menos 3 caracteres)")
        XCTAssertEqual(SistemasActividadRules.validar("Otro…"), "Escribe qué sistema es (al menos 3 caracteres)")
        XCTAssertNil(SistemasActividadRules.validar("Otro: " + String(repeating: "a", count: 60)))
        XCTAssertEqual(SistemasActividadRules.validar("Otro: " + String(repeating: "a", count: 61)), "Máximo 60 caracteres")
    }

    func testValidarUsaLosLimitesQueSeLePasan() {
        XCTAssertEqual(SistemasActividadRules.validar("Otro: abc", minimo: 4, maximo: 40), "Escribe qué sistema es (al menos 4 caracteres)")
        XCTAssertEqual(SistemasActividadRules.validar("Otro: " + String(repeating: "a", count: 41), minimo: 4, maximo: 40), "Máximo 40 caracteres")
    }

    // MARK: Guardar y leer

    func testParaGuardarLimpiaYNoMandaLoVacio() {
        XCTAssertNil(SistemasActividadRules.paraGuardar(nil))
        XCTAssertNil(SistemasActividadRules.paraGuardar("   "))
        XCTAssertEqual(SistemasActividadRules.paraGuardar("  Control de acceso "), "Control de acceso")
        XCTAssertEqual(SistemasActividadRules.paraGuardar("otro:   Cercas   eléctricas"), "Otro: Cercas eléctricas")
    }

    func testVisibleQuitaElPrefijoDelOtro() {
        XCTAssertEqual(SistemasActividadRules.visible("Otro: Cercas eléctricas"), "Cercas eléctricas")
        XCTAssertEqual(SistemasActividadRules.visible("Cámaras (CCTV)"), "Cámaras (CCTV)")
        XCTAssertEqual(SistemasActividadRules.visible("Otro:"), "Otro")
        XCTAssertEqual(SistemasActividadRules.visible(nil), "")
        XCTAssertEqual(SistemasActividadRules.visible("  "), "")
    }

    func testLaOpcionDelSelectorSaleDelValorGuardado() {
        let lista = SistemasActividadRules.respaldo
        XCTAssertEqual(SistemasActividadRules.opcion(de: "Cámaras (CCTV)", lista: lista), "Cámaras (CCTV)")
        XCTAssertEqual(SistemasActividadRules.opcion(de: "cámaras (cctv)", lista: lista), "Cámaras (CCTV)")
        XCTAssertEqual(SistemasActividadRules.opcion(de: "Otro: Cercas", lista: lista), SistemasActividadRules.opcionOtro)
        XCTAssertEqual(SistemasActividadRules.opcion(de: "Algo que ya no está", lista: lista), SistemasActividadRules.opcionOtro)
        XCTAssertEqual(SistemasActividadRules.opcion(de: "", lista: lista), "")
        XCTAssertEqual(SistemasActividadRules.opcion(de: nil, lista: lista), "")
        XCTAssertEqual(SistemasActividadRules.nombreOtro("Otro: Cercas   eléctricas"), "Cercas eléctricas")
        XCTAssertEqual(SistemasActividadRules.nombreOtro("Red y cableado"), "")
    }

    // MARK: «Otro…» de cualquier lista

    func testOtroLibreDeTresASesentaCaracteres() {
        XCTAssertFalse(OtroLibreRules.valido("ab"))
        XCTAssertFalse(OtroLibreRules.valido("   a  "))
        XCTAssertTrue(OtroLibreRules.valido("  a   b  "))
        XCTAssertTrue(OtroLibreRules.valido("abc"))
        XCTAssertTrue(OtroLibreRules.valido(String(repeating: "a", count: 60)))
        XCTAssertFalse(OtroLibreRules.valido(String(repeating: "a", count: 61)))
        XCTAssertEqual(OtroLibreRules.armar("  Poda   de árboles "), "Otro: Poda de árboles")
        XCTAssertNil(OtroLibreRules.armar("ab"))
        XCTAssertEqual(OtroLibreRules.nombre("Otro: Poda de árboles"), "Poda de árboles")
        XCTAssertEqual(OtroLibreRules.nombre("Instalación"), "")
        XCTAssertEqual(OtroLibreRules.nombre(nil), "")
    }

    // MARK: Lo que viaja

    private func cuerpo(sistema: String?) -> CoreActivityCreateBody {
        var body = CoreActivityCreateBody(
            titulo: "Cableado de la planta baja",
            indicaciones: nil,
            prioridad: "Media",
            activityType: "CLIENT",
            ticketType: "INSTALACION",
            ticketTypeCustom: nil,
            workType: "ISSUE",
            projectId: 7001,
            clientId: 4101,
            responsableId: 102,
            tiempoEstimadoMin: 120,
            tiempoMaximoMin: nil,
            fechaInicio: nil,
            fechaEntregaEsperada: nil,
            fechaMaxima: nil,
            evidencePhotoRequired: 4,
            coreKind: "obra",
            assignmentCharge: "ejecucion",
            complejidad: nil,
            complejidadSugerida: nil,
            estatus: "Pendiente",
            creadoPorId: 1
        )
        body.tipoClave = "proyectos.cableado"
        body.sistema = sistema
        return body
    }

    private func claves(_ body: CoreActivityCreateBody) throws -> [String: Any] {
        let data = try JSONEncoder().encode(body)
        return try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func testElAltaMandaElSistemaSoloSiSeEligioUno() throws {
        XCTAssertNil(try claves(cuerpo(sistema: nil))["sistema"])
        XCTAssertEqual(try claves(cuerpo(sistema: "Red y cableado"))["sistema"] as? String, "Red y cableado")
        XCTAssertEqual(try claves(cuerpo(sistema: "Otro: Cercas eléctricas"))["sistema"] as? String, "Otro: Cercas eléctricas")
        XCTAssertEqual(try claves(cuerpo(sistema: "Red y cableado"))["tipoClave"] as? String, "proyectos.cableado")
    }

    func testLasListasYElTableroLeenElSistemaYUnaApiVieja_NoLoTrae() throws {
        let conSistema = """
        {"id":5145,"anNumber":"AN-0145","titulo":"Cableado","sistema":"Otro: Cercas eléctricas"}
        """
        let sinSistema = """
        {"id":5146,"anNumber":"AN-0146","titulo":"Levantamiento"}
        """
        let a = try JSONDecoder().decode(MyActivityItem.self, from: Data(conSistema.utf8))
        let b = try JSONDecoder().decode(MyActivityItem.self, from: Data(sinSistema.utf8))
        XCTAssertEqual(SistemasActividadRules.visible(a.sistema), "Cercas eléctricas")
        XCTAssertNil(b.sistema)
        let tablero = try JSONDecoder().decode(
            TeamBoardHistoryItem.self,
            from: Data(#"{"id":1,"sistema":"Control de acceso"}"#.utf8)
        )
        XCTAssertEqual(tablero.sistema, "Control de acceso")
    }
}
