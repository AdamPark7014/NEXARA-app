import Foundation

/// Tiempos de obra de la demostración (`me/obra`).
extension DemoStore {
    func routeObra(method: String, json: DemoJSON) -> DemoJSON {
        if method == "POST" {
            return ["ligadas": (json["actividadIds"] as? [Any])?.count ?? 0, "omitidas": 0]
        }
        let porTipo: [DemoJSON] = [
            ["tipo": "Cableado", "veces": 9, "realMin": 215, "calculadoMin": 180],
            ["tipo": "Tubería y canalización", "veces": 6, "realMin": 260, "calculadoMin": 270],
            ["tipo": "Cámaras", "veces": 4, "realMin": 95, "calculadoMin": NSNull()],
        ]
        let porSitio: [DemoJSON] = [
            ["sitio": "Bodega", "actividades": 11, "minutos": 2310, "sinProyecto": [9101, 9102, 9103]],
            ["sitio": "Oficinas", "actividades": 8, "minutos": 1365, "sinProyecto": [Int]()],
        ]
        return ["actividades": 19, "minutos": 3675, "ligadas": 16, "disenos": 2, "desde": "2026-09-21", "porTipo": porTipo, "porSitio": porSitio]
    }
}
