import XCTest
@testable import NexaraApp

/// Las preguntas de la IA una por una, con las mismas reglas que la web (`asistente-ia-modulos.spec.ts`) y Android.
final class ModulosIaRulesTests: XCTestCase {
    private let sistema = AsistentePregunta(
        clave: "sistema", texto: "¿Qué sistema es?", opciones: ["CCTV", "Accesos"], obligatoria: true, indices: [0],
        titulo: "Sistema", entrada: "opciones", frase: "Es de {r}"
    )
    private let cantidad = AsistentePregunta(
        clave: "cantidad", texto: "¿Cuántas cámaras?", opciones: [], obligatoria: false, indices: [0], titulo: "Cantidad", entrada: "numero"
    )
    private let lugar = AsistentePregunta(
        clave: "lugar", texto: "¿Dónde es?", opciones: ["Sin traslado"], obligatoria: false, indices: [0]
    )
    private var todas: [AsistentePregunta] { [sistema, cantidad, lugar] }

    func testSeSabeComoSeContestaAunqueLaApiSeaAnterior() {
        XCTAssertEqual(ModulosIaRules.entrada(de: cantidad), .numero)
        XCTAssertEqual(ModulosIaRules.entrada(de: lugar), .opciones)
        // Si dice «opciones» pero no trae ninguna, se escribe.
        let vacia = AsistentePregunta(clave: "otra", texto: "¿?", opciones: [], obligatoria: true, indices: [0], entrada: "opciones")
        XCTAssertEqual(ModulosIaRules.entrada(de: vacia), .texto)
        // Con una sola opción, el campo para escribir ya sale abierto.
        XCTAssertTrue(ModulosIaRules.campoAbierto(lugar))
        XCTAssertFalse(ModulosIaRules.campoAbierto(sistema))
        XCTAssertFalse(ModulosIaRules.campoAbierto(cantidad))
        XCTAssertEqual(ModulosIaRules.titulo(de: lugar), "Lugar")
        XCTAssertEqual(ModulosIaRules.titulo(de: vacia), "Dato")
    }

    func testLoOpcionalSeDiceOpcional() {
        XCTAssertEqual(ModulosIaRules.tituloDeFaltantes(todas), "Me falta un dato y 2 opcionales")
        XCTAssertEqual(ModulosIaRules.tituloDeFaltantes([sistema, lugar]), "Me falta un dato y 1 opcional")
        XCTAssertEqual(ModulosIaRules.tituloDeFaltantes([sistema]), "Me falta un dato")
        XCTAssertEqual(ModulosIaRules.tituloDeFaltantes([cantidad, lugar]), "2 datos opcionales")
        XCTAssertEqual(ModulosIaRules.tituloDeFaltantes([lugar]), "1 dato opcional")
    }

    func testLoObligatorioNoSeSaltaYEnviarSaleAlFinal() {
        XCTAssertFalse(ModulosIaRules.sePuedeMandar(todas, [cantidad.id: .dicha("4")]))
        XCTAssertTrue(ModulosIaRules.sePuedeMandar(todas, [sistema.id: .dicha("CCTV")]))
        XCTAssertFalse(ModulosIaRules.esFinal(todas, actual: 0, [sistema.id: .dicha("CCTV")]))
        XCTAssertTrue(ModulosIaRules.esFinal(todas, actual: 2, [sistema.id: .dicha("CCTV"), cantidad.id: .saltada]))
        XCTAssertTrue(ModulosIaRules.quedaPendiente(todas, [sistema.id: .dicha(" "), cantidad.id: .saltada, lugar.id: .saltada]))
        XCTAssertFalse(ModulosIaRules.quedaPendiente(todas, [sistema.id: .dicha("CCTV"), cantidad.id: .saltada, lugar.id: .saltada]))
        XCTAssertFalse(ModulosIaRules.sePuedeMandar([lugar], [lugar.id: .saltada]))
    }

    func testVaALaSiguienteSinContestarYLuegoALasDeAtras() {
        XCTAssertEqual(ModulosIaRules.siguiente(todas, desde: 0, [sistema.id: .dicha("CCTV"), cantidad.id: .saltada]), 2)
        XCTAssertEqual(ModulosIaRules.siguiente(todas, desde: 2, [lugar.id: .dicha("Sin traslado"), cantidad.id: .dicha("4")]), 0)
        XCTAssertEqual(ModulosIaRules.siguiente([lugar], desde: 0, [lugar.id: .saltada]), 0)
    }

    func testCadaRespuestaSeEntiendeSola() {
        XCTAssertEqual(
            ModulosIaRules.componer(todas, [sistema.id: .dicha(" CCTV "), cantidad.id: .dicha("4"), lugar.id: .dicha("Sin traslado")]),
            "Es de CCTV\nCantidad: 4\nSin traslado"
        )
        XCTAssertEqual(ModulosIaRules.componer([lugar], [lugar.id: .dicha("En el acceso  norte")]), "En el acceso norte")
        let otro = AsistentePregunta(clave: "lugar", texto: "¿Dónde es la otra?", opciones: ["Sin traslado"], obligatoria: false, indices: [1])
        XCTAssertEqual(ModulosIaRules.componer([lugar, otro], [otro.id: .dicha("Sin traslado")]), "En la 2: Sin traslado")
        XCTAssertEqual(ModulosIaRules.omitidas(todas, [sistema.id: .dicha("CCTV")]), [cantidad.id, lugar.id])
    }

    func testLoEscritoEnLaCajaNoSePierdeNiSeRepite() {
        XCTAssertEqual(ModulosIaRules.conLoEscrito(" ", respuestas: "CCTV"), "CCTV")
        XCTAssertEqual(ModulosIaRules.conLoEscrito("es el jueves", respuestas: "CCTV"), "CCTV\nes el jueves")
        XCTAssertEqual(ModulosIaRules.conLoEscrito("CCTV\nes el jueves", respuestas: "CCTV"), "CCTV\nes el jueves")
        XCTAssertEqual(ModulosIaRules.cantidadEscrita("0a120"), "120")
        XCTAssertEqual(ModulosIaRules.cantidadEscrita("99999"), "9999")
    }
}

/// Lo propio de cada rol al asignarse una actividad (24-12-2026): los técnicos solo veían «Tarea».
final class LoPropioDeCadaRolTests: XCTestCase {
    private func sesion(_ rol: String) -> SessionUser {
        var s = SessionUser(
            id: "1", nombre: "Prueba", email: "prueba@nexara.test", role: nil, department: nil,
            token: "t", permissions: [], isSuperAdmin: false, isClient: false, isBranchUser: false,
            clientId: nil, branchId: nil
        )
        s.roleKey = rol
        return s
    }

    func testElTecnicoPuedeRegistrarLoDeSuTrabajo() {
        let campo = CoreActivityRules.kindsForSelf(sesion("ing_campo"))
        XCTAssertTrue(campo.contains(.tarea) && campo.contains(.proyecto) && campo.contains(.obra))
        let soporte = CoreActivityRules.kindsForSelf(sesion("ing_soporte"))
        XCTAssertTrue(soporte.contains(.proyecto) && soporte.contains(.servicio))
        XCTAssertTrue(CoreActivityRules.kindsForSelf(sesion("vendedor")).contains(.comercial))
        XCTAssertEqual(
            CoreActivityRules.kindsForAssignment(creator: sesion("ing_campo"), targetEmail: "PRUEBA@nexara.test"), campo
        )
    }
}
