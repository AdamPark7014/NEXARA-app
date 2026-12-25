import XCTest
@testable import NexaraApp

// MARK: - Pruebas del Centro de control (lectura del resumen y frases)
//
// Mismas expectativas que `ControlRulesTest.kt` de Android y `apps/web/lib/control-api.spec.ts`: si una cambia,
// cambian las tres. Zona fija (GMT-6) para que no dependa del simulador. Escritas sin Mac (30-11-2026); las corre
// el trabajo «iOS · pruebas unitarias» del CI.

final class ControlRulesTests: XCTestCase {

    private let zona = TimeZone(secondsFromGMT: -6 * 3600)!
    private let ahora = ISO8601DateFormatter().date(from: "2026-11-30T15:00:00Z")! // 30 nov, 09:00 en México

    private let json = """
    {
      "generadoAt": "2026-11-30T15:00:00Z",
      "hallazgos": {"ok": true, "datos": {"modo": "activo", "revisadoAt": "2026-11-30T13:40:00Z", "sinDato": 1, "reglas": [
        {"id": "R12", "area": "asistencia", "debe": "Toda jornada cerrada tiene salida", "pasa": "3 jornadas no coinciden con sus checadas", "importante": false, "estado": "rota", "rotos": 3, "hayMas": false, "abiertos": 3, "desde": "2026-11-29T13:40:00.000Z"},
        {"id": "R2", "area": "dinero", "debe": "Todo pago tiene comprobante", "importante": true, "estado": "rota", "rotos": 50, "hayMas": true, "desde": null, "muestra": [{"id": 41, "ruta": "/erp/finance/expenses?highlight=41"}, {"id": 7, "ruta": "/erp/hr/7"}, {"id": 5, "ruta": null}]},
        {"id": "R3", "area": "ventas", "debe": "Toda cotización tiene cliente", "importante": true, "estado": "ok", "rotos": 0}
      ]}},
      "reglas": {"ok": true, "datos": {"todasApagadas": false, "reglas": [
        {"clave": "idempotencia_checada", "modo": "aprendizaje", "dias": 14, "desde": "2026-11-29", "listoParaDecidir": false, "total": {"evaluadas": 0, "choques": 0, "aplicadas": 0}},
        {"clave": "edicion_simultanea", "modo": "aprendizaje", "dias": 14, "desde": "2026-11-01", "listoParaDecidir": true, "total": {"evaluadas": 1200, "choques": 4, "aplicadas": 0}},
        {"clave": "otra", "descripcion": "Regla futura", "modo": "activa", "total": {"evaluadas": 9, "choques": 0, "aplicadas": 1}}
      ]}},
      "escalacion": {"ok": true, "datos": {"modo": "observar", "config": {"horasAviso": 8, "horasSuperior": 24},
        "fuentes": [{"fuente": "evidencia", "avisa": true}, {"fuente": "pago", "avisa": false}],
        "atoradas": [
          {"fuente": "evidencia", "id": 1, "titulo": "Evidencia de la actividad #812", "ruta": "/erp/pizarra?vista=revision", "horasHabiles": 30.04, "alertas": ["sin_aprobador"]},
          {"fuente": "evidencia", "id": 2, "horasHabiles": 3},
          {"fuente": "pago", "id": 9, "titulo": "Pago #9", "ruta": "/erp/finance/employee-payments", "horasHabiles": 12}
        ]}},
      "salud": {"ok": true, "datos": {"ia": {"estado": "rojo", "detalle": "la llave da 401"}, "disco": {"estado": "ok", "detalle": "81 % usado"}, "nuevo": {"estado": "aviso"}}},
      "funciones": {"ok": true, "datos": {"botonRojo": false, "funciones": [{"clave": "piloto.reglas_conteos", "titulo": "Contar reglas", "posicion": "activo"}]}},
      "pendientes": {"ok": false, "error": "Se tardó demasiado"}
    }
    """

    private func leer() throws -> ResumenControl {
        try ResumenControl.leer(Data(json.utf8))
    }

    func testUnBloqueCaidoNoTumbaALosDemas() throws {
        let r = try leer()
        guard case .caido(let e) = ControlRules.bloque(r.pendientes) else { return XCTFail("pendientes debía venir caído") }
        XCTAssertEqual(e, "Se tardó demasiado")
        XCTAssertNotNil(ControlRules.bloque(r.hallazgos).datos)
        let nada: SeccionControl<[DecisionPendiente]>? = nil
        guard case .caido(let generico) = ControlRules.bloque(nada) else { return XCTFail() }
        XCTAssertEqual(generico, ControlRules.bloqueIlegible)
    }

    func testHallazgosVanImportantesPrimeroYConSuFecha() throws {
        let h = ControlRules.hallazgos(try XCTUnwrap(ControlRules.bloque(try leer().hallazgos).datos), ahora: ahora, zona: zona)
        XCTAssertEqual(h.filas.map(\.id), ["R2", "R12"])
        XCTAssertEqual(h.filas[0].registros, "50+")
        XCTAssertEqual(h.filas[0].area, "Dinero")
        XCTAssertEqual(h.filas[0].hace, "")
        XCTAssertEqual(h.filas[0].titulo, "Todo pago tiene comprobante")
        // Lo que pasa, no lo que debería pasar; el número va en la frase.
        XCTAssertEqual(h.filas[1].titulo, "3 jornadas no coinciden con sus checadas")
        XCTAssertEqual(h.filas[1].registros, "")
        XCTAssertEqual(h.filas[1].desde, "29 nov")
        XCTAssertEqual(h.filas[1].hace, "sin corregir desde ayer")
        XCTAssertEqual(h.reglas, 3)
        XCTAssertEqual(h.importantes, 1)
    }

    func testReglasDicenLoQueHabrianHecho() throws {
        let g = ControlRules.reglas(try XCTUnwrap(ControlRules.bloque(try leer().reglas).datos), ahora: ahora, zona: zona)
        XCTAssertEqual(g.filas[0].cuenta, "todavía no hay nada contado")
        XCTAssertEqual(g.filas[0].avance, "1 de 14 días")
        XCTAssertEqual(g.filas[1].cuenta, "habría actuado 4 veces")
        XCTAssertEqual(g.filas[1].avance, "14 días cumplidos")
        XCTAssertTrue(g.filas[1].lista)
        XCTAssertEqual(g.filas[2].cuenta, "actuó 1 vez")
        XCTAssertEqual(g.filas[2].titulo, "Regla futura")
        XCTAssertEqual(g.aprendiendo, 2)
        XCTAssertEqual(g.listas, 1)
        XCTAssertEqual(ControlRules.miles(1200), "1,200")
    }

    func testAtoradasSeAgrupanYLaMasViejaVaPrimero() throws {
        let a = ControlRules.atoradas(try XCTUnwrap(ControlRules.bloque(try leer().escalacion).datos))
        XCTAssertEqual(a.grupos.map(\.fuente), ["evidencia", "pago"])
        XCTAssertEqual(a.grupos[0].titulo, "2 evidencias esperan revisión")
        XCTAssertEqual(a.grupos[0].nota, "La más vieja lleva más de 1 día · nadie tiene asignado aprobarla")
        XCTAssertEqual(a.grupos[0].horas, [3.0, 30.0])
        XCTAssertTrue(a.grupos[1].soloSeCuenta)
        XCTAssertEqual(a.grupos[1].titulo, "Un pago sigue sin aprobar")
        XCTAssertFalse(a.avisa)
        XCTAssertEqual(a.total, 3)
        XCTAssertEqual(ControlRules.llevaTexto(0.4), "menos de 1 h")
        XCTAssertEqual(ControlRules.llevaTexto(12.46), "12 h")
        XCTAssertEqual(ControlRules.llevaTexto(75), "más de 3 días")
    }

    func testCadaFilaEnsenaSusCasosYSoloAbreLoQueLaAppTiene() throws {
        let r = try leer()
        let a = ControlRules.atoradas(try XCTUnwrap(ControlRules.bloque(r.escalacion).datos))
        // La evidencia 2 no trae título (API anterior): no se inventa.
        XCTAssertEqual(a.grupos[0].casos.map(\.titulo), ["Evidencia de la actividad #812"])
        XCTAssertEqual(a.grupos[0].casos.first?.detalle, "Lleva más de 1 día")
        XCTAssertEqual(a.grupos[0].casos.first?.ruta, "/erp/actividades/812/evidencias")
        XCTAssertEqual(a.grupos[1].casos.first?.ruta, "/erp/finance/employee-payments")
        let h = ControlRules.hallazgos(try XCTUnwrap(ControlRules.bloque(r.hallazgos).datos), ahora: ahora, zona: zona)
        XCTAssertEqual(h.filas[0].casos.map(\.titulo), ["Gasto #41", "Persona #7", "Registro #5"])
        XCTAssertEqual(h.filas[0].casos.map(\.ruta), ["/erp/finance/expenses?highlight=41", nil, nil])
        XCTAssertTrue(h.filas[1].casos.isEmpty)
        let salud = ControlRules.resumenSalud(ControlRules.salud(try XCTUnwrap(ControlRules.bloque(r.salud).datos)))
        XCTAssertEqual(salud.texto, "1 con falla")
        XCTAssertTrue(salud.alerta)
        let auto = ControlRules.automaticas(r, ahora: ahora, zona: zona)
        XCTAssertEqual(auto.first?.titulo, "Contar reglas")
        XCTAssertEqual(auto.first?.detalle, "Activo")
        XCTAssertEqual(auto[1].detalle, "En prueba · 1 de 14 días · todavía no hay nada contado")
    }

    func testLasLigasDeGastosYNominaAbrenSuModulo() {
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/finance/expenses?highlight=1"), .core(CoreLink(module: .actividades, extra: .gastos)))
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/finance/employee-payments"), .core(CoreLink(module: .actividades, extra: .pagosEmpleados)))
    }

    func testSaludPoneLoMaloArribaYSoloLoConocido() throws {
        let s = ControlRules.salud(try XCTUnwrap(ControlRules.bloque(try leer().salud).datos))
        XCTAssertEqual(s.map(\.id), ["ia", "disco"])
        XCTAssertEqual(s[0].palabra, "Mal")
        XCTAssertEqual(s[0].detalle, "La llave da 401.")
        XCTAssertEqual(s[1].palabra, "Bien")
    }

    func testTresPreguntasConUnBloqueCaido() throws {
        let t = ControlRules.tres(try leer(), ahora: ahora, zona: zona)
        XCTAssertEqual(t.encontro?.cifra, "2")
        XCTAssertEqual(t.encontro?.detalle, "1 importante")
        XCTAssertEqual(t.encontro?.alerta, true)
        XCTAssertEqual(t.hizo?.cifra, "1")
        XCTAssertEqual(t.hizo?.detalle, "1 lista para activar")
        // Pendientes no llegó: cuenta solo las atoradas.
        XCTAssertEqual(t.espera?.cifra, "3")
        XCTAssertEqual(t.espera?.detalle, "3 detenidas")
    }

    func testFechasYPalabras() throws {
        let f = ISO8601DateFormatter()
        XCTAssertEqual(ControlRules.horaCorta(ahora, zona: zona), "09:00")
        XCTAssertEqual(ControlRules.horaCorta(f.date(from: "2026-11-30T18:05:00Z"), zona: zona), "12:05")
        XCTAssertEqual(ControlRules.diaCorto(ahora, ahora: ahora, zona: zona), "30 nov")
        XCTAssertEqual(ControlRules.diaCorto(f.date(from: "2027-01-03T18:00:00Z"), ahora: ahora, zona: zona), "3 ene 2027")
        XCTAssertEqual(ControlRules.palabraPosicion("observar"), "Observar")
        XCTAssertEqual(ControlRules.palabraPosicion("raro"), "Apagado")
        XCTAssertEqual(ControlRules.desdeDia("2026-11-29"), "desde el 29 nov")
        XCTAssertEqual(ControlRules.desdeDia(nil), "")
        XCTAssertFalse(ControlRules.botonRojo(try leer()))
        XCTAssertNil(ControlRules.instante("no es fecha"))
        XCTAssertNotNil(ControlRules.instante("2026-11-29T13:40:00.000Z"))
    }

    func testUnaApiViejaSinCamposNoTumbaLaPantalla() throws {
        let t = ControlRules.tres(try ResumenControl.leer(Data("{}".utf8)), ahora: ahora, zona: zona)
        XCTAssertNil(t.encontro)
        XCTAssertNil(t.hizo)
        XCTAssertNil(t.espera)
    }

    func testSoloLaPlataformaLoVe() {
        XCTAssertTrue(CoreExtraDestination.tienePantallaNativa(.control))
        XCTAssertFalse(CoreNavigation.permitePorRol(.control, esDireccion: true, esRh: true))
        XCTAssertEqual(CoreExtraModule.control.webPath, "/erp/control")
    }
}
