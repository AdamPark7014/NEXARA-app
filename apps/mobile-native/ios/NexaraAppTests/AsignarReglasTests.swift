import XCTest
@testable import NexaraApp

/// Los mismos casos que `AsignarRulesTest.kt`. Jueves 24-dic-2026, 10:10 en México.
final class AsignarReglasTests: XCTestCase {
    typealias R = AsignarReglas

    private let ahora = PrestamosReglas.instante("2026-12-24T16:10:00Z")!

    func testUnaActividadSeNombraConLoQueLaDistingue() {
        var a = ActividadAsignable(id: 7, folio: "AN-0042", titulo: "Cambio de cámaras", fecha: "2026-12-28T20:00:00.000Z", de: "IPADE")
        XCTAssertEqual(R.titulo(a), "Cambio de cámaras")
        XCTAssertEqual(R.detalle(a), "IPADE · lun 28 dic · AN-0042")
        a.responsable = "Marco Ruiz"
        a.terminada = true
        XCTAssertEqual(R.detalle(a), "IPADE · Marco Ruiz · lun 28 dic · Terminada · AN-0042")
        a.titulo = " "
        XCTAssertEqual(R.titulo(a), "AN-0042")
        XCTAssertEqual(R.titulo(ActividadAsignable(id: 7)), "Actividad 7")
        XCTAssertNil(R.detalle(ActividadAsignable(id: 7)))
    }

    func testSeBuscaPorNombreOPuestoSinAcentos() {
        let gente = [
            PersonaParaAsignar(id: 1, nombre: "Óscar Muñoz", puesto: "Técnico"),
            PersonaParaAsignar(id: 2, nombre: "Lizeth Antonio", puesto: "Coordinación"),
        ]
        XCTAssertEqual(R.buscar(gente, "oscar").map(\.id), [1])
        XCTAssertEqual(R.buscar(gente, "COORDINACION").map(\.id), [2])
        XCTAssertEqual(R.buscar(gente, "  ").count, 2)
    }

    func testSoloUnaActividadDeOtroDiaMueveLasFechas() {
        XCTAssertEqual(R.fechasDeActividad("2026-12-29T03:00:00Z", ahora: ahora)?.sale, PrestamosReglas.instante("2026-12-28T15:00:00Z"))
        XCTAssertNil(R.fechasDeActividad("2026-12-24T23:00:00Z", ahora: ahora))
        XCTAssertNil(R.fechasDeActividad("no es fecha", ahora: ahora))
    }

    func testAUnaActividadAbiertaSeLeAsignaSoloLoQueLaApiDeja() {
        let puede = PuedeAsignar(vehiculo: true, viatico: true, herramienta: false)
        XCTAssertEqual(R.recursos(puede, estatus: "En Proceso"), [.vehiculo, .viatico])
        XCTAssertEqual(R.recursos(nil, estatus: "En Proceso"), [])
        for estatus in ["Cancelada", "No cumplida", "Por validar", "Finalizada"] {
            XCTAssertEqual(R.recursos(puede, estatus: estatus), [], estatus)
        }
    }

    func testLoYaAsignadoSoloSePideAQuienAsignaAlgoMasQueVehiculos() {
        XCTAssertFalse(R.leeLoAsignado(nil))
        XCTAssertFalse(R.leeLoAsignado(PuedeAsignar(vehiculo: true)))
        XCTAssertTrue(R.leeLoAsignado(PuedeAsignar(material: true)))
        XCTAssertEqual(R.recurso(de: "herramienta"), .herramienta)
        XCTAssertEqual(R.recurso(de: "viatico"), .viatico)
    }
}
