import XCTest
@testable import NexaraApp

final class ObraTests: XCTestCase {
    func testLaVenLosMismosPuestosQueEnLaWeb() {
        for rol in ["ceo", "dir_operaciones", "coord_operaciones", "arquitecto"] {
            XCTAssertTrue(ObraReglas.laVe(esDireccion: false, rol: rol), rol)
        }
        for rol in ["rh", "coord_admin", "ing_campo"] {
            XCTAssertFalse(ObraReglas.laVe(esDireccion: false, rol: rol), rol)
        }
        XCTAssertFalse(ObraReglas.laVe(esDireccion: false, rol: nil))
        XCTAssertTrue(ObraReglas.laVe(esDireccion: true, rol: nil))
    }

    func testResumeConSingularYPlural() {
        XCTAssertEqual(
            ObraReglas.resumen(TiemposObra(actividades: 12, minutos: 5170, ligadas: 5)),
            "12 actividades terminadas · 86 h · 5 ligadas a un proyecto"
        )
        XCTAssertEqual(
            ObraReglas.resumen(TiemposObra(actividades: 1, minutos: 60, ligadas: 1)),
            "1 actividad terminada · 1 h · 1 ligada a un proyecto"
        )
    }

    func testSinTiempoCalculadoLoDiceYNoMarcaQueSePaso() {
        let sin = TiemposObra.PorTipo(tipo: "Cableado", veces: 8, realMin: 190, calculadoMin: nil)
        XCTAssertEqual(ObraReglas.detalle(sin), "8 veces · sin tiempo calculado")
        XCTAssertFalse(ObraReglas.sePaso(sin))
        let con = TiemposObra.PorTipo(tipo: "Cableado", veces: 1, realMin: 190, calculadoMin: 150)
        XCTAssertEqual(ObraReglas.detalle(con), "1 vez · calculado 2 h 30 min")
        XCTAssertEqual(ObraReglas.real(con), "3 h 10 min")
        XCTAssertTrue(ObraReglas.sePaso(con))
        XCTAssertFalse(ObraReglas.sePaso(TiemposObra.PorTipo(tipo: "Cableado", veces: 1, realMin: 150, calculadoMin: 150)))
    }

    func testElSitioYLoQueQuedo() {
        let sitio = TiemposObra.PorSitio(sitio: "Bodega", actividades: 3, minutos: 300, sinProyecto: [4])
        XCTAssertEqual(ObraReglas.detalle(sitio), "3 actividades · 5 h")
        XCTAssertEqual(ObraReglas.quedo(ObraLigada(ligadas: 3, omitidas: 0)), "3 actividades ligadas al proyecto.")
        XCTAssertEqual(ObraReglas.quedo(ObraLigada(ligadas: 1, omitidas: 2)), "1 actividad ligada al proyecto. 2 ya no se podían ligar.")
    }
}
