import Foundation

// Desempeño por rango de la demostración (`desempeno`, `desempeno/persona/:id`, `desempeno/atencion`): personas de demo.

extension DemoStore {
    func routeDesempeno(parts: [String], query: [String: String]) -> (payload: Any, status: Int) {
        let desde = query["desde"] ?? DesempenoRules.hoyMx()
        let hasta = query["hasta"] ?? desde
        func persona(_ id: Int, _ nombre: String, _ puesto: String) -> DemoJSON {
            dj(["id": id, "nombre": nombre, "puesto": puesto])
        }
        func resumen(_ indice: Int?, _ nivel: String?, _ medidas: Int, _ alto: Int, _ en: Int, _ bajo: Int, _ no: Int) -> DemoJSON {
            var r = dj(["medidas": medidas, "alto": alto, "enTiempo": en, "bajo": bajo, "noCumplidas": no, "sinMedir": 0,
                        "horasPlan": Double(medidas) * 2.5, "horasReales": Double(medidas) * 2.4])
            if let indice { r["indice"] = indice }
            if let nivel { r["nivel"] = nivel }
            return r
        }
        func forma(_ total: Int, _ hechas: Int, _ enForma: Int, _ pct: Int, _ evidencia: Int, _ estrellas: Double) -> DemoJSON {
            dj(["total": total, "hechas": hechas, "enForma": enForma, "enFormaPct": pct, "evidenciaPct": evidencia,
                "estrellas": estrellas, "calificadas": hechas, "noCumplidas": total - hechas])
        }
        func comoFue(_ forma: String, _ motivos: [String] = [], _ detalle: String? = nil) -> DemoJSON {
            var f = dj(["forma": forma, "motivos": motivos, "evidencia": motivos.contains("evidencia") ? "incompleta" : "completa"])
            if let detalle { f["detalle"] = detalle }
            return f
        }
        let sub = parts.count > 1 ? parts[1] : ""
        switch sub {
        case "atencion":
            return ([DemoJSON](), 200)
        case "mi-lugar":
            // «Tu lugar» del Inicio (A1 «Obra», 20-12): coherente con el ranking de abajo (Luis Fernando, lugar 2 de 3, índice
            // 101 = promedio del rango). La semana y el mes traen números distintos para que el selector se note.
            let esMes = query["periodo"] == "mes"
            return (dj([
                "periodo": esMes ? "mes" : "semana", "desde": desde, "hasta": hasta,
                "grupo": "campo", "tituloGrupo": "Campo y soporte",
                "posicion": 2, "total": 3,
                "indice": esMes ? 99 : 101, "nivel": "EN_TIEMPO",
                "promedioGrupo": esMes ? 97 : 101, "mejorIndice": esMes ? 112 : 118,
                "medidas": esMes ? 18 : 6, "minimoMedidas": 3,
                "tendencia": dj(["indiceAnterior": esMes ? 100 : 97, "delta": esMes ? -1 : 4, "sentido": esMes ? "baja" : "sube"]),
            ]), 200)
        case "persona":
            let id = parts.count > 2 ? Int(parts[2]) ?? 101 : 101
            let p = id == 108 ? persona(108, "Luis Fernando Torres", "Técnico") : persona(101, "Mariana López Herrera", "Técnica")
            let acts: [DemoJSON] = [
                dj(["id": 9301, "folio": "AN-0141", "titulo": "Mantenimiento de 8 cámaras", "dia": desde, "estatus": "FINALIZADA",
                    "resultado": "ALTO", "desviacionPct": -12, "planMin": 180, "realMin": 158, "forma": comoFue("cumplida")]),
                dj(["id": 9302, "folio": "AN-0144", "titulo": "Cableado de rack", "dia": desde, "estatus": "FINALIZADA",
                    "resultado": "EN_TIEMPO", "desviacionPct": 4, "planMin": 120, "realMin": 125, "forma": comoFue("observada", ["evidencia"])]),
                dj(["id": 9303, "folio": "AN-0150", "titulo": "Alta de lectoras de acceso", "dia": hasta, "estatus": "FINALIZADA",
                    "resultado": "BAJO", "desviacionPct": 28, "planMin": 90, "realMin": 115, "forma": comoFue("observada", ["tarde"], "25 min después")]),
            ]
            return (dj(["desde": desde, "hasta": hasta, "persona": p, "resumen": resumen(108, "ALTO", 3, 1, 1, 1, 0),
                        "forma": forma(3, 3, 1, 33, 67, 4.3), "jefe": "David Salas", "veDetalle": true,
                        "lectura": "Lo que más bajó: una entrega tarde y una sin evidencia completa.",
                        "herramientasTarde": [dj(["id": 1, "nombre": "Taladro percutor", "dias": 2, "devuelta": true])],
                        "actividades": acts]), 200)
        default:
            let filas: [DemoJSON] = [
                dj(["persona": persona(101, "Mariana López Herrera", "Técnica"), "lugar": 1,
                    "resumen": resumen(118, "ALTO", 8, 5, 2, 1, 0), "forma": forma(8, 8, 7, 88, 100, 4.8), "cambio": 6, "soyYo": false]),
                dj(["persona": persona(108, "Luis Fernando Torres", "Técnico"), "lugar": 2,
                    "resumen": resumen(101, "EN_TIEMPO", 6, 2, 3, 1, 0), "forma": forma(6, 6, 5, 83, 92, 4.5), "cambio": 4, "soyYo": true]),
                dj(["persona": persona(104, "Javier Morales Ortega", "Técnico"), "lugar": 3,
                    "resumen": resumen(84, "BAJO", 5, 0, 2, 2, 1), "forma": forma(5, 4, 2, 40, 75, 3.9), "cambio": -3, "soyYo": false]),
                dj(["persona": persona(105, "Sofía Martínez Ruiz", "Soporte"), "resumen": resumen(nil, nil, 1, 1, 0, 0, 0), "soyYo": false]),
            ]
            return (dj([
                "desde": desde, "hasta": hasta, "grupo": query["grupo"] ?? "campo",
                "grupos": [dj(["id": "campo", "titulo": "Campo y soporte", "quienes": "Técnicos y soporte"]),
                           dj(["id": "mandos", "titulo": "Administración y mandos", "quienes": "Oficina y encargados"])],
                "minimoMedidas": 3, "equipoForma": forma(20, 19, 15, 75, 90, 4.5),
                "comoSeCalcula": ["Cada actividad terminada se compara con sus horas planeadas.",
                                  "100 es justo lo planeado; arriba de 100, antes del plan.",
                                  "Hacen falta 3 actividades medidas para tener lugar."],
                "filas": filas,
            ]), 200)
        }
    }
}
