import XCTest
@testable import NexaraApp

/// «Corregir» de cada módulo: los mismos casos que `Corregir.spec.tsx` de la web y `CorregirRulesTest` de Android.
final class CorregirReglasTests: XCTestCase {
    private var reabrir: OpcionCorreccion {
        OpcionCorreccion(clave: "reabrir-salida", titulo: "Reabrir mi jornada", modo: "pedir", aQuien: "Luis", pideMotivo: true)
    }

    private var hora: OpcionCorreccion {
        var o = reabrir
        o.clave = "hora-salida"
        o.campos = [CampoCorreccion(clave: "hora", tipo: "hora", etiqueta: "Hora correcta", obligatorio: true, valor: "18:02")]
        return o
    }

    func testLaHoraLlegaLlenaYViajaConElMotivoRecortado() {
        var b = CorregirReglas.borrador(hora)
        XCTAssertEqual(b.campos["hora"], "18:02")
        b.motivo = "  salí más tarde  "
        XCTAssertEqual(CorregirReglas.cuerpo(hora, b), CorregirCuerpo(clave: "hora-salida", motivo: "salí más tarde", hora: "18:02", fecha: nil))
    }

    func testUnaComidaQueFaltoViajaConSusDosHoras() {
        var poner = hora
        poner.clave = "poner-comida"
        poner.campos = ["hora", "regreso"].map { CampoCorreccion(clave: $0, tipo: "hora", etiqueta: $0, obligatorio: true) }
        var b = CorregirReglas.Borrador(motivo: "Se me pasó registrarla", campos: ["hora": "15:10", "regreso": ""])
        XCTAssertEqual(CorregirReglas.falta(poner, b, minimo: 10), "Pon la hora")
        b.campos["regreso"] = "15:55"
        XCTAssertNil(CorregirReglas.falta(poner, b, minimo: 10))
        XCTAssertEqual(
            CorregirReglas.cuerpo(poner, b),
            CorregirCuerpo(clave: "poner-comida", motivo: "Se me pasó registrarla", hora: "15:10", fecha: nil, regreso: "15:55")
        )
    }

    func testDiceQueFaltaAntesDeMandar() {
        let sinHora = CorregirReglas.Borrador(motivo: "Me equivoqué de hora", campos: ["hora": ""])
        XCTAssertEqual(CorregirReglas.falta(hora, sinHora, minimo: 10), "Pon la hora")
        XCTAssertEqual(
            CorregirReglas.falta(reabrir, CorregirReglas.Borrador(motivo: "corto"), minimo: 10),
            "Cuenta qué pasó en al menos 10 letras"
        )
        var sinMotivo = reabrir
        sinMotivo.pideMotivo = false
        XCTAssertNil(CorregirReglas.falta(sinMotivo, CorregirReglas.Borrador(), minimo: 10))
    }

    func testHoyYSeisDiasAtrasAunqueCambieElAnio() {
        let dias = CorregirReglas.dias(hoy: "2027-01-02")
        XCTAssertEqual(
            dias.map(\.valor),
            ["2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27"]
        )
        XCTAssertEqual(dias.prefix(2).map(\.etiqueta), ["Hoy", "Ayer"])
        XCTAssertTrue(CorregirReglas.dias(hoy: "").isEmpty)
    }

    func testSinNadaQueCorregirNoSaleElBoton() {
        XCTAssertFalse(CorregirReglas.hayAlgo(nil))
        XCTAssertFalse(CorregirReglas.hayAlgo(Correcciones()))
        XCTAssertFalse(CorregirReglas.hayAlgo(Correcciones(solicitudes: [SolicitudCorreccion(estado: "aplicada")])))
        XCTAssertTrue(CorregirReglas.hayAlgo(Correcciones(solicitudes: [SolicitudCorreccion(estado: "pendiente")])))
    }

    func testConUnaSolaOpcionSeAbreDirectoSalvoPeticionEnEspera() {
        XCTAssertEqual(CorregirReglas.directa(Correcciones(opciones: [reabrir])), reabrir)
        XCTAssertNil(CorregirReglas.directa(Correcciones(opciones: [reabrir, hora])))
        XCTAssertNil(CorregirReglas.directa(
            Correcciones(opciones: [reabrir], solicitudes: [SolicitudCorreccion(estado: "pendiente")])
        ))
    }

    func testLaHoraVaYVuelveDelSelector() throws {
        let fecha = try XCTUnwrap(CorregirReglas.fecha(deHora: "18:02", ahora: Date()))
        XCTAssertEqual(CorregirReglas.hora(fecha), "18:02")
        XCTAssertNil(CorregirReglas.fecha(deHora: "", ahora: Date()))
        XCTAssertNil(CorregirReglas.fecha(deHora: "25:00", ahora: Date()))
    }

    func testUnaCorreccionNoSeEncolaSinSenal() {
        XCTAssertTrue(ApiClient.isNeverQueued(path: "correcciones/asistencia/2026-12-24"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "correcciones/solicitudes/3/cancelar"))
    }
}
