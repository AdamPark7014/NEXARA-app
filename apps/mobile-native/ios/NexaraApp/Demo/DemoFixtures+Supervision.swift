import Foundation

// Supervisión de la demostración (`supervision/*`). Nada es real: lo que se manda solo contesta que quedó hecho.

extension DemoStore {
    private func renglonDemo(_ id: String, _ persona: Int, _ nombre: String, _ que: String, _ hora: String, _ proyecto: String, creada: Int?) -> DemoJSON {
        var json = dj([
            "id": id,
            "personaId": persona,
            "personaNombre": nombre,
            "actividad": que,
            "horarioEstimado": hora,
            "proyectoNombre": proyecto,
            "prioridad": "media",
        ])
        if let creada { json["actividadCreadaId"] = creada }
        return json
    }

    private func personaCierreDemo(_ id: Int, _ nombre: String, _ hechas: Int, _ sinEmpezar: Int, tarde: Int) -> DemoJSON {
        dj([
            "userId": id,
            "nombre": nombre,
            "programadas": hechas + sinEmpezar,
            "terminadas": hechas,
            "en_revision": 0,
            "no_cumplidas": 0,
            "sin_empezar": sinEmpezar,
            "en_curso": 0,
            "checo": true,
            "retardo": tarde > 0,
            "minutosTarde": tarde,
            "falta": false,
            "actividades": [DemoJSON](),
        ])
    }

    func routeSupervision(method: String, parts: [String]) -> (status: Int, payload: Any) {
        let sub = parts.count > 1 ? parts[1] : ""
        guard method == "GET" else { return (200, dj(["ok": true, "id": 8300, "resultados": [DemoJSON]()])) }
        switch sub {
        case "planes":
            let plan = dj([
                "id": 8301,
                "estado": "ENVIADO",
                "autor": dj(["id": 104, "nombre": "Daniela Reyes"]),
                "renglones": [
                    renglonDemo("a", 102, "Mariana López", "Configurar las cámaras del acceso", "10:00", "Corporativo Norte", creada: nil),
                    renglonDemo("b", 105, "Jorge Salas", "Peinar el rack del sitio", "12:00", "Corporativo Norte", creada: nil),
                ],
            ])
            return (200, dj([
                "rol": "supervisor",
                "puedeEnviar": false,
                "puedeCerrar": true,
                "planes": [plan],
                "faltantes": [DemoJSON](),
                "propios": [DemoJSON](),
                "indicadores": dj(["planesRecibidos": 1, "personasSinAsignacion": 0, "actividadesProgramadas": 2, "conflictosHorario": [DemoJSON]()]),
            ]))
        case "cierre":
            return (200, dj([
                "rol": "supervisor",
                "puedeEntregar": true,
                "personas": [
                    personaCierreDemo(102, "Mariana López", 2, 0, tarde: 0),
                    personaCierreDemo(105, "Jorge Salas", 1, 1, tarde: 12),
                ],
                "totales": dj(["programadas": 4, "terminadas": 3, "sin_empezar": 1, "checadas": 2, "retardos": 1]),
                "planVsReal": dj(["planificados": 4, "cumplidos": 3, "sinProgramar": 0]),
            ]))
        default:
            return (200, dj(["equipo": [DemoJSON]()]))
        }
    }
}
