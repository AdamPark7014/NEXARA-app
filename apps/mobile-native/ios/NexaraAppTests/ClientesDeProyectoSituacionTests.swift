import XCTest
@testable import NexaraApp

/// Reestructura 2.3/2.7: clientes de proyecto actuales y anteriores según `proyectos/clientes/situacion`.
final class ClientesDeProyectoSituacionTests: XCTestCase {

    private func proyecto(_ json: String) throws -> ProyectoResumenFila {
        try JSONDecoder().decode(ProyectoResumenFila.self, from: Data(json.utf8))
    }

    private func situacion(_ json: String) throws -> [SituacionClienteApi] {
        try JSONDecoder().decode([SituacionClienteApi].self, from: Data(json.utf8))
    }

    func testLaApiDecideQuienEsAnteriorYPorQue() throws {
        let lista = [
            try proyecto(#"{"id": 1, "title": "A", "client": {"id": 11, "name": "Bravo"}, "resumen": {"salud": "EN_TIEMPO"}}"#),
            try proyecto(#"{"id": 2, "title": "B", "client": {"id": 12, "name": "Zeta"}, "resumen": {"salud": "TERMINADO"}}"#),
            try proyecto(#"{"id": 3, "title": "C", "client": {"id": 13, "name": "Alfa"}, "resumen": {"salud": "EN_TIEMPO"}}"#),
        ]
        let filas = try situacion(#"""
        [
          {"salesClientId": 1, "serviceClientId": 11, "grupo": "ACTUAL", "motivo": null, "texto": null},
          {"salesClientId": 2, "serviceClientId": 12, "grupo": "ANTERIOR", "motivo": "PROYECTOS_TERMINADOS", "texto": "Sus proyectos ya terminaron"},
          {"salesClientId": 3, "serviceClientId": 13, "grupo": "ANTERIOR", "motivo": "ARCHIVADO", "texto": "Archivado"},
          {"salesClientId": 4, "serviceClientId": null, "grupo": "ANTERIOR"},
          {"salesClientId": 5, "serviceClientId": 15, "grupo": "OTRO"}
        ]
        """#)
        let mapa = ProyectosRules.situaciones(filas)
        XCTAssertEqual(Set(mapa.keys), [11, 12, 13])
        let clientes = ProyectosRules.clientes(lista, situacion: mapa)
        XCTAssertEqual(ProyectosRules.delGrupo(clientes, grupo: .actual).map(\.nombre), ["Bravo"])
        let anteriores = ProyectosRules.delGrupo(clientes, grupo: .anterior)
        XCTAssertEqual(Set(anteriores.map(\.nombre)), ["Zeta", "Alfa"])
        let zeta = anteriores.first { $0.nombre == "Zeta" }!
        XCTAssertEqual(ProyectosRules.resumenCliente(zeta), "Sus proyectos ya terminaron")
        let alfa = anteriores.first { $0.nombre == "Alfa" }!
        XCTAssertEqual(ProyectosRules.resumenCliente(alfa), "1 abierto · Archivado")
    }

    func testSinRespuestaTodosQuedanEnActuales() throws {
        let lista = [try proyecto(#"{"id": 1, "title": "A", "client": {"id": 11, "name": "Bravo"}, "resumen": {"salud": "TERMINADO"}}"#)]
        let clientes = ProyectosRules.clientes(lista, situacion: ProyectosRules.situaciones([]))
        XCTAssertTrue(ProyectosRules.delGrupo(clientes, grupo: .anterior).isEmpty)
        XCTAssertEqual(ProyectosRules.resumenCliente(clientes[0]), "Sin proyectos abiertos")
    }

    /// Programados (16-12-2026): entre Actuales y Anteriores, con el texto de la API en el renglón.
    func testProgramadosVanEntreActualesYAnterioresConSuTexto() throws {
        let lista = [
            try proyecto(#"{"id": 1, "title": "A", "client": {"id": 11, "name": "Bravo"}, "resumen": {"salud": "PLANEADO"}}"#),
            try proyecto(#"{"id": 2, "title": "B", "client": {"id": 12, "name": "Zeta"}, "resumen": {"salud": "TERMINADO"}}"#),
        ]
        let filas = try situacion(#"""
        [
          {"salesClientId": 1, "serviceClientId": 11, "grupo": "PROGRAMADO", "motivo": "ARRANCA", "texto": "Su proyecto arranca el 5 ene 2027"},
          {"salesClientId": 2, "serviceClientId": 12, "grupo": "ANTERIOR", "texto": "Sus proyectos ya terminaron"}
        ]
        """#)
        let clientes = ProyectosRules.clientes(lista, situacion: ProyectosRules.situaciones(filas))
        let programados = ProyectosRules.delGrupo(clientes, grupo: .programado)
        XCTAssertEqual(programados.map(\.nombre), ["Bravo"])
        XCTAssertEqual(ProyectosRules.resumenCliente(programados[0]), "Su proyecto arranca el 5 ene 2027")
        XCTAssertFalse(programados[0].anterior)
        // Sin actuales abre en el primer grupo con alguien; las pastillas siguen el orden de la web.
        XCTAssertEqual(ProyectosRules.grupoInicial(clientes), .programado)
        XCTAssertEqual(ProyectosRules.gruposConPastilla(clientes).map(\.titulo), ["Actuales", "Programados", "Anteriores"])
    }

    func testConActualesAbreEnActualesYSinProgramadosNoHayPastilla() throws {
        let lista = [try proyecto(#"{"id": 1, "title": "A", "client": {"id": 11, "name": "Bravo"}, "resumen": {"salud": "EN_TIEMPO"}}"#)]
        let clientes = ProyectosRules.clientes(lista, situacion: [:])
        XCTAssertEqual(ProyectosRules.grupoInicial(clientes), .actual)
        XCTAssertEqual(ProyectosRules.gruposConPastilla(clientes), [.actual])
    }
}
