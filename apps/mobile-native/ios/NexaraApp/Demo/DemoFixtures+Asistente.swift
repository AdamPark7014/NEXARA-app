import Foundation

// «Asignar con IA y por voz» de la demostración (dirección v2, punto 4): `ai/asistente/estado`,
// `ai/asistente/interpretar`, `ai/voz/estado` y `ai/voz/transcribir`. Nada sale del teléfono: el dictado
// «transcribe» siempre la misma frase en español natural, y la interpretación devuelve dos propuestas con las
// personas y los clientes del demo y el reloj del demo (hoy 09:41), con la forma EXACTA de `PropuestaActividad`
// de la API (`apps/api/src/ai/asistente/asistente-actividades.ts`).
//
// `NEXARA_DEMO_ASISTENTE` (solo para capturas, ver `AsistenteIaModelo`): `texto` (la hoja trae el dictado ya
// escrito), `propuestas` (ya interpretado), `escuchando` (grabando en manos libres) y `sinia` (la IA no responde:
// «IA no disponible»).

extension DemoStore {
    /// Lo que «dice» el dictado del demo, siempre igual.
    static let asistenteTranscripcion =
        "Pon a Diego a revisar las cámaras de la Clínica Santa Elena mañana a las 10, dos horas. "
        + "Y que Javier haga el levantamiento del Parque Industrial San José hoy a las 14:00."

    private static var asistenteSinIa: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_ASISTENTE"]?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased() == "sinia"
    }

    /// `ai/asistente/*` y `ai/voz/*`. `nil` = esta ruta no es de aquí.
    func routeAsistente(method: String, parts: [String], json: DemoJSON) -> DemoRespuesta? {
        guard parts.count >= 3 else { return nil }
        let grupo = parts[1]
        let accion = parts[2]
        if method == "GET", grupo == "asistente", accion == "estado" {
            return (200, dj(["disponible": true, "modelo": "demo"]))
        }
        if method == "POST", grupo == "asistente", accion == "interpretar" {
            if DemoStore.asistenteSinIa {
                return (503, dj([
                    "statusCode": 503,
                    "message": "La IA no está respondiendo ahora. Inténtalo en unos minutos.",
                    "code": "IA_NO_DISPONIBLE",
                ]))
            }
            // «Escribe el atajo» de Atajos manda «Que <persona>: <texto>»; el «aclarar» de la tarjeta lleva « — ».
            let texto = (json["texto"] as? String) ?? ""
            let esAtajo = texto.hasPrefix("Que ") && !texto.contains(" — ")
            return (200, esAtajo ? fxAsistenteAtajo(texto) : fxAsistenteInterpretar())
        }
        if method == "GET", grupo == "voz", accion == "estado" {
            return (200, dj(["disponible": true]))
        }
        if method == "POST", grupo == "voz", accion == "transcribir" {
            return (200, dj(["texto": DemoStore.asistenteTranscripcion]))
        }
        return nil
    }

    // MARK: Lo que se guarda al crear

    /// Lo que «Asignar con IA» y «Escribe el atajo» mandan DESPUÉS de crear: `POST activities/:id/team` (el responsable de
    /// LEAD y cada ayudante de TECNICO), `PUT activities/:id/herramientas` y `PUT activities/:id/evidencia-campos`.
    /// Contestan como la API (la forma de lo guardado) sin cambiar nada más del demo. `nil` = esa ruta no es de aquí.
    func routeCompletarAsistente(method: String, accion: String, activityId: Int, json: DemoJSON) -> (payload: Any, status: Int)? {
        switch (method, accion) {
        case ("POST", "team"):
            let userId = json["userId"] as? Int ?? 0
            guard userId > 0 else { return (dj(["statusCode": 400, "message": "Falta la persona del equipo."]), 400) }
            var miembro = dj([
                "id": activityId * 1000 + userId,
                "activityId": activityId,
                "userId": userId,
                "rol": (json["rol"] as? String) ?? "TECNICO",
            ])
            if let horas = json["horasPlan"] as? Double { miembro["horasPlan"] = horas }
            if let notas = json["indicaciones"] as? String { miembro["indicaciones"] = notas }
            return (miembro, 201)
        case ("PUT", "herramientas"):
            var requisitos: [DemoJSON] = []
            for (posicion, fila) in ((json["requisitos"] as? [DemoJSON]) ?? []).enumerated() {
                requisitos.append(dj([
                    "id": activityId * 100 + posicion + 1,
                    "descripcion": (fila["descripcion"] as? String) ?? "",
                    "cantidad": (fila["cantidad"] as? Int) ?? 1,
                    "orden": posicion,
                ]))
            }
            return (dj(["requisitos": requisitos, "usePersonalKit": (json["usePersonalKit"] as? Bool) ?? false]), 200)
        case ("PUT", "evidencia-campos"):
            var campos: [DemoJSON] = []
            for (posicion, fila) in ((json["campos"] as? [DemoJSON]) ?? []).enumerated() {
                let momentos = (fila["momentos"] as? [String]) ?? []
                var campo = dj([
                    "id": activityId * 100 + posicion + 1,
                    "nombre": (fila["nombre"] as? String) ?? "",
                    "momentos": momentos,
                    "orden": posicion,
                    "fotos": DemoJSON(),
                    "pendientes": momentos,
                    "completo": false,
                ])
                if let notas = fila["notas"] as? String { campo["notas"] = notas } else { campo["notas"] = NSNull() }
                campos.append(campo)
            }
            return (campos, 200)
        default:
            return nil
        }
    }

    // MARK: Interpretar

    /// Mañana (día de México) y las dos horas del dictado, a partir del reloj del demo.
    private func fxAsistenteFechas() -> (hoy: String, manana: String, inicioManana: String, inicioHoy: String) {
        let ahora = DemoClock.now
        let calendario = NxFormat.calendar
        let diaManana = calendario.date(byAdding: .day, value: 1, to: ahora) ?? ahora.addingTimeInterval(86_400)
        let diez = calendario.date(bySettingHour: 10, minute: 0, second: 0, of: diaManana) ?? diaManana
        let catorce = calendario.date(bySettingHour: 14, minute: 0, second: 0, of: ahora) ?? ahora
        return (DemoClock.day(ahora), DemoClock.day(diaManana), NxFormat.isoString(diez), NxFormat.isoString(catorce))
    }

    private func fxAsistenteReferencia(_ id: Int, _ nombre: String) -> DemoJSON {
        dj(["id": id, "nombre": nombre])
    }

    /// `POST ai/asistente/interpretar`: «Pon a Diego a revisar las cámaras… y que Javier haga el levantamiento…».
    func fxAsistenteInterpretar() -> DemoJSON {
        let fechas = fxAsistenteFechas()
        let diego = DemoData.person(102)
        let javier = DemoData.person(104)
        let clinica = DemoData.clients.first { $0.name == "Clínica Santa Elena" }
        let parque = DemoData.clients.first { $0.name == "Parque Industrial San José" }
        let clinicaId = clinica?.serviceId ?? 4106
        let parqueId = parque?.serviceId ?? 4105

        let revision = fxAsistenteRevision(
            diego: diego,
            clienteId: clinicaId,
            dia: fechas.manana,
            inicio: fechas.inicioManana
        )
        let levantamiento = fxAsistenteLevantamiento(
            javier: javier,
            clienteId: parqueId,
            dia: fechas.hoy,
            inicio: fechas.inicioHoy
        )
        let clientes: [DemoJSON] = DemoData.clients
            .sorted { $0.name < $1.name }
            .map { dj(["id": $0.serviceId, "nombre": $0.name]) }
        let opciones = dj([
            "clientes": clientes,
            "proyectos": [DemoJSON](),
            "sucursales": [DemoJSON](),
        ])
        return dj([
            "propuestas": [revision, levantamiento],
            "opciones": opciones,
            "uso": dj(["modelo": "demo", "tokensEntrada": 0, "tokensSalida": 0]),
        ])
    }

    /// «Escribe el atajo»: UNA propuesta (el servicio de la clínica) con el sistema que se lee en el texto y el tipo del
    /// modelo único, como la API desde el 20-12-2026. La persona la fija la app con la que se eligió.
    func fxAsistenteAtajo(_ texto: String) -> DemoJSON {
        var respuesta = fxAsistenteInterpretar()
        guard var primera = (respuesta["propuestas"] as? [DemoJSON])?.first else { return respuesta }
        var payload = primera["payload"] as? DemoJSON ?? DemoJSON()
        payload["sistema"] = Self.sistemaDelTexto(texto)
        payload["tipoClave"] = "servicios.preventivo"
        primera["payload"] = payload
        respuesta["propuestas"] = [primera]
        return respuesta
    }

    /// El sistema que nombra el texto (sin acentos ni mayúsculas); «Cámaras (CCTV)» si no nombra ninguno.
    static func sistemaDelTexto(_ texto: String) -> String {
        let t = texto.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
        let claves: [(palabras: [String], sistema: String)] = [
            (["acceso", "torniquete", "lector", "huella"], "Control de acceso"),
            (["red", "cableado", "switch", "wifi"], "Red y cableado"),
            (["alarma", "intrusion", "sensor"], "Alarma e intrusión"),
            (["incendio", "humo"], "Detección de incendio"),
            (["videoportero", "interfon"], "Videoportero e interfon"),
            (["audio", "voceo", "bocina"], "Audio y voceo"),
            (["ups", "energia", "regulador"], "Energía y UPS"),
        ]
        let hallado = claves.first { clave in clave.palabras.contains { t.contains($0) } }
        return hallado?.sistema ?? "Cámaras (CCTV)"
    }

    /// Servicio preventivo en la clínica, mañana a las 10, dos horas (las dijo la persona).
    private func fxAsistenteRevision(diego: DemoPerson, clienteId: Int, dia: String, inicio: String) -> DemoJSON {
        let titulo = "Revisión de cámaras · Clínica Santa Elena"
        let indicaciones = "Revisar las cámaras de la clínica y dejar el reporte de lo que se vea."
        let payload = dj([
            "titulo": titulo,
            "indicaciones": indicaciones,
            "prioridad": "Media",
            "estatus": "Pendiente",
            "coreKind": "servicio",
            "activityType": "INTERNAL",
            "ticketType": "PREVENTIVO",
            "workType": "ISSUE",
            "creadoPorId": DemoMode.meId,
            "evidencePhotoRequired": 4,
            "tiempoEstimadoMin": 120,
            "fechaInicio": inicio,
            "fechaEntregaEsperada": inicio,
            "fechaMaxima": inicio,
            "assignmentCharge": "ejecucion",
            "clientId": clienteId,
            "responsableId": diego.id,
            "complejidad": "ESTANDAR",
            "complejidadSugerida": "ESTANDAR",
        ])
        let agenda = dj([
            "dia": dia,
            "hora": "10:00",
            "horaDicha": true,
            "diaDicho": true,
        ])
        return dj([
            "tipo": "servicio",
            "tipoEtiqueta": "Servicio",
            "razonTipo": "Es una revisión en el sitio de un cliente.",
            "resumen": "Servicio para \(diego.nombre) en Clínica Santa Elena mañana, 10:00",
            "titulo": titulo,
            "textoResponsable": "Diego",
            "responsable": fxAsistenteReferencia(diego.id, diego.nombre),
            "responsableCandidatos": [DemoJSON](),
            "textoCliente": "Clínica Santa Elena",
            "cliente": fxAsistenteReferencia(clienteId, "Clínica Santa Elena"),
            "clienteCandidatos": [DemoJSON](),
            "proyectoCandidatos": [DemoJSON](),
            "fechaInicio": inicio,
            "agenda": agenda,
            "duracionMin": 120,
            "prioridad": "Media",
            "encargo": "ejecucion",
            "indicaciones": indicaciones,
            "responsableOrigen": "dicho",
            "duracionOrigen": "dicha",
            "complejidad": "ESTANDAR",
            "ayudantes": [DemoJSON](),
            "herramientas": [DemoJSON](),
            "faltantes": [String](),
            "avisos": [String](),
            "correcciones": [DemoJSON](),
            "camposEvidencia": [DemoJSON](),
            "payload": payload,
        ])
    }

    /// Tarea «Levantamiento» para Javier, hoy a las 14:00, con el tiempo que da la tabla (no lo dijeron).
    private func fxAsistenteLevantamiento(javier: DemoPerson, clienteId: Int, dia: String, inicio: String) -> DemoJSON {
        let titulo = "Levantamiento de sitio · Parque Industrial San José"
        let indicaciones = "Recorrer el parque, medir y fotografiar los puntos donde irán los equipos."
        let detalle = "Levantamiento 60 min + Ida 15 min + Vuelta 15 min"
        let payload = dj([
            "titulo": titulo,
            "indicaciones": indicaciones,
            "prioridad": "Media",
            "estatus": "Pendiente",
            "coreKind": "tarea",
            "activityType": "INTERNAL",
            "ticketType": "OTRO",
            "ticketTypeCustom": "Levantamiento",
            "workType": "ISSUE",
            "creadoPorId": DemoMode.meId,
            "evidencePhotoRequired": 4,
            "tiempoEstimadoMin": 90,
            "fechaInicio": inicio,
            "fechaEntregaEsperada": inicio,
            "fechaMaxima": inicio,
            "assignmentCharge": "ejecucion",
            "clientId": clienteId,
            "responsableId": javier.id,
            "complejidad": "BASICA",
            "complejidadSugerida": "BASICA",
        ])
        let agenda = dj([
            "dia": dia,
            "hora": "14:00",
            "horaDicha": true,
            "diaDicho": true,
        ])
        return dj([
            "tipo": "tarea",
            "tipoEtiqueta": "Tarea",
            "razonTipo": "Es un trabajo del día, sin proyecto.",
            "resumen": "Tarea · Levantamiento para \(javier.nombre) en Parque Industrial San José hoy, 14:00",
            "titulo": titulo,
            "textoResponsable": "Javier",
            "responsable": fxAsistenteReferencia(javier.id, javier.nombre),
            "responsableCandidatos": [DemoJSON](),
            "textoCliente": "Parque Industrial San José",
            "cliente": fxAsistenteReferencia(clienteId, "Parque Industrial San José"),
            "clienteCandidatos": [DemoJSON](),
            "proyectoCandidatos": [DemoJSON](),
            "fechaInicio": inicio,
            "agenda": agenda,
            "duracionMin": 90,
            "prioridad": "Media",
            "encargo": "ejecucion",
            "indicaciones": indicaciones,
            "responsableOrigen": "dicho",
            "duracionOrigen": "estimada",
            "duracionDetalle": detalle,
            "complejidad": "BASICA",
            "ayudantes": [DemoJSON](),
            "herramientas": [DemoJSON](),
            "faltantes": [String](),
            "avisos": [String](),
            "correcciones": [DemoJSON](),
            "camposEvidencia": [DemoJSON](),
            "payload": payload,
        ])
    }
}
