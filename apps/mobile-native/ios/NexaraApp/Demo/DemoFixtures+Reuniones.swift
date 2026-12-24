import Foundation

/// Reuniones del modo demo (capturas de tienda y pruebas de UI): dos próximas, una realizada con acta y
/// acuerdos, y «Mis acuerdos» con uno vencido.
///
/// Adam, 20-12-2026: también se puede convocar una reunión, pasar lista, registrar acuerdos, cerrarla o cancelarla,
/// iniciar su videollamada y «grabarla» (sin micrófono: la pantalla de grabación corre el reloj con una onda de muestra y
/// la minuta sale de `fxMinutaDemo`). Todo vive en memoria y se borra al reiniciar la demostración.
private struct DemoReunionesEstado {
    /// El `epoch` de la demostración a la que pertenece: si cambia, se empieza de cero.
    var epoch: Date
    var siguienteId = 9100
    var siguienteAcuerdo = 7000
    /// Reuniones convocadas en la demostración (detalle completo).
    var nuevas: [DemoJSON] = []
    var estados: [Int: String] = [:]
    var notas: [Int: String] = [:]
    var cambios: [Int: DemoJSON] = [:]
    var videollamadas: Set<Int> = [9003]
    /// Resúmenes ya mandados al cliente: id de reunión → cuándo.
    var resumenes: [Int: String] = [:]
    var asistentes: [Int: [DemoJSON]] = [:]
    var invitados: [Int: [DemoJSON]] = [:]
    var acuerdosExtra: [Int: [DemoJSON]] = [:]
    var estadosAcuerdo: [Int: String] = [:]
    /// Grabaciones de la demostración: id de reunión → estado completo (como lo manda `GET grabaciones-reuniones/:id`).
    var grabaciones: [Int: DemoJSON] = [:]
    var sinGrabacion: Set<Int> = []
    var acuerdosAsignados: Set<Int> = []
}

extension DemoStore {
    private static var reunionesDemo: DemoReunionesEstado?

    private static let actaDemo: Data = {
        // PDF mínimo válido de una página: basta para que el visor lo abra.
        let texto = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
        return Data(texto.utf8)
    }()

    private func fxDia(_ dias: Int) -> String {
        let f = ISO8601DateFormatter()
        return f.string(from: Date().addingTimeInterval(Double(dias) * 86_400))
    }

    /// «yyyy-MM-dd» de dentro de `dias` días (hora de México).
    private func fxDiaCorto(_ dias: Int) -> String {
        NxHoraMexico.dia(Date().addingTimeInterval(Double(dias) * 86_400))
    }

    /// El estado de las reuniones de la demostración; se reinicia solo cuando la demostración se reinicia.
    private func conReunionesDemo<T>(_ trabajo: (inout DemoReunionesEstado) -> T) -> T {
        var estado: DemoReunionesEstado
        if let actual = Self.reunionesDemo, actual.epoch == epoch {
            estado = actual
        } else {
            estado = DemoReunionesEstado(epoch: epoch)
        }
        let resultado = trabajo(&estado)
        Self.reunionesDemo = estado
        return resultado
    }

    func fxReuniones() -> [DemoJSON] {
        [
            dj(["id": 9003, "tipo": "PLANEACION_SEMANAL", "titulo": "Planeación de la semana", "fecha": fxDia(2), "horaInicio": "09:00",
             "estado": "PROGRAMADA", "facilitador": dj(["id": 101, "nombre": "Luis Hernández"]), "asistentes": 7, "acuerdos": 0, "videollamada": true]),
            dj(["id": 9002, "tipo": "DIARIA", "titulo": "", "fecha": fxDia(0), "horaInicio": "18:30",
             "estado": "PROGRAMADA", "facilitador": dj(["id": 101, "nombre": "Luis Hernández"]), "asistentes": 5, "acuerdos": 0]),
            // La reunión de una llamada de cliente que ya se atendió: trae su resumen por mandar.
            dj(["id": 9004, "tipo": "EXTRAORDINARIA", "titulo": "Llamada con Grupo Alameda", "fecha": fxDia(-1), "horaInicio": "12:10",
             "estado": "REALIZADA", "facilitador": dj(["id": 1, "nombre": "Ana López"]), "asistentes": 2, "acuerdos": 0]),
            dj(["id": 9001, "tipo": "CIERRE_SEMANAL", "titulo": "Junta de cierre · semana 49", "fecha": fxDia(-3), "horaInicio": "17:00",
             "estado": "REALIZADA", "facilitador": dj(["id": 101, "nombre": "Luis Hernández"]), "asistentes": 6, "acuerdos": 3]),
        ]
    }

    private func fxAcuerdos() -> [DemoJSON] {
        let reunion: DemoJSON = dj(["id": 9001, "titulo": "Junta de cierre · semana 49", "tipo": "CIERRE_SEMANAL", "fecha": fxDia(-3)])
        return [
            dj(["id": 501, "meetingId": 9001, "tipo": "ACUERDO", "descripcion": "Entregar la memoria fotográfica de la Torre A al cliente.",
             "estado": "PENDIENTE", "responsable": dj(["id": 1, "nombre": "Ana López"]), "fechaCompromiso": fxDia(-1), "vencido": true, "diasVencido": 1, "meeting": reunion]),
            dj(["id": 502, "meetingId": 9001, "tipo": "ACUERDO", "descripcion": "Revisar el cableado del piso 3 con el supervisor.",
             "estado": "EN_PROCESO", "responsable": dj(["id": 1, "nombre": "Ana López"]), "fechaCompromiso": fxDia(4), "vencido": false, "meeting": reunion]),
            dj(["id": 503, "meetingId": 9001, "tipo": "ACUERDO", "descripcion": "Pedir la cotización de cámaras para el vestíbulo.",
             "estado": "CUMPLIDO", "responsable": dj(["id": 1, "nombre": "Ana López"]), "fechaCompromiso": fxDia(-2), "vencido": false, "meeting": reunion]),
        ]
    }

    // MARK: Convocar

    private func fxOpcionesDeQueEs() -> DemoJSON {
        let proyectos: [DemoJSON] = [
            dj(["id": 7101, "nombre": "Torre A · cableado estructurado", "cliente": "Constructora Torre A"]),
            dj(["id": 7102, "nombre": "Cámaras del vestíbulo", "cliente": "Grupo Alameda"]),
        ]
        let servicio: [DemoJSON] = [
            dj(["id": 31, "nombre": "Constructora Torre A"]),
            dj(["id": 32, "nombre": "Grupo Alameda"]),
        ]
        let finales: [DemoJSON] = [
            dj(["id": 41, "nombre": "Hospital Ángeles"]),
            dj(["id": 42, "nombre": "Plaza Sendero"]),
        ]
        return dj(["proyectos": proyectos, "clientesServicio": servicio, "clientesFinales": finales])
    }

    private func fxDeQueEs(_ cuerpo: Any?) -> DemoJSON {
        guard let c = cuerpo as? DemoJSON, let destino = c["destino"] as? String, destino != "INTERNA" else {
            return dj(["destino": "INTERNA", "id": NSNull(), "nombre": NSNull(), "etiqueta": "Interna"])
        }
        let id = c["id"] as? Int
        let todos = fxOpcionesDeQueEs()
        let clave = destino == "PROYECTO" ? "proyectos" : (destino == "SERVICIO" ? "clientesServicio" : "clientesFinales")
        let lista = (todos[clave] as? [DemoJSON]) ?? []
        let nombre = lista.first(where: { ($0["id"] as? Int) == id })?["nombre"] as? String
        let etiqueta = destino == "PROYECTO" ? "Proyecto" : (destino == "SERVICIO" ? "Cliente de servicio" : "Cliente final")
        let idValor: Any = id.map { $0 as Any } ?? NSNull()
        let nombreValor: Any = nombre.map { $0 as Any } ?? NSNull()
        let etiquetaCompleta: String = nombre.map { "\(etiqueta) · \($0)" } ?? etiqueta
        return dj(["destino": destino, "id": idValor, "nombre": nombreValor, "etiqueta": etiquetaCompleta])
    }

    private func fxPersonaAsistente(_ userId: Int, asistio: Bool, posicion: Int) -> DemoJSON {
        dj(["id": 8000 + posicion, "userId": userId, "asistio": asistio, "user": dj(["id": userId, "nombre": DemoData.person(userId).nombre])])
    }

    private func fxReunionNueva(_ json: DemoJSON, id: Int) -> DemoJSON {
        let tipo = (json["tipo"] as? String) ?? "EXTRAORDINARIA"
        let fechaCorta = (json["fecha"] as? String).map { String($0.prefix(10)) } ?? fxDiaCorto(0)
        let ids = (json["asistentes"] as? [Int]) ?? []
        var asistentes: [DemoJSON] = []
        for (i, userId) in ids.enumerated() { asistentes.append(fxPersonaAsistente(userId, asistio: false, posicion: i)) }
        let hora = ((json["horaInicio"] as? String)?.isEmpty == false) ? (json["horaInicio"] as? String ?? "10:00") : "10:00"
        var r: DemoJSON = dj([
            "id": id, "tipo": tipo, "titulo": (json["titulo"] as? String) ?? "",
            "fecha": "\(fechaCorta)T00:00:00.000Z", "horaInicio": hora, "estado": "PROGRAMADA",
            "agenda": (json["agenda"] as? String) ?? "",
            "facilitador": dj(["id": DemoMode.meId, "nombre": DemoData.me.nombre]),
            "asistentes": asistentes, "invitadosExternos": [DemoJSON](), "acuerdos": [DemoJSON](),
            "videollamada": false,
        ])
        r["deQueEs"] = fxDeQueEs(json["deQueEs"])
        return r
    }

    /// El detalle de una reunión con todo lo que se le hizo en la demostración.
    private func fxDetalleReunion(_ id: Int, _ e: DemoReunionesEstado) -> DemoJSON? {
        var base: DemoJSON
        if let nueva = e.nuevas.first(where: { ($0["id"] as? Int) == id }) {
            base = nueva
        } else if var fija = fxReuniones().first(where: { ($0["id"] as? Int) == id }) {
            fija["agenda"] = "1. Avance por proyecto\n2. Pendientes con clientes\n3. Acuerdos de la semana"
            fija["asistentes"] = [
                dj(["id": 1, "userId": 101, "asistio": true, "user": dj(["id": 101, "nombre": "Luis Hernández"])]),
                dj(["id": 2, "userId": 1, "asistio": true, "user": dj(["id": 1, "nombre": "Ana López"])]),
                dj(["id": 3, "userId": 7, "asistio": false, "user": dj(["id": 7, "nombre": "Carlos Ruiz"])]),
            ]
            fija["invitadosExternos"] = [dj(["nombre": "Ing. Marta Salas", "empresa": "Constructora Torre A", "puesto": "Residente"])]
            fija["acuerdos"] = id == 9001 ? fxAcuerdos() : [DemoJSON]()
            base = fija
        } else {
            return nil
        }
        if let cambios = e.cambios[id] { for (clave, valor) in cambios { base[clave] = valor } }
        if let estado = e.estados[id] { base["estado"] = estado }
        if let notas = e.notas[id] { base["notas"] = notas }
        if let lista = e.asistentes[id] { base["asistentes"] = lista }
        if let lista = e.invitados[id] { base["invitadosExternos"] = lista }
        var acuerdos = (base["acuerdos"] as? [DemoJSON]) ?? []
        acuerdos += e.acuerdosExtra[id] ?? []
        acuerdos = acuerdos.map { a in
            var copia = a
            if let aid = a["id"] as? Int, let estado = e.estadosAcuerdo[aid] {
                copia["estado"] = estado
                if estado == "CUMPLIDO" || estado == "CANCELADO" { copia["vencido"] = false }
            }
            return copia
        }
        base["acuerdos"] = acuerdos
        let activa = e.videollamadas.contains(id)
        base["videollamada"] = activa
        if activa { base["salaCodigo"] = "demo\(id)" }
        return base
    }

    /// La fila de la lista: con cuántas personas y acuerdos. Las reuniones de muestra conservan sus cifras de siempre
    /// mientras nadie les pase lista ni les registre acuerdos.
    private func fxFilaDeReunion(_ detalle: DemoJSON, id: Int, _ e: DemoReunionesEstado) -> DemoJSON {
        var fila = detalle
        let original: DemoJSON? = fxReuniones().first(where: { ($0["id"] as? Int) == id })
        let personasOriginal = original?["asistentes"] as? Int
        let acuerdosOriginal = original?["acuerdos"] as? Int
        let personasDelDetalle = (detalle["asistentes"] as? [DemoJSON])?.count ?? 0
        let acuerdosDelDetalle = (detalle["acuerdos"] as? [DemoJSON])?.count ?? 0
        if let n = personasOriginal, e.asistentes[id] == nil { fila["asistentes"] = n } else { fila["asistentes"] = personasDelDetalle }
        if let n = acuerdosOriginal, e.acuerdosExtra[id] == nil { fila["acuerdos"] = n } else { fila["acuerdos"] = acuerdosDelDetalle }
        fila.removeValue(forKey: "invitadosExternos")
        return fila
    }

    /// `reuniones`, `reuniones/:id` (y sus acciones), `reuniones/:id/pdf`, `reuniones/de-que-es/opciones` y `reuniones/mis-acuerdos[/:id]`.
    func routeReuniones(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int, binario: Data?) {
        if parts.count >= 2, parts[1] == "mis-acuerdos" {
            if method == "PATCH", parts.count >= 3, let id = Int(parts[2]) {
                var a = fxAcuerdos().first { ($0["id"] as? Int) == id } ?? dj(["id": id])
                a["estado"] = json["estado"] ?? a["estado"]
                a["vencido"] = false
                return (a, 200, nil)
            }
            return (dj(["total": 3, "vencidos": 1, "acuerdos": fxAcuerdos()]), 200, nil)
        }
        if parts.count >= 3, parts[1] == "de-que-es", parts[2] == "opciones" { return (fxOpcionesDeQueEs(), 200, nil) }
        if parts.count >= 3, parts[2] == "pdf" { return ([:] as DemoJSON, 200, Self.actaDemo) }

        // Convocar una reunión.
        if method == "POST", parts.count == 1 {
            let nueva: DemoJSON = conReunionesDemo { e in
                let id = e.siguienteId
                e.siguienteId += 1
                let reunion = fxReunionNueva(json, id: id)
                e.nuevas.append(reunion)
                return dj(["id": id, "ok": true])
            }
            return (nueva, 201, nil)
        }

        if parts.count >= 2, let id = Int(parts[1]) {
            let sub = parts.count >= 3 ? parts[2] : ""
            if method != "GET" {
                return accionDeReunion(method: method, id: id, sub: sub, parts: parts, json: json)
            }
            let detalle: DemoJSON? = conReunionesDemo { e in fxDetalleReunion(id, e) }
            guard let r = detalle else { return (dj(["message": "No existe"]), 404, nil) }
            return (r, 200, nil)
        }

        let filas: [DemoJSON] = conReunionesDemo { e in
            var ids: [Int] = fxReuniones().compactMap { $0["id"] as? Int }
            ids += e.nuevas.compactMap { $0["id"] as? Int }
            var lista: [DemoJSON] = []
            for id in ids {
                guard let detalle = fxDetalleReunion(id, e) else { continue }
                lista.append(fxFilaDeReunion(detalle, id: id, e))
            }
            return lista
        }
        return (filas, 200, nil)
    }

    /// PATCH / POST / PUT sobre una reunión: editar, cancelar, cerrar, pasar lista, invitados y acuerdos.
    private func accionDeReunion(method: String, id: Int, sub: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int, binario: Data?) {
        let resultado: DemoJSON = conReunionesDemo { e in
            switch (method, sub) {
            case ("PATCH", ""):
                var cambios = e.cambios[id] ?? [:]
                if let t = json["titulo"] as? String { cambios["titulo"] = t }
                if let f = json["fecha"] as? String { cambios["fecha"] = "\(String(f.prefix(10)))T00:00:00.000Z" }
                if let h = json["horaInicio"] as? String { cambios["horaInicio"] = h }
                if let a = json["agenda"] as? String { cambios["agenda"] = a }
                if let d = json["deQueEs"] { cambios["deQueEs"] = fxDeQueEs(d) }
                e.cambios[id] = cambios
                if let estado = json["estado"] as? String { e.estados[id] = estado }
            case ("POST", "cerrar"):
                e.estados[id] = "REALIZADA"
                if let n = json["notas"] as? String, !n.isEmpty { e.notas[id] = n }
            case ("PUT", "asistencia"):
                let lista = (json["asistentes"] as? [DemoJSON]) ?? []
                var filas: [DemoJSON] = []
                for (i, a) in lista.enumerated() {
                    guard let userId = a["userId"] as? Int else { continue }
                    filas.append(fxPersonaAsistente(userId, asistio: (a["asistio"] as? Bool) ?? false, posicion: i))
                }
                e.asistentes[id] = filas
            case ("PUT", "invitados"):
                e.invitados[id] = ((json["invitados"] as? [DemoJSON]) ?? []).map { i in
                    dj(["nombre": i["nombre"] ?? "", "empresa": i["empresa"] ?? NSNull(), "puesto": i["puesto"] ?? NSNull(), "correo": i["correo"] ?? NSNull()])
                }
            case ("POST", "acuerdos"):
                let aid = e.siguienteAcuerdo
                e.siguienteAcuerdo += 1
                let responsableId = json["responsableId"] as? Int
                var a: DemoJSON = dj([
                    "id": aid, "meetingId": id, "tipo": (json["tipo"] as? String) ?? "ACUERDO",
                    "descripcion": (json["descripcion"] as? String) ?? "", "estado": "PENDIENTE", "vencido": false,
                ])
                if let responsableId { a["responsable"] = dj(["id": responsableId, "nombre": DemoData.person(responsableId).nombre]) }
                if let f = json["fechaCompromiso"] as? String { a["fechaCompromiso"] = "\(String(f.prefix(10)))T00:00:00.000Z" }
                e.acuerdosExtra[id, default: []].append(a)
            case ("PATCH", "acuerdos"):
                if parts.count >= 4, let aid = Int(parts[3]), let estado = json["estado"] as? String { e.estadosAcuerdo[aid] = estado }
            default:
                break
            }
            return dj(["ok": true, "id": id])
        }
        return (resultado, 200, nil)
    }

    // MARK: Videollamada de una reunión

    /// `POST llamadas/reuniones/:id/videollamada`: prende o apaga la sala de la reunión.
    func routeVideollamadaReunion(id: Int, json: DemoJSON) -> DemoJSON {
        let activa = (json["activa"] as? Bool) ?? true
        return conReunionesDemo { e in
            if activa { e.videollamadas.insert(id) } else { e.videollamadas.remove(id) }
            let codigo: Any = activa ? ("demo\(id)" as Any) : NSNull()
            let enlace: Any = activa ? ("https://nexara.com.mx/sala/demo\(id)" as Any) : NSNull()
            return dj(["id": id, "videollamada": activa, "salaCodigo": codigo, "link": enlace])
        }
    }

    // MARK: El cliente en una reunión

    /// `GET llamadas/clientes-invitables`: los clientes que lleva quien entra.
    func fxClientesInvitables() -> [DemoJSON] {
        [
            dj(["clienteId": 31, "nombre": "Constructora Torre A", "contacto": "Ing. Marta Salas", "conPortal": true, "conCorreo": true]),
            dj(["clienteId": 32, "nombre": "Grupo Alameda", "contacto": "Héctor Rivas", "conPortal": true, "conCorreo": true]),
            dj(["clienteId": 33, "nombre": "Clínica San Gabriel", "contacto": "Laura Méndez", "conPortal": false, "conCorreo": true]),
            dj(["clienteId": 34, "nombre": "Bodegas del Valle", "contacto": NSNull(), "conPortal": false, "conCorreo": false]),
        ]
    }

    /// `POST llamadas/reuniones/:id/clientes`: la reunión se vuelve videollamada y al cliente le llega el enlace.
    func routeInvitarCliente(id: Int, json: DemoJSON) -> (payload: Any, status: Int) {
        guard let cliente = fxClientesInvitables().first(where: { ($0["clienteId"] as? Int) == (json["clienteId"] as? Int) }) else {
            return (dj(["message": "Ese cliente no lo llevas tú."]), 403)
        }
        conReunionesDemo { e in _ = e.videollamadas.insert(id) }
        return (dj([
            "cliente": cliente["nombre"] ?? "", "enSala": cliente["conPortal"] ?? false, "porCorreo": cliente["conCorreo"] ?? false,
            "codigo": "demo\(id)", "link": "https://nexara.com.mx/sala/demo\(id)",
        ]), 201)
    }

    /// `GET llamadas/reuniones/:id/resumen-cliente`: solo la reunión de la llamada de Grupo Alameda lo tiene.
    func fxResumenCliente(id: Int) -> DemoJSON? {
        guard id == 9004 else { return nil }
        let enviado = conReunionesDemo { e in e.resumenes[id] }
        return dj([
            "llamadaId": id, "meetingId": id, "terminada": true, "minuta": "LISTA",
            "enviadoAt": enviado.map { $0 as Any } ?? NSNull(),
            "borrador": "Te compartimos el resumen de tu llamada con NEXARA.\n\nLo que vimos: la cámara 3 del estacionamiento se queda sin imagen por las noches.\n\nLo que acordamos:\n• El técnico va mañana a revisar la fuente de la cámara.\n• Les mandamos el reporte con fotos al terminar.\n\nSi algo no quedó como lo platicamos, respóndenos aquí.",
        ])
    }

    /// `POST llamadas/:id/resumen-cliente`: el guardia pregunta antes de mandar un precio, como el servidor.
    func routeResumenCliente(id: Int, json: DemoJSON) -> (payload: Any, status: Int) {
        let texto = (json["texto"] as? String) ?? ""
        if texto.contains("$"), (json["confirmarGuardia"] as? Bool) != true {
            return (dj(["message": "El texto menciona un precio. ¿Se lo mandas así?"]), 409)
        }
        let ahora = DemoClock.iso(Date())
        conReunionesDemo { e in e.resumenes[id] = ahora }
        return (dj(["enviadoAt": ahora, "carril": "Cliente directo"]), 201)
    }

    // MARK: Grabación y minuta

    private func fxMinutaDemo(fuente: String) -> DemoJSON {
        let participantes: [DemoJSON] = [
            dj(["nombre": "Valeria Montes", "rol": "Dirección de operaciones", "organizacion": "NEXARA"]),
            dj(["nombre": "Mariana López", "rol": "Coordinación de proyectos", "organizacion": "NEXARA"]),
            dj(["nombre": "Ing. Marta Salas", "rol": "Residente", "organizacion": "Constructora Torre A"]),
        ]
        let temas: [DemoJSON] = [
            dj(["titulo": "Avance de la Torre A", "resumen": "El cableado del piso 3 va al 80 % y falta la memoria fotográfica.",
                "puntos": ["Piso 3 al 80 %", "Faltan las pruebas de continuidad"], "conclusion": "Se termina el piso 3 antes del viernes.",
                "estado": "en_seguimiento", "asunto": "Constructora Torre A"]),
            dj(["titulo": "Cámaras del vestíbulo", "resumen": "El cliente quiere cotizar seis cámaras más.",
                "puntos": ["Seis cámaras de 4 MP", "Visto bueno de seguridad"], "conclusion": "Se pide la cotización a los mayoristas.",
                "estado": "abierto", "asunto": "Grupo Alameda"]),
        ]
        let acuerdos: [DemoJSON] = [
            dj(["descripcion": "Entregar la memoria fotográfica de la Torre A al cliente.", "textoResponsable": "Diego",
                "responsable": dj(["id": 102, "nombre": "Diego Ramírez Soto"]),
                "responsableCandidatos": [dj(["id": 102, "nombre": "Diego Ramírez Soto"])],
                "fechaCompromiso": fxDiaCorto(3), "prioridad": "alta"]),
            dj(["descripcion": "Pedir la cotización de las seis cámaras del vestíbulo.", "textoResponsable": "la de soporte",
                "responsableCandidatos": [dj(["id": 103, "nombre": "Fernanda Cruz Molina"]), dj(["id": 106, "nombre": "Ricardo Hernández Vega"])],
                "fechaCompromiso": fxDiaCorto(5), "prioridad": "media"]),
        ]
        let seguimiento: [DemoJSON] = [
            dj(["acuerdo": "Revisar el cableado del piso 3", "responsable": "Diego Ramírez", "estado": "en_proceso", "detalle": "Va al 80 %."]),
        ]
        return dj([
            "tituloSugerido": "Cierre de la semana 49",
            "descripcion": "Avance de obra, pendientes con clientes y acuerdos de la próxima semana.",
            "organizaciones": ["NEXARA", "Constructora Torre A", "Grupo Alameda"],
            "participantes": participantes,
            "resumenEjecutivo": "Se revisó el avance de la Torre A (piso 3 al 80 %) y se acordó entregar la memoria fotográfica esta semana. Grupo Alameda pidió cotizar seis cámaras más para el vestíbulo.",
            "loMasImportante": ["El piso 3 termina antes del viernes.", "Hay que cotizar seis cámaras para el vestíbulo."],
            "temas": temas,
            "decisiones": ["Se prioriza terminar el piso 3 antes de abrir el piso 4."],
            "acuerdos": acuerdos,
            "pendientes": ["Confirmar la fecha de las pruebas de continuidad."],
            "preguntasAbiertas": ["¿El cliente autoriza el cableado extra del vestíbulo?"],
            "riesgos": [dj(["riesgo": "Retraso del proveedor de cable", "mitigacion": "Pedir material de respaldo a almacén"])],
            "cifras": [dj(["dato": "80 %", "contexto": "Avance del cableado del piso 3"])],
            "proximosPasos": ["Enviar la memoria fotográfica", "Cotizar las cámaras"],
            "lecciones": ["Avisar al residente un día antes de entrar al piso."],
            "seguimiento": seguimiento,
            "fuente": fuente,
        ])
    }

    private func fxGrabacionLista(id: Int, fuente: String, minuta: DemoJSON? = nil, confirmada: Bool = false) -> DemoJSON {
        var g: DemoJSON = dj([
            "disponible": true, "existe": true, "estado": "LISTA", "total": 4, "listas": 4, "pendientes": 0, "conError": 0,
            "ultima": 4, "duracionMs": 78_000, "palabras": 920, "totalNotas": 0, "notasDesde": 0, "notas": [DemoJSON](),
            "minuta": minuta ?? fxMinutaDemo(fuente: fuente), "minutaAt": fxDia(-1),
        ])
        if confirmada { g["acuerdosConfirmadosAt"] = fxDia(0) }
        return g
    }

    /// `grabaciones-reuniones/:id[/…]`: la grabación y la minuta de una reunión. La del acta de la junta de cierre (9001)
    /// ya viene con minuta; las demás se arman al «terminar» una grabación o al pegar un texto.
    func routeGrabacionesReuniones(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int) {
        guard parts.count >= 2, let id = Int(parts[1]) else { return (dj(["message": "No existe"]), 404) }
        let sub = parts.count >= 3 ? parts[2] : ""
        let sinGrabacion: DemoJSON = dj(["disponible": true, "existe": false])

        return conReunionesDemo { e -> (payload: Any, status: Int) in
            func actual() -> DemoJSON {
                if let g = e.grabaciones[id] { return g }
                if id == 9001, !e.sinGrabacion.contains(id) {
                    return fxGrabacionLista(id: id, fuente: "transcripcion", confirmada: e.acuerdosAsignados.contains(id))
                }
                return sinGrabacion
            }
            switch (method, sub) {
            case ("GET", ""):
                return (actual(), 200)
            case ("GET", "transcripcion"):
                let texto = "Valeria: Buenas tardes, empezamos con el avance de la Torre A.\nMariana: El piso 3 va al ochenta por ciento; faltan las pruebas de continuidad.\nValeria: Entonces la memoria fotográfica sale esta semana y pedimos la cotización de las cámaras del vestíbulo."
                return (dj(["texto": texto]), 200)
            case ("POST", "partes"):
                var g = e.grabaciones[id] ?? dj(["disponible": true, "existe": true, "estado": "GRABANDO", "total": 0, "listas": 0, "pendientes": 0, "conError": 0, "ultima": 0, "duracionMs": 0, "palabras": 0, "totalNotas": 0, "notasDesde": 0, "notas": [DemoJSON]()])
                g["total"] = ((g["total"] as? Int) ?? 0) + 1
                g["ultima"] = g["total"]
                e.grabaciones[id] = g
                e.sinGrabacion.remove(id)
                return (dj(["ok": true]), 200)
            case ("POST", "concluir"), ("POST", "regenerar"):
                let g = fxGrabacionLista(id: id, fuente: "transcripcion")
                e.grabaciones[id] = g
                e.sinGrabacion.remove(id)
                e.acuerdosAsignados.remove(id)
                return (g, 200)
            case ("POST", "texto"):
                let g = fxGrabacionLista(id: id, fuente: "notas")
                e.grabaciones[id] = g
                e.sinGrabacion.remove(id)
                e.acuerdosAsignados.remove(id)
                return (g, 200)
            case ("PUT", "minuta"):
                var g = actual()
                var minuta = (g["minuta"] as? DemoJSON) ?? fxMinutaDemo(fuente: "transcripcion")
                if let r = json["resumenEjecutivo"] as? String { minuta["resumenEjecutivo"] = r }
                for clave in ["loMasImportante", "decisiones", "pendientes", "preguntasAbiertas", "proximosPasos"] {
                    if let lista = json[clave] { minuta[clave] = lista }
                }
                if let nuevos = json["temas"] as? [DemoJSON], var temas = minuta["temas"] as? [DemoJSON] {
                    for (i, t) in nuevos.enumerated() where i < temas.count {
                        for (clave, valor) in t { temas[i][clave] = valor }
                    }
                    minuta["temas"] = temas
                }
                minuta["editadaAt"] = fxDia(0)
                g["minuta"] = minuta
                e.grabaciones[id] = g
                return (g, 200)
            case ("POST", "enviar"):
                return (dj(["enviados": 4]), 200)
            case ("POST", "acuerdos"):
                let lista = (json["acuerdos"] as? [DemoJSON]) ?? []
                let actividades = lista.filter { ($0["crearActividad"] as? Bool) == true }.count
                var g = actual()
                g["acuerdosConfirmadosAt"] = fxDia(0)
                e.grabaciones[id] = g
                e.acuerdosAsignados.insert(id)
                return (dj(["guardados": lista.count, "actividades": actividades, "errores": [String]()]), 200)
            case ("DELETE", ""):
                e.grabaciones[id] = nil
                e.sinGrabacion.insert(id)
                return (dj(["ok": true]), 200)
            default:
                return (dj(["ok": true]), 200)
            }
        }
    }
}
