import XCTest
@testable import NexaraApp

/// Altas, bajas, incidencias, medidas y cargos (24-12-2026). Mismos casos que Android `PersonalRulesTest`.
final class PersonalRulesTests: XCTestCase {
    func testDiaInicialEsHoySoloEnSuSemana() {
        XCTAssertEqual(PersonalRules.diaInicial(semana: "2026-12-21", hoy: "2026-12-24"), "2026-12-24")
        XCTAssertEqual(PersonalRules.diaInicial(semana: "2026-12-14", hoy: "2026-12-24"), "2026-12-14")
        XCTAssertEqual(PersonalRules.diaInicial(semana: "2026-12-21", hoy: "2026-12-27"), "2026-12-27")
    }

    func testNumeroQuitaPesosYComas() {
        XCTAssertEqual(PersonalRules.numero("$1,250.5"), "1250.5")
        XCTAssertEqual(PersonalRules.numero(" 2 "), "2")
        XCTAssertNil(PersonalRules.numero("-5"))
        XCTAssertNil(PersonalRules.numero("1.234"))
        XCTAssertNil(PersonalRules.numero(""))
    }

    func testIncidenciaDiceQueFalta() {
        XCTAssertEqual(PersonalRules.faltaIncidencia(persona: nil, concepto: "Llegó tarde", monto: "", cantidad: ""), "Elige a la persona")
        XCTAssertEqual(PersonalRules.faltaIncidencia(persona: 1, concepto: " a ", monto: "", cantidad: ""), "Escribe el concepto")
        XCTAssertEqual(PersonalRules.faltaIncidencia(persona: 1, concepto: "Llegó tarde", monto: "mil", cantidad: ""), "Revisa el monto")
        XCTAssertNil(PersonalRules.faltaIncidencia(persona: 1, concepto: "Llegó tarde", monto: "", cantidad: "2"))
    }

    func testTotalesPorPersonaSinLoCancelado() {
        func r(_ id: Int, _ nombre: String?, _ tipo: String, _ estado: String = "REGISTRADA") -> IncidenciaPersonal {
            IncidenciaPersonal(id: id, userId: 7, tipo: tipo, estado: estado, user: EmpleadoRef(id: 7, nombre: nombre))
        }
        let t = PersonalRules.totales([
            r(1, "Omar", "RETARDO"), r(2, "Ana", "BONO"), r(3, "Omar", "BONO"), r(4, "Omar", "RETARDO"), r(5, "Ana", "FALTA_JUSTIFICADA", "CANCELADA"),
        ])
        XCTAssertEqual(t.map { "\($0.nombre): \($0.cuenta)" }, ["Ana: Bono × 1", "Omar: Retardo × 2 · Bono × 1"])
    }

    func testPasosDeUnaMedida() {
        XCTAssertEqual(PersonalRules.siguiente(estado: "BORRADOR", tipo: "AMONESTACION_VERBAL", avisoReglamento: nil)?.estado, "NOTIFICADA")
        XCTAssertEqual(PersonalRules.siguiente(estado: "NOTIFICADA", tipo: "SUSPENSION", avisoReglamento: nil)?.pideHoja, true)
        XCTAssertNil(PersonalRules.siguiente(estado: "BORRADOR", tipo: "SUSPENSION", avisoReglamento: "Falta el reglamento"))
        XCTAssertNil(PersonalRules.siguiente(estado: "CERRADA", tipo: "SUSPENSION", avisoReglamento: nil))
        XCTAssertTrue(PersonalRules.puedeAnularse("FIRMADA"))
        XCTAssertFalse(PersonalRules.puedeAnularse("ANULADA"))
        XCTAssertFalse(PersonalRules.puedeAnularse("CERRADA"))
    }

    func testCargoPideTodoLoDeLaLey() {
        func falta(_ centavos: Int?, _ evidencia: Bool, _ descargo: String = "Se cayó") -> String? {
            PersonalRules.faltaCargo(persona: 1, centavos: centavos, hechos: "Se perdió un taladro", actividad: 3, descargo: descargo, hayEvidencia: evidencia)
        }
        XCTAssertEqual(falta(0, true), "Escribe el monto")
        XCTAssertEqual(falta(100, false), "Agrega la foto o el PDF")
        XCTAssertEqual(falta(100, true, " "), "Escribe lo que dice la persona")
        XCTAssertNil(falta(100, true))
    }

    func testAltaYEdicion() {
        func falta(correo: String? = "ana@ejemplo.mx", telefono: String = "222 123 4567", rol: String? = "tecnico", contrasena: String? = "Prueba2345") -> String? {
            PersonalRules.faltaPersona(nombre: "Ana Ruiz", correo: correo, telefono: telefono, telefonoObligatorio: true, rol: rol, contrasena: contrasena)
        }
        XCTAssertNil(falta())
        XCTAssertEqual(falta(correo: "ana@ejemplo"), "Escribe un correo válido")
        XCTAssertEqual(falta(telefono: ""), "Escribe el teléfono")
        XCTAssertEqual(falta(telefono: "12345"), "El teléfono lleva 10 dígitos")
        XCTAssertEqual(falta(rol: nil), "Elige el tipo de usuario")
        XCTAssertEqual(falta(contrasena: "solo-letras"), "La contraseña lleva 8 caracteres, con letras y números")
        XCTAssertNil(falta(correo: nil, rol: nil, contrasena: nil))
    }

    func testContrasenaGeneradaCumpleYNoSeRepite() {
        let varias = (0..<50).map { _ in PersonalRules.generarContrasena() }
        XCTAssertTrue(varias.allSatisfy { $0.count == 14 && PersonalRules.contrasenaValida($0) })
        XCTAssertTrue(varias.allSatisfy { $0.range(of: "[0O1lI]", options: .regularExpression) == nil })
        XCTAssertEqual(Set(varias).count, 50)
    }

    func testBajaYaAutorizadaPideExplicacion() {
        XCTAssertNil(PersonalRules.faltaBaja(yaAutorizada: false, justificacion: ""))
        XCTAssertNotNil(PersonalRules.faltaBaja(yaAutorizada: true, justificacion: "sí"))
        XCTAssertNil(PersonalRules.faltaBaja(yaAutorizada: true, justificacion: "Lo autorizó dirección hoy"))
    }

    func testNombresLegibles() {
        XCTAssertEqual(PersonalRules.estado("EN_COBRO"), "En prenómina")
        XCTAssertEqual(PersonalRules.estado("ALGO_NUEVO"), "Algo nuevo")
        XCTAssertEqual(PersonalRules.etiqueta(PersonalRules.medidas, "SUSPENSION"), "Suspensión")
    }

    func testNadaDePersonalEsperaEnLaCola() {
        for ruta in ["users/delegated", "users/delegated/5/activo", "users/5/unlock", "users/bajas", "hr/incidencias", "hr/archivos", "hr/cargos-perdida/3/decidir"] {
            XCTAssertTrue(ApiClient.isNeverQueued(path: ruta), ruta)
        }
    }

    // MARK: Qué puede ver (25-12-2026)

    private let tiposConPartes = [
        TipoPersona(roleKey: "arquitecto", etiqueta: "Arquitecto", partes: ["erp-proyectos", "erp-videovigilancia"]),
        TipoPersona(roleKey: "ing_campo", etiqueta: "Instalador", partes: ["erp-vehiculos"]),
    ]

    func testAlCambiarDeTipoSeOlvidaLoQueElNuevoNoTrae() {
        let ocultas = ["erp-videovigilancia", "erp-vehiculos"]
        XCTAssertEqual(PersonalRules.soloDelTipo(tiposConPartes, "arquitecto", ocultas), ["erp-videovigilancia"])
        XCTAssertEqual(PersonalRules.soloDelTipo(tiposConPartes, "ing_campo", ocultas), ["erp-vehiculos"])
        XCTAssertEqual(PersonalRules.soloDelTipo(tiposConPartes, nil, ocultas), [])
    }

    func testCadaInterruptorQuitaORegresaUnaParte() {
        XCTAssertEqual(PersonalRules.conParte(["a"], "b", ve: false), ["a", "b"])
        XCTAssertEqual(PersonalRules.conParte(["a", "b"], "b", ve: false), ["a", "b"])
        XCTAssertEqual(PersonalRules.conParte(["a", "b"], "b", ve: true), ["a"])
        XCTAssertEqual(PersonalRules.cuantoVe(suyas: 14, quitadas: 0), "Todo lo de su puesto")
        XCTAssertEqual(PersonalRules.cuantoVe(suyas: 14, quitadas: 1), "13 de 14")
    }

    func testLaListaVaciaViajaComoNinguna() {
        XCTAssertEqual(PersonalRules.ocultasParaApi([]), "ninguna")
        XCTAssertEqual(PersonalRules.ocultasParaApi(["a", "b"]), "a,b")
    }

    func testUnPedidoVacioNoSeMandaYUnoLargoSeCorta() {
        XCTAssertNil(PersonalRules.pedidoDePerfil("  a "))
        XCTAssertEqual(PersonalRules.pedidoDePerfil(" un arquitecto "), "un arquitecto")
        XCTAssertEqual(PersonalRules.pedidoDePerfil(String(repeating: "a", count: 5_000))?.count, PersonalRules.maxPedido)
    }
}
