import XCTest
@testable import NexaraApp

/// 1.3: las tres cifras de los cuadros grandes de «Módulos», como `inicio-cifras.ts` de la web.
final class CifrasDeVertientesTests: XCTestCase {
    private func decodificar<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    func testProyectosEnObraPorCerrarYEnRiesgo() throws {
        let filas = try decodificar([ProyectoResumenFila].self, #"""
        [
          {"id": 1, "title": "A", "status": "ACTIVE", "resumen": {"salud": "EN_TIEMPO", "avance": {"porcentaje": 95}}},
          {"id": 2, "title": "B", "status": "ACTIVE", "resumen": {"salud": "RETRASADO", "avance": {"porcentaje": 40}}},
          {"id": 3, "title": "C", "status": "ACTIVE", "resumen": {"salud": "EN_TIEMPO", "enRiesgo": true}},
          {"id": 4, "title": "D", "status": "PLANNED", "resumen": {"salud": "PLANEADO", "avance": {"porcentaje": 100}}}
        ]
        """#)
        XCTAssertEqual(CifrasDeVertientes.proyectos(filas).linea, "3 en obra · 1 por cerrar · 2 en riesgo")
        // Sin fechas no se sabe si va en riesgo: no se dice «0 en riesgo».
        let sinPlan = try decodificar([ProyectoResumenFila].self, #"[{"id": 1, "title": "A", "status": "ACTIVE", "resumen": {"salud": "SIN_PLAN"}}]"#)
        XCTAssertEqual(CifrasDeVertientes.proyectos(sinPlan).linea, "1 en obra · 0 por cerrar · 1 sin fecha")
        // A quien ve la ficha completa le llega INCOMPLETO: es la misma obra sin fecha.
        let ficha = try decodificar([ProyectoResumenFila].self, #"[{"id": 1, "title": "A", "status": "ACTIVE", "resumen": {"salud": "INCOMPLETO"}}]"#)
        XCTAssertEqual(CifrasDeVertientes.proyectos(ficha).linea, "1 en obra · 0 por cerrar · 1 sin fecha")
    }

    func testServiciosSinClientesNoInventaCeros() throws {
        let tecnico = try decodificar(ServiciosPanel.self, #"{"nivel": "tecnico", "misTickets": []}"#)
        XCTAssertNil(CifrasDeVertientes.servicios(tecnico))
        let gestion = try decodificar(ServiciosPanel.self, #"{"nivel": "gestion", "archivados": 2, "clientes": [{"abiertos": 3}, {"abiertos": 1}, {}]}"#)
        XCTAssertEqual(CifrasDeVertientes.servicios(gestion)?.linea, "3 clientes · 4 tickets abiertos · 2 anteriores")
    }

    func testOperativoCuentaUnicasPorRevisarTardeYPorTipo() throws {
        let tablero = try decodificar(TeamBoardResponse.self, #"""
        {"scope": "team", "users": [
          {"id": 1, "nombre": "Mariana López Herrera", "enEsperaAprobacion": 2, "openActivities": [
            {"id": 10, "deQueEs": "TRASLADO", "atrasada": true},
            {"id": 11, "vertiente": "OPERATIVO"}
          ]},
          {"id": 2, "nombre": "Luis Fernando Torres", "enEsperaAprobacion": 1, "openActivities": [
            {"id": 10, "deQueEs": "TRASLADO", "atrasada": true},
            {"id": 12, "deQueEs": "PROYECTO", "vertiente": "PROYECTO", "atrasada": true}
          ]}
        ]}
        """#)
        let cifras = CifrasDeVertientes.operativo(tablero)
        // Operativo cuenta lo interno, como la web: tareas, traslados y lo que va tarde.
        XCTAssertEqual(cifras.linea, "1 tarea · 1 traslado · 1 va tarde")
        XCTAssertEqual(cifras.detalle, "Proyecto 1 · Traslado 1 · Interna 1")
        XCTAssertEqual(CifrasDeVertientes.operativo(tablero, tareasAbiertas: 7).linea, "7 tareas · 1 traslado · 1 va tarde")
    }

    func testOperativoCuentaSoloTrasladosInternos() throws {
        let tablero = try decodificar(TeamBoardResponse.self, #"""
        {"scope": "team", "users": [
          {"id": 1, "nombre": "Mariana López Herrera", "openActivities": [
            {"id": 20, "deQueEs": "TRASLADO", "vertiente": "PROYECTO"},
            {"id": 21, "deQueEs": "TRASLADO"}
          ]}
        ]}
        """#)
        // Un traslado de un proyecto va en Proyectos: Operativo cuenta solo el interno, como la web.
        XCTAssertEqual(CifrasDeVertientes.operativo(tablero).linea, "0 tareas · 1 traslado · 0 van tarde")
    }

    func testComercialCuentaClientesFinalesVentasYProspectos() {
        let r = OperativoResumen(comercialAbiertas: 4, tareasAbiertas: nil, clientesFinales: 12, prospectos: nil)
        XCTAssertEqual(CifrasDeVertientes.comercial(r).linea, "12 clientes finales · 4 ventas abiertas · 0 prospectos")
    }

    // MARK: Sin ceros (Ola 2, 19-12-2026)

    func testSinCerosQuitaLasPartesQueValenCero() {
        XCTAssertEqual(
            CifrasDeVertientes.sinCeros("0 en obra · 2 por cerrar · 0 en riesgo"),
            ["2 por cerrar"]
        )
        XCTAssertEqual(
            CifrasDeVertientes.sinCeros("12 clientes finales · 0 ventas abiertas · 3 prospectos"),
            ["12 clientes finales", "3 prospectos"]
        )
    }

    func testSinCerosTodoEnCeroDejaLaLineaVaciaYQuienLlamaPoneSuFrase() {
        XCTAssertTrue(CifrasDeVertientes.sinCeros("0 en obra · 0 por cerrar · 0 en riesgo").isEmpty)
        XCTAssertNil(CifrasDeVertientes.lineaSinCeros("0 tareas · 0 traslados · 0 van tarde"))
    }

    func testSinCerosNoTocaUnDiezNiUnaPartesSinNumero() {
        // «10» no es cero; «05» tampoco se confunde; una parte sin número se conserva.
        XCTAssertEqual(CifrasDeVertientes.sinCeros("10 en obra · 0 por cerrar"), ["10 en obra"])
        XCTAssertEqual(CifrasDeVertientes.sinCeros("Sin dato · 0 en riesgo"), ["Sin dato"])
        XCTAssertEqual(CifrasDeVertientes.lineaSinCeros("1 tarea · 0 traslados · 2 van tarde"), "1 tarea · 2 van tarde")
    }
}
