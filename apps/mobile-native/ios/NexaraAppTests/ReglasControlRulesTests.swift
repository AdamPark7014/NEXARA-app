import XCTest
@testable import NexaraApp

/// Mismos casos que `ReglasControlRulesTest.kt`.
final class ReglasControlRulesTests: XCTestCase {
    private typealias Reglas = ReglasControlRules
    private let zona = TimeZone(secondsFromGMT: -6 * 3600)!
    private let ahora = ISO8601DateFormatter().date(from: "2026-11-30T15:00:00Z")!

    private func resumen(pausa: Bool = false) throws -> ResumenControl {
        try ResumenControl.leer(Data("""
        {"interruptores": {"ok": true, "datos": [
           {"clave": "traslados.exigir_destino", "tipo": "parametro", "titulo": "Pedir de qué proyecto es", "descripcion": "Un traslado no se guarda sin dueño.", "posicion": "activo", "desde": "2026-11-20T18:00:00Z", "alBajar": "Se podrán guardar sin dueño."},
           {"clave": "visibilidad.compartimentada", "tipo": "plataforma", "titulo": "Cada quien ve solo lo suyo", "descripcion": "Cotizaciones y precios.", "posicion": "apagado", "alSubir": "Cada quien ve lo suyo.", "aviso": "Avisa antes."},
           {"clave": "fija.una", "tipo": "fija", "titulo": "Un día por actividad", "descripcion": "Nada dura más.", "posicion": "activo", "desde": "2026-11-20"}
         ]},
         "reglas": {"ok": true, "datos": {"todasApagadas": \(pausa), "reglas": [
           {"clave": "edicion_simultanea", "descripcion": "Avisa si dos editan.", "modo": "aprendizaje", "dias": 14, "desde": "2026-11-01", "listoParaDecidir": true, "total": {"evaluadas": 1200, "choques": 4, "aplicadas": 0}}
         ]}},
         "funciones": {"ok": true, "datos": {"botonRojo": \(pausa), "funciones": [
           {"clave": "piloto.expediente", "titulo": "Historial", "descripcion": "Guarda quién cambió qué.", "posicion": "observar"}
         ]}}}
        """.utf8))
    }

    private func porClave(_ r: ResumenControl) -> [String: Reglas.Regla] {
        Dictionary(uniqueKeysWithValues: Reglas.filas(r, ahora: ahora, zona: zona).map { ($0.clave, $0) })
    }

    func testLasReglasSeJuntanPorEstadoYPrimeroLoQueYaSeDecide() throws {
        let g = Reglas.grupos(Reglas.filas(try resumen(), ahora: ahora, zona: zona))
        XCTAssertEqual(g.map(\.titulo), ["Listas para decidir", "Activas", "Aprendiendo", "Apagadas"])
        XCTAssertEqual(Reglas.detalle(g[0].filas[0]), "14 días cumplidos · Habría actuado 4 veces: 1,200 casos revisados.")
        XCTAssertEqual(Reglas.detalle(g[1].filas[0]), "Desde 20 nov")
        XCTAssertEqual(Reglas.detalle(g[1].filas[1]), "Desde 20 nov")
        XCTAssertFalse(Reglas.faltan(try resumen()))
        XCTAssertTrue(Reglas.faltan(ResumenControl()))
    }

    func testDiceQueCambiaAntesDeMover() throws {
        let f = porClave(try resumen())
        XCTAssertEqual(Reglas.queCambia(try XCTUnwrap(f["traslados.exigir_destino"]), a: .apagado), "Se podrán guardar sin dueño.")
        XCTAssertEqual(Reglas.queCambia(try XCTUnwrap(f["visibilidad.compartimentada"]), a: .activo), "Cada quien ve lo suyo. Avisa antes.")
        XCTAssertEqual(Reglas.queCambia(try XCTUnwrap(f["edicion_simultanea"]), a: .activo), "Empieza a actuar. Avisa si dos editan.")
        XCTAssertEqual(Reglas.queCambia(try XCTUnwrap(f["piloto.expediente"]), a: .apagado), "Deja de hacerlo por completo.")
        XCTAssertEqual(Reglas.queCambia(try XCTUnwrap(f["piloto.expediente"]), a: .observar), "")
    }

    func testEnPausaLasNuevasNoSeMuevenYLasFijasNunca() throws {
        let f = porClave(try resumen(pausa: true))
        XCTAssertEqual(Reglas.porQueFija(try XCTUnwrap(f["edicion_simultanea"]), pausa: true)?.contains("en pausa"), true)
        XCTAssertEqual(Reglas.porQueFija(try XCTUnwrap(f["fija.una"]), pausa: true)?.contains("Siempre está activa"), true)
        XCTAssertNil(Reglas.porQueFija(try XCTUnwrap(f["piloto.expediente"]), pausa: true))
    }

    private func parametros(sin reglas: Set<String> = []) throws -> [String: Reglas.Parametro] {
        let lista = try JSONDecoder().decode([ParametroEmpresa].self, from: Data("""
        [{"clave": "jornada.gracia_min", "etiqueta": "Tolerancia", "ayuda": "Minutos.", "grupo": "Jornada", "tipo": "entero", "porOmision": 15, "min": 0, "max": 60, "unidad": "min", "valor": 20, "esPorOmision": false, "activo": true},
         {"clave": "traslados.pasaje_tarifa", "etiqueta": "Pasaje", "grupo": "Traslados", "tipo": "decimal", "porOmision": 8.5, "min": 0, "max": 200, "unidad": "$", "valor": 8.5, "esPorOmision": true, "activo": true},
         {"clave": "cotizaciones.exigir_destino", "etiqueta": "Exigir", "ayuda": "Con 1, no sale. Con 0 no se exige.", "grupo": "Cotizaciones", "tipo": "entero", "porOmision": 1, "min": 0, "max": 1, "valor": 1, "activo": true},
         {"clave": "asistente.donde", "etiqueta": "Dónde", "grupo": "Asistente", "tipo": "lista", "porOmision": "privado, grupos", "opciones": [{"valor": "privado", "etiqueta": "Chat privado"}, {"valor": "grupos", "etiqueta": "Grupos"}, {"valor": "publico", "etiqueta": "Página"}], "valor": "privado", "esPorOmision": false, "activo": true},
         {"clave": "traslados.exigir_destino", "etiqueta": "Repetido", "grupo": "Traslados", "tipo": "entero", "porOmision": 1, "min": 0, "max": 1, "valor": 1, "activo": true}]
        """.utf8))
        return Dictionary(uniqueKeysWithValues: Reglas.parametros(lista, reglas: reglas).map { ($0.clave, $0) })
    }

    func testLosParametrosSeLeenConSuUnidadYSinRepetirLasReglas() throws {
        let p = try parametros(sin: ["traslados.exigir_destino"])
        XCTAssertEqual(p.count, 4)
        XCTAssertEqual(Reglas.visible(try XCTUnwrap(p["jornada.gracia_min"])), "20 min")
        XCTAssertEqual(Reglas.rango(try XCTUnwrap(p["jornada.gracia_min"])), "De 0 min a 60 min")
        XCTAssertEqual(Reglas.visible(try XCTUnwrap(p["traslados.pasaje_tarifa"])), "$8.50")
        XCTAssertEqual(Reglas.visible(try XCTUnwrap(p["asistente.donde"])), "Chat privado")
        let exigir = try XCTUnwrap(p["cotizaciones.exigir_destino"])
        XCTAssertTrue(exigir.siNo)
        XCTAssertEqual(Reglas.visible(exigir), "Prendido")
        XCTAssertEqual(exigir.ayuda, "Prendido: no sale. Apagado: no se exige.")
    }

    func testAvisaAntesDeMandarLoQueElServidorRechazaria() throws {
        let p = try parametros()
        let gracia = try XCTUnwrap(p["jornada.gracia_min"])
        XCTAssertEqual(Reglas.falta(gracia, "20"), "Sigue igual que antes")
        XCTAssertEqual(Reglas.falta(gracia, "61"), "El máximo es 60 min")
        XCTAssertEqual(Reglas.falta(gracia, "10.5"), "Va sin decimales")
        XCTAssertEqual(Reglas.falta(gracia, "x"), "Escribe un número")
        XCTAssertNil(Reglas.falta(gracia, "10"))
        XCTAssertEqual(Reglas.limpio(try XCTUnwrap(p["traslados.pasaje_tarifa"]), " 9,250 "), "9.25")
        let donde = try XCTUnwrap(p["asistente.donde"])
        XCTAssertEqual(Reglas.falta(donde, ""), "Elige al menos una opción")
        XCTAssertEqual(Reglas.limpio(donde, "publico, privado"), "privado, publico")
    }

    func testLasLlamadasSeCambianSinTocarAQuienLeSuenan() {
        let c = ConfigLlamadas(activo: false, iaRecepcion: true, minuta: true, invitadosPorLink: true, timbreSeg: 20, carriles: ["SOPORTE": [TandaLlamadas(userIds: [3, 4])]])
        let filas = Reglas.llamadas(c)
        XCTAssertEqual(filas.map { Reglas.visible($0) }, ["Apagado", "Prendido", "Prendido", "Prendido", "20 s"])
        XCTAssertFalse(filas.contains(where: \.ajustado))
        let nueva = Reglas.conCambio(c, clave: filas[0].clave, valor: "1")
        XCTAssertEqual(nueva.activo, true)
        XCTAssertEqual(nueva.carriles, c.carriles)
        XCTAssertEqual(Reglas.conCambio(c, clave: filas[4].clave, valor: "30").timbreSeg, 30)
    }

    func testSeEligeAQuienLeSuenaCadaArea() throws {
        let c = ConfigLlamadas(activo: true, carriles: ["SOPORTE": [TandaLlamadas(userIds: [3, 4]), TandaLlamadas(userIds: [5])], "DIRECCION": [TandaLlamadas(userIds: [9])]])
        let v = VistaConfigLlamadas(
            config: c, puedeEditar: true,
            personas: [PersonaDeLlamadas(id: 3, nombre: "Ana", isActive: true), PersonaDeLlamadas(id: 4, nombre: "Beto", isActive: true), PersonaDeLlamadas(id: 5, nombre: "Caro", isActive: false)],
            equipo: [PersonaDeLlamadas(id: 3, nombre: "Ana"), PersonaDeLlamadas(id: 4, nombre: "Beto"), PersonaDeLlamadas(id: 9, nombre: "Dani")]
        )
        let antes = try XCTUnwrap(Reglas.tandas(c, area: "SOPORTE"))
        XCTAssertEqual(Reglas.resumenTandas(v, antes), "Ana y Beto, luego Caro")
        XCTAssertEqual(Reglas.resumenTandas(v, Reglas.tandas(c, area: "COMERCIAL") ?? [[1]]), Reglas.areaSinNadie)
        XCTAssertNil(Reglas.tandas(ConfigLlamadas(), area: "SOPORTE"))
        XCTAssertEqual(Reglas.porAgregar(v, antes).map(\.titulo), ["Dani"])
        XCTAssertEqual(Reglas.faltaTandas(v, antes: antes, ahora: antes), "Quita a Caro: ya no está activo")
        let nuevas = [[3, 4], [9], []]
        XCTAssertNil(Reglas.faltaTandas(v, antes: antes, ahora: nuevas))
        XCTAssertEqual(Reglas.faltaTandas(v, antes: [[3]], ahora: [[3], []]), "Sigue igual que antes")
        let guardada = Reglas.conTandas(c, area: "SOPORTE", tandas: nuevas)
        XCTAssertEqual(guardada.carriles?["SOPORTE"], [TandaLlamadas(userIds: [3, 4]), TandaLlamadas(userIds: [9])])
        XCTAssertEqual(guardada.carriles?["DIRECCION"], c.carriles?["DIRECCION"])
        XCTAssertEqual(guardada.activo, true)
    }

    func testLaCadenaSeEditaYSiempreFirmaAlguien() {
        let f = FlujoFirma(flujo: "viaticos", etiqueta: "Viáticos", esPorOmision: true, pasos: [
            PasoFirma(paso: 1, rolKey: "arquitecto", etiqueta: "Revisión", montoDesde: nil),
            PasoFirma(paso: 2, rolKey: "ceo", etiqueta: "Autorización", montoDesde: 5000),
        ])
        XCTAssertEqual(Reglas.resumenFirma(f.pasos), "Encargado de Obra, luego CEO")
        let pasos = Reglas.pasos(f)
        XCTAssertNil(Reglas.faltaFirma(pasos))
        XCTAssertEqual(Reglas.mover(pasos, 0, 1).map(\.rol), ["ceo", "arquitecto"])
        XCTAssertEqual(Reglas.mover(pasos, 0, -1), pasos)
        var sinNombre = pasos[0]
        sinNombre.nombre = " "
        XCTAssertEqual(Reglas.faltaFirma([sinNombre]), "El paso 1 necesita un nombre")
        XCTAssertEqual(Reglas.faltaFirma([pasos[1]])?.contains("sin monto"), true)
        XCTAssertEqual(Reglas.cuerpo(pasos)[1].montoDesde, 5000)
        XCTAssertFalse(Reglas.rolesPara("viaticos").contains { $0.id == "coord_admin" })
        XCTAssertTrue(Reglas.rolesPara("multas").contains { $0.id == "coord_admin" })
    }

    func testNadaDeEstoSeEncolaSinConexion() {
        for ruta in ["control/ajuste", "parametros/jornada.entrada", "reglas-aprobacion/viaticos", "llamadas/config"] {
            XCTAssertTrue(ApiClient.isNeverQueued(path: ruta), ruta)
        }
    }
}
