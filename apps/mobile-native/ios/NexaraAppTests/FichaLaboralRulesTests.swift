import XCTest
@testable import NexaraApp

final class FichaLaboralRulesTests: XCTestCase {
    private typealias R = FichaLaboralRules

    func testMandaSoloLoQueCambioYVacioBorra() {
        let antes = R.iniciales([
            "rfc": .string("XAXX010101000"), "telefono": .string("222 000 0000"), "fechaNacimiento": .string("1990-05-02T00:00:00.000Z"),
        ])
        XCTAssertEqual(antes["fechaNacimiento"], "1990-05-02")
        var ahora = antes
        ahora["rfc"] = " XAXX010101000 "
        ahora["telefono"] = ""
        ahora["ciudad"] = "Puebla"
        XCTAssertEqual(R.cambios(antes: antes, ahora: ahora), ["telefono": "", "ciudad": "Puebla"])
        XCTAssertTrue(R.cambios(antes: antes, ahora: antes).isEmpty)
    }

    func testDiceQueFaltaEnCadaCambio() {
        XCTAssertEqual(R.faltaCambio(R.sueldo, "abc"), "Escribe el sueldo semanal")
        XCTAssertEqual(R.faltaCambio(R.sueldo, "0"), "Escribe el sueldo semanal")
        XCTAssertNil(R.faltaCambio(R.sueldo, "$2,500"))
        XCTAssertEqual(R.valorDeCambio(R.sueldo, "$2,500.50"), "2500.50")
        XCTAssertEqual(R.faltaCambio(R.puesto, "a"), "Escribe el puesto nuevo")
        XCTAssertEqual(R.faltaCambio(R.jefe, ""), "Elige a su jefe")
    }

    func testResumeElCambioConLoQueHabiaYLoNuevo() {
        XCTAssertEqual(
            R.resumen(R.sueldo, .object(["sueldoAnterior": .number(1000), "sueldoNuevo": .number(2500)])),
            "Sueldo semanal: de $1,000.00 a $2,500.00"
        )
        XCTAssertEqual(R.resumen(R.sueldo, .object(["sueldoAnterior": .null, "sueldoNuevo": .number(2500)])), "Sueldo semanal: $2,500.00")
        XCTAssertEqual(
            R.resumen(R.puesto, .object(["puestoAnterior": .string("Técnico"), "puestoNuevo": .string("Supervisor")])),
            "Puesto: de Técnico a Supervisor"
        )
    }

    func testLaHistoriaSeLeeEnEspanol() {
        XCTAssertEqual(R.evento("DOCUMENTO", .object(["tipo": .string("INE"), "quitado": .bool(true)])), "Se quitó: INE")
        XCTAssertEqual(R.evento("DOCUMENTO", .object(["tipo": .string("csf")])), "Se agregó: Constancia de situación fiscal")
        XCTAssertEqual(R.evento("OTRO", .object(["tipo": .string(R.sueldo), "estado": .string("PENDIENTE")])), "Se pidió cambiar sueldo semanal")
        XCTAssertEqual(R.evento("OTRO", .object(["tipo": .string(R.puesto), "estado": .string("CANCELADA")])), "Se canceló el cambio de puesto")
        XCTAssertEqual(R.evento(R.puesto, nil), "Puesto: cambió")
        XCTAssertEqual(R.evento("OTRO", nil), "Otro movimiento")
    }

    func testLoQueFaltaSeDiceYElDomicilioVaJunto() {
        let filas = R.renglones([
            "sueldoSemanal": .string("4100"), "ciudad": .string("Puebla"), "colonia": .string("Centro"),
            "clabe": .string("012650000000000000"), "banco": .string("BBVA"),
        ])
        func valor(_ etiqueta: String) -> String? { filas.first { $0.etiqueta == etiqueta }?.valor }
        XCTAssertEqual(valor("Sueldo semanal"), "$4,100.00")
        XCTAssertEqual(valor("Domicilio"), "Centro, Puebla")
        XCTAssertEqual(valor("CLABE para la nómina"), "012650000000000000 · BBVA")
        XCTAssertEqual(valor("RFC"), "Sin registrar")
    }

    func testElExpedienteNoEsperaEnLaCola() {
        for ruta in ["users/5/hr", "hr/expediente/5/sensibles", "hr/expediente/cambios", "hr/expediente/documentos/3"] {
            XCTAssertTrue(ApiClient.isNeverQueued(path: ruta), ruta)
        }
    }
}
