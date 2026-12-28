import Foundation

// Chat de la dirección v2 en el demo (04-12-2026, hoy 09:41): lo que se necesita para las capturas, sin mover los
// contadores que ya salen en la pestaña (operaciones 3 y Diego 1 = 4 sin leer).
//
//  - «operaciones»: la nota de voz de Luis (7005, de las tres sin leer) y la cotización de climas de Mariana, que
//    espera la aprobación de Valeria (7006, la última sin leer); un hilo ya leído con una respuesta citada.
//  - «Diego Ramírez»: su mensaje sin leer (7103) es una nota de voz.
//  - `chat/ligas`: la tarjeta de la cotización sale de las mismas semillas de «Cotizaciones» (si se aprueba, la
//    tarjeta ya dice «Aprobada») y la de una actividad, de las del día.
//  - `chat/upload` con una nota de voz devuelve el mismo audio como `data:` para poder escucharla después.

/// Audio de muestra de las notas de voz del demo: un WAV de 8 bits y 4 kHz con un zumbido modulado (suena como una
/// frase lejana). Se arma una vez por duración; no hay archivos en el paquete.
enum ChatV2DemoAudio {
    private static let candado = NSLock()
    private static var cache: [Int: String] = [:]

    /// `data:audio/wav;base64,…` con `segundos` de audio.
    static func urlDeDatos(segundos: Int) -> String {
        candado.lock()
        defer { candado.unlock() }
        if let guardada = cache[segundos] { return guardada }
        let url = "data:audio/wav;base64," + wav(segundos: segundos).base64EncodedString()
        cache[segundos] = url
        return url
    }

    static func wav(segundos: Int, hz: Int = 4000) -> Data {
        let muestras = max(segundos, 1) * hz
        var datos = Data()
        func texto(_ valor: String) { datos.append(contentsOf: Array(valor.utf8)) }
        func entero32(_ valor: UInt32) { withUnsafeBytes(of: valor.littleEndian) { datos.append(contentsOf: $0) } }
        func entero16(_ valor: UInt16) { withUnsafeBytes(of: valor.littleEndian) { datos.append(contentsOf: $0) } }
        texto("RIFF")
        entero32(UInt32(36 + muestras))
        texto("WAVE")
        texto("fmt ")
        entero32(16)
        entero16(1)
        entero16(1)
        entero32(UInt32(hz))
        entero32(UInt32(hz))
        entero16(1)
        entero16(8)
        texto("data")
        entero32(UInt32(muestras))
        var bytes: [UInt8] = []
        bytes.reserveCapacity(muestras)
        for i in 0..<muestras {
            let t = Double(i) / Double(hz)
            let silabas = 0.5 + 0.5 * sin(2 * Double.pi * 2.2 * t)
            let tono = sin(2 * Double.pi * (180 + 40 * sin(2 * Double.pi * 0.7 * t)) * t)
            let valor = 128 + Int((tono * silabas * 0.35 * 127).rounded())
            bytes.append(UInt8(max(0, min(255, valor))))
        }
        datos.append(contentsOf: bytes)
        return datos
    }
}

extension DemoStore {
    // MARK: Sembrado (con el candado tomado, desde `seed()`)

    func seedChatV2() {
        convertirEnNotaDeVoz(messageId: 7005, segundos: 9)
        // El folio es el de la cotización 7312 en `DemoFixtures+Finanzas` (consecutivo 12).
        agregarCotizacion(messageId: 7006, folio: "NEX-VM75100126-0010", cotizacionId: 7312)
        // Un hilo ya leído: Valeria le responde a Sofía y ella contesta. La respuesta cita su mensaje en el hilo.
        agregarRespuestaDeHilo(canal: 201, id: 7010, autor: 1, padre: 7003, haceMinutos: 27,
                               texto: "Perfecto, Sofía. Avísame en cuanto tengas las medidas de las aulas.")
        agregarRespuestaDeHilo(canal: 201, id: 7011, autor: 105, padre: 7003, haceMinutos: 26,
                               texto: "Claro, termino el aula 3 y te las mando por aquí.")
        convertirEnNotaDeVoz(messageId: 7103, segundos: 12)
    }

    private func reescribirMensaje(_ messageId: Int, _ cambio: (inout DemoJSON) -> Void) {
        for (channelId, lista) in messages {
            guard let indice = lista.firstIndex(where: { ($0["id"] as? Int) == messageId }) else { continue }
            var mensaje = lista[indice]
            cambio(&mensaje)
            var nueva = lista
            nueva[indice] = mensaje
            messages[channelId] = nueva
            return
        }
    }

    /// El mensaje pasa a ser una nota de voz: sin texto, con su audio adjunto y el nombre con los segundos
    /// («nota-de-voz-<ms>-9s.wav»). El cuerpo es «Archivo: nombre», como lo guarda el servidor.
    private func convertirEnNotaDeVoz(messageId: Int, segundos: Int) {
        let fecha = messageDates[messageId] ?? epoch
        let marca = Int64(fecha.timeIntervalSince1970 * 1000)
        let nombre = ChatV2Rules
            .nombreDeArchivo(ahoraMs: marca, duracionMs: segundos * 1000)
            .replacingOccurrences(of: ".m4a", with: ".wav")
        reescribirMensaje(messageId) { mensaje in
            mensaje["body"] = "Archivo: \(nombre)"
            mensaje["attachmentUrl"] = ChatV2DemoAudio.urlDeDatos(segundos: segundos)
            mensaje["attachmentName"] = nombre
            // Lo que guarda el API (`duracionMs`): la nota dice «0:09» antes de reproducirse.
            mensaje["duracionMs"] = segundos * 1000
        }
    }

    /// Le agrega al mensaje la liga de una cotización: el chat la pinta como su tarjeta accionable.
    private func agregarCotizacion(messageId: Int, folio: String, cotizacionId: Int) {
        reescribirMensaje(messageId) { mensaje in
            let original = mensaje["body"] as? String ?? ""
            mensaje["body"] = original
                + " Y te dejo la cotización de climas del hotel para tu aprobación: [\(folio)](/erp/cotizaciones/\(cotizacionId))"
        }
    }

    private func agregarRespuestaDeHilo(canal: Int, id: Int, autor: Int, padre: Int, haceMinutos: Int, texto: String) {
        var respuesta = chatMessage(
            seed: DemoMessageSeed(id: id, author: autor, ago: haceMinutos, body: texto),
            channelId: canal
        )
        respuesta["parentId"] = padre
        var lista = messages[canal] ?? []
        lista.append(respuesta)
        if let indice = lista.firstIndex(where: { ($0["id"] as? Int) == padre }) {
            var raiz = lista[indice]
            raiz["replyCount"] = (raiz["replyCount"] as? Int ?? 0) + 1
            lista[indice] = raiz
        }
        messages[canal] = lista
    }

    // MARK: Rutas (con el candado tomado, desde `dispatch`)

    /// `POST chat/ligas` y `POST chat/upload` de una nota de voz; `nil` = lo atiende el chat de siempre.
    func routeChatV2(method: String, parts: [String], json: DemoJSON, body: Data?) -> DemoJSON? {
        if method == "GET", parts.count == 2, parts[1] == "stickers" { return dj(["stickers": [DemoJSON](), "tope": 100]) }
        guard method == "POST", parts.count == 2 else { return nil }
        switch parts[1] {
        case "ligas":
            return fxChatLigas(refs: json["refs"] as? [String] ?? [])
        case "upload":
            return fxChatSubidaDeAudio(body: body)
        case "stickers":
            guard var sticker = fxChatSubidaDeAudio(body: body) else { return nil }
            sticker["id"] = Int(Date().timeIntervalSince1970 * 1000)
            return sticker
        default:
            return nil
        }
    }

    private func fxChatLigas(refs: [String]) -> DemoJSON {
        var salida: DemoJSON = [:]
        for ref in refs {
            if let tarjeta = tarjetaDeLiga(ref) { salida[ref] = tarjeta }
        }
        return salida
    }

    private func tarjetaDeLiga(_ ref: String) -> DemoJSON? {
        if ref.hasPrefix("folio:") {
            let folio = String(ref.dropFirst("folio:".count))
            guard let actividad = DemoData.activities.first(where: { $0.folio == folio }) else { return nil }
            return tarjetaDeActividad(actividad, ref: ref)
        }
        guard let liga = ChatLigas.parsearLiga(ref) else { return nil }
        switch liga.tipo {
        case .cotizacion:
            return tarjetaDeCotizacion(id: Int(liga.id), ref: ref)
        case .actividad:
            guard let actividad = DemoData.activity(Int(liga.id)) else { return nil }
            return tarjetaDeActividad(actividad, ref: ref)
        default:
            return nil
        }
    }

    private func tarjetaDeActividad(_ actividad: DemoActivity, ref: String) -> DemoJSON {
        dj([
            "ref": ref,
            "tipo": "actividad",
            "acceso": true,
            "folio": actividad.folio,
            "titulo": actividad.titulo,
            "estado": actividad.estatus,
            "detalle": [DemoData.person(actividad.ownerId).corto],
            "href": "/erp/actividades/\(actividad.id)",
        ])
    }

    /// La tarjeta sale del detalle de «Cotizaciones» (mismo estado, mismo total): al aprobarla, dice «Aprobada».
    private func tarjetaDeCotizacion(id: Int, ref: String) -> DemoJSON? {
        guard let respuesta = routeFinanzas(
                  method: "GET", parts: ["cotizaciones", "core", String(id)], json: [:], body: nil
              ),
              respuesta.status == 200,
              let detalle = (try? JSONSerialization.jsonObject(with: respuesta.data)) as? DemoJSON,
              (detalle["id"] as? Int) == id else { return nil }
        let empresa = (detalle["clienteEmpresa"] as? String) ?? ""
        let cliente = empresa.isEmpty ? ((detalle["clienteNombre"] as? String) ?? "") : empresa
        let fecha = NxFormat.parseISO(detalle["issueDate"] as? String).map { NxFormat.day($0) } ?? ""
        var tarjeta = dj([
            "ref": ref,
            "tipo": "cotizacion",
            "acceso": true,
            "folio": detalle["folio"] as? String ?? "",
            "titulo": detalle["projectName"] as? String ?? "Cotización",
            "estado": detalle["estadoEtiqueta"] as? String ?? "",
            "detalle": [cliente, fecha].filter { !$0.isEmpty },
            "href": "/erp/cotizaciones/\(id)",
        ])
        if let total = detalle["total"] as? Double {
            tarjeta["monto"] = dj(["total": total, "moneda": detalle["currency"] as? String ?? "MXN"])
        }
        return tarjeta
    }

    /// Una nota de voz grabada en el demo vuelve como `data:` con sus propios bytes (se puede escuchar); lo demás
    /// sigue siendo el «documento.pdf» de siempre (`nil`).
    private func fxChatSubidaDeAudio(body: Data?) -> DemoJSON? {
        guard let body, !body.isEmpty,
              let marcador = body.range(of: Data("filename=\"".utf8)),
              let cierreNombre = body.range(of: Data("\"".utf8), in: marcador.upperBound..<body.endIndex) else { return nil }
        let nombre = String(decoding: body[marcador.upperBound..<cierreNombre.lowerBound], as: UTF8.self)
        let medio = nombre == "sticker.png" ? "image/png" : (ChatMedios.etiqueta(nombre) != nil ? "video/mp4" : nil)
        guard medio != nil || ChatV2Rules.esNotaDeVoz(nombre: nombre),
              let cabeceras = body.range(of: Data("\r\n\r\n".utf8), in: cierreNombre.upperBound..<body.endIndex),
              let finDePrimeraLinea = body.range(of: Data("\r\n".utf8)) else { return nil }
        let frontera = body[body.startIndex..<finDePrimeraLinea.lowerBound]
        let cierre = Data("\r\n".utf8) + frontera
        guard let fin = body.range(of: cierre, options: .backwards),
              cabeceras.upperBound <= fin.lowerBound else { return nil }
        let audio = Data(body[cabeceras.upperBound..<fin.lowerBound])
        let tipo = medio ?? (nombre.lowercased().hasSuffix(".wav") ? "audio/wav" : "audio/mp4")
        let duracion: Any = duracionDeSubida(en: body).map { $0 as Any } ?? NSNull()
        return dj([
            "url": "data:\(tipo);base64,\(audio.base64EncodedString())",
            "name": nombre,
            "duracionMs": duracion,
        ])
    }

    /// El campo de texto `duracionMs` del multipart de `chat/upload` (va antes del archivo), ya validado como el
    /// API: un entero de 1 a 3,600,000; si no vino o no sirve, `nil`.
    private func duracionDeSubida(en body: Data) -> Int? {
        guard let campo = body.range(of: Data("name=\"duracionMs\"\r\n\r\n".utf8)),
              let fin = body.range(of: Data("\r\n".utf8), in: campo.upperBound..<body.endIndex) else { return nil }
        let texto = String(decoding: body[campo.upperBound..<fin.lowerBound], as: UTF8.self)
        return ChatJSON.duracionMs(texto)
    }
}
