import Foundation

// «Asignar con IA y por voz» de la demostración (dirección v2, punto 4): `ai/asistente/estado`,
// `ai/asistente/interpretar`, `ai/voz/estado` y `ai/voz/transcribir`. Nada sale del teléfono: el dictado
// «transcribe» siempre la misma frase en español natural, y la interpretación devuelve la misma instalación para dos
// personas del demo, con dos preguntas (de qué proyecto es y en cuántos días) que se contestan en el chat, con la forma
// EXACTA de `PropuestaActividad` de la API (`apps/api/src/ai/asistente/asistente-actividades.ts`).
//
// `NEXARA_DEMO_ASISTENTE` (solo para capturas, ver `AsistenteIaModelo`): `texto` (la hoja trae el dictado ya
// escrito), `propuestas` (ya interpretado), `solicitar` (cliente nuevo de quien no puede darlo de alta), `escuchando` (grabando en manos libres) y `sinia` (la IA no responde:
// «IA no disponible»).

extension DemoStore {
    /// Lo que «dice» el dictado del demo, siempre igual.
    static let asistenteTranscripcion =
        "Diego y Javier van a instalar 24 cámaras en el Plantel Norte del Colegio Montebello mañana a las 10."

    /// Un cliente que no está registrado, dicho por quien no puede darlo de alta: la tarjeta ofrece «Solicitar».
    static let asistentePedidoSinPermiso = "Diego va a instalar 8 cámaras en la Guardería Los Pinos mañana a las 10."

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
            let conversacion = (json["conversacion"] as? [DemoJSON]) ?? []
            if Self.sinAcentos(texto).lowercased().contains("guarderia") { return (200, fxAsistenteSolicitar()) }
            let esAtajo = conversacion.isEmpty && texto.hasPrefix("Que ") && !texto.contains(" — ")
            return (200, esAtajo ? fxAsistenteAtajo(texto) : fxAsistenteInterpretar(texto, conversacion: conversacion))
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

    /// Los días de trabajo del pedido (desde mañana, sin domingo) con su inicio a las 10:00 en ISO.
    private func fxAsistenteDias(_ cuantos: Int) -> [(dia: String, inicio: String)] {
        let calendario = NxFormat.calendar
        var fecha = DemoClock.now
        var dias: [(dia: String, inicio: String)] = []
        while dias.count < cuantos {
            fecha = calendario.date(byAdding: .day, value: 1, to: fecha) ?? fecha.addingTimeInterval(86_400)
            if calendario.component(.weekday, from: fecha) == 1 { continue }
            let diez = calendario.date(bySettingHour: 10, minute: 0, second: 0, of: fecha) ?? fecha
            dias.append((dia: DemoClock.day(fecha), inicio: NxFormat.isoString(diez)))
        }
        return dias
    }

    private func fxAsistenteReferencia(_ id: Int, _ nombre: String) -> DemoJSON {
        dj(["id": id, "nombre": nombre])
    }

    /// El colegio tiene dos proyectos abiertos: por eso se pregunta de cuál es.
    private static let asistenteColegioId = 4103
    private static let asistenteProyectos: [(id: Int, nombre: String)] = [
        (id: 7003, nombre: "Ampliación de aulas · Fase 2"),
        (id: 7011, nombre: "Biblioteca y laboratorios"),
    ]

    private static func sinAcentos(_ texto: String) -> String {
        texto.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
    }

    /// Las listas para corregir una tarjeta: clientes con su tipo, proyectos, sucursales y qué recibe cada persona.
    private func fxAsistenteOpciones() -> DemoJSON {
        let clientes: [DemoJSON] = DemoData.clients
            .sorted { $0.name < $1.name }
            .map { dj(["id": $0.serviceId, "nombre": $0.name, "sectores": $0.sectors]) }
        let otros = DemoData.projects.filter { $0.status == "ACTIVE" && $0.clientServiceId != Self.asistenteColegioId }
        var proyectos: [DemoJSON] = otros.map { dj(["id": $0.id, "nombre": $0.title, "clientId": $0.clientServiceId]) }
        for proyecto in Self.asistenteProyectos {
            proyectos.append(dj(["id": proyecto.id, "nombre": proyecto.nombre, "clientId": Self.asistenteColegioId]))
        }
        let sucursales: [DemoJSON] = [
            dj(["id": 8101, "nombre": "Plantel Norte", "clientId": Self.asistenteColegioId, "city": "Puebla",
                "state": "Puebla", "address": "Av. Las Torres 100"]),
            dj(["id": 8102, "nombre": "Plantel Sur", "clientId": Self.asistenteColegioId, "city": "Puebla",
                "state": "Puebla", "address": "Calle de los Fresnos 25"]),
        ]
        var recibe: [String: [String]] = [:]
        for persona in DemoData.people {
            recibe[String(persona.id)] = ["tarea", "proyecto", "obra", "servicio", "administrativa"]
        }
        return dj(["recibe": recibe, "clientes": clientes, "proyectos": proyectos, "sucursales": sucursales])
    }

    private func fxAsistenteRespuesta(_ propuestas: [DemoJSON], preguntas: [DemoJSON]) -> DemoJSON {
        var respuesta = dj([
            "propuestas": propuestas,
            "preguntas": preguntas,
            "opciones": fxAsistenteOpciones(),
            "uso": dj(["modelo": "demo", "tokensEntrada": 0, "tokensSalida": 0]),
        ])
        let textos = preguntas.compactMap { $0["texto"] as? String }
        if textos.count == 1 {
            respuesta["mensaje"] = textos[0]
        } else if !textos.isEmpty {
            let numeradas = textos.enumerated().map { "\($0.offset + 1). \($0.element)" }
            respuesta["mensaje"] = (["Me falta esto para dejarlas completas:"] + numeradas).joined(separator: "\n")
        }
        return respuesta
    }

    /// `POST ai/asistente/interpretar`: Diego y Javier hacen la MISMA instalación. La primera lectura pregunta de qué
    /// proyecto es y en cuántos días; con lo que se conteste en el chat vuelven todas las propuestas ya corregidas.
    func fxAsistenteInterpretar(_ texto: String = "", conversacion: [DemoJSON] = []) -> DemoJSON {
        var respuestas = conversacion
            .filter { ($0["de"] as? String) == "persona" }
            .dropFirst()
            .compactMap { $0["texto"] as? String }
        if !conversacion.isEmpty { respuestas.append(texto) }
        let dicho = Self.sinAcentos(respuestas.joined(separator: ". "))

        let proyecto = Self.asistenteProyectos.first { dicho.contains(Self.sinAcentos($0.nombre)) }
        let enDos = dicho.contains("2 dias") || dicho.contains("dos dias")
        let enUno = dicho.contains("un solo dia") || dicho.contains("un dia")
        let fechas = fxAsistenteDias(enDos ? 2 : 1)

        var propuestas: [DemoJSON] = []
        for (numeroDia, fecha) in fechas.enumerated() {
            for (posicion, persona) in [DemoData.person(102), DemoData.person(104)].enumerated() {
                propuestas.append(fxAsistenteInstalacion(
                    persona: persona,
                    camaras: posicion == 0 ? "1 a 12" : "13 a 24",
                    fecha: fecha,
                    parte: fechas.count > 1 ? " · día \(numeroDia + 1) de \(fechas.count)" : "",
                    minutos: fechas.count > 1 ? 360 : 420,
                    proyecto: proyecto
                ))
            }
        }
        let indices = Array(propuestas.indices)
        var preguntas: [DemoJSON] = []
        if proyecto == nil {
            let nombres = Self.asistenteProyectos.map { $0.nombre }
            preguntas.append(dj([
                "clave": "proyecto",
                "texto": "¿De qué proyecto de Colegio Montebello es: «\(nombres[0])» o «\(nombres[1])»?",
                "opciones": nombres,
                "titulo": "Proyecto",
                "entrada": "opciones",
                "corta": "¿De qué proyecto de Colegio Montebello es?",
                "obligatoria": true,
                "indices": indices,
            ]))
        }
        if !enDos && !enUno {
            preguntas.append(dj([
                "clave": "dias",
                "texto": "Es trabajo de unas 24 h entre 2 personas y no cabe en un día. ¿Lo reparto en 2 días o lo dejo en uno solo?",
                "opciones": ["2 días", "Un solo día"],
                "titulo": "Días",
                "entrada": "opciones",
                "obligatoria": false,
                "indices": indices,
            ]))
        }
        return fxAsistenteRespuesta(propuestas, preguntas: preguntas)
    }

    /// Cliente y proyecto nuevos: un solo tipo («Proyectos · Instalación») y a quién se le pide el alta.
    func fxAsistenteSolicitar() -> DemoJSON {
        let cliente = "Guardería Los Pinos"
        let proyecto = "Instalar 8 cámaras en \(cliente)"
        let encargado = DemoData.person(106)
        var propuesta = fxAsistenteInstalacion(
            persona: DemoData.person(102), camaras: "1 a 8", fecha: fxAsistenteDias(1)[0], parte: "", minutos: 420, proyecto: nil
        )
        var payload = propuesta["payload"] as? DemoJSON ?? DemoJSON()
        for clave in ["clientId", "branchName", "branchCity", "branchState", "branchAddress", "destino", "trasladoMin", "trasladoModo"] {
            payload.removeValue(forKey: clave)
        }
        payload["titulo"] = proyecto
        payload["indicaciones"] = "Instalar 8 cámaras y dejar las pruebas."
        payload["clienteNuevo"] = cliente
        payload["proyectoNuevo"] = proyecto
        for clave in ["cliente", "sucursal", "traslado"] { propuesta.removeValue(forKey: clave) }
        propuesta["titulo"] = proyecto
        propuesta["indicaciones"] = "Instalar 8 cámaras y dejar las pruebas."
        propuesta["textoCliente"] = cliente
        propuesta["clienteNuevo"] = cliente
        propuesta["proyectoNuevo"] = proyecto
        propuesta["razonTipo"] = "Es una instalación."
        propuesta["resumen"] = "Proyectos · Instalación para \(DemoData.person(102).nombre) en \(cliente)"
        propuesta["duracionDetalle"] = "Instalar 8 cámaras 480 min · tope de la jornada: 420 min"
        propuesta["payload"] = payload
        var respuesta = fxAsistenteRespuesta([propuesta], preguntas: [])
        var opciones = respuesta["opciones"] as? DemoJSON ?? DemoJSON()
        opciones["altas"] = dj([
            "cliente": false,
            "proyecto": false,
            "a": dj(["proyectos": fxAsistenteReferencia(encargado.id, encargado.nombre)]),
        ])
        respuesta["opciones"] = opciones
        return respuesta
    }

    /// «Escribe el atajo»: UNA propuesta (el servicio de la clínica) con el sistema que se lee en el texto y el tipo del
    /// modelo único, como la API desde el 20-12-2026. La persona la fija la app con la que se eligió.
    func fxAsistenteAtajo(_ texto: String) -> DemoJSON {
        let fecha = fxAsistenteDias(1)[0]
        let clinicaId = DemoData.clients.first { $0.name == "Clínica Santa Elena" }?.serviceId ?? 4106
        var primera = fxAsistenteRevision(
            diego: DemoData.person(102),
            clienteId: clinicaId,
            dia: fecha.dia,
            inicio: fecha.inicio
        )
        let sistema = Self.sistemaDelTexto(texto)
        var payload = primera["payload"] as? DemoJSON ?? DemoJSON()
        payload["sistema"] = sistema
        payload["tipoClave"] = "servicios.preventivo"
        primera["payload"] = payload
        primera["sistema"] = sistema
        primera["tipoClave"] = "servicios.preventivo"
        primera["tipoNombre"] = "Servicios · Preventivo"
        return fxAsistenteRespuesta([primera], preguntas: [])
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

    /// «Proyectos · Instalación» en el Plantel Norte: igual para los dos, solo cambia qué cámaras le tocan a cada uno.
    private func fxAsistenteInstalacion(
        persona: DemoPerson,
        camaras: String,
        fecha: (dia: String, inicio: String),
        parte: String,
        minutos: Int,
        proyecto: (id: Int, nombre: String)?
    ) -> DemoJSON {
        let titulo = "Instalación de cámaras · Colegio Montebello\(parte)"
        let indicaciones = "Instalar 24 cámaras en el Plantel Norte.\nTe toca: cámaras \(camaras)."
        var payload = dj([
            "titulo": titulo,
            "indicaciones": indicaciones,
            "prioridad": "Media",
            "estatus": "Pendiente",
            "coreKind": "proyecto",
            "activityType": "CLIENT",
            "ticketType": "INSTALACION",
            "workType": "ISSUE",
            "creadoPorId": DemoMode.meId,
            "evidencePhotoRequired": 4,
            "tiempoEstimadoMin": minutos,
            "fechaInicio": fecha.inicio,
            "fechaEntregaEsperada": fecha.inicio,
            "fechaMaxima": fecha.inicio,
            "assignmentCharge": "ejecucion",
            "clientId": Self.asistenteColegioId,
            "responsableId": persona.id,
            "complejidad": "COMPLEJA",
            "complejidadSugerida": "COMPLEJA",
            "tipoClave": "proyectos.instalacion",
            "sistema": "Cámaras (CCTV)",
            "branchName": "Plantel Norte",
            "branchCity": "Puebla",
            "branchState": "Puebla",
            "branchAddress": "Av. Las Torres 100",
            "destino": dj(["direccion": "Av. Las Torres 100, Puebla", "lat": 19.07, "lng": -98.21]),
            "trasladoMin": 35,
            "trasladoModo": "AUTO",
        ])
        if let proyecto { payload["projectId"] = proyecto.id }
        let agenda = dj([
            "dia": fecha.dia,
            "hora": "10:00",
            "horaDicha": true,
            "diaDicho": true,
        ])
        let traslado = dj([
            "lugar": "Plantel Norte",
            "direccion": "Av. Las Torres 100, Puebla",
            "lat": 19.07,
            "lng": -98.21,
            "minutos": 35,
        ])
        var propuesta = dj([
            "tipo": "proyecto",
            "tipoEtiqueta": "Proyecto",
            "tipoClave": "proyectos.instalacion",
            "tipoNombre": "Proyectos · Instalación",
            "tipoUnico": dj([
                "clave": "proyectos.instalacion", "nombre": "Instalación", "area": "proyectos", "areaNombre": "Proyectos",
            ]),
            "sistema": "Cámaras (CCTV)",
            "traslado": traslado,
            "razonTipo": "Colegio Montebello es cliente de proyecto.",
            "resumen": "Proyectos · Instalación para \(persona.nombre) en Colegio Montebello · Plantel Norte",
            "titulo": titulo,
            "textoResponsable": persona.primerNombre,
            "responsable": fxAsistenteReferencia(persona.id, persona.nombre),
            "responsableCandidatos": [DemoJSON](),
            "textoCliente": "Colegio Montebello",
            "cliente": fxAsistenteReferencia(Self.asistenteColegioId, "Colegio Montebello"),
            "clienteCandidatos": [DemoJSON](),
            "sucursal": fxAsistenteReferencia(8101, "Plantel Norte"),
            "proyectoCandidatos": [DemoJSON](),
            "fechaInicio": fecha.inicio,
            "agenda": agenda,
            "duracionMin": minutos,
            "prioridad": "Media",
            "encargo": "ejecucion",
            "indicaciones": indicaciones,
            "responsableOrigen": "dicho",
            "duracionOrigen": "estimada",
            "duracionDetalle": "Instalar 24 cámaras 1440 min · entre 2 personas",
            "complejidad": "COMPLEJA",
            "ayudantes": [DemoJSON](),
            "herramientas": [DemoJSON](),
            "faltantes": [String](),
            "avisos": [String](),
            "correcciones": [DemoJSON](),
            "camposEvidencia": [DemoJSON](),
            "payload": payload,
        ])
        if let proyecto { propuesta["proyecto"] = fxAsistenteReferencia(proyecto.id, proyecto.nombre) }
        return propuesta
    }
}
