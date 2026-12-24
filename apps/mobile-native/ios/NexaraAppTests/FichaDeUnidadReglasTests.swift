import XCTest
@testable import NexaraApp

final class FichaDeUnidadReglasTests: XCTestCase {
    private typealias R = FichaDeUnidadReglas

    private var antes: [R.Campo: String] {
        var f = MantenimientoDeUnidad()
        f.vehiculo = .init(id: 3, nombre: "Hilux", placas: "ABC-1", updatedAt: nil)
        f.especificacion = .init(marca: "Toyota", anio: 2022, rendimientoOficial: 11.5, tanqueLitros: 80)
        return R.valores(f)
    }

    func testLosNumerosGuardadosSeLeenSinDecimalesDeSobra() {
        XCTAssertEqual(antes[.anio], "2022")
        XCTAssertEqual(antes[.rendimientoOficial], "11.5")
        XCTAssertEqual(antes[.tanqueLitros], "80")
        XCTAssertEqual(antes[.odometroAlta], "")
    }

    func testSoloViajaLoQueCambioYLoBorradoViajaComoNulo() {
        XCTAssertTrue(R.cambios(antes: antes, ahora: antes).isEmpty)
        var ahora = antes
        ahora[.marca] = " "
        ahora[.odometroAlta] = "48,210"
        ahora[.tanqueLitros] = "76.5"
        XCTAssertEqual(
            R.cambios(antes: antes, ahora: ahora),
            ["marca": .nulo, "tanqueLitros": .decimal(76.5), "odometroAlta": .entero(48210)]
        )
    }

    func testDiceCualDatoNoSePuedeGuardar() {
        func falta(_ campo: R.Campo, _ texto: String) -> String? {
            var v = antes
            v[campo] = texto
            return R.falta(v)
        }
        XCTAssertNil(R.falta(antes))
        XCTAssertEqual(falta(.nombre, " "), "Escribe el nombre.")
        XCTAssertEqual(falta(.anio, "22"), "Año: revisa la cifra.")
        XCTAssertEqual(falta(.odometroAlta, "48 mil"), "Kilometraje al registrarla: escribe solo números.")
        XCTAssertEqual(falta(.odometroAlta, "10.5"), "Kilometraje al registrarla: sin decimales.")
        XCTAssertEqual(falta(.placas, String(repeating: "A", count: 21)), "Placas: hasta 20 letras.")
    }
}
