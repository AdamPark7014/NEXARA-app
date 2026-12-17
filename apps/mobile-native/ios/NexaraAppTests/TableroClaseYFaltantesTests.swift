import XCTest
@testable import NexaraApp

/// Reestructura 6.2/6.3 (tablero por clase, vertiente y lugar) y 3.9 (faltantes de la API en la ficha del proyecto).
final class TableroClaseYFaltantesTests: XCTestCase {

    private func persona(_ id: Int, _ actividades: [[String: Any]]) throws -> TeamBoardUser {
        let d: [String: Any] = ["id": id, "nombre": "Persona \(id)", "status": "OCUPADO", "openActivities": actividades]
        return try JSONDecoder().decode(TeamBoardUser.self, from: JSONSerialization.data(withJSONObject: d))
    }

    func testElFiltroDeClaseDejaSoloAQuienTieneEsaClase() throws {
        let campo = try persona(1, [["id": 10, "clase": "CAMPO", "vertiente": "PROYECTO", "lugar": "Proyecto IPADE"]])
        let admin = try persona(2, [["id": 20, "clase": "ADMINISTRATIVA", "vertiente": "OPERATIVO"]])
        let servicio = try persona(3, [["id": 30, "clase": "CAMPO", "vertiente": "SERVICIO"]])
        let todos = [campo, admin, servicio]
        XCTAssertEqual(ActividadesEquipo.filtrar(todos, clase: .todas).map(\.id), [1, 2, 3])
        XCTAssertEqual(ActividadesEquipo.filtrar(todos, clase: .campo).map(\.id), [1, 3])
        XCTAssertEqual(ActividadesEquipo.filtrar(todos, clase: .administrativas).map(\.id), [2])
        // API anterior sin `deQueEs`: sale de la vertiente (Operativo = Tarea).
        XCTAssertEqual(ActividadesEquipo.filtrar(todos, clase: .proyecto).map(\.id), [1])
        XCTAssertEqual(ActividadesEquipo.filtrar(todos, clase: .servicio).map(\.id), [3])
        XCTAssertEqual(ActividadesEquipo.filtrar(todos, clase: .tarea).map(\.id), [2])
        XCTAssertEqual(ActividadesEquipo.lugar(campo), "Proyecto IPADE")
        XCTAssertNil(ActividadesEquipo.lugar(admin))

        let cuentas = Dictionary(uniqueKeysWithValues: ActividadesEquipo.cuentasPorClase(todos).map { ($0.clase, $0.cuantas) })
        XCTAssertEqual(cuentas[.todas], 3)
        XCTAssertEqual(cuentas[.campo], 2)
        XCTAssertEqual(cuentas[.tarea], 1)
        XCTAssertEqual(ActividadesEquipo.etiquetas(campo), ["De campo", "Proyecto"])
    }

    /// 16-12: un traslado se cuenta aparte aunque viva en su proyecto, y es de campo.
    func testElTrasladoSeCuentaAparte() throws {
        let traslado = try persona(1, [["id": 10, "clase": "CAMPO", "vertiente": "PROYECTO", "deQueEs": "TRASLADO",
                                        "lugar": "Traslado del proyecto IPADE"]])
        let tarea = try persona(2, [["id": 20, "clase": "ADMINISTRATIVA", "vertiente": "OPERATIVO", "deQueEs": "TAREA"]])
        XCTAssertEqual(ActividadesEquipo.filtrar([traslado, tarea], clase: .traslado).map(\.id), [1])
        XCTAssertEqual(ActividadesEquipo.filtrar([traslado, tarea], clase: .proyecto).map(\.id), [])
        XCTAssertEqual(ActividadesEquipo.etiquetas(traslado), ["De campo", "Traslado"])
        XCTAssertEqual(ActividadesEquipo.etiquetas(tarea), ["Administrativa", "Interna"])
        XCTAssertEqual(ActividadesEquipo.lugar(traslado), "Traslado del proyecto IPADE")
    }

    func testSinClaseEnLaApiNoSaleElSelector() throws {
        let vieja = try persona(1, [["id": 10, "titulo": "Algo"]])
        XCTAssertTrue(ActividadesEquipo.cuentasPorClase([vieja]).isEmpty)
    }

    func testLosFaltantesDeLaApiMandanSobreLaReglaLocal() throws {
        let json = #"""
        {"id": 1, "status": "ACTIVE", "resumen": {"completitud": {"fichaOk": false, "faltantes": [
          {"clave": "equipo_con_papel", "etiqueta": "Equipo con su papel", "ayuda": "A Luis le falta decir qué hará."},
          {"clave": "requerimientos", "etiqueta": "Requerimientos del sitio", "ayuda": ""},
          {"clave": "fecha", "etiqueta": "Fecha de entrega"},
          {"clave": "fecha", "etiqueta": "Fecha de entrega"}
        ]}}}
        """#
        let p = try JSONDecoder().decode(ProyectoDetalle.self, from: Data(json.utf8))
        let f = ProyectoDetalleRules.faltantes(p)
        XCTAssertEqual(f.map(\.etiqueta), ["Equipo con su papel", "Requerimientos del sitio", "Fecha de entrega"])
        XCTAssertEqual(f.map(\.donde), [.equipo, .requerimientos, .resumen])
        XCTAssertEqual(f[0].ayuda, "A Luis le falta decir qué hará.")
        XCTAssertNil(f[1].ayuda)
    }
}
