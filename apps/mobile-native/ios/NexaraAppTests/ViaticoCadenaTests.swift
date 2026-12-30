import XCTest
@testable import NexaraApp

// Cadena de aprobación del viático y estado en la bandeja: mismas reglas que `viatico-cadena.ts` y
// `estadoEnBandeja` de la web (fccbdd5).
final class ViaticoCadenaTests: XCTestCase {
    private func v(_ json: String) throws -> Viatico {
        try JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    private func estados(_ p: [ViaticoCadena.Paso]) -> [ViaticoCadena.Estado] { p.map(\.estado) }

    func testPendienteVaConElProjectManager() throws {
        let p = ViaticoCadena.pasos(try v(#"{"id":1,"estatus":"Pendiente","usuario":{"nombre":"Mariana López Herrera"}}"#))
        XCTAssertEqual(p.map(\.etiqueta), ["Lo pidió Mariana", "Encargado de proyectos", "Dirección", "Depósito", "Tickets"])
        XCTAssertEqual(estados(p), [.hecho, .actual, .pendiente, .pendiente, .pendiente])
    }

    func testConLaFirmaDelProjectManagerYaVaEnDireccion() throws {
        let firmado = try v(#"{"id":1,"estatus":"Pendiente","approvalTrail":[{"action":"approve","userName":"Primera Firma"}]}"#)
        XCTAssertEqual(estados(ViaticoCadena.pasos(firmado)), [.hecho, .hecho, .actual, .pendiente, .pendiente])
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(firmado, puedeAutorizar: false).texto, "Lo aprueba Dirección")
        // Regresada la decisión, empieza otra vez con el project manager.
        let regresado = try v(#"{"id":1,"estatus":"Pendiente","approvalTrail":[{"action":"approve","userName":"Primera Firma"},{"action":"revert"}]}"#)
        XCTAssertEqual(ViaticoCadena.pasos(regresado)[1].etiqueta, "Encargado de proyectos")
        XCTAssertEqual(estados(ViaticoCadena.pasos(regresado)), [.hecho, .actual, .pendiente, .pendiente, .pendiente])
    }

    func testFirmasDelRastroPonenNombre() throws {
        let p = ViaticoCadena.pasos(try v("""
        {"id":1,"estatus":"Aprobado","approvalTrail":[
          {"action":"creado","userName":"Mariana López"},
          {"action":"aprobado_coordinador","userName":"Lizeth Antonio"},
          {"action":"APPROVED","userName":"Luis Fernando Torres"}]}
        """))
        XCTAssertEqual(p[1].etiqueta, "Lizeth")
        XCTAssertEqual(p[2].etiqueta, "Luis")
        XCTAssertEqual(estados(p), [.hecho, .hecho, .hecho, .actual, .pendiente])
    }

    func testPagadoConTicketTerminaYSinTicketVaEnComprobacion() throws {
        let sin = ViaticoCadena.pasos(try v(#"{"id":1,"estatus":"Pagado"}"#))
        XCTAssertEqual(estados(sin), [.hecho, .hecho, .hecho, .hecho, .actual])
        let con = ViaticoCadena.pasos(try v(#"{"id":1,"estatus":"Pagado","ticketEvidenciaUrl":"t.jpg"}"#))
        XCTAssertEqual(estados(con), [.hecho, .hecho, .hecho, .hecho, .hecho])
    }

    func testRechazadoMarcaElPaso() throws {
        let enCoordinacion = ViaticoCadena.pasos(try v(#"{"id":1,"estatus":"Rechazado","approvalStep":0}"#))
        XCTAssertEqual(estados(enCoordinacion), [.hecho, .rechazado, .pendiente, .pendiente, .pendiente])
        let enDireccion = ViaticoCadena.pasos(try v(#"{"id":1,"estatus":"Rechazado","approvalStep":1}"#))
        XCTAssertEqual(estados(enDireccion), [.hecho, .hecho, .rechazado, .pendiente, .pendiente])
    }

    func testEnElProyectoDeUnArquitectoDiceSuNombre() throws {
        let deEl = try v(#"{"id":1,"estatus":"Pendiente","puedeDecidir":{"aprobar":false,"rechazar":false,"espera":"Paula Rey"}}"#)
        XCTAssertEqual(ViaticoCadena.pasos(deEl)[1].etiqueta, "Paula")
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(deEl, puedeAutorizar: true).texto, "Lo aprueba Paula")
        let deDireccion = try v(#"{"id":1,"estatus":"Pendiente","puedeDecidir":{"aprobar":false,"rechazar":false,"espera":"Dirección"}}"#)
        XCTAssertEqual(ViaticoCadena.pasos(deDireccion)[1].etiqueta, "Encargado de proyectos")
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(deDireccion, puedeAutorizar: true).texto, "Lo aprueba Dirección")
        // Una API que todavía no manda «espera».
        let sinDato = try v(#"{"id":1,"estatus":"Pendiente","puedeDecidir":{"aprobar":false,"rechazar":false}}"#)
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(sinDato, puedeAutorizar: true).texto, "Lo aprueba Proyectos")
    }

    func testEstadoEnBandeja() throws {
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(try v(#"{"id":1,"estatus":"Pendiente"}"#), puedeAutorizar: true).texto, "Te toca a ti")
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(try v(#"{"id":1,"estatus":"Pendiente"}"#), puedeAutorizar: false).texto, "Lo aprueba Proyectos")
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(try v(#"{"id":1,"estatus":"Aprobado_Coordinador"}"#), puedeAutorizar: true).texto, "Lo aprueba Dirección")
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(try v(#"{"id":1,"estatus":"Aprobado"}"#), puedeAutorizar: true).texto, "Por depositar")
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(try v(#"{"id":1,"estatus":"Pagado","comprobante":"c.pdf"}"#), puedeAutorizar: true).texto, "Comprobado")
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(try v(#"{"id":1,"estatus":"Rechazado"}"#), puedeAutorizar: true).texto, "Rechazado")
    }
}
