import XCTest
@testable import NexaraApp

/// Traslados en vivo (16-12-2026): lo que lee el jefe de `me/board/traslados`, como la web.
final class TrasladosEquipoTests: XCTestCase {
    private let json = #"""
    {"fecha": "2026-12-16",
     "resumen": {"todos": 3, "enRuta": 1, "fueraDeRuta": 1, "porSalir": 0, "llegaron": 1, "pasajesHoy": 17, "llegadasATiempoMes": null},
     "traslados": [
       {"activityId": 1, "trayectoId": 9, "persona": {"id": 101, "nombre": "Mariana López Herrera", "avatarUrl": null},
        "titulo": "Traslado IPADE", "destino": "IPADE", "proyecto": "Renovación CCTV", "cliente": "IPADE", "modo": "TRANSPORTE",
        "estado": "fuera_de_ruta", "salioAt": "2026-12-16T16:10:00.000Z", "llegoAt": null, "llegadaEstimadaAt": "2026-12-16T16:42:00.000Z",
        "minutos": 20, "pasos": [], "desvioMaxM": 1200, "pasaje": 8.5},
       {"activityId": 2, "trayectoId": 10, "persona": {"id": 108, "nombre": "Luis Fernando Torres", "avatarUrl": null},
        "titulo": "Traslado Tlaxcala", "destino": "Tlaxcala", "proyecto": null, "cliente": "Bodegas Demo", "modo": "AUTO",
        "estado": "llego", "salioAt": "2026-12-16T15:00:00.000Z", "llegoAt": "2026-12-16T15:58:00.000Z",
        "llegadaEstimadaAt": "2026-12-16T16:02:00.000Z", "minutos": 58, "pasaje": 8.5,
        "pasos": [{"tipo": "TRANSPORTE", "minutos": 15, "metros": 6000, "texto": "Toma L2 hacia CAPU", "paradas": 9},
                  {"tipo": "CAMINAR", "minutos": 4, "metros": 300, "texto": "Camina a la bodega"}]},
       {"activityId": 3, "trayectoId": null, "persona": {"id": 102, "nombre": "Ana Ruiz"}, "estado": "en_ruta",
        "salioAt": "2026-12-16T17:00:00.000Z"}
     ],
     "reglas": {"desvioMetros": 300, "tarifa": 8.5}}
    """#

    func testLeeYFiltraComoLaWeb() throws {
        let d = try JSONDecoder().decode(TrasladosDeHoyApi.self, from: Data(json.utf8))
        XCTAssertNil(d.resumen.llegadasATiempoMes)
        XCTAssertEqual(TrasladosEquipoRules.filtrar(d.traslados, .llegaron).map(\.activityId), [2])
        XCTAssertEqual(TrasladosEquipoRules.filtrar(d.traslados, .fueraDeRuta).map(\.activityId), [1])
        XCTAssertEqual(TrasladosEquipoRules.Filtro.todos.conteo(d.resumen), 3)

        let fuera = d.traslados[0]
        XCTAssertEqual(TrasladosEquipoRules.lineaDeTiempo(fuera), "Camión · salió 10:10 · llega 10:42")
        XCTAssertEqual(TrasladosEquipoRules.quePasaCon(fuera), "Se salió hasta 1.2 km de la ruta. Ya le avisamos en su teléfono.")

        let llego = d.traslados[1]
        XCTAssertEqual(TrasladosEquipoRules.lineaDeTiempo(llego), "En auto · llegó 9:58 · 4 min antes")
        XCTAssertEqual(TrasladosEquipoRules.quePasaCon(llego), "$8.50 al servicio de Bodegas Demo. Entra como viático de Luis: lo confirma al llegar.")
        XCTAssertEqual(TrasladosEquipoRules.datoDelPaso(llego.pasos![0]), "9 paradas · 15 min")
        XCTAssertEqual(TrasladosEquipoRules.datoDelPaso(llego.pasos![1]), "4 min · 300 m")

        XCTAssertNil(TrasladosEquipoRules.quePasaCon(d.traslados[2]))
        XCTAssertEqual(TrasladosEquipoRules.estado("por_salir").texto, "Por salir")
    }
}
