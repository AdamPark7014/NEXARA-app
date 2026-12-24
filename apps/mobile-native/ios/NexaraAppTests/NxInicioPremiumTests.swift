import XCTest
@testable import NexaraApp

// MARK: - Pruebas de la Fase 0 del Inicio premium (20-12-2026)
//
// Las cuentas del sistema de diseño de `NxInicioPremium.swift`: el contraste de la letra blanca en cada punto del degradado
// del botón de marca (WCAG AA texto, 4.5:1), la medida del botón y que el vidrio sea translúcido sin perder la letra.
// Solo números: no dependen de la pantalla ni del simulador. Escritas sin Mac; las corre el trabajo «iOS · pruebas
// unitarias» del CI. Espejo de `NxInicioPremiumTest.kt` de Android.

final class NxInicioPremiumTests: XCTestCase {

    private typealias P = NxProfundidad

    private let blanco: UInt32 = 0xFFFFFF

    // MARK: Contraste

    func test_contraste_negroSobreBlancoEs21YMismoColorEs1() {
        XCTAssertEqual(P.contraste(0x000000, 0xFFFFFF), 21, accuracy: 0.01)
        XCTAssertEqual(P.contraste(0x336699, 0x336699), 1, accuracy: 0.0001)
    }

    func test_contraste_esSimetrico() {
        XCTAssertEqual(P.contraste(0x17806A, blanco), P.contraste(blanco, 0x17806A), accuracy: 0.0001)
    }

    func test_contraste_elVerdeDeRellenoDeLaAppNoSirveParaLetraBlanca() {
        // Por eso el botón de marca no usa `NxColors.brand` (#1A8F78): da ~4.0:1.
        XCTAssertLessThan(P.contraste(blanco, 0x1A8F78), 4.5)
    }

    // MARK: Botón de marca

    func test_botonDeMarca_letraBlancaCumpleAAEnCadaPuntoDelDegradado() {
        for (nombre, color) in [("arriba", P.botonArriba), ("medio", P.botonMedio), ("abajo", P.botonAbajo)] {
            XCTAssertGreaterThanOrEqual(P.contraste(blanco, color), 4.5, "letra blanca sobre \(nombre) (#\(String(color, radix: 16)))")
        }
    }

    func test_botonDeMarca_letraBlancaCumpleAAEnLosPuntosIntermedios() {
        let tramos: [(UInt32, UInt32)] = [(P.botonArriba, P.botonMedio), (P.botonMedio, P.botonAbajo)]
        for (desde, hasta) in tramos {
            for paso in 0...10 {
                let t = Double(paso) / 10
                let mezcla = mezclar(desde, hasta, t)
                XCTAssertGreaterThanOrEqual(P.contraste(blanco, mezcla), 4.5, "t=\(t) entre #\(String(desde, radix: 16)) y #\(String(hasta, radix: 16))")
            }
        }
    }

    func test_botonDeMarca_vaDeClaroAOscuroYMideLoPedido() {
        XCTAssertGreaterThan(P.luminancia(P.botonArriba), P.luminancia(P.botonMedio))
        XCTAssertGreaterThan(P.luminancia(P.botonMedio), P.luminancia(P.botonAbajo))
        // El principal, 50 pt (maqueta v4: 44 a 52); el compacto, un toque cómodo.
        XCTAssertGreaterThanOrEqual(P.botonAlto, 48)
        XCTAssertLessThanOrEqual(P.botonAlto, 54)
        XCTAssertGreaterThanOrEqual(P.botonAltoCompacto, 44)
    }

    // MARK: Vidrio y fondo

    func test_vidrio_esTranslucidoSinPerderLaLetra() {
        for alfa in [P.alfaVidrioClaro, P.alfaVidrioOscuro] {
            XCTAssertGreaterThan(alfa, 0.5)
            XCTAssertLessThan(alfa, 0.9)
        }
    }

    func test_fondo_losHalosSonSutiles() {
        for alfa in [P.alfaMarcaClaro, P.alfaCieloClaro, P.alfaMarcaOscuro, P.alfaCieloOscuro] {
            XCTAssertGreaterThan(alfa, 0.05)
            XCTAssertLessThanOrEqual(alfa, 0.25)
        }
    }

    // MARK: Anillo con brillo (A1 «Obra»)

    func test_partirTiempo_separaLaCifraDeLaUnidad() {
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("36 min").cifra, "36")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("36 min").unidad, "min")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("2 h").cifra, "2")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("2 h").unidad, "h")
        // `NxFormat.duracion` no rellena los minutos («1 h 5 min»): el anillo sí («1:05»).
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("1 h 5 min").cifra, "1:05")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("1 h 5 min").unidad, "h")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("12 h 30 min").cifra, "12:30")
    }

    func test_partirTiempo_loQueNoEsUnTiempoSeQuedaEntero() {
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("09:30").cifra, "09:30")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("09:30").unidad, "")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("—").cifra, "—")
        XCTAssertEqual(NxAnilloMedidas.partirTiempo("—").unidad, "")
    }

    func test_anillo_elInteriorEsMasFinoYLosGrosoresCrecenConElTamano() {
        for tamano: CGFloat in [120, 136, 156] {
            let exterior = NxAnilloMedidas.grosorExterior(tamano)
            XCTAssertLessThan(NxAnilloMedidas.grosorInterior(tamano), exterior)
            XCTAssertGreaterThanOrEqual(exterior, 9)
            XCTAssertLessThanOrEqual(exterior, 14)
        }
        XCTAssertGreaterThan(NxAnilloMedidas.grosorExterior(156), NxAnilloMedidas.grosorExterior(120))
    }

    // MARK: Apoyo

    /// Mezcla lineal en sRGB de dos colores `0xRRGGBB` (suficiente para comprobar el degradado del botón).
    private func mezclar(_ a: UInt32, _ b: UInt32, _ t: Double) -> UInt32 {
        func canal(_ x: UInt32, _ y: UInt32, _ desplazamiento: UInt32) -> UInt32 {
            let ca = Double((x >> desplazamiento) & 0xFF)
            let cb = Double((y >> desplazamiento) & 0xFF)
            return UInt32((ca + (cb - ca) * t).rounded())
        }
        return (canal(a, b, 16) << 16) | (canal(a, b, 8) << 8) | canal(a, b, 0)
    }
}
