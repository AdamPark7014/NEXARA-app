import XCTest
@testable import NexaraApp

/// Gemela de `LotesRulesTest.kt`.
final class LotesReglasTests: XCTestCase {
    private let hoy = "2026-12-24"

    func testLaCaducidadAvisaCon30Dias() {
        XCTAssertEqual(LotesReglas.caducidad(nil, hoy: hoy).texto, "Sin caducidad")
        XCTAssertEqual(LotesReglas.caducidad("2026-12-23T00:00:00.000Z", hoy: hoy).texto, "Caducó hace 1 día")
        XCTAssertTrue(LotesReglas.caducidad("2026-12-23", hoy: hoy).vencido)
        XCTAssertEqual(LotesReglas.caducidad("2026-12-24", hoy: hoy).texto, "Caduca hoy")
        XCTAssertEqual(LotesReglas.caducidad("2027-01-23", hoy: hoy).texto, "Caduca en 30 días")
        XCTAssertFalse(LotesReglas.caducidad("2027-01-24", hoy: hoy).urgente)
    }

    func testLoQueCaducaAntesVaArribaYSeCuenta() {
        let lotes = [
            LoteDeAlmacen(id: 1),
            LoteDeAlmacen(id: 2, expirationDate: "2027-06-01"),
            LoteDeAlmacen(id: 3, expirationDate: "2026-12-30"),
        ]
        XCTAssertEqual(LotesReglas.ordenados(lotes).map(\.id), [3, 2, 1])
        XCTAssertEqual(LotesReglas.resumen(lotes, hoy: hoy), "3 lotes · 1 por caducar o caducado")
        XCTAssertEqual(LotesReglas.resumen(Array(lotes.prefix(1)), hoy: hoy), "1 lote")
    }

    func testQueFaltaParaGuardarUnLote() {
        XCTAssertEqual(LotesReglas.falta(numero: "L-1", producto: nil, fabricado: "", caduca: ""), "Elige el producto")
        XCTAssertEqual(LotesReglas.falta(numero: " ", producto: 2, fabricado: "", caduca: ""), "Escribe el número de lote")
        XCTAssertEqual(
            LotesReglas.falta(numero: "L-1", producto: 2, fabricado: "2026-12-10", caduca: "2026-12-09"),
            "La caducidad no puede ser antes de la fabricación"
        )
        XCTAssertNil(LotesReglas.falta(numero: "L-1", producto: 2, fabricado: "2026-12-10", caduca: "2026-12-10"))
    }

    func testElCodigoDelAlmacenSeArmaConElNombre() {
        let c = LotesReglas.cuerpo(AlmacenFicha(name: " Bodega Norte ", city: " Puebla "))
        XCTAssertEqual(c, AlmacenCuerpo(name: "Bodega Norte", code: "BODEGA", address: "", city: "Puebla"))
        XCTAssertEqual(LotesReglas.cuerpo(AlmacenFicha(code: "alm-01", name: "Central")).code, "ALM-01")
        XCTAssertEqual(LotesReglas.codigo("La Paz"), "LA-PAZ")
    }

    func testLasPresentacionesSeCuentanEnPiezas() {
        XCTAssertEqual(LotesReglas.presentacion("Caja", piezas: 12), "Caja (12 pz)")
        XCTAssertEqual(LotesReglas.enPiezas(3, piezas: 12), "Son 36 piezas")
        XCTAssertNil(LotesReglas.enPiezas(nil, piezas: 12))
        XCTAssertEqual(LotesReglas.faltaPresentacion(nombre: "Caja", piezas: 0), "Escribe cuántas piezas trae")
        XCTAssertNil(LotesReglas.faltaPresentacion(nombre: "Caja", piezas: 12))
    }

    func testAlCorregirLoVacioViajaParaQuitarseYEnUnAltaNo() {
        XCTAssertEqual(
            LotesReglas.cuerpo(numero: " L-1 ", producto: 2, fabricado: "", caduca: "2027-01-10", notas: " ", corrige: false),
            LoteCuerpo(lotNumber: "L-1", productId: 2, expirationDate: "2027-01-10", manufacturingDate: nil, notes: nil)
        )
        XCTAssertEqual(
            LotesReglas.cuerpo(numero: "L-1", producto: 2, fabricado: "", caduca: "2027-01-10", notas: " ", corrige: true),
            LoteCuerpo(lotNumber: "L-1", productId: 2, expirationDate: "2027-01-10", manufacturingDate: "", notes: "")
        )
    }
}
