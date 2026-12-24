import XCTest
@testable import NexaraApp

/// «Recorrido del día» de dirección como mapa del equipo (web accd032, Adam 17-12-2026).
final class MapaEquipoRulesTests: XCTestCase {
    func testSoloQuienTienePuntoYUnaVezPorPersona() {
        let filas = [
            GpsTeamLocation(raw: ["id": 1, "usuarioId": 101, "latitud": 19.04, "longitud": -98.2, "estaActivo": true,
                                  "usuario": ["nombre": "Mariana López Herrera", "avatarUrl": "/uploads/a.jpg"]]),
            GpsTeamLocation(raw: ["id": 2, "usuarioId": 101, "latitud": 19.05, "longitud": -98.21]),
            GpsTeamLocation(raw: ["id": 3, "usuarioId": 108, "usuario": ["nombre": "Luis Fernando Torres"]]),
            GpsTeamLocation(raw: ["id": 4, "usuarioId": 109, "latitud": 0, "longitud": 0]),
        ]
        let personas = MapaEquipoRules.personas(filas)
        XCTAssertEqual(personas.map(\.id), [101])
        XCTAssertEqual(personas.first?.avatarUrl, "/uploads/a.jpg")
        XCTAssertEqual(personas.first?.activo, true)
    }

    func testLaLineaDeTiempoNombraInicioYUltimo() {
        let puntos = [
            GpsTrajectoryPoint(raw: ["latitud": 19.0, "longitud": -98.0], fallbackId: 0),
            GpsTrajectoryPoint(raw: ["longitud": -98.0], fallbackId: 1),
            GpsTrajectoryPoint(raw: ["latitud": 19.1, "longitud": -98.1], fallbackId: 2),
            GpsTrajectoryPoint(raw: ["latitud": 19.2, "longitud": -98.2], fallbackId: 3),
        ]
        let paradas = MapaEquipoRules.paradas(puntos)
        XCTAssertEqual(paradas.map(\.titulo), ["Inicio", "Punto 2", "Último punto"])
    }

    func testTreintaPuntosCabenEnDoceRenglonesConLasPuntas() {
        let paradas = (0..<30).map { MapaEquipoRules.Parada(id: $0, hora: "", titulo: "", lat: 19, lng: -98) }
        let visibles = MapaEquipoRules.visibles(paradas)
        XCTAssertEqual(visibles.count, 12)
        XCTAssertEqual(visibles.first?.id, 0)
        XCTAssertEqual(visibles.last?.id, 29)
        XCTAssertEqual(MapaEquipoRules.visibles(Array(paradas.prefix(5))).count, 5)
    }

    func testElDetalleSoloDiceLoQueSeSabe() {
        XCTAssertEqual(MapaEquipoRules.detalle(nil, puntos: nil), "Sin señal reciente")
        XCTAssertEqual(MapaEquipoRules.detalle(nil, puntos: 1), "1 punto hoy")
        XCTAssertEqual(MapaEquipoRules.detalle(nil, puntos: 18), "18 puntos hoy")
        XCTAssertTrue(MapaEquipoRules.detalle("2026-12-24T20:32:00.000Z", puntos: 3).hasSuffix(" · 3 puntos hoy"))
    }
}
