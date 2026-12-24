import Foundation

/// Reuniones del modo demo (capturas de tienda y pruebas de interfaz), con el mismo mundo de ejemplo que las capturas de
/// Android: una videollamada que está pasando, la agenda, las minutas (una por aprobar, otra escribiéndose), las llamadas del
/// día y los acuerdos abiertos.
///
/// Se puede hacer todo: convocar, pasar lista, registrar acuerdos, aprobar la minuta (y deshacer en los 10 segundos), timbrar,
/// cancelar y «grabar» sin micrófono. Vive en memoria y se borra al reiniciar la demostración. Con `NEXARA_DEMO_ROL` (alguien de
/// campo) no se conduce nada: se entra y se lee.
private struct DemoReunionesEstado {
    /// La vuelta de la demostración a la que pertenece: si cambia, se empieza de cero.
    var vuelta: Int
    var siguienteId = 9100
    /// Cada reunión con todo su detalle, como la manda `GET reuniones/:id`.
    var reuniones: [DemoJSON] = []
    /// Id de reunión → su grabación, como la manda `GET grabaciones-reuniones/:id`.
    var grabaciones: [Int: DemoJSON] = [:]
    /// Lo aprobado que todavía se puede deshacer.
    var porRepartir: [Int: DemoReparto] = [:]
    /// Resúmenes ya mandados al cliente: id de reunión → cuándo.
    var resumenes: [Int: String] = [:]
    /// A quiénes les está sonando la videollamada de ahora, y si el cliente sigue en la puerta.
    var sonando: Set<Int> = [102]
    var clienteEspera = true

    mutating func nuevoId() -> Int {
        siguienteId += 1
        return siguienteId
    }

    mutating func cambiar(_ id: Int, _ cambio: (inout DemoJSON) -> Void) {
        guard let i = reuniones.firstIndex(where: { ($0["id"] as? Int) == id }) else { return }
        cambio(&reuniones[i])
    }
}

private struct DemoReparto {
    var acuerdos: [DemoJSON]
    var correo: Bool
    /// Hora de verdad: el reloj del demo puede estar quieto.
    var desde: Date
}

extension DemoStore {
    private static var reunionesDemo: DemoReunionesEstado?
    /// Cuánto se puede deshacer una aprobación (las pruebas lo acortan).
    static var segundosParaRepartir: TimeInterval = 10

    private static let actaDemo: Data = {
        // PDF mínimo válido de una página: basta para que el visor lo abra.
        let texto = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
        return Data(texto.utf8)
    }()

    /// Quien ve el demo conduce sus reuniones, salvo con el rol de alguien de campo.
    private var conduceReuniones: Bool { DemoMode.rol == nil }

    // MARK: Días y horas

    /// «AAAA-MM-DD» de dentro de `dias` días.
    private func fxDia(_ dias: Int) -> String { DemoClock.day(DemoClock.now.addingTimeInterval(Double(dias) * 86_400)) }

    /// Una fecha de solo día, como la manda la API.
    private func fxSoloDia(_ clave: String) -> String { "\(clave.prefix(10))T00:00:00.000Z" }

    private func fxHace(minutos: Int) -> String { DemoClock.iso(DemoClock.now.addingTimeInterval(Double(-minutos) * 60)) }

    /// «martes 8», para que el texto de la minuta coincida con sus fechas.
    private func fxDiaHablado(_ dias: Int) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = NxFormat.zone
        f.dateFormat = "EEEE d"
        return f.string(from: DemoClock.now.addingTimeInterval(Double(dias) * 86_400))
    }

    // MARK: La gente

    private func fxQuien(_ id: Int) -> DemoJSON { dj(["id": id, "nombre": DemoData.person(id).nombre]) }

    private func fxAsistente(_ id: Int, asistio: Bool) -> DemoJSON {
        dj(["id": 8000 + id, "userId": id, "asistio": asistio, "user": fxQuien(id)])
    }

    private var fxLaura: DemoJSON {
        dj(["nombre": "Laura Méndez", "empresa": "Parque Industrial San José", "puesto": "Gerente de operaciones", "correo": "laura.mendez@parque.example"])
    }

    // MARK: De qué es

    private func fxOpcionesDeQueEs() -> DemoJSON {
        let proyectos: [DemoJSON] = [
            dj(["id": 7101, "nombre": "Clínica Santa Elena", "cliente": "Clínica Santa Elena"]),
            dj(["id": 7102, "nombre": "Grupo Textil del Valle", "cliente": "Grupo Textil del Valle"]),
        ]
        let servicio: [DemoJSON] = [
            dj(["id": 4105, "nombre": "Parque Industrial San José"]),
            dj(["id": 4103, "nombre": "Colegio Montebello"]),
        ]
        let finales: [DemoJSON] = [
            dj(["id": 3102, "nombre": "Hotel Casa Azul"]),
            dj(["id": 3101, "nombre": "Corporativo Atlixco"]),
        ]
        return dj(["proyectos": proyectos, "clientesServicio": servicio, "clientesFinales": finales])
    }

    private func fxDeQueEs(_ destino: String, _ id: Int?) -> DemoJSON {
        let claves: [String: (lista: String, etiqueta: String)] = [
            "PROYECTO": ("proyectos", "Proyecto"),
            "SERVICIO": ("clientesServicio", "Cliente de servicio"),
            "COMERCIAL": ("clientesFinales", "Cliente final"),
        ]
        guard let clave = claves[destino] else { return dj(["destino": "INTERNA", "id": NSNull(), "nombre": NSNull(), "etiqueta": "Interna"]) }
        let lista = (fxOpcionesDeQueEs()[clave.lista] as? [DemoJSON]) ?? []
        let nombre = (lista.first { ($0["id"] as? Int) == id }?["nombre"] as? String) ?? ""
        return dj(["destino": destino, "id": id ?? 0, "nombre": nombre, "etiqueta": "\(clave.etiqueta) · \(nombre)"])
    }

    // MARK: Las reuniones de muestra

    private func fxReunion(
        _ id: Int, _ tipo: String, _ titulo: String, dia: Int, hora: String, medio: String, conduce: Int, van: [Int],
        deQueEs: DemoJSON, estado: String = "PROGRAMADA", minutos: Int? = nil
    ) -> DemoJSON {
        let video = medio == "VIDEO"
        var r: DemoJSON = dj([
            "id": id, "tipo": tipo, "titulo": titulo, "fecha": fxSoloDia(fxDia(dia)), "horaInicio": hora, "estado": estado,
            "agenda": "", "facilitador": fxQuien(conduce), "medio": medio, "deQueEs": deQueEs, "enCurso": false,
            "videollamada": video, "invitadosExternos": [DemoJSON](), "acuerdos": [DemoJSON](),
        ])
        r["asistentes"] = van.map { fxAsistente($0, asistio: estado == "REALIZADA") }
        if video { r["salaCodigo"] = "demo\(id)" }
        if let minutos { r["duracionMin"] = minutos }
        return r
    }

    private func fxReunionesDeMuestra() -> [DemoJSON] {
        let interna = fxDeQueEs("INTERNA", nil)
        let parque = fxDeQueEs("SERVICIO", 4105)

        var arranque = fxReunion(9041, "EXTRAORDINARIA", "Arranque de Clínica Santa Elena", dia: 0, hora: "09:30", medio: "VIDEO", conduce: 101, van: [101, 1, 102, 104], deQueEs: fxDeQueEs("PROYECTO", 7101))
        arranque["enCurso"] = true
        arranque["llamadaId"] = 900
        let semanal = fxReunion(9042, "PLANEACION_SEMANAL", "Revisión semanal de proyectos", dia: 0, hora: "12:00", medio: "PERSONA", conduce: 1, van: [1, 101, 109, 105, 103], deQueEs: interna)
        var avance = fxReunion(9043, "REVISION_AVANCES", "Avance de cámaras perimetrales", dia: 0, hora: "17:00", medio: "VIDEO", conduce: 101, van: [101, 104, 103], deQueEs: parque)
        avance["agenda"] = "1. Cámaras de la barda norte\n2. Lo que falta\n3. Fecha de cierre"
        avance["invitadosExternos"] = [fxLaura]
        let compras = fxReunion(9044, "PLANEACION_SEMANAL", "Compras de la semana", dia: 3, hora: "09:00", medio: "PERSONA", conduce: 109, van: [109, 107], deQueEs: interna)

        let conDiego = fxReunion(9040, "EXTRAORDINARIA", "Llamada con Diego Ramírez", dia: 0, hora: "09:15", medio: "LLAMADA", conduce: 1, van: [1, 102], deQueEs: interna, estado: "REALIZADA", minutos: 5)
        let camara = fxReunion(9039, "EXTRAORDINARIA", "Llamada con Parque Industrial San José", dia: 0, hora: "08:07", medio: "LLAMADA", conduce: 104, van: [104], deQueEs: parque, estado: "REALIZADA", minutos: 9)
        var cierre = fxReunion(9038, "REVISION_AVANCES", "Cierre de obra, Parque Industrial San José", dia: -1, hora: "16:00", medio: "VIDEO", conduce: 101, van: [101, 104, 1, 109], deQueEs: parque, estado: "REALIZADA", minutos: 34)
        cierre["agenda"] = "1. Avance de la obra\n2. Lo que falta\n3. Fecha de cierre"
        cierre["invitadosExternos"] = [fxLaura]
        cierre["asistentes"] = [fxAsistente(101, asistio: true), fxAsistente(104, asistio: true), fxAsistente(1, asistio: true), fxAsistente(109, asistio: false)]
        let almacen = fxReunion(9037, "PLANEACION_SEMANAL", "Junta de almacén", dia: -1, hora: "09:00", medio: "PERSONA", conduce: 109, van: [109, 106], deQueEs: interna, estado: "REALIZADA", minutos: 22)
        var semanaPasada = fxReunion(9035, "PLANEACION_SEMANAL", "Revisión semanal de proyectos", dia: -7, hora: "12:00", medio: "PERSONA", conduce: 1, van: [1, 101, 109, 105, 103], deQueEs: interna, estado: "REALIZADA", minutos: 51)
        semanaPasada["acuerdos"] = [
            fxAcuerdo(503, "Mandar el plano final a Colegio Montebello", de: 1, vence: -2),
            fxAcuerdo(501, "Montar los gabinetes de Corporativo Atlixco", de: 104, vence: 5, estado: "EN_PROCESO", actividad: 171),
            fxAcuerdo(499, "Pasar la lista de herramienta que falta", de: 109, vence: nil),
            fxAcuerdo(498, "Cerrar las garantías de noviembre", de: 103, vence: -3, estado: "CUMPLIDO"),
            fxAcuerdo(497, "Revisar los postes antes de programar un montaje", tipo: "LECCION"),
        ]
        var hotel = fxReunion(9034, "REVISION_AVANCES", "Llamada con Hotel Casa Azul", dia: -7, hora: "10:20", medio: "LLAMADA", conduce: 101, van: [101], deQueEs: fxDeQueEs("COMERCIAL", 3102), estado: "REALIZADA", minutos: 9)
        hotel["acuerdos"] = [fxAcuerdo(496, "Medir el estacionamiento del hotel", de: 102, vence: 2)]
        let textil = fxReunion(9033, "EXTRAORDINARIA", "Arranque de Grupo Textil del Valle", dia: -8, hora: "11:00", medio: "PERSONA", conduce: 101, van: [101, 108], deQueEs: fxDeQueEs("PROYECTO", 7102), estado: "REALIZADA")
        return [arranque, semanal, avance, compras, conDiego, camara, cierre, almacen, semanaPasada, hotel, textil]
    }

    private func fxAcuerdo(_ id: Int, _ que: String, de responsable: Int? = nil, vence: Int? = nil, tipo: String = "ACUERDO", estado: String = "PENDIENTE", actividad: Int? = nil) -> DemoJSON {
        var a: DemoJSON = dj(["id": id, "tipo": tipo, "descripcion": que, "estado": estado])
        if let responsable { (a["responsableId"], a["responsable"]) = (responsable, fxQuien(responsable)) }
        if let vence { a["fechaCompromiso"] = fxSoloDia(fxDia(vence)) }
        if let actividad { a["activity"] = fxActividadDeAcuerdo(actividad, que) }
        return a
    }

    private func fxActividadDeAcuerdo(_ id: Int, _ titulo: String) -> DemoJSON {
        dj(["id": id, "anNumber": "AN-\(String(format: "%04d", id))", "titulo": titulo, "estatus": "Pendiente"])
    }

    /// Un acuerdo como sale hoy: vencido si su día ya pasó y sigue abierto.
    private func alDia(_ acuerdo: DemoJSON) -> DemoJSON {
        var a = acuerdo
        let abierto = ["PENDIENTE", "EN_PROCESO"].contains((a["estado"] as? String) ?? "")
        let dia = String(((a["fechaCompromiso"] as? String) ?? "").prefix(10))
        let vencido = abierto && !dia.isEmpty && dia < fxDia(0)
        a["vencido"] = vencido
        if vencido { a["diasVencido"] = DemoClock.daysBetween(dia, fxDia(0)) - 1 }
        return a
    }

    // MARK: El estado

    /// El estado de las reuniones de la demostración; se reinicia solo cuando la demostración se reinicia.
    private func conReunionesDemo<T>(_ trabajo: (inout DemoReunionesEstado) -> T) -> T {
        var estado: DemoReunionesEstado
        if let actual = Self.reunionesDemo, actual.vuelta == vuelta {
            estado = actual
        } else {
            estado = DemoReunionesEstado(vuelta: vuelta, reuniones: fxReunionesDeMuestra())
            estado.grabaciones = [
                9040: fxGrabacion("LISTA", minutos: 5, minuta: fxMinutaCorta("Diego pide apoyo para terminar el cableado de la planta baja.", "Mandar a dos personas a la planta baja", a: 104)),
                9039: fxAprobada(fxGrabacion("LISTA", minutos: 9, minuta: fxMinutaCorta("Una cámara del estacionamiento se queda sin imagen por las noches.", "Revisar la fuente de la cámara", a: 104)), cuando: fxHace(minutos: 70), guardados: 1),
                9038: fxGrabacion("LISTA", minutos: 34, minuta: fxMinutaDeCierre()),
                9037: fxGrabacion("CONCLUYENDO", minutos: 22),
                9035: fxAprobada(fxGrabacion("LISTA", minutos: 51, minuta: fxMinutaCorta("Se revisaron los cinco proyectos abiertos y lo que falta para cerrar el mes.", "Montar los gabinetes de Corporativo Atlixco", a: 104)), cuando: fxSoloDia(fxDia(-6)), guardados: 4),
                9034: fxAprobada(fxGrabacion("LISTA", minutos: 9, minuta: fxMinutaCorta("El hotel quiere cámaras en el estacionamiento y en la entrada de proveedores.", "Medir el estacionamiento del hotel", a: 102)), cuando: fxSoloDia(fxDia(-7)), guardados: 1),
            ]
        }
        repartirLoAprobado(&estado)
        let resultado = trabajo(&estado)
        Self.reunionesDemo = estado
        return resultado
    }

    /// Pasados los 10 segundos, lo aprobado se guarda, crea sus actividades y sale por correo.
    private func repartirLoAprobado(_ e: inout DemoReunionesEstado) {
        for (id, reparto) in e.porRepartir where Date().timeIntervalSince(reparto.desde) >= Self.segundosParaRepartir {
            e.porRepartir[id] = nil
            var actividades = 0
            var nuevos: [DemoJSON] = []
            for cuerpo in reparto.acuerdos {
                var a = fxAcuerdoDe(cuerpo, id: e.nuevoId())
                if (cuerpo["crearActividad"] as? Bool) == true {
                    a["activity"] = fxActividadDeAcuerdo(e.nuevoId(), (cuerpo["descripcion"] as? String) ?? "")
                    actividades += 1
                }
                nuevos.append(a)
            }
            var convocados = 0
            e.cambiar(id) { r in
                r["acuerdos"] = ((r["acuerdos"] as? [DemoJSON]) ?? []) + nuevos
                convocados = ((r["asistentes"] as? [DemoJSON]) ?? []).count
            }
            guard let g = e.grabaciones[id] else { continue }
            e.grabaciones[id] = fxAprobada(g, cuando: DemoClock.iso(DemoClock.now), guardados: nuevos.count, actividades: actividades, enviados: reparto.correo ? convocados : 0)
        }
    }

    private func fxAcuerdoDe(_ cuerpo: DemoJSON, id: Int) -> DemoJSON {
        var a = fxAcuerdo(id, (cuerpo["descripcion"] as? String) ?? "", de: cuerpo["responsableId"] as? Int, tipo: (cuerpo["tipo"] as? String) ?? "ACUERDO")
        if let f = cuerpo["fechaCompromiso"] as? String, !f.isEmpty { a["fechaCompromiso"] = fxSoloDia(f) }
        return a
    }

    /// En qué va la minuta, como lo dice la API en la lista y en el detalle.
    private func estadoDeMinuta(_ r: DemoJSON, _ e: DemoReunionesEstado) -> String? {
        let id = (r["id"] as? Int) ?? 0
        guard let g = e.grabaciones[id] else { return (r["notas"] as? String)?.isEmpty == false ? "A_MANO" : nil }
        switch g["estado"] as? String {
        case "GRABANDO": return "GRABANDO"
        case "CONCLUYENDO": return "ESCRIBIENDO"
        default:
            if e.porRepartir[id] != nil { return "REPARTIENDO" }
            return g["acuerdosConfirmadosAt"] == nil ? "POR_APROBAR" : "APROBADA"
        }
    }

    private func fxDetalle(_ id: Int, _ e: DemoReunionesEstado) -> DemoJSON? {
        guard var r = e.reuniones.first(where: { ($0["id"] as? Int) == id }) else { return nil }
        r["acuerdos"] = ((r["acuerdos"] as? [DemoJSON]) ?? []).map { alDia($0) }
        r["acceso"] = dj(["conducir": conduceReuniones, "videollamada": conduceReuniones, "entrar": true])
        r["minuta"] = estadoDeMinuta(r, e) ?? NSNull()
        return r
    }

    /// La fila de la lista: cuántas personas y acuerdos, y hasta seis caras.
    private func fxFila(_ detalle: DemoJSON, _ e: DemoReunionesEstado) -> DemoJSON {
        var fila = detalle
        let gente = (detalle["asistentes"] as? [DemoJSON]) ?? []
        fila["asistentes"] = gente.count
        fila["personas"] = gente.prefix(6).compactMap { $0["user"] as? DemoJSON }
        fila["acuerdos"] = ((detalle["acuerdos"] as? [DemoJSON]) ?? []).count
        fila["deFuera"] = ((detalle["invitadosExternos"] as? [DemoJSON]) ?? []).count
        fila["minuta"] = estadoDeMinuta(detalle, e) ?? NSNull()
        fila.removeValue(forKey: "invitadosExternos")
        return fila
    }

    private func diaYHora(_ r: DemoJSON) -> String { "\(((r["fecha"] as? String) ?? "").prefix(10)) \((r["horaInicio"] as? String) ?? "")" }

    // MARK: El tablero y las listas

    private func fxTablero(_ e: DemoReunionesEstado) -> DemoJSON {
        let hoy = fxDia(0)
        let agenda = e.reuniones
            .filter { ($0["estado"] as? String) == "PROGRAMADA" && diaYHora($0) >= hoy }
            .sorted { diaYHora($0) < diaYHora($1) }
            .map { fxFila($0, e) }
        let deHoy = e.reuniones.filter { diaYHora($0).hasPrefix(hoy) && ($0["estado"] as? String) != "CANCELADA" && ($0["medio"] as? String) != "LLAMADA" }
        let atendidas = fxHistorial().filter { ($0["contestadaAt"] as? String)?.hasPrefix(hoy) == true }
        let cifras: DemoJSON = dj([
            "reunionesHoy": deHoy.count, "llamadasAtendidasHoy": atendidas.count,
            "minutasPorAprobar": e.reuniones.filter { estadoDeMinuta($0, e) == "POR_APROBAR" }.count,
            "acuerdosAbiertos": fxAbiertos(e).count,
        ])
        return dj(["hoy": hoy, "acceso": dj(["convocar": conduceReuniones]), "cifras": cifras, "ahora": fxAhora(e), "agenda": agenda])
    }

    /// La videollamada que está pasando mientras nadie la cancele.
    private func fxAhora(_ e: DemoReunionesEstado) -> [DemoJSON] {
        guard let r = e.reuniones.first(where: { ($0["id"] as? Int) == 9041 }), (r["enCurso"] as? Bool) == true, (r["estado"] as? String) == "PROGRAMADA" else { return [] }
        let faltan: [DemoJSON] = [102, 103].map { id in
            var p = fxQuien(id)
            p["sonando"] = e.sonando.contains(id)
            return p
        }
        let esperando: [DemoJSON] = e.clienteEspera && conduceReuniones ? [dj(["participanteId": 71, "nombre": "Laura Méndez", "empresa": "Clínica Santa Elena"])] : []
        return [dj([
            "id": 9041, "titulo": r["titulo"] ?? "", "horaInicio": r["horaInicio"] ?? "", "convoco": DemoData.person(101).nombre, "medio": "VIDEO",
            "desde": fxHace(minutos: 11), "llamadaId": 900, "sonando": false, "grabando": true, "dentro": [fxQuien(101), fxQuien(104)],
            "faltan": faltan, "esperando": esperando, "salaCodigo": "demo9041", "yoDentro": false,
            "puede": dj(["entrar": true, "timbrar": conduceReuniones, "admitir": conduceReuniones]),
        ])]
    }

    /// Los acuerdos que siguen abiertos, los más vencidos primero.
    private func fxAbiertos(_ e: DemoReunionesEstado) -> [DemoJSON] {
        var lista: [DemoJSON] = []
        for r in e.reuniones {
            for acuerdo in (r["acuerdos"] as? [DemoJSON]) ?? [] where (acuerdo["tipo"] as? String) == "ACUERDO" {
                var a = alDia(acuerdo)
                guard ["PENDIENTE", "EN_PROCESO"].contains((a["estado"] as? String) ?? "") else { continue }
                let mio = (a["responsableId"] as? Int) == DemoMode.meId
                a["meetingId"] = r["id"]
                a["meeting"] = dj(["id": r["id"] ?? 0, "titulo": r["titulo"] ?? "", "tipo": r["tipo"] ?? "", "fecha": r["fecha"] ?? ""])
                a["mio"] = mio
                a["puede"] = dj(["mover": conduceReuniones || mio, "abrirReunion": true, "crearActividad": conduceReuniones && a["activity"] == nil])
                lista.append(a)
            }
        }
        func orden(_ a: DemoJSON) -> String { (a["fechaCompromiso"] as? String) ?? "9999" }
        return lista.sorted { orden($0) < orden($1) }
    }

    /// `reuniones/tablero`, `reuniones[?hasta=]`, `reuniones/:id` (con sus acciones, su minuta y su PDF), `reuniones/acuerdos/abiertos`,
    /// `reuniones/mis-acuerdos[/:id]`, `reuniones/lecciones` y `reuniones/de-que-es/opciones`.
    func routeReuniones(method: String, parts: [String], query: [String: String], json: DemoJSON) -> (payload: Any, status: Int, binario: Data?) {
        let sub = parts.count >= 2 ? parts[1] : ""
        if let id = Int(sub) {
            let accion = parts.count >= 3 ? parts[2] : ""
            if accion == "pdf" { return ([:] as DemoJSON, 200, Self.actaDemo) }
            if method == "GET" {
                let r: DemoJSON? = conReunionesDemo { e in accion == "minuta" ? fxMinutaParaLeer(id, e) : fxDetalle(id, e) }
                return (r ?? dj(["message": "Esa reunión ya no está."]), r == nil ? 404 : 200, nil)
            }
            let r = accionDeReunion(method: method, id: id, accion: accion, parts: parts, json: json)
            return (r.payload, r.status, nil)
        }
        let payload: Any = conReunionesDemo { e -> Any in
            switch (method, sub) {
            case ("GET", "tablero"): return fxTablero(e)
            case ("GET", "acuerdos"), ("GET", "mis-acuerdos"):
                let lista = fxAbiertos(e).filter { sub == "acuerdos" || ($0["mio"] as? Bool) == true }
                return dj(["total": lista.count, "vencidos": lista.filter { ($0["vencido"] as? Bool) == true }.count, "acuerdos": lista])
            case ("PATCH", "mis-acuerdos"):
                return cambiarAcuerdo(Int(parts.last ?? "") ?? 0, json, &e)
            case ("GET", "lecciones"):
                let q = (query["q"] ?? "").lowercased()
                return e.reuniones.flatMap { ($0["acuerdos"] as? [DemoJSON]) ?? [] }
                    .filter { ($0["tipo"] as? String) == "LECCION" && (q.isEmpty || (($0["descripcion"] as? String) ?? "").lowercased().contains(q)) }
            case ("GET", "de-que-es"): return fxOpcionesDeQueEs()
            case ("POST", ""): return dj(["id": convocar(json, &e), "ok": true])
            default:
                // La lista: las de antes de `hasta` (incluido) que ya no están en la agenda, de la más nueva a la más vieja.
                let hasta = query["hasta"].map { String($0.prefix(10)) } ?? "9999"
                return e.reuniones
                    .filter { diaYHora($0).prefix(10) <= hasta && (query["hasta"] == nil || ($0["estado"] as? String) != "PROGRAMADA") }
                    .sorted { diaYHora($0) > diaYHora($1) }
                    .map { fxFila($0, e) }
            }
        }
        return (payload, method == "POST" ? 201 : 200, nil)
    }

    // MARK: Lo que se le hace a una reunión

    private func convocar(_ json: DemoJSON, _ e: inout DemoReunionesEstado) -> Int {
        let id = e.nuevoId()
        let destino = (json["deQueEs"] as? DemoJSON) ?? [:]
        var r = fxReunion(
            id, (json["tipo"] as? String) ?? "EXTRAORDINARIA", (json["titulo"] as? String) ?? "", dia: 0, hora: (json["horaInicio"] as? String) ?? "",
            medio: (json["videollamada"] as? Bool) == true ? "VIDEO" : "PERSONA", conduce: DemoMode.meId, van: (json["asistentes"] as? [Int]) ?? [],
            deQueEs: fxDeQueEs((destino["destino"] as? String) ?? "INTERNA", destino["id"] as? Int)
        )
        if let f = json["fecha"] as? String { r["fecha"] = fxSoloDia(f) }
        r["agenda"] = (json["agenda"] as? String) ?? ""
        r["invitadosExternos"] = (json["invitados"] as? [DemoJSON]) ?? [DemoJSON]()
        e.reuniones.append(r)
        return id
    }

    private func cambiarAcuerdo(_ acuerdoId: Int, _ json: DemoJSON, _ e: inout DemoReunionesEstado) -> DemoJSON {
        var quedo: DemoJSON = dj(["id": acuerdoId])
        for i in e.reuniones.indices {
            guard var lista = e.reuniones[i]["acuerdos"] as? [DemoJSON], let n = lista.firstIndex(where: { ($0["id"] as? Int) == acuerdoId }) else { continue }
            for clave in ["estado", "descripcion", "tipo"] { if let v = json[clave] as? String { lista[n][clave] = v } }
            if let quien = json["responsableId"] as? Int { (lista[n]["responsableId"], lista[n]["responsable"]) = (quien, fxQuien(quien)) }
            if let f = json["fechaCompromiso"] as? String { lista[n]["fechaCompromiso"] = f.isEmpty ? NSNull() : fxSoloDia(f) }
            quedo = alDia(lista[n])
            e.reuniones[i]["acuerdos"] = lista
        }
        return quedo
    }

    /// PATCH / POST / PUT sobre una reunión: editar, cancelar, cerrar, pasar lista, invitados y acuerdos.
    private func accionDeReunion(method: String, id: Int, accion: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int) {
        guard conduceReuniones else { return (dj(["message": "Solo quien conduce la reunión puede cambiarla."]), 403) }
        return conReunionesDemo { e -> (payload: Any, status: Int) in
            switch (method, accion) {
            case ("PATCH", ""):
                e.cambiar(id) { r in
                    for clave in ["titulo", "horaInicio", "agenda", "estado"] { if let v = json[clave] as? String { r[clave] = v } }
                    if let f = json["fecha"] as? String { r["fecha"] = fxSoloDia(f) }
                    if let d = json["deQueEs"] as? DemoJSON { r["deQueEs"] = fxDeQueEs((d["destino"] as? String) ?? "INTERNA", d["id"] as? Int) }
                }
            case ("POST", "cerrar"):
                e.cambiar(id) { r in
                    (r["estado"], r["enCurso"]) = ("REALIZADA", false)
                    if let n = json["notas"] as? String { r["notas"] = n }
                }
            case ("PUT", "asistencia"):
                let lista = (json["asistentes"] as? [DemoJSON]) ?? []
                e.cambiar(id) { r in
                    r["asistentes"] = lista.compactMap { a in (a["userId"] as? Int).map { fxAsistente($0, asistio: (a["asistio"] as? Bool) ?? false) } }
                }
            case ("PUT", "invitados"):
                e.cambiar(id) { $0["invitadosExternos"] = (json["invitados"] as? [DemoJSON]) ?? [DemoJSON]() }
            case ("POST", "acuerdos") where parts.count == 3:
                var a = fxAcuerdoDe(json, id: e.nuevoId())
                if (json["crearActividad"] as? Bool) == true { a["activity"] = fxActividadDeAcuerdo(e.nuevoId(), (json["descripcion"] as? String) ?? "") }
                e.cambiar(id) { $0["acuerdos"] = (($0["acuerdos"] as? [DemoJSON]) ?? []) + [a] }
                return (a, 201)
            case ("POST", "acuerdos"):
                // «Crear actividad» en un acuerdo que se guardó sin ella.
                let acuerdoId = parts.count >= 4 ? Int(parts[3]) ?? 0 : 0
                let actividad = e.nuevoId()
                var quedo: DemoJSON = dj(["id": acuerdoId])
                e.cambiar(id) { r in
                    r["acuerdos"] = ((r["acuerdos"] as? [DemoJSON]) ?? []).map { a in
                        guard (a["id"] as? Int) == acuerdoId else { return a }
                        quedo = a
                        quedo["activity"] = fxActividadDeAcuerdo(actividad, (a["descripcion"] as? String) ?? "")
                        return quedo
                    }
                }
                return (alDia(quedo), 201)
            case ("PATCH", "acuerdos"):
                return (cambiarAcuerdo(parts.count >= 4 ? Int(parts[3]) ?? 0 : 0, json, &e), 200)
            default:
                break
            }
            return (dj(["ok": true, "id": id]), 200)
        }
    }

    // MARK: Las llamadas

    private func fxLlamada(_ id: Int, _ origen: String, hace minutos: Int, segundos: Int?, personas: [DemoJSON], video: Bool = false, yo: Bool = true) -> DemoJSON {
        let inicio = fxHace(minutos: minutos)
        var l: DemoJSON = dj(["id": id, "origen": origen, "estado": segundos == nil ? "PERDIDA" : "TERMINADA", "video": video, "inicio": inicio, "yo": yo, "personas": personas])
        if let segundos { (l["contestadaAt"], l["duracionSeg"]) = (inicio, segundos) }
        return l
    }

    private func fxEnLlamada(_ id: Int) -> DemoJSON { dj(["userId": id, "nombre": DemoData.person(id).nombre, "rol": "INTERNO"]) }

    /// `GET llamadas/historial`: las de hoy y la videollamada de ayer.
    private func fxHistorial() -> [DemoJSON] {
        var conDiego = fxLlamada(801, "INTERNA", hace: 26, segundos: 312, personas: [fxEnLlamada(1), fxEnLlamada(102)])
        (conDiego["meetingId"], conDiego["minuta"]) = (9040, "POR_APROBAR")
        var camara = fxLlamada(800, "CLIENTE", hace: 95, segundos: 540, personas: [dj(["nombre": "Laura Méndez", "rol": "CLIENTE"]), fxEnLlamada(104)], yo: false)
        for (clave, valor) in ["carril": "SOPORTE", "cliente": "Parque Industrial San José", "motivo": "Una cámara sin imagen", "ticketFolio": "TK-0088", "minuta": "APROBADA"] { camara[clave] = valor }
        camara["meetingId"] = 9039
        let perdida = fxLlamada(799, "INTERNA", hace: 130, segundos: nil, personas: [fxEnLlamada(109), fxEnLlamada(1)], video: true)
        var cierre = fxLlamada(798, "REUNION", hace: 17 * 60 + 41, segundos: 2040, personas: [fxEnLlamada(101), fxEnLlamada(104), fxEnLlamada(1)], video: true)
        (cierre["meetingId"], cierre["minuta"], cierre["reunion"]) = (9038, "POR_APROBAR", "Cierre de obra, Parque Industrial San José")
        return [conDiego, camara, perdida, cierre]
    }

    /// Los clientes que lleva quien entra.
    private func fxClientesInvitables() -> [DemoJSON] {
        [
            dj(["clienteId": 4105, "nombre": "Parque Industrial San José", "contacto": "Laura Méndez", "conPortal": true, "conCorreo": true]),
            dj(["clienteId": 4102, "nombre": "Hotel Casa Azul", "contacto": "Héctor Rivas", "conPortal": true, "conCorreo": true]),
            dj(["clienteId": 4103, "nombre": "Colegio Montebello", "contacto": "Marta Salas", "conPortal": false, "conCorreo": true]),
            dj(["clienteId": 4101, "nombre": "Corporativo Atlixco", "contacto": NSNull(), "conPortal": false, "conCorreo": false]),
        ]
    }

    /// Lo de `llamadas/…` que toca a una reunión: el historial, su videollamada, timbrar, la puerta, invitar a un cliente y mandarle su
    /// resumen. `nil` si la ruta no es de aquí.
    func routeLlamadasDeReuniones(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int)? {
        let id = parts.count >= 3 ? Int(parts[2]) ?? 0 : 0
        if method == "GET", parts.count == 2 {
            if parts[1] == "historial" { return (fxHistorial(), 200) }
            if parts[1] == "clientes-invitables" { return (conduceReuniones ? fxClientesInvitables() : [DemoJSON](), 200) }
        }
        if parts.count == 4, parts[1] == "reuniones" {
            switch (method, parts[3]) {
            case ("POST", "videollamada"): return (cambiarVideollamada(id, activa: (json["activa"] as? Bool) ?? true), 201)
            case ("POST", "timbrar"):
                conReunionesDemo { e in _ = (json["userId"] as? Int).map { e.sonando.insert($0) } }
                return (dj(["ok": true]), 201)
            case ("POST", "clientes"):
                guard let cliente = fxClientesInvitables().first(where: { ($0["clienteId"] as? Int) == (json["clienteId"] as? Int) }) else {
                    return (dj(["message": "Ese cliente no lo llevas tú."]), 403)
                }
                _ = cambiarVideollamada(id, activa: true)
                return (dj([
                    "cliente": cliente["nombre"] ?? "", "enSala": cliente["conPortal"] ?? false, "porCorreo": cliente["conCorreo"] ?? false,
                    "codigo": "demo\(id)", "link": "https://nexara.com.mx/sala/demo\(id)",
                ]), 201)
            case ("GET", "resumen-cliente"):
                return fxResumenCliente(id).map { ($0, 200) } ?? (dj(["message": "No es una llamada de cliente."]), 404)
            default: return nil
            }
        }
        guard method == "POST", parts.count >= 3, let llamada = Int(parts[1]) else { return nil }
        if parts[2] == "invitados" {
            conReunionesDemo { $0.clienteEspera = false }
            return (dj(["id": llamada]), 201)
        }
        return parts[2] == "resumen-cliente" ? mandarResumen(llamada, json) : nil
    }

    private func cambiarVideollamada(_ id: Int, activa: Bool) -> DemoJSON {
        let codigo: Any = activa ? "demo\(id)" : NSNull()
        conReunionesDemo { e in
            e.cambiar(id) { r in (r["videollamada"], r["salaCodigo"], r["medio"]) = (activa, codigo, activa ? "VIDEO" : "PERSONA") }
        }
        return dj(["id": id, "videollamada": activa, "salaCodigo": codigo, "link": activa ? "https://nexara.com.mx/sala/demo\(id)" : NSNull()])
    }

    /// Solo la reunión de la llamada de Hotel Casa Azul lo tiene.
    private func fxResumenCliente(_ id: Int) -> DemoJSON? {
        guard id == 9034, conduceReuniones else { return nil }
        let enviado: Any = conReunionesDemo { e in e.resumenes[id] } ?? NSNull()
        return dj([
            "llamadaId": id, "meetingId": id, "terminada": true, "minuta": "LISTA", "enviadoAt": enviado,
            "borrador": "Te compartimos el resumen de tu llamada con NEXARA.\n\nLo que vimos: quieren cámaras en el estacionamiento y en la entrada de proveedores.\n\nLo que acordamos:\n• Vamos a medir el estacionamiento esta semana.\n• Les mandamos la propuesta al terminar la visita.\n\nSi algo no quedó como lo platicamos, respóndenos aquí.",
        ])
    }

    /// El guardia pregunta antes de mandar un precio, como el servidor.
    private func mandarResumen(_ id: Int, _ json: DemoJSON) -> (payload: Any, status: Int) {
        if ((json["texto"] as? String) ?? "").contains("$"), (json["confirmarGuardia"] as? Bool) != true {
            return (dj(["message": "El texto menciona un precio. ¿Se lo mandas así?"]), 409)
        }
        let ahora = DemoClock.iso(DemoClock.now)
        conReunionesDemo { $0.resumenes[id] = ahora }
        return (dj(["enviadoAt": ahora, "carril": "Cliente directo"]), 201)
    }

    // MARK: Las minutas de muestra

    private func fxPropuesto(_ que: String, dicho: String, a persona: Int? = nil, quiza: [Int] = [], en dias: Int? = nil, _ prioridad: String, _ asunto: String?) -> DemoJSON {
        var a: DemoJSON = dj(["descripcion": que, "textoResponsable": dicho, "responsableCandidatos": quiza.map { fxQuien($0) }, "prioridad": prioridad])
        if let persona { a["responsable"] = fxQuien(persona) }
        if let dias { a["fechaCompromiso"] = fxDia(dias) }
        if let asunto { a["asunto"] = asunto }
        return a
    }

    private func fxTema(_ titulo: String, _ resumen: String, puntos: [String], _ conclusion: String, _ estado: String, _ asunto: String) -> DemoJSON {
        dj(["titulo": titulo, "resumen": resumen, "puntos": puntos, "conclusion": conclusion, "estado": estado, "asunto": asunto])
    }

    private func fxMinutaDeCierre() -> DemoJSON {
        let parque = "Parque Industrial San José"
        let temas: [DemoJSON] = [
            fxTema("Barda norte", "Dos cámaras siguen sin montarse porque el poste viejo no aguanta el peso.",
                   puntos: ["El proveedor confirmó el poste para el \(fxDiaHablado(4)).", "Se montan el mismo día."], "Se terminan el \(fxDiaHablado(5)).", "en_seguimiento", parque),
            fxTema("Capacitación", "Los guardias de los dos turnos necesitan aprender a buscar en la grabación.",
                   puntos: ["Una sesión por turno, de 40 minutos."], "Se da el \(fxDiaHablado(10)).", "decidido", parque),
            fxTema("Postes para otras obras", "Conviene comprar tres más para no volver a esperar.", puntos: [], "Andrea cotiza.", "abierto", "Almacén"),
        ]
        let asuntos: [DemoJSON] = [
            dj(["nombre": parque, "resumen": "La obra queda al 92 %. Faltan dos cámaras y la capacitación.", "minutos": 26]),
            dj(["nombre": "Almacén", "resumen": "Se compran tres postes de reserva.", "minutos": 8]),
        ]
        let acuerdos: [DemoJSON] = [
            fxPropuesto("Montar las dos cámaras de la barda norte", dicho: "Javier", a: 104, en: 5, "alta", parque),
            fxPropuesto("Capacitar a los guardias de los dos turnos", dicho: "la de ingeniería", quiza: [103, 105], en: 10, "media", parque),
            fxPropuesto("Cotizar tres postes de reserva", dicho: "Andrea", a: 109, "baja", "Almacén"),
        ]
        let cifras: [DemoJSON] = [dj(["dato": "92 %", "contexto": "avance de la obra"]), dj(["dato": "2", "contexto": "cámaras por montar"])]
        return dj([
            "tituloSugerido": "Cierre de obra, \(parque)", "organizaciones": [parque],
            "resumenEjecutivo": "La obra queda al 92 %. Faltan dos cámaras de la barda norte, que esperan el poste nuevo, y la capacitación de los guardias. El cliente pidió cerrar antes del \(fxDiaHablado(14)).",
            "loMasImportante": ["El poste de la barda norte llega el \(fxDiaHablado(4)).", "El cliente acepta el cierre si la capacitación es antes del \(fxDiaHablado(12))."],
            "temas": temas, "asuntos": asuntos, "decisiones": ["El acta se firma el \(fxDiaHablado(12))."], "acuerdos": acuerdos, "cifras": cifras,
            "proximosPasos": ["Confirmar la hora de la entrega del poste."], "lecciones": ["Revisar los postes antes de programar el montaje."],
            "fuente": "transcripcion",
        ])
    }

    /// La de una llamada o una junta corta: lo que se dijo y un acuerdo.
    private func fxMinutaCorta(_ resumen: String, _ acuerdo: String, a persona: Int) -> DemoJSON {
        let nombre = DemoData.person(persona).nombre.split(separator: " ").first.map(String.init) ?? ""
        return dj([
            "resumenEjecutivo": resumen, "loMasImportante": [resumen], "acuerdos": [fxPropuesto(acuerdo, dicho: nombre, a: persona, en: 2, "media", nil)],
            "fuente": "transcripcion",
        ])
    }

    /// Lo que NEXARA anota mientras se graba.
    private func fxNotasEnVivo() -> [DemoJSON] {
        let primeras: DemoJSON = dj([
            "temas": [dj(["titulo": "Barda norte", "puntos": ["Faltan dos cámaras.", "El poste llega el \(fxDiaHablado(4))."]])],
            "acuerdos": [dj(["que": "Montar las dos cámaras", "responsable": "Javier", "fecha": fxDia(5), "prioridad": "alta"])],
        ])
        let segundas: DemoJSON = dj([
            "temas": [dj(["titulo": "Capacitación", "puntos": ["Una sesión por turno."]])],
            "decisiones": ["El acta se firma el \(fxDiaHablado(12))."],
        ])
        return [
            dj(["desde": 1, "hasta": 9, "inicioMs": 0, "finMs": 540_000, "palabras": 1100, "notas": primeras]),
            dj(["desde": 10, "hasta": 18, "inicioMs": 540_000, "finMs": 1_080_000, "palabras": 900, "notas": segundas]),
        ]
    }

    // MARK: Las grabaciones

    private func fxGrabacion(_ estado: String, minutos: Int, minuta: DemoJSON? = nil) -> DemoJSON {
        let lista = estado == "LISTA"
        let notas = estado == "CONCLUYENDO" ? [] : fxNotasEnVivo()
        var g: DemoJSON = dj([
            "disponible": true, "existe": true, "estado": estado, "total": minutos, "listas": lista ? minutos : minutos * 2 / 3,
            "pendientes": lista ? 0 : minutos - minutos * 2 / 3, "conError": 0, "ultima": minutos, "duracionMs": minutos * 60_000,
            "palabras": minutos * 120, "totalNotas": notas.count, "notasDesde": 0, "notas": notas,
        ])
        if let minuta { (g["minuta"], g["minutaAt"]) = (minuta, DemoClock.iso(DemoClock.now)) }
        return g
    }

    private func fxAprobada(_ grabacion: DemoJSON, cuando: String, guardados: Int, actividades: Int = 0, enviados: Int = 0) -> DemoJSON {
        var g = grabacion
        g["repartirAt"] = nil
        g["acuerdosConfirmadosAt"] = cuando
        g["aprobadaPor"] = fxQuien(DemoMode.meId)
        let resultado: DemoJSON = dj(["guardados": guardados, "actividades": actividades, "enviados": enviados, "errores": [String]()])
        g["reparto"] = dj(["correo": enviados > 0, "resultado": resultado])
        return g
    }

    /// Quien no conduce lee la minuta cuando ya se aprobó.
    private func fxMinutaParaLeer(_ id: Int, _ e: DemoReunionesEstado) -> DemoJSON {
        guard let g = e.grabaciones[id] else { return dj(["existe": false]) }
        var m: DemoJSON = dj(["existe": true, "estado": g["estado"] ?? "", "duracionMs": g["duracionMs"] ?? 0])
        guard g["acuerdosConfirmadosAt"] != nil else { return m }
        for clave in ["minuta", "minutaAt", "acuerdosConfirmadosAt", "aprobadaPor"] { m[clave] = g[clave] }
        return m
    }

    /// `grabaciones-reuniones/:id[/…]`: la grabación y la minuta de una reunión.
    func routeGrabacionesReuniones(method: String, parts: [String], json: DemoJSON) -> (payload: Any, status: Int) {
        guard conduceReuniones else { return (dj(["message": "Solo quien conduce la reunión ve su grabación."]), 403) }
        guard parts.count >= 2, let id = Int(parts[1]) else { return (dj(["message": "No existe"]), 404) }
        let accion = parts.dropFirst(2).joined(separator: "/")
        return conReunionesDemo { e -> (payload: Any, status: Int) in
            let nada: DemoJSON = dj(["disponible": true, "existe": false])
            func quedo(_ g: DemoJSON) -> (payload: Any, status: Int) {
                e.grabaciones[id] = g
                return (g, 200)
            }
            switch (method, accion) {
            case ("GET", "transcripcion"):
                return (dj(["texto": "Mariana: Buenas tardes, empezamos con la barda norte.\nJavier: Faltan dos cámaras; el poste llega el \(fxDiaHablado(4)).\nLaura: Si la capacitación es antes del \(fxDiaHablado(12)), firmamos el cierre."]), 200)
            case ("POST", "partes"):
                e.cambiar(id) { $0["enCurso"] = true }
                return quedo(fxGrabacion("GRABANDO", minutos: 1))
            case ("POST", "concluir"), ("POST", "regenerar"), ("POST", "texto"):
                e.cambiar(id) { r in
                    (r["estado"], r["enCurso"]) = ("REALIZADA", false)
                    if r["duracionMin"] == nil { r["duracionMin"] = 34 }
                }
                return quedo(fxGrabacion("LISTA", minutos: 34, minuta: fxMinutaDeCierre()))
            case ("PUT", "minuta"):
                guard var g = e.grabaciones[id], var minuta = g["minuta"] as? DemoJSON else { return (nada, 404) }
                for clave in ["resumenEjecutivo", "loMasImportante", "decisiones", "pendientes", "preguntasAbiertas", "proximosPasos"] {
                    if let v = json[clave] { minuta[clave] = v }
                }
                if let nuevos = json["temas"] as? [DemoJSON], var temas = minuta["temas"] as? [DemoJSON] {
                    for (i, t) in nuevos.enumerated() where i < temas.count { temas[i].merge(t) { _, nuevo in nuevo } }
                    minuta["temas"] = temas
                }
                minuta["editadaAt"] = DemoClock.iso(DemoClock.now)
                g["minuta"] = minuta
                return quedo(g)
            case ("POST", "aprobar"):
                guard var g = e.grabaciones[id] else { return (nada, 404) }
                e.porRepartir[id] = DemoReparto(acuerdos: (json["acuerdos"] as? [DemoJSON]) ?? [], correo: (json["correo"] as? Bool) ?? false, desde: Date())
                g["repartirAt"] = DemoClock.iso(DemoClock.now.addingTimeInterval(Self.segundosParaRepartir))
                g["aprobadaPor"] = fxQuien(DemoMode.meId)
                return quedo(g)
            case ("POST", "aprobar/deshacer"):
                guard var g = e.grabaciones[id], e.porRepartir.removeValue(forKey: id) != nil else {
                    return (dj(["message": "Ya se repartió: corrige cada acuerdo desde aquí."]), 409)
                }
                g["repartirAt"] = nil
                g["aprobadaPor"] = nil
                return quedo(g)
            case ("POST", "enviar"):
                return (dj(["enviados": 4]), 200)
            case ("DELETE", ""):
                e.grabaciones[id] = nil
                return (dj(["ok": true]), 200)
            default:
                return (e.grabaciones[id] ?? nada, 200)
            }
        }
    }
}
