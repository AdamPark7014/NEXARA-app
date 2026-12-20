import XCTest
@testable import NexaraApp

/// ff58df40a: sucursal en trabajos de campo sin proyecto y cotización ligada al asignar (espejo de `SucursalYCotizacionTest.kt`).
final class SucursalYCotizacionTests: XCTestCase {
    func testPideSucursalSoloEnCampoSinProyectoYNoEnTraslados() {
        XCTAssertTrue(CotizacionLigaRules.pideSucursal(lugar: "campo", conProyecto: false, tipoClave: "servicios.correctivo"))
        XCTAssertFalse(CotizacionLigaRules.pideSucursal(lugar: "escritorio", conProyecto: false, tipoClave: "servicios.correctivo"))
        XCTAssertFalse(CotizacionLigaRules.pideSucursal(lugar: "campo", conProyecto: true, tipoClave: "proyectos.instalacion"))
        XCTAssertFalse(CotizacionLigaRules.pideSucursal(lugar: "campo", conProyecto: false, tipoClave: "servicios.traslado"))
    }

    func testPrimeroLasDelClienteSinAcentos() throws {
        let json = #"[{"id":1,"folio":"A","clienteEmpresa":"Bodega Norte"},{"id":2,"folio":"B","clienteEmpresa":"Clínica Sur"}]"#
        let todas = try JSONDecoder().decode([CotizacionResumen].self, from: Data(json.utf8))
        XCTAssertEqual(CotizacionLigaRules.opciones(todas, cliente: "clinica sur", elegida: nil).map(\.id), [2])
        XCTAssertEqual(CotizacionLigaRules.opciones(todas, cliente: "Nadie", elegida: nil).map(\.id), [1, 2])
        XCTAssertEqual(CotizacionLigaRules.opciones(todas, cliente: "Clínica", elegida: 1).map(\.id), [1, 2])
        XCTAssertEqual(CotizacionLigaRules.etiqueta(todas[1]), "B · Clínica Sur")
    }
}
