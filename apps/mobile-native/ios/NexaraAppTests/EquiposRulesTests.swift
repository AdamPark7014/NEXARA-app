import XCTest
@testable import NexaraApp

/// Mismas reglas que `apps/web/lib/equipos-api.ts` (b0a9aa3a7) y Android `EquiposRulesTest`.
final class EquiposRulesTests: XCTestCase {
    private let domo = EquipoDelCatalogo(clave: "base-1", familia: "camaras", nombre: "Cámara domo", marca: "Hikvision", modelo: "DS-2CD")

    func testPonerSumaUnidadSiYaEsta() {
        let una = EquiposRules.poner([], domo)
        XCTAssertEqual(una[0].nombre, "Cámara domo · Hikvision DS-2CD")
        XCTAssertEqual(EquiposRules.poner(una, domo)[0].cantidad, 2)
    }

    func testPuntosPorUnidadConMomentosDelTipo() {
        let p = EquiposRules.puntos(
            [EquipoElegido(clave: "x", familia: "c", nombre: "Cámara", cantidad: 3), EquipoElegido(clave: nil, familia: "r", nombre: "Switch", cantidad: 1)],
            tipoClave: "proyectos.levantamiento"
        )
        XCTAssertEqual(p.map(\.nombre), ["Cámara 1", "Cámara 2", "Cámara 3", "Switch"])
        XCTAssertEqual(p[0].momentos, ["ANTES"])
        XCTAssertEqual(EquiposRules.momentos("proyectos.pruebas"), ["DESPUES"])
        XCTAssertEqual(EquiposRules.momentos("servicios.preventivo"), ["ANTES", "DESPUES"])
        XCTAssertEqual(EquiposRules.puntos([EquipoElegido(clave: "x", familia: "c", nombre: "Cámara", cantidad: 90)], tipoClave: nil).count, 40)
    }
}
