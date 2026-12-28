import XCTest
@testable import NexaraApp

/// Menciones como WhatsApp (Adam, 12-12-2026). Paridad Android `ChatMencionesBorradorTest`.
final class ChatMencionesBorradorTests: XCTestCase {
    func testElBorradorEnsenaSoloElNombre() {
        let r = ChatMarkup.agregar(token: "[@Ana López](user:3)", a: "Hola")
        XCTAssertEqual(r.texto, "Hola @Ana López ")
        XCTAssertEqual(r.mencion.visible, "@Ana López")
        XCTAssertEqual(ChatMarkup.visible(token: "[AN-0015 · Cámaras](/erp/actividades/20)"), "AN-0015 · Cámaras")
    }

    func testAlEnviarVaElCodigoEnSuLugar() {
        let a = ChatMarkup.agregar(token: "[@Ana](user:3)", a: "")
        let b = ChatMarkup.agregar(token: "[AN-1 · Rack](/erp/actividades/9)", a: a.texto + "revisa")
        XCTAssertEqual(
            ChatMarkup.aMarkdown(b.texto + "porfa", [a.mencion, b.mencion]),
            "[@Ana](user:3) revisa [AN-1 · Rack](/erp/actividades/9) porfa"
        )
    }

    func testLasMencionesPuestasEnOtroOrdenTambienLlevanSuCodigo() {
        let luis = ChatMarkup.MencionBorrador(visible: "@Luis", token: "[@Luis](user:5)")
        let ana = ChatMarkup.MencionBorrador(visible: "@Ana", token: "[@Ana](user:3)")
        let anaLopez = ChatMarkup.MencionBorrador(visible: "@Ana López", token: "[@Ana López](user:4)")
        // Luis se eligió primero, pero Ana quedó escrita antes.
        XCTAssertEqual(ChatMarkup.aMarkdown("@Ana y @Luis", [luis, ana]), "[@Ana](user:3) y [@Luis](user:5)")
        XCTAssertEqual(ChatMarkup.aMarkdown("@Ana López y @Ana", [ana, anaLopez]), "[@Ana López](user:4) y [@Ana](user:3)")
    }

    func testSiSeBorroLaMencionSeMandaComoTexto() {
        let m = ChatMarkup.MencionBorrador(visible: "@Ana", token: "[@Ana](user:3)")
        XCTAssertEqual(ChatMarkup.aMarkdown("hola a todos", [m]), "hola a todos")
        XCTAssertEqual(ChatMarkup.aMarkdown("@Ana y @Ana", [m, m]), "[@Ana](user:3) y [@Ana](user:3)")
    }
}
