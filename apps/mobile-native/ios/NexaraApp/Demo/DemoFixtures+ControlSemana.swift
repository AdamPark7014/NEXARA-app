import Foundation

// «Control de la semana» de la demostración (`employee-payments/control-semanal`: días, descuentos, nota, ajuste, cerrar y
// reabrir). Nada es real; lo que se cambia dura lo que dura el demo.

private final class ControlSemanaDemo {
    static let shared = ControlSemanaDemo()
    var epoch: Date?
    var lugares: [String: String] = [:]
    var descuentos: [String: [DemoJSON]] = [:]
    var notas: [String: String] = [:]
    var ajustes: [String: Int] = [:]
    /// Lunes de las semanas cerradas.
    var cerradas: Set<String> = []
    /// Lunes de la semana → motivo con el que se reabrió.
    var motivos: [String: String] = [:]
    var siguiente = 900
}

extension DemoStore {
    private func controlEstado() -> ControlSemanaDemo {
        let e = ControlSemanaDemo.shared
        if e.epoch != epoch {
            e.epoch = epoch
            e.lugares = [:]
            e.descuentos = [:]
            e.notas = [:]
            e.ajustes = [:]
            e.cerradas = []
            e.motivos = [:]
        }
        return e
    }

    /// Centavos que se sumaron o restaron a mano en esta sesión (los usa «Cómo se calculó»).
    func controlSemanaAjuste(lunes: String, userId: Int) -> Int { controlEstado().ajustes["\(lunes)#\(userId)"] ?? 0 }

    /// `nil` = esta ruta no es de aquí.
    func routeControlSemana(method: String, parts: [String], query: [String: String], body: Data?) -> DemoRespuesta? {
        let e = controlEstado()
        let json = (body.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]) ?? [:]
        let semana = (json["semana"] as? String) ?? query["semana"] ?? ""
        let userId = json["userId"] as? Int ?? 0
        let llave = "\(semana)#\(userId)"
        let ok: DemoJSON = ["ok": true]
        switch (method, parts.count > 2 ? parts[2] : "") {
        case ("GET", ""):
            return (200, controlSemanaJSON(semana, e))
        case ("PATCH", "dia"):
            e.lugares["\(llave)#\((json["fecha"] as? String) ?? "")"] = json["lugar"] as? String
            return (200, ok)
        case ("PATCH", "fila"):
            e.notas[llave] = json["notaFila"] as? String
            return (200, ok)
        case ("PATCH", "pago"):
            e.ajustes[llave, default: 0] += Int((((json["monto"] as? Double) ?? 0) * 100).rounded())
            return (200, ok)
        case ("POST", "descuentos"):
            if parts.count > 3 {
                controlAgregar(e, llave, concepto: "Falta injustificada", monto: 550, sugerido: true)
            } else {
                controlAgregar(e, llave, concepto: (json["concepto"] as? String) ?? "", monto: (json["monto"] as? Double) ?? 0, sugerido: false)
            }
            return (201, ok)
        case ("DELETE", "descuentos"):
            let id = parts.count > 3 ? Int(parts[3]) : nil
            for (k, lista) in e.descuentos { e.descuentos[k] = lista.filter { ($0["id"] as? Int) != id } }
            return (200, ok)
        case ("POST", "cerrar"):
            e.cerradas.insert(semana)
            let cierre: DemoJSON = ["ok": true, "creados": 3, "actualizados": 0, "omitidos": 0, "errores": 0]
            return (201, cierre)
        case ("POST", "reabrir"):
            e.cerradas.remove(semana)
            e.motivos[semana] = json["motivo"] as? String
            let vacia: DemoJSON = ["ok": true, "avisos": [String]()]
            return (201, vacia)
        default:
            return nil
        }
    }

    private func controlAgregar(_ e: ControlSemanaDemo, _ llave: String, concepto: String, monto: Double, sugerido: Bool) {
        e.siguiente += 1
        let nuevo: DemoJSON = ["id": e.siguiente, "concepto": concepto, "monto": monto, "sugerido": sugerido, "aceptado": true]
        e.descuentos[llave, default: []].append(nuevo)
    }

    private func controlSemanaJSON(_ lunes: String, _ e: ControlSemanaDemo) -> DemoJSON {
        let cerrada = e.cerradas.contains(lunes)
        var filas: [DemoJSON] = []
        for (indice, id) in [102, 104, 106, 109, 108, 101].enumerated() {
            filas.append(controlFila(lunes, id: id, faltoElMartes: indice == 1, e))
        }
        var semana: DemoJSON = ["inicio": lunes, "fin": HorariosReglas.sumar(lunes, 6), "estado": cerrada ? "CERRADA" : "BORRADOR"]
        let quien: DemoJSON = ["nombre": DemoData.person(DemoMode.meId).nombre]
        if cerrada {
            semana["cerradaPor"] = quien
        } else if let motivo = e.motivos[lunes] {
            semana["reabiertaPor"] = quien
            semana["reabiertaMotivo"] = motivo
        }
        let permisos: DemoJSON = ["verMontos": true, "editar": !cerrada, "cerrar": !cerrada, "reabrir": cerrada]
        return ["semana": semana, "filas": filas, "permisos": permisos]
    }

    private func controlFila(_ lunes: String, id: Int, faltoElMartes: Bool, _ e: ControlSemanaDemo) -> DemoJSON {
        let llave = "\(lunes)#\(id)"
        var dias: [DemoJSON] = []
        var horas = 0.0
        var faltas = 0
        var sugerida = false
        for n in 0..<7 {
            let fecha = HorariosReglas.sumar(lunes, n)
            let trabajo = n < 5 && !(faltoElMartes && n == 1)
            let automatico = trabajo ? "Oficina" : (n < 5 ? "Falta" : "Descanso")
            let manual = e.lugares["\(llave)#\(fecha)"]
            let lugar = manual ?? automatico
            if lugar == "Falta" {
                faltas += 1
                sugerida = true
            }
            var dia: DemoJSON = [
                "fecha": fecha, "lugar": lugar, "lugarOrigen": manual == nil ? "auto" : "manual", "horas": trabajo ? 8.0 : 0.0, "falta": lugar == "Falta",
            ]
            if trabajo {
                horas += 8
                dia["entrada"] = "10:00"
                dia["salida"] = "18:00"
            }
            if manual != nil {
                let ajuste: DemoJSON = ["por": DemoData.person(DemoMode.meId).nombre]
                dia["ajuste"] = ajuste
            }
            dias.append(dia)
        }
        var descuentos = e.descuentos[llave] ?? []
        let yaAceptada = descuentos.contains { ($0["sugerido"] as? Bool) == true }
        if sugerida, !yaAceptada {
            let sugerencia: DemoJSON = [
                "id": "sugerido-\(lunes)", "concepto": "Falta injustificada", "monto": 550.0, "sugerido": true, "aceptado": false,
            ]
            descuentos.append(sugerencia)
        }
        var fila: DemoJSON = [
            "userId": id, "nombre": DemoData.person(id).nombre, "dias": dias, "horasTotales": horas, "faltas": faltas,
            "extrasMinutosPendientes": 0, "descuentos": descuentos, "total": 3_200.0,
        ]
        if let nota = e.notas[llave] { fila["notaFila"] = nota }
        return fila
    }
}
