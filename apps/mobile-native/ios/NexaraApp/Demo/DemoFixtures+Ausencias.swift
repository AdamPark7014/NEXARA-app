import Foundation

// Vacaciones, permisos y pago por periodo de la demostración (`ausencias/*`, `employee-payments/periodos/*`). Nada es real: los
// días cuelgan de «hoy» del demo y lo que se manda solo contesta que quedó hecho.

extension DemoStore {
    /// La asistencia de un periodo, como la manda el API.
    func asistenciaDemo(esperados: Int, faltas: Int) -> DemoJSON {
        let trabajados = max(0, esperados - faltas)
        return dj([
            "diasEsperados": esperados,
            "diasTrabajados": trabajados,
            "faltasInjustificadas": faltas,
            "faltasJustificadas": 0,
            "vacaciones": 0,
            "permisos": 0,
            "retardos": 1,
            "minutosTarde": 12,
            "salidasAntes": 0,
            "minutosAntes": 0,
            "minutosEsperados": esperados * 480,
            "minutosTrabajados": trabajados * 480,
            "minutosExtraAprobados": 120,
        ])
    }

    private func ausenciaDemo(
        _ id: Int, _ userId: Int, _ tipo: String, _ etiqueta: String, _ estado: String, enDias: Int, dias: Int,
        horas: HorasDePermiso? = nil, motivo: String? = nil
    ) -> DemoJSON {
        let desde = HorariosReglas.sumar(DemoClock.day(epoch), enDias)
        var json = dj([
            "id": id,
            "userId": userId,
            "tipo": tipo,
            "etiqueta": etiqueta,
            "estado": estado,
            "desde": desde,
            "hasta": HorariosReglas.sumar(desde, dias - 1),
            "dias": dias,
            "puedeDecidir": estado == "PENDING" && userId != DemoMode.meId,
        ])
        if let horas {
            json["horaDesde"] = horas.desde
            json["horaHasta"] = horas.hasta
        }
        if let motivo { json["motivo"] = motivo }
        return json
    }

    private var ausenciasDemo: [DemoJSON] {
        [
            ausenciaDemo(8101, 104, "VACATION", "Vacaciones", "APPROVED", enDias: 1, dias: 3),
            ausenciaDemo(
                8102, 102, "PERSONAL", "Permiso con goce", "PENDING", enDias: 2, dias: 1,
                horas: HorasDePermiso(desde: "16:00", hasta: "18:00"), motivo: "Cita médica"
            ),
            ausenciaDemo(8103, 105, "VACATION", "Vacaciones", "APPROVED", enDias: 4, dias: 2),
        ]
    }

    func routeAusencias(method: String, parts: [String], query: [String: String]) -> (status: Int, payload: Any) {
        let sub = parts.count > 1 ? parts[1] : ""
        guard method == "GET" else { return (200, dj(["ok": true, "id": 8200, "omitidos": [DemoJSON]()])) }
        if sub == "mias" {
            return (200, dj([
                "hoy": DemoClock.day(epoch),
                "vacacionesDelAnio": 6,
                "proximas": [ausenciaDemo(8110, DemoMode.meId, "VACATION", "Vacaciones", "PENDING", enDias: 6, dias: 2)],
                "anteriores": [ausenciaDemo(8111, DemoMode.meId, "VACATION", "Vacaciones", "APPROVED", enDias: -40, dias: 4)],
            ]))
        }
        guard DemoMode.rol == nil else { return (403, dj(["statusCode": 403, "message": "No tienes personas a tu cargo"])) }
        let desde = query["desde"] ?? ""
        let hasta = query["hasta"] ?? "9999"
        let delMes = ausenciasDemo.filter { (($0["desde"] as? String) ?? "") <= hasta && (($0["hasta"] as? String) ?? "") >= desde }
        return (200, dj([
            "hoy": DemoClock.day(epoch),
            "administra": true,
            "pendientes": delMes.filter { ($0["estado"] as? String) == "PENDING" }.count,
            "personas": DemoData.team.map { p in
                dj(["id": p.id, "nombre": p.nombre, "puesto": p.puesto, "puedeAsignar": true])
            },
            "ausencias": delMes,
            "decididas": [ausenciaDemo(8104, 102, "PERSONAL", "Permiso con goce", "REJECTED", enDias: 5, dias: 1, motivo: "Trámite en el banco")],
        ]))
    }

    // MARK: Pagar un periodo

    func routePagosPeriodo(method: String, parts: [String], query: [String: String]) -> (status: Int, payload: Any) {
        guard DemoMode.rol == nil else { return (403, dj(["statusCode": 403, "message": "La nómina la paga dirección"])) }
        guard method == "GET" else { return (200, dj(["ok": true, "id": 8301])) }
        let desde = query["desde"] ?? DemoClock.day(epoch)
        let hasta = query["hasta"] ?? desde
        let habiles = AusenciasReglas.dias(desde: desde, hasta: hasta)
            .filter { AusenciasReglas.dias(desde: HorariosReglas.lunes($0), hasta: $0).count <= 5 }
        let sueldoDiario = 640
        func faltas(_ id: Int) -> Int { id == 104 ? min(1, habiles.count) : 0 }
        if parts.count > 2, parts[2] == "persona" {
            let persona = DemoData.person(Int(query["userId"] ?? "") ?? 102)
            let sugeridos: [DemoJSON] = habiles.prefix(faltas(persona.id)).map {
                dj(["fecha": $0, "concepto": "Falta del \(HorariosReglas.dia($0))", "monto": sueldoDiario])
            }
            return (200, dj([
                "userId": persona.id,
                "nombre": persona.nombre,
                "renglones": [
                    dj(["concepto": "Sueldo", "detalle": "\(habiles.count) días de trabajo", "importe": habiles.count * sueldoDiario]),
                    dj(["concepto": "Horas extra aprobadas", "detalle": "2 h", "importe": 320]),
                ],
                "total": habiles.count * sueldoDiario + 320,
                "asistencia": asistenciaDemo(esperados: habiles.count, faltas: faltas(persona.id)),
                "sugeridos": sugeridos,
                "avisos": [String](),
                "historial": [DemoJSON](),
            ]))
        }
        let filas: [DemoJSON] = DemoData.team.map { p in
            dj([
                "userId": p.id,
                "nombre": p.nombre,
                "puesto": p.puesto,
                "total": habiles.count * sueldoDiario + 320,
                "asistencia": asistenciaDemo(esperados: habiles.count, faltas: faltas(p.id)),
                "sugeridos": faltas(p.id),
            ])
        }
        return (200, dj([
            "hoy": DemoClock.day(epoch),
            "filas": filas,
            "totales": dj([
                "porPagar": filas.count * (habiles.count * sueldoDiario + 320),
                "personas": filas.count,
                "pagado": 0,
                "pagadas": 0,
            ]),
        ]))
    }
}
