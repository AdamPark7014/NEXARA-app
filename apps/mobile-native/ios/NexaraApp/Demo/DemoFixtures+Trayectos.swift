import Foundation

// Trayecto de una actividad en la demostración (`me/activities/:id/trayectos`): la ida al sitio
// y el regreso a la oficina, con las mismas reglas y los mismos mensajes que
// apps/api/src/activities/trayectos/. Cada ruteo devuelve `DemoRespuesta`; `DemoBackend` la
// serializa. Solo se siembra la ida de hoy a la actividad que ya va en curso (AN-0156): sale de la oficina
// DESPUÉS de la entrada y llega antes de que arranque la actividad; lo demás aparece cuando se toca
// «Iniciar trayecto».

/// Un tramo del trayecto en la demo.
struct DemoTrayecto {
    let id: Int
    let activityId: Int
    /// IDA | REGRESO
    let tipo: String
    let startedAt: Date
    var endedAt: Date?
    /// LLEGADA | INICIO | SALIDA | NUEVO
    var finMotivo: String?
    /// Lo que «daba la ruta» al salir.
    let estimadoMin: Int
    /// AUTO | TRANSPORTE
    var modo = "AUTO"
}

extension DemoStore {
    /// Lo que da la ruta desde la oficina en la demo (el servidor la pide a Google u OSRM).
    private static let rutaIdaMin = 12
    private static let rutaRegresoMin = 21
    /// Ruta + 25 % (`TOLERANCIA_TRAYECTO` del API).
    private static let toleranciaTrayecto = 1.25
    /// Un tramo abierto más de esto ya no es un traslado (`TOPE_TRAYECTO_MIN` del API).
    private static let topeTrayectoMin = 6 * 60
    /// La actividad «de ahora» (la que trae el reloj corriendo en Inicio).
    private static let actividadDeAhora = 5156

    /// La ida de hoy a la actividad en curso, ya cerrada: sale 2 min después de la entrada y llega un minuto antes
    /// de que arranque la actividad (nunca antes de la entrada ni después de «ahora»). Sin entrada hoy, o si los
    /// horarios no dan, no hay trayecto sembrado.
    private func trayectosSembrados() -> [DemoTrayecto] {
        guard let entrada = myEntry, let actividad = activity(Self.actividadDeAhora) else { return [] }
        let salida = entrada.addingTimeInterval(2 * 60)
        let llegada = min(
            salida.addingTimeInterval(TimeInterval(Self.rutaIdaMin - 3) * 60),
            at(actividad.startMin).addingTimeInterval(-60)
        )
        guard llegada > salida, llegada <= epoch else { return [] }
        return [DemoTrayecto(
            id: 7600,
            activityId: actividad.id,
            tipo: "IDA",
            startedAt: salida,
            endedAt: llegada,
            finMotivo: "INICIO",
            estimadoMin: Self.rutaIdaMin
        )]
    }

    private func trayectoFallo(_ status: Int, _ mensaje: String) -> DemoRespuesta {
        (status, dj(["statusCode": status, "message": mensaje]))
    }

    /// `GET me/activities/:id/trayectos`, `POST …/trayectos` `{tipo, lat?, lng?}` y
    /// `POST …/trayectos/terminar` `{lat?, lng?}`.
    func routeTrayectos(method: String, parts: [String], activityId: Int, json: DemoJSON, now: Date, query: [String: String] = [:]) -> DemoRespuesta {
        let modoPedido = query["modo"] ?? "TRANSPORTE"
        let tipoPedido = query["tipo"] ?? "IDA"
        let sub = parts.count > 4 ? parts[4] : ""
        if method == "GET", sub == "ruta" { return (200, rutaDemo(modo: modoPedido, tipo: tipoPedido)) }
        if method == "GET" {
            let todos = trayectosSembrados() + trayectos
            let lista = todos.filter { $0.activityId == activityId }.map { trayectoJSON($0, now: now) }
            return (200, lista)
        }
        guard method == "POST" else { return (200, DemoJSON()) }

        // Dónde va: en la demo siempre va en la ruta.
        if sub == "punto" {
            return (200, dj(["desvio": dj(["activityId": activityId, "metros": 40, "fuera": false, "avisado": false])]))
        }

        // «Llegué»: cierra el tramo abierto de esta actividad.
        if sub == "terminar" {
            guard let indice = trayectos.lastIndex(where: { $0.activityId == activityId && $0.endedAt == nil }) else {
                return trayectoFallo(400, "No tienes un trayecto en curso en esta actividad.")
            }
            trayectos[indice].endedAt = now
            trayectos[indice].finMotivo = "LLEGADA"
            return (200, trayectoJSON(trayectos[indice], now: now))
        }

        // «Iniciar trayecto» (IDA) o «Regreso a la oficina» (REGRESO).
        let tipo = json["tipo"] as? String ?? ""
        guard tipo == "IDA" || tipo == "REGRESO" else {
            return trayectoFallo(400, "Indica si es la ida o el regreso.")
        }
        if tipo == "IDA", let a = activity(activityId), isClosed(a) {
            return trayectoFallo(400, "La actividad ya está cerrada.")
        }
        if trayectos.contains(where: { $0.activityId == activityId && $0.tipo == tipo && $0.endedAt == nil }) {
            return trayectoFallo(
                400,
                tipo == "IDA" ? "Ya vas en camino: marca tu llegada o inicia la actividad." : "Ya vas de regreso."
            )
        }
        // Nadie va a dos lugares a la vez: lo que tuviera abierto (de esta u otra actividad) se cierra.
        cerrarTrayectos(motivo: "NUEVO", now: now)
        nextTrayectoId += 1
        let tramo = DemoTrayecto(
            id: nextTrayectoId,
            activityId: activityId,
            tipo: tipo,
            startedAt: now,
            endedAt: nil,
            finMotivo: nil,
            estimadoMin: tipo == "IDA" ? Self.rutaIdaMin : Self.rutaRegresoMin,
            modo: json["modo"] as? String ?? "AUTO"
        )
        trayectos.append(tramo)
        return (200, trayectoJSON(tramo, now: now))
    }

    /// Los pasos del transporte en la demo, con el texto como lo arma la API.
    private var pasosDemo: [DemoJSON] {
        [
            dj(["tipo": "CAMINAR", "minutos": 4, "metros": 300, "texto": "Camina 4 min a Paseo Bravo"]),
            dj(["tipo": "CAMION", "minutos": 15, "metros": 6000, "linea": "L2", "sube": "Paseo Bravo", "baja": "CAPU",
                "paradas": 9, "texto": "Toma L2 hacia CAPU en Paseo Bravo y baja en CAPU (9 paradas, 15 min)"]),
            dj(["tipo": "CAMINAR", "minutos": 3, "metros": 220, "texto": "Camina 3 min al sitio"]),
        ]
    }

    /// `GET …/trayectos/ruta`: como cuando no hay ruta de Google en auto, y con pasos y pasaje en transporte.
    private func rutaDemo(modo: String, tipo: String) -> DemoJSON {
        let minutos = tipo == "REGRESO" ? Self.rutaRegresoMin : Self.rutaIdaMin
        let destino = dj(["lat": 19.0433, "lng": -98.1981, "nombre": tipo == "REGRESO" ? "Oficina" : "Sitio"])
        if modo == "TRANSPORTE" {
            return dj([
                "tipo": tipo, "modo": modo, "minutos": minutos + 10, "km": 6.5, "fuente": "google", "aproximada": false,
                "pasos": pasosDemo, "caminataMin": 7, "destino": destino,
                "pasaje": dj(["monto": 17, "fuente": "tarifa", "abordajes": 2]),
            ])
        }
        return dj([
            "tipo": tipo, "modo": modo, "minutos": minutos, "km": 6.2, "fuente": "osrm", "aproximada": true,
            "pasos": [DemoJSON](), "destino": destino,
        ])
    }

    /// Cierra lo abierto (todo, o solo una actividad o un tipo), como `cerrarAbiertos` del API:
    /// la ida al iniciar la actividad (INICIO) y todo al checar salida (SALIDA).
    func cerrarTrayectos(motivo: String, now: Date, activityId: Int? = nil, tipo: String? = nil) {
        for indice in trayectos.indices where trayectos[indice].endedAt == nil {
            if let activityId, trayectos[indice].activityId != activityId { continue }
            if let tipo, trayectos[indice].tipo != tipo { continue }
            trayectos[indice].endedAt = now
            trayectos[indice].finMotivo = motivo
        }
    }

    /// La forma de `trayectoDto` del API: minutos hasta ahora si sigue abierto, con tope, y la
    /// calificación contra la ruta + 25 % solo al cerrar.
    private func trayectoJSON(_ tramo: DemoTrayecto, now: Date) -> DemoJSON {
        let fin = tramo.endedAt ?? now
        let transcurridos = max(0, Int((fin.timeIntervalSince(tramo.startedAt) / 60).rounded()))
        let minutos = min(Self.topeTrayectoMin, transcurridos)
        var json = dj([
            "id": tramo.id,
            "activityId": tramo.activityId,
            "userId": DemoMode.meId,
            "tipo": tramo.tipo,
            "modo": tramo.modo,
            "startedAt": DemoClock.iso(tramo.startedAt),
            "endedAt": isoOrNull(tramo.endedAt),
            "minutos": minutos,
            "estimadoMin": tramo.estimadoMin,
            "estimadoFuente": "aproximado",
        ])
        if tramo.modo == "TRANSPORTE" {
            json["pasos"] = pasosDemo
            json["pasaje"] = 17
            json["pasajeFuente"] = "tarifa"
            json["pasajeAbordajes"] = 2
        }
        if let motivo = tramo.finMotivo {
            json["finMotivo"] = motivo
        } else {
            json["finMotivo"] = NSNull()
        }
        if tramo.endedAt != nil, tramo.estimadoMin > 0 {
            let tope = Int((Double(tramo.estimadoMin) * Self.toleranciaTrayecto).rounded())
            json["estado"] = minutos <= tope ? "en_tiempo" : "excedido"
        } else {
            json["estado"] = NSNull()
        }
        return json
    }
}
