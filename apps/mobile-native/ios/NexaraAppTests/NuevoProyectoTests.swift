import XCTest
@testable import NexaraApp

/// Mismas expectativas que `NuevoProyectoRulesTest.kt`.
final class NuevoProyectoTests: XCTestCase {
    private typealias R = NuevoProyectoReglas
    private let ipade = R.Cliente(id: 3, nombre: "IPADE", servicioId: 40, razonSocial: "Instituto Panamericano S.A. de C.V.")

    private func completo(_ cambiar: (inout R.Borrador) -> Void = { _ in }) -> R.Borrador {
        var b = R.Borrador(
            cliente: ipade, titulo: "Renovación de cámaras Mixcoac", tipo: "INSTALACION_CCTV", inicio: "2027-01-04", fin: "2027-02-10", responsable: 7
        )
        cambiar(&b)
        return b
    }

    func testElNombreDiceQueSeHaceYNoSoloDeQuienEs() {
        XCTAssertTrue(R.nombreValido("Renovación de cámaras Mixcoac", cliente: "IPADE"))
        XCTAssertFalse(R.nombreValido("Proyecto de IPADE", cliente: "IPADE"))
        XCTAssertFalse(R.nombreValido("Instituto Panamericano S.A. de C.V.", cliente: "Instituto Panamericano"))
        XCTAssertFalse(R.nombreValido("Red IPADE", cliente: "IPADE"))
        XCTAssertEqual(R.nombreSugerido(tipo: "INSTALACION_CCTV", cliente: "IPADE"), "Instalación de cámaras IPADE")
        XCTAssertNil(R.nombreSugerido(tipo: "", cliente: "IPADE"))
        for t in R.tipos {
            XCTAssertTrue(R.nombreValido(R.nombreSugerido(tipo: t.valor, cliente: "IPADE") ?? "", cliente: "IPADE"), t.valor)
        }
    }

    func testDiceLoPrimeroQueFalta() {
        XCTAssertEqual(R.falta(R.Borrador()), "Elige el cliente.")
        XCTAssertEqual(R.falta(completo { $0.tipo = "" }), "Elige el tipo de proyecto.")
        XCTAssertEqual(R.falta(completo { $0.fin = "" }), "Pon cuándo termina.")
        XCTAssertEqual(R.falta(completo { $0.fin = "2026-12-31" }), "El fin no puede ser antes del inicio.")
        XCTAssertEqual(R.falta(completo { $0.responsable = nil }), "Elige quién lo lleva.")
        XCTAssertEqual(R.falta(completo { $0.tipo = "OTRO"; $0.descripcion = " " }), "Describe el trabajo o elige otro tipo.")
        XCTAssertNil(R.falta(completo()))
    }

    func testMandaSoloLoEscrito() throws {
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(R.cuerpo(completo(), clienteServicioId: 40))) as? [String: Any]
        XCTAssertEqual(json.map { Set($0.keys) }, ["title", "clientId", "responsableId", "projectType", "startDate", "endDate"])
        let conTodo = R.cuerpo(completo { $0.descripcion = " 12 cámaras "; $0.sitios = "3"; $0.cotizacion = 9 }, clienteServicioId: 40)
        XCTAssertEqual(conTodo.description, "12 cámaras")
        XCTAssertEqual(conTodo.siteCount, 3)
        XCTAssertEqual(conTodo.cotizacionId, 9)
        XCTAssertEqual(conTodo.importarAlcanceDeCotizacion, true)
        XCTAssertNil(R.cuerpo(completo { $0.sitios = "tres" }, clienteServicioId: 40).siteCount)
    }

    func testBuscaAlClienteSinAcentosYOfreceElAltaSoloSiNoEsta() {
        let lista = [ipade, R.Cliente(id: 4, nombre: "Clínica Élite")]
        XCTAssertEqual(R.filtrar(lista, "clinica elite").map(\.id), [4])
        XCTAssertEqual(R.filtrar(lista, "panamericano").map(\.id), [3])
        XCTAssertNil(R.nombreDeAlta(lista, " clinica elite "))
        XCTAssertNil(R.nombreDeAlta(lista, "x"))
        XCTAssertEqual(R.nombreDeAlta(lista, " JOI "), "JOI")
        XCTAssertTrue(R.esDelCliente(ipade, nil, "Grupo IPADE"))
        XCTAssertFalse(R.esDelCliente(ipade, "JOI", nil))
    }

    func testElAltaRapidaPideSoloNombreYCliente() {
        let cliente = NuevoProyectoReglas.Cliente(id: 7, nombre: "IPADE")
        XCTAssertEqual(NuevoProyectoReglas.faltaRapido(titulo: "  AB ", cliente: cliente), "Ponle nombre al proyecto.")
        XCTAssertEqual(NuevoProyectoReglas.faltaRapido(titulo: "Cámaras norte", cliente: nil), "Elige el cliente.")
        XCTAssertNil(NuevoProyectoReglas.faltaRapido(titulo: "Cámaras norte", cliente: cliente))
    }

    func testLaEtiquetaDescansaCuandoElVacioNoDiceMas() {
        XCTAssertTrue(ElegirEnMenuReglas.descansa("Elige el vehículo"))
        XCTAssertTrue(ElegirEnMenuReglas.descansa("Sin actividad"))
        XCTAssertFalse(ElegirEnMenuReglas.descansa("Cargando…"))
        XCTAssertFalse(ElegirEnMenuReglas.descansa("Agregar actividad"))
        XCTAssertFalse(ElegirEnMenuReglas.descansa("Sin cambio"))
    }
}
