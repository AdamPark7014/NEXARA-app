import XCTest
@testable import NexaraApp

/// La @ como en WhatsApp (27-12-2026). Paridad Android `ChatArrobaTest`.
final class ChatArrobaTests: XCTestCase {
    private let gente = [
        ChatMencionable(id: 9, nombre: "José Ruiz", enGrupo: false),
        ChatMencionable(id: 3, nombre: "Ana López", puesto: "Soporte"),
        ChatMencionable(id: 5, nombre: "Luis Ángel Pérez"),
    ]

    func testConLaArrobaSolaSalenTodosYNexiPrimero() {
        XCTAssertEqual(ChatArroba.consulta("Hola @", cursor: 6), ChatArroba.Consulta(inicio: 5, fin: 6, texto: ""))
        XCTAssertEqual(ChatArroba.sugerencias("", personas: gente, conNexi: true).map(\.id), [0, 3, 5, 9])
        // En un directo o en un hilo no se ofrece Nexi.
        XCTAssertEqual(ChatArroba.sugerencias("", personas: gente, conNexi: false).map(\.id), [3, 5, 9])
    }

    func testBuscaPorCualquierNombreSinAcentos() {
        XCTAssertEqual(ChatArroba.sugerencias("angel", personas: gente, conNexi: true).map(\.id), [5])
        XCTAssertEqual(ChatArroba.sugerencias("jose", personas: gente, conNexi: true).first?.detalle, "No está en el grupo")
        XCTAssertEqual(ChatArroba.sugerencias("ia", personas: gente, conNexi: true).map(\.id), [0])
        XCTAssertTrue(ChatArroba.sugerencias("zzz", personas: gente, conNexi: true).isEmpty)
    }

    func testUnCorreoYAlguienYaElegidoNoAbrenLaLista() {
        XCTAssertNil(ChatArroba.consulta("ana@nexara", cursor: 10))
        XCTAssertNil(ChatArroba.consulta("hola", cursor: 4))
        let ana = ChatMarkup.MencionBorrador(visible: "@Ana López", token: "[@Ana López](user:3)")
        XCTAssertNil(ChatArroba.consulta("@Ana López revisa", cursor: 17, menciones: [ana]))
    }

    func testElegirCambiaLoEscritoPorElNombre() throws {
        let texto = "Oye @an revisa"
        let consulta = try XCTUnwrap(ChatArroba.consulta(texto, cursor: 7))
        let ana = try XCTUnwrap(ChatArroba.sugerencias(consulta.texto, personas: gente, conNexi: false).first { $0.id == 3 })
        XCTAssertEqual(ChatArroba.poner(texto, consulta, ana), "Oye @Ana López revisa")
        XCTAssertEqual(ana.mencion.token, "[@Ana López](user:3)")
        XCTAssertEqual(ChatArroba.nexi.mencion.token, "[@Nexi](user:0)")
    }

    func testElCursorSaleDeLoQueCambio() {
        XCTAssertEqual(ChatArroba.cursor(antes: "Hola equipo", ahora: "Hola @equipo"), 6)
        XCTAssertEqual(ChatArroba.cursor(antes: "Hola", ahora: "Hola @"), 6)
        XCTAssertEqual(ChatArroba.cursor(antes: "@an", ahora: "@a"), 2)
        XCTAssertEqual(ChatArroba.empezar("Hola"), "Hola @")
        XCTAssertEqual(ChatArroba.empezar(""), "@")
    }

    func testSoloUnaPersonaTieneFicha() {
        XCTAssertEqual(ChatArroba.idDePersona("user:7"), 7)
        XCTAssertNil(ChatArroba.idDePersona("user:0"))
        XCTAssertNil(ChatArroba.idDePersona("/erp/actividades/7"))
    }

    func testLaInfoDelMensajeAgrupaSinGruposVacios() {
        let lecturas = ChatLecturas(raw: [
            "seen": [["id": 3, "nombre": "Ana", "readAt": "2026-12-27T16:00:00.000Z"]],
            "pending": [["id": 5, "nombre": "Luis", "delivered": true]],
        ])
        XCTAssertEqual(lecturas.grupos.map(\.titulo), ["Lo vieron", "Les llegó, no lo han visto"])
    }

    func testElAvisoDelGrupoYQuienSePuedeQuitarVienenDeLaApi() {
        XCTAssertTrue(ChatMessageRow(raw: ["id": 1, "kind": "SYSTEM", "body": "Ana agregó a Luis"]).esAviso)
        XCTAssertFalse(ChatMessageRow(raw: ["id": 2, "kind": "TEXT"]).esAviso)
        let miembro = ChatChannelMemberRow(raw: ["id": 5, "nombre": "Luis", "role": "member", "sePuedeQuitar": true])
        XCTAssertTrue(miembro.sePuedeQuitar)
        XCTAssertFalse(miembro.creoElGrupo)
        XCTAssertFalse(ChatLigas.pestanas.contains { $0.kind == "USER" })
    }
}
