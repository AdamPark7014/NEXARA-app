import XCTest
@testable import NexaraApp

// MARK: - Documentos de un proyecto que se abren en la app (tanda 1 de «funciones que faltan», 20-12-2026)

final class ProyectoDocumentoRulesTests: XCTestCase {

    private func documento(_ json: String) throws -> ProyectoDocumento {
        try JSONDecoder().decode(ProyectoDocumento.self, from: Data(json.utf8))
    }

    func testElDocumentoTraeSuRutaYSuTipoDelApi() throws {
        let d = try documento("""
        {"id":5,"nombre":"Plano de planta baja","kind":"PLANO","fileUrl":"/uploads/documents/plano.pdf","mimeType":"application/pdf"}
        """)
        XCTAssertEqual(ProyectoDocumentoRules.ruta(d), "/uploads/documents/plano.pdf")
        XCTAssertTrue(ProyectoDocumentoRules.sePuedeAbrir(d))
        XCTAssertEqual(ProyectoDocumentoRules.nombre(d), "Plano de planta baja")
        XCTAssertEqual(ProyectoDocumentoRules.detalle(d), "Plano")
    }

    func testUnaApiVieja_SinFileUrl_NoSeAbreYLoDice() throws {
        let d = try documento("""
        {"id":6,"nombre":"Acta firmada","kind":"ACTA"}
        """)
        XCTAssertNil(ProyectoDocumentoRules.ruta(d))
        XCTAssertFalse(ProyectoDocumentoRules.sePuedeAbrir(d))
        XCTAssertEqual(ProyectoDocumentoRules.detalle(d), "Sin archivo para abrir")
        // El documento se sigue leyendo como antes (la «acta» de «Para cerrar» no cambia).
        XCTAssertEqual(d.kind, "ACTA")
    }

    func testUnaRutaEnBlancoNoCuentaComoArchivo() throws {
        let d = try documento("""
        {"id":7,"nombre":"Minuta","kind":"MINUTA","fileUrl":"   "}
        """)
        XCTAssertFalse(ProyectoDocumentoRules.sePuedeAbrir(d))
    }

    func testElNombreCaeAlTipoYLuegoADocumento() throws {
        let sinNombre = try documento("""
        {"id":8,"kind":"CONTRATO","fileUrl":"/uploads/documents/c.pdf"}
        """)
        XCTAssertEqual(ProyectoDocumentoRules.nombre(sinNombre), "Contrato")
        let sinNada = try documento("""
        {"id":9,"fileUrl":"/uploads/documents/x.bin"}
        """)
        XCTAssertEqual(ProyectoDocumentoRules.nombre(sinNada), "Documento")
        XCTAssertEqual(ProyectoDocumentoRules.detalle(sinNada), "Toca para abrir")
    }

    func testLosTiposConocidosTienenNombreYOtroNo() {
        XCTAssertEqual(ProyectoDocumentoRules.tipo("plano"), "Plano")
        XCTAssertEqual(ProyectoDocumentoRules.tipo("REPORTE"), "Reporte")
        XCTAssertNil(ProyectoDocumentoRules.tipo("OTRO"))
        XCTAssertNil(ProyectoDocumentoRules.tipo(nil))
    }
}
