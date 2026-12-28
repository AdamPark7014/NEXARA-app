import Foundation

// Reglas puras del Chat premium (maqueta aprobada 19-12-2026, `pantallas-premium/chat.html`). Sin SwiftUI y sin red: las
// pantallas las usan y las pruebas (`ChatPremiumTests`) las cubren sin Mac.
//
//  - «Fijado · 1 de N»: la franja de arriba de la conversación (`ChatFijadoRules`).
//  - Glifo propio por canal (`ChatGlifoRules`): el ícono único que el API ya asigna (`icono` + `iconoColor`) manda; si no
//    hay, uno por tipo de canal.
//  - Reenviar (`ChatReenvio`): el API no tiene reenvío. Es un mensaje NUEVO en el chat elegido que lleva «↪ Reenviado de
//    <autor> · <canal>», el texto original y el adjunto ya subido (`attachmentUrl`, que `POST chat/channels/:id/messages`
//    acepta tal cual). Lo que no puede viajar entero va como texto.
//  - Compartir ubicación (`ChatUbicacion`): un mensaje de texto con un enlace de Maps, sin API nueva.
//  - Búsqueda con filtros (`ChatBusquedaFiltro`): `GET chat/search?q&channelId` NO filtra por tipo y sus resultados solo
//    traen el nombre del adjunto, así que Archivos / Fotos / Voz / @ y «De: persona» se aplican EN EL CLIENTE sobre los
//    resultados que ya llegaron (30 como máximo).
//  - Menú del mensaje (`ChatMenuRules`): qué acciones salen y en qué orden.

// MARK: - Franja de mensaje fijado

enum ChatFijadoRules {
    /// Más reciente primero: es el que se ve al abrir el chat. Empata por id (el mayor es el más nuevo).
    static func ordenar(_ fijados: [ChatMessageRow]) -> [ChatMessageRow] {
        fijados.sorted { a, b in
            let fa = ChatTime.parse(a.pinnedAt) ?? Date.distantPast
            let fb = ChatTime.parse(b.pinnedAt) ?? Date.distantPast
            if fa != fb { return fa > fb }
            return a.id > b.id
        }
    }

    /// Mantiene el índice dentro de la lista (al desfijar uno, la lista se acorta).
    static func indiceValido(_ indice: Int, total: Int) -> Int {
        guard total > 0 else { return 0 }
        return min(max(indice, 0), total - 1)
    }

    /// El que sigue; después del último vuelve al primero.
    static func siguiente(_ indice: Int, total: Int) -> Int {
        guard total > 1 else { return 0 }
        return (indiceValido(indice, total: total) + 1) % total
    }

    /// «1 de 2». Con un solo fijado no hay nada que contar: vacío.
    static func contador(indice: Int, total: Int) -> String {
        guard total > 1 else { return "" }
        return "\(indiceValido(indice, total: total) + 1) de \(total)"
    }

    /// Una línea con lo que dice el mensaje fijado: sin marcado de menciones, en un renglón y sin pasar de 90 caracteres.
    static func resumen(_ mensaje: ChatMessageRow, maximo: Int = 90) -> String {
        if ChatUbicacion.leer(mensaje.body) != nil { return ChatUbicacion.titulo }
        let visible = ChatV2Rules.textoVisible(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName)
        var texto = ChatMarkup.readable(ChatReenvio.sinEncabezado(visible))
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
        if texto.isEmpty {
            if mensaje.attachmentName.isEmpty && mensaje.attachmentUrl.isEmpty { return "Mensaje" }
            if let etiqueta = ChatMedios.etiqueta(mensaje.attachmentName) { return etiqueta }
            return ChatV2Rules.esNotaDeVoz(nombre: mensaje.attachmentName) ? "Nota de voz" : "Archivo adjunto"
        }
        if texto.count > maximo {
            texto = String(texto.prefix(maximo - 1)).trimmingCharacters(in: .whitespaces) + "…"
        }
        return texto
    }

    /// Lo que lee VoiceOver de la franja.
    static func etiquetaAccesible(indice: Int, total: Int, resumen: String) -> String {
        let cuenta = contador(indice: indice, total: total)
        let encabezado = cuenta.isEmpty ? "Mensaje fijado" : "Mensaje fijado \(cuenta)"
        return "\(encabezado). \(resumen)"
    }
}

// MARK: - Glifo del canal

enum ChatGlifoRules {
    enum Tipo: String, Equatable {
        case herramienta, general, candado, megafono
        /// Sin glifo propio: se queda con las iniciales de siempre.
        case iniciales
    }

    /// Qué glifo lleva un canal que NO tiene foto ni ícono del API.
    static func tipo(kind: String, slug: String, nombre: String) -> Tipo {
        let k = kind.uppercased()
        if k == "DIRECT" { return .iniciales }
        let s = slug.trimmingCharacters(in: .whitespaces).lowercased()
        let n = limpiar(nombre)
        if s == "anuncios" || n.contains("anuncio") || n.contains("aviso") { return .megafono }
        if s == "general" || n == "general" { return .general }
        let claves = ["operaci", "obra", "instal", "mantenim", "servicio", "soporte", "campo", "tecnic", "taller"]
        if claves.contains(where: { n.contains($0) }) { return .herramienta }
        // Lo privado lo dice el candado junto al nombre; aquí solo decide si el nombre no dijo nada.
        if k == "PRIVATE" { return .candado }
        return .iniciales
    }

    /// Nombre en minúsculas, sin acentos ni «#».
    static func limpiar(_ nombre: String) -> String {
        nombre
            .replacingOccurrences(of: "#", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .lowercased()
    }

    /// Dibujo de color del canal (`NxIconoColor`), los de la maqueta de Chat; `nil` = iniciales.
    static func dibujo(_ tipo: Tipo) -> String? {
        switch tipo {
        case .herramienta: return "herramientas"
        case .general: return "chat"
        case .candado: return "aprobaciones"
        case .megafono: return "reuniones"
        case .iniciales: return nil
        }
    }

    /// Color (`0xRRGGBB`) del tinte suave de su círculo; los mismos de la web (`glifoDeCanal`).
    static func tinte(_ tipo: Tipo) -> UInt32? {
        switch tipo {
        case .herramienta: return 0xF08A3C
        case .general: return 0x3B7DDD
        case .candado: return 0x2BB3A0
        case .megafono: return 0x7B5CC4
        case .iniciales: return nil
        }
    }

    /// Lo que lleva el cuadro del canal, en este orden: la foto, el ícono del API, el glifo por tipo, las iniciales.
    enum Contenido: Equatable {
        case foto
        case iconoApi
        case glifo(Tipo)
        case iniciales
    }

    static func contenido(canal: ChatChannelRow, hayFoto: Bool) -> Contenido {
        if hayFoto { return .foto }
        if !canal.icono.isEmpty { return .iconoApi }
        let t = tipo(kind: canal.kind, slug: canal.slug, nombre: canal.name)
        return t == .iniciales ? .iniciales : .glifo(t)
    }
}

// MARK: - Reenviar

enum ChatReenvio {
    static let prefijo = "↪ Reenviado de "
    static let separador = " · "
    /// El API mide el mensaje en UTF-16 (como JavaScript) y guarda hasta 8,000; se deja un margen, como Android (7,900).
    static let maximo = 7_900

    /// Corta `texto` para que no pase de `limite` unidades UTF-16 (nunca a la mitad de un emoji) y lo cierra con «…».
    static func recortar(_ texto: String, utf16 limite: Int) -> String {
        guard texto.utf16.count > limite, limite > 1 else { return texto }
        var salida = ""
        var usado = 0
        for letra in texto {
            let largo = String(letra).utf16.count
            if usado + largo > limite - 1 { break }
            salida.append(letra)
            usado += largo
        }
        return salida + "…"
    }

    /// «#operaciones» o «chat directo»: de dónde viene lo reenviado.
    static func etiquetaCanal(_ canal: ChatChannelRow?) -> String {
        guard let canal else { return "otro chat" }
        if canal.isDirect { return "chat directo" }
        let nombre = canal.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let sinNumeral = nombre.hasPrefix("#") ? String(nombre.dropFirst()).trimmingCharacters(in: .whitespaces) : nombre
        if sinNumeral.isEmpty { return "otro chat" }
        return canal.isPrivate ? sinNumeral : "#" + sinNumeral
    }

    /// Quién escribió el original (el cliente del portal y el asistente no son «el autor» de la base).
    static func autor(_ mensaje: ChatMessageRow) -> String {
        if mensaje.asistente { return ChatAsistente.nombre }
        if let portal = mensaje.portalAutor.nilIfEmpty { return portal }
        return mensaje.authorName.nilIfEmpty ?? "Usuario"
    }

    /// «↪ Reenviado de Fernanda · #operaciones». Sin corchetes ni saltos de línea: no se confunden con el marcado.
    static func encabezado(autor: String, canal: String) -> String {
        let a = depurar(autor).isEmpty ? "Usuario" : depurar(autor)
        let c = depurar(canal).isEmpty ? "otro chat" : depurar(canal)
        return prefijo + a + separador + c
    }

    private static func depurar(_ texto: String) -> String {
        texto
            .filter { !"[]()".contains($0) }
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
    }

    struct Encabezado: Equatable {
        let autor: String
        let canal: String
    }

    /// Lee la primera línea de un mensaje reenviado; `nil` si el mensaje no lo es.
    static func leer(_ cuerpo: String) -> (encabezado: Encabezado, resto: String)? {
        let recortado = cuerpo.trimmingCharacters(in: .whitespacesAndNewlines)
        guard recortado.hasPrefix(prefijo) else { return nil }
        let partes = recortado.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: false)
        guard let primera = partes.first else { return nil }
        let resto = partes.count > 1 ? String(partes[1]).trimmingCharacters(in: .whitespacesAndNewlines) : ""
        let linea = String(primera.dropFirst(prefijo.count))
        let ultimo = linea.range(of: separador, options: .backwards)
        let autor: String
        let canal: String
        if let ultimo {
            autor = String(linea[linea.startIndex..<ultimo.lowerBound])
            canal = String(linea[ultimo.upperBound...])
        } else {
            autor = linea
            canal = ""
        }
        let a = autor.trimmingCharacters(in: .whitespaces)
        return (Encabezado(autor: a.isEmpty ? "Usuario" : a, canal: canal.trimmingCharacters(in: .whitespaces)), resto)
    }

    /// La vista previa de la lista como la arma el servidor (`chat.service.ts` `preview`): sin «↪» (lo quita junto con
    /// los demás emojis), con los saltos de línea juntos y, en un canal, con «<Nombre>: » delante. Devuelve ese texto con
    /// «↪ » antes de «Reenviado de»; `nil` si no es un reenvío. No se puede partir en encabezado y texto: el canal puede
    /// llevar espacios.
    static func vistaPreviaDelServidor(_ crudo: String) -> String? {
        let marca = "Reenviado de "
        // Un reenvío siempre trae « · <canal>» después del autor (`encabezado`): sin él, «Reenviado de nuevo el pedido» es
        // un texto cualquiera.
        func traeCanal(_ desdeMarca: String) -> Bool {
            desdeMarca.dropFirst(marca.count).contains(separador)
        }
        if crudo.hasPrefix(marca) { return traeCanal(crudo) ? "↪ " + crudo : nil }
        guard let rango = crudo.range(of: ": " + marca),
              crudo.distance(from: crudo.startIndex, to: rango.lowerBound) <= 60 else { return nil }
        let nombre = String(crudo[crudo.startIndex..<rango.lowerBound])
        let desdeMarca = String(crudo[crudo.index(rango.lowerBound, offsetBy: 2)...])
        return traeCanal(desdeMarca) ? nombre + ": ↪ " + desdeMarca : nil
    }

    /// El texto sin la línea «Reenviado de…» (vista previa, copiar, crear actividad).
    static func sinEncabezado(_ cuerpo: String) -> String {
        guard let leido = leer(cuerpo) else { return cuerpo }
        return leido.resto
    }

    /// Las menciones `[@Ana](user:3)` pasan a «@Ana»: reenviar no vuelve a avisarle a nadie. Las ligas a actividades,
    /// cotizaciones y demás se quedan como están.
    static func sinMenciones(_ texto: String) -> String {
        var salida = ""
        for pieza in ChatMarkup.pieces(texto) {
            switch pieza {
            case .text(let llano):
                salida += llano
            case .link(let etiqueta, let destino):
                if destino.hasPrefix("user:") {
                    salida += etiqueta.hasPrefix("@") ? etiqueta : "@" + etiqueta
                } else {
                    salida += "[" + etiqueta + "](" + destino + ")"
                }
            }
        }
        return salida
    }

    /// Lo que se manda al chat elegido.
    struct Plan: Equatable {
        let cuerpo: String
        let adjuntoUrl: String?
        let adjuntoNombre: String?
        let duracionMs: Int?
        /// El mensaje tenía un archivo que no se pudo reenviar tal cual: viaja su nombre, como texto.
        let adjuntoComoTexto: Bool
    }

    /// ¿Se puede reenviar? Hace falta algo que mandar y que el mensaje exista en el servidor.
    static func puedeReenviar(_ mensaje: ChatMessageRow) -> Bool {
        guard mensaje.id > 0 else { return false }
        let texto = ChatV2Rules.textoVisible(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName)
        return !texto.isEmpty || !mensaje.attachmentUrl.isEmpty || !mensaje.attachmentName.isEmpty
    }

    static func plan(para mensaje: ChatMessageRow, canal: ChatChannelRow?) -> Plan {
        let visible = ChatV2Rules.textoVisible(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName)
        // Un mensaje que ya era un reenvío conserva su primera línea: no se anida «Reenviado de» sobre «Reenviado de».
        let cabeza: String
        var texto: String
        if let leido = leer(visible) {
            cabeza = encabezado(autor: leido.encabezado.autor, canal: leido.encabezado.canal)
            texto = leido.resto
        } else {
            cabeza = encabezado(autor: autor(mensaje), canal: etiquetaCanal(canal))
            texto = visible
        }
        texto = sinMenciones(texto)

        let url = mensaje.attachmentUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        let nombre = mensaje.attachmentName.trimmingCharacters(in: .whitespacesAndNewlines)
        var conAdjunto = false
        var comoTexto = false
        if !url.isEmpty {
            conAdjunto = true
        } else if !nombre.isEmpty {
            // Se supo que había un archivo pero no dónde está: se avisa con su nombre.
            comoTexto = true
            texto = texto.isEmpty ? "Archivo: \(nombre)" : texto + "\nArchivo: \(nombre)"
        }
        let cuerpo = recortar(texto.isEmpty ? cabeza : cabeza + "\n" + texto, utf16: maximo)
        let esNota = ChatV2Rules.esNotaDeVoz(nombre: nombre) || (nombre.isEmpty && ChatV2Rules.esNotaDeVoz(nombre: url))
        return Plan(
            cuerpo: cuerpo,
            adjuntoUrl: conAdjunto ? url : nil,
            adjuntoNombre: conAdjunto ? (nombre.isEmpty ? nil : nombre) : nil,
            duracionMs: conAdjunto && esNota ? ChatV2Rules.duracionParaApi(mensaje.duracionMs) : nil,
            adjuntoComoTexto: comoTexto
        )
    }

    // MARK: Destinos

    /// A dónde se puede reenviar: donde la persona puede escribir (sin solo lectura, sin vista supervisada y sin
    /// documentos), con el chat actual fuera (`excluirId`), sin las salas de cliente (su carril y su guardia deciden qué
    /// sale al cliente) ni la mesa de prospectos (el API contesta 400 `SIN_HILO_EN_MESA`), filtrado por lo que busca.
    static func destinos(_ canales: [ChatChannelRow], busqueda: String, excluirId: Int64? = nil) -> [ChatChannelRow] {
        let q = busqueda.trimmingCharacters(in: .whitespacesAndNewlines)
        return canales.filter { canal in
            if let excluirId, canal.id == excluirId { return false }
            if canal.readOnly || canal.supervised { return false }
            if canal.kind.uppercased() == "DOCUMENT" { return false }
            if ChatSalaRules.esSala(canal.slug) || ChatMesa.esMesa(canal.slug) { return false }
            if q.isEmpty { return true }
            return canal.name.range(of: q, options: [.caseInsensitive, .diacriticInsensitive]) != nil
        }
    }

    static func confirmacion(_ canal: ChatChannelRow) -> String {
        "Reenviado a \(etiquetaCanal(canal))"
    }
}

// MARK: - Ubicación como mensaje

enum ChatUbicacion {
    /// Lo que dicen la lista, la franja de fijados y la tarjeta: «Ubicación compartida».
    static let titulo = "Ubicación compartida"
    /// Lo que va delante de la liga en el mensaje, igual que Android (`ChatUbicacion.ROTULO`): así las dos apps leen
    /// el mismo mensaje. Una liga de Maps sin rótulo (pegada a mano) también se reconoce.
    static let rotulo = "📍 Mi ubicación:"

    struct Punto: Equatable {
        let latitud: Double
        let longitud: Double
    }

    static func esValida(latitud: Double, longitud: Double) -> Bool {
        guard latitud.isFinite, longitud.isFinite else { return false }
        return latitud >= -90 && latitud <= 90 && longitud >= -180 && longitud <= 180
    }

    /// «19.043210,-98.206190»: punto decimal siempre, sin importar el idioma del teléfono.
    static func coordenadas(_ punto: Punto) -> String {
        String(format: "%.6f,%.6f", punto.latitud, punto.longitud)
    }

    /// Lo que se ve bajo el mapa: «19.04321, -98.20619».
    static func coordenadasLegibles(_ punto: Punto) -> String {
        String(format: "%.5f, %.5f", punto.latitud, punto.longitud)
    }

    /// El enlace que viaja en el mensaje: abre en Google Maps, en el navegador o en la app de Android.
    static func enlace(_ punto: Punto) -> String {
        "https://maps.google.com/?q=" + coordenadas(punto)
    }

    /// El mismo punto para la app Mapas del iPhone.
    static func enlaceApple(_ punto: Punto) -> String {
        "https://maps.apple.com/?ll=" + coordenadas(punto) + "&q=Ubicaci%C3%B3n"
    }

    /// El cuerpo del mensaje, el mismo que manda Android: «📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200».
    static func cuerpo(_ punto: Punto) -> String {
        rotulo + " " + enlace(punto)
    }

    private static let candidato = try? NSRegularExpression(pattern: "(https?://[^\\s)\\]]+|geo:[^\\s)\\]]+)")

    /// Cada enlace del texto que es una ubicación, con su rango.
    private static func encontrar(_ texto: String) -> [(rango: NSRange, punto: Punto)] {
        guard let candidato else { return [] }
        let ns = texto as NSString
        var salida: [(rango: NSRange, punto: Punto)] = []
        for m in candidato.matches(in: texto, range: NSRange(location: 0, length: ns.length)) {
            let crudo = ns.substring(with: m.range)
            let limpio = crudo.trimmingCharacters(in: CharacterSet(charactersIn: ".,;:!"))
            guard let hallado = punto(enEnlace: limpio) else { continue }
            let rango = NSRange(location: m.range.location, length: (limpio as NSString).length)
            salida.append((rango: rango, punto: hallado))
        }
        return salida
    }

    /// Las coordenadas de un enlace de Google Maps (`maps.google.com/?q=`, `google.com/maps?q=`, `…/maps/search/?api=1&query=`),
    /// de Apple Mapas (`maps.apple.com/?ll=` o `?q=`) o `geo:lat,lng`; `nil` si no es uno de esos.
    static func punto(enEnlace enlace: String) -> Punto? {
        let minusculas = enlace.lowercased()
        if minusculas.hasPrefix("geo:") {
            let sinEsquema = String(enlace.dropFirst(4))
            let corte = sinEsquema.firstIndex(where: { $0 == "?" || $0 == ";" }) ?? sinEsquema.endIndex
            return par(String(sinEsquema[sinEsquema.startIndex..<corte]))
        }
        guard let comps = URLComponents(string: enlace), let host = comps.host?.lowercased() else { return nil }
        let esGoogle = (host == "maps.google.com" || host.hasSuffix(".google.com") || host == "google.com")
            && (host.hasPrefix("maps.") || comps.path.lowercased().hasPrefix("/maps"))
        let esApple = host == "maps.apple.com"
        guard esGoogle || esApple else { return nil }
        let items = comps.queryItems ?? []
        for nombre in ["q", "ll", "query", "center"] {
            if let valor = items.first(where: { $0.name == nombre })?.value, let p = par(valor) { return p }
        }
        return nil
    }

    private static func par(_ texto: String) -> Punto? {
        let partes = texto.split(separator: ",", omittingEmptySubsequences: false)
        guard partes.count == 2,
              let lat = Double(partes[0].trimmingCharacters(in: .whitespaces)),
              let lng = Double(partes[1].trimmingCharacters(in: .whitespaces)),
              esValida(latitud: lat, longitud: lng) else { return nil }
        return Punto(latitud: lat, longitud: lng)
    }

    /// El primer punto que lleva el texto.
    static func leer(_ cuerpo: String) -> Punto? {
        encontrar(cuerpo).first?.punto
    }

    /// El texto sin el enlace de la ubicación (el enlace ya se ve como tarjeta). Lo que escribió la persona se queda.
    static func sinEnlace(_ cuerpo: String) -> String {
        let hallados = encontrar(cuerpo)
        if hallados.isEmpty { return cuerpo }
        let ns = cuerpo as NSString
        var salida = ""
        var desde = 0
        for h in hallados {
            if h.rango.location > desde {
                salida += ns.substring(with: NSRange(location: desde, length: h.rango.location - desde))
            }
            desde = h.rango.location + h.rango.length
        }
        if desde < ns.length { salida += ns.substring(from: desde) }
        return salida
            .replacingOccurrences(of: "[ \\t]+\\n", with: "\n", options: .regularExpression)
            .replacingOccurrences(of: "\\n{3,}", with: "\n\n", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Lo que escribió la persona además de la liga: sin el rótulo («📍 Mi ubicación:») ni el título, que ya dice la tarjeta.
    static func textoAparte(_ cuerpo: String) -> String {
        let lineas = sinEnlace(cuerpo).components(separatedBy: "\n").filter { linea in
            let limpia = linea.trimmingCharacters(in: .whitespaces)
            return limpia.caseInsensitiveCompare(rotulo) != .orderedSame
                && limpia.caseInsensitiveCompare(titulo) != .orderedSame
        }
        return lineas.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// El texto de una ubicación para la lista de chats: la liga larga fuera y el rótulo dicho como «Ubicación compartida»
    /// (conserva lo que lo precede, como el nombre de quien escribió).
    static func paraVistaPrevia(_ cuerpo: String) -> String {
        // El servidor quita el emoji de la vista previa de la lista: «📍 Mi ubicación:» llega como «Mi ubicación:».
        let corto = sinEnlace(cuerpo)
            .replacingOccurrences(of: rotulo, with: titulo)
            .replacingOccurrences(of: "Mi ubicación:", with: titulo)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return corto.isEmpty ? titulo : corto
    }

    // MARK: Permiso y lectura

    /// Al compartir la ubicación se aparta el «Respondiendo a…» (no es una respuesta). Vuelve solo si el mensaje no salió y
    /// nadie lo tomó mientras tanto; con el aviso del guardia de sala abierto NO vuelve: «Enviar así» lo mandaría como
    /// respuesta (`send` toma `replyTo` cuando el guardia no trae padre).
    static func debeRestaurarRespuesta(salio: Bool, yaHayRespuesta: Bool, hayGuardiaPendiente: Bool) -> Bool {
        !salio && !yaHayRespuesta && !hayGuardiaPendiente
    }

    /// Qué hay que decirle a la persona cuando no se pudo leer la ubicación. `nil` = sí hay punto.
    static func aviso(falla: String?) -> String? {
        switch falla ?? "" {
        case "": return nil
        case UbicacionFalla.permisoNegado:
            return "NEXARA no tiene permiso de ubicación. Actívalo en Ajustes → NEXARA → Ubicación (Al usar la app) y vuelve a intentar."
        case UbicacionFalla.ubicacionApagada:
            return "La ubicación del teléfono está apagada. Enciéndela en Ajustes → Privacidad y seguridad → Localización."
        case UbicacionFalla.sinSenal:
            return "El teléfono no consiguió señal a tiempo. Sal a un lugar abierto y vuelve a intentar."
        default:
            return "No se pudo leer tu ubicación. Vuelve a intentar."
        }
    }

    static func punto(de coords: DeviceCoords?) -> Punto? {
        guard let coords, esValida(latitud: coords.latitude, longitud: coords.longitude) else { return nil }
        return Punto(latitud: coords.latitude, longitud: coords.longitude)
    }
}

/// La alerta de «Compartir ubicación»: primero se pregunta (es un dato sensible) y, si no hubo punto, se explica por qué.
enum ChatUbicacionAlerta: Equatable {
    case confirmar(ChatUbicacion.Punto)
    case aviso(String)

    var titulo: String {
        switch self {
        case .confirmar: return "¿Compartir tu ubicación?"
        case .aviso: return "No se pudo compartir la ubicación"
        }
    }

    func mensaje(canal: String) -> String {
        switch self {
        case .confirmar(let punto):
            let donde = canal.isEmpty ? "este chat" : canal
            return "Se enviará a \(donde) un enlace a Mapas con tu punto actual (\(ChatUbicacion.coordenadasLegibles(punto))). "
                + "Quien esté en el chat podrá abrirlo."
        case .aviso(let texto):
            return texto
        }
    }
}

// MARK: - Búsqueda: filtros por tipo en el cliente

enum ChatBusquedaFiltro: String, CaseIterable, Identifiable {
    case todo, mensajes, archivos, fotos, voz, menciones

    var id: String { rawValue }

    var etiqueta: String {
        switch self {
        case .todo: return "Todo"
        case .mensajes: return "Mensajes"
        case .archivos: return "Archivos"
        case .fotos: return "Fotos"
        case .voz: return "Voz"
        case .menciones: return "@"
        }
    }

    var etiquetaAccesible: String {
        switch self {
        case .menciones: return "Menciones"
        default: return etiqueta
        }
    }

    /// El texto de «Archivos»: lo que no es foto ni nota de voz.
    static func esArchivo(_ hit: ChatSearchHit) -> Bool {
        !hit.attachmentName.isEmpty && !esFoto(hit) && !esVoz(hit)
    }

    static func esFoto(_ hit: ChatSearchHit) -> Bool {
        !hit.attachmentName.isEmpty && ChatMarkup.isImage(name: hit.attachmentName, url: "")
    }

    static func esVoz(_ hit: ChatSearchHit) -> Bool {
        ChatV2Rules.esNotaDeVoz(nombre: hit.attachmentName)
    }

    static func tieneMencion(_ hit: ChatSearchHit) -> Bool {
        hit.body.contains("](user:")
    }

    func coincide(_ hit: ChatSearchHit) -> Bool {
        switch self {
        case .todo: return true
        case .mensajes: return hit.attachmentName.isEmpty
        case .archivos: return Self.esArchivo(hit)
        case .fotos: return Self.esFoto(hit)
        case .voz: return Self.esVoz(hit)
        case .menciones: return Self.tieneMencion(hit)
        }
    }

    /// Filtra por tipo y, si se pidió, por quien escribió («De: Javier»).
    static func filtrar(_ hits: [ChatSearchHit], filtro: ChatBusquedaFiltro, autor: String?) -> [ChatSearchHit] {
        let quien = autor?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return hits.filter { hit in
            guard filtro.coincide(hit) else { return false }
            if quien.isEmpty { return true }
            return hit.authorName.caseInsensitiveCompare(quien) == .orderedSame
        }
    }

    /// Cuántos resultados tendría cada filtro (con el autor ya aplicado).
    static func conteo(_ hits: [ChatSearchHit], filtro: ChatBusquedaFiltro, autor: String?) -> Int {
        filtrar(hits, filtro: filtro, autor: autor).count
    }

    /// Quién escribió lo que se encontró, sin repetir y en orden alfabético: las opciones de «De: …».
    static func autores(_ hits: [ChatSearchHit]) -> [String] {
        var vistos = Set<String>()
        var lista: [String] = []
        for hit in hits {
            let nombre = hit.authorName.trimmingCharacters(in: .whitespacesAndNewlines)
            let clave = nombre.lowercased()
            if nombre.isEmpty || vistos.contains(clave) { continue }
            vistos.insert(clave)
            lista.append(nombre)
        }
        return lista.sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    /// «3 resultados en #operaciones», «1 resultado» o «Sin resultados».
    static func titular(total: Int, canal: String?) -> String {
        var donde = ""
        if let canal, !canal.isEmpty { donde = " en \(canal)" }
        switch total {
        case 0: return "Sin resultados" + donde
        case 1: return "1 resultado" + donde
        default: return "\(total) resultados" + donde
        }
    }

    /// El API devuelve 30 como máximo; si hay filtro, se filtran esos 30 y la persona debe saberlo.
    static let limiteApi = 30

    static func avisoDeLimite(total: Int, filtro: ChatBusquedaFiltro, autor: String?) -> String? {
        let hayFiltro = filtro != .todo || !(autor?.trimmingCharacters(in: .whitespaces).isEmpty ?? true)
        guard hayFiltro, total >= limiteApi else { return nil }
        return "El filtro se aplica a los primeros \(limiteApi) resultados. Afina la búsqueda para ver más."
    }
}

// MARK: - Menú del mensaje

/// Quién ignora los toques mientras el menú de un mensaje está abierto. El menú sale a los 0.35 s con el dedo todavía
/// abajo; al soltar, un botón de la burbuja correría su acción también. Los toques de ESA burbuja se ignoran mientras su
/// menú siga abierto, no durante una ventana de tiempo fija: si la persona mantiene el dedo abajo más que la ventana, el
/// botón se dispararía al soltar. Además de `allowsHitTesting` en la burbuja, cada acción lo revisa por su cuenta:
/// adjunto e imagen, reacciones, «Ver hilo», tarjeta de ubicación, tarjetas de liga y de cotización («Revisar»/«Aprobar»),
/// botones de la nota de voz (reproducir y velocidad) y las ligas del texto (`openURL`).
enum ChatMenuGuarda {
    static func bloquea(mensajeId: Int64, menuAbiertoId: Int64?) -> Bool {
        guard let menuAbiertoId else { return false }
        return menuAbiertoId == mensajeId
    }
}

enum ChatMenuRules {
    enum Accion: Equatable {
        case responder, reenviar, copiar, fijar, desfijar, verHilo, crearActividad, pasarCarril, info, guardarSticker, editar, verReacciones, eliminar
    }

    /// Las seis reacciones de la barra del menú (maqueta) y las que salen con «más».
    static let reaccionesRapidas = ["👍", "❤️", "😂", "🔥", "🙌", "✅"]
    static let reaccionesExtra = ["🎉", "🙏", "👏", "😮", "😢", "👀", "🤝", "💯"]

    /// Las acciones, en el orden de la maqueta; «Eliminar» siempre al final.
    static func acciones(
        esPropio: Bool,
        esNota: Bool,
        esRaiz: Bool,
        fijado: Bool,
        respuestas: Int,
        tieneTextoCopiable: Bool,
        puedeCrearActividad: Bool,
        puedeEliminar: Bool,
        tieneReacciones: Bool,
        puedeReenviar: Bool,
        puedePasarCarril: Bool = false,
        esSticker: Bool = false
    ) -> [Accion] {
        var lista: [Accion] = [.responder]
        if puedeReenviar { lista.append(.reenviar) }
        if tieneTextoCopiable { lista.append(.copiar) }
        if esRaiz { lista.append(fijado ? .desfijar : .fijar) }
        if esRaiz && respuestas > 0 { lista.append(.verHilo) }
        if puedeCrearActividad { lista.append(.crearActividad) }
        if puedePasarCarril { lista.append(.pasarCarril) }
        // Quién lo vio y quién no; también deslizando a la izquierda (27-12-2026).
        lista.append(.info)
        if esSticker { lista.append(.guardarSticker) }
        if esPropio && !esNota { lista.append(.editar) }
        if tieneReacciones { lista.append(.verReacciones) }
        if puedeEliminar { lista.append(.eliminar) }
        return lista
    }

    /// Las acciones de un mensaje concreto. `conActividad`, `conEliminar` y `conReenviar` son lo que la pantalla ofrece;
    /// cada una se muestra solo si además la regla del mensaje lo permite (las mismas que usa el menú nativo).
    static func acciones(
        para mensaje: ChatMessageRow,
        miId: Int64,
        conActividad: Bool,
        conEliminar: Bool,
        conReenviar: Bool,
        conPasarCarril: Bool = false
    ) -> [Accion] {
        let propio = !mensaje.asistente && mensaje.authorId == miId
        // Una nota, un video o un sticker no tienen texto que editar.
        let nota = ChatMedios.etiqueta(mensaje.attachmentName) != nil
            || ChatV2Rules.esNotaDeVoz(nombre: mensaje.attachmentName)
            || (mensaje.attachmentName.isEmpty && ChatV2Rules.esNotaDeVoz(nombre: mensaje.attachmentUrl))
        let copiable = ChatAtajos.textoParaCopiar(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName) != nil
        let actividad = conActividad
            && !ChatV2Rules.textoParaActividad(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName).isEmpty
        return acciones(
            esPropio: propio,
            esNota: nota,
            esRaiz: mensaje.isRoot,
            fijado: mensaje.isPinned,
            respuestas: mensaje.replyCount,
            tieneTextoCopiable: copiable,
            puedeCrearActividad: actividad,
            puedeEliminar: conEliminar && ChatAtajos.puedeEliminar(mensaje, miId: miId),
            tieneReacciones: !mensaje.reactions.isEmpty,
            puedeReenviar: conReenviar && ChatReenvio.puedeReenviar(mensaje),
            puedePasarCarril: conPasarCarril,
            esSticker: ChatMedios.esSticker(url: mensaje.attachmentUrl)
        )
    }

    static func titulo(_ accion: Accion, respuestas: Int = 0) -> String {
        switch accion {
        case .responder: return "Responder"
        case .reenviar: return "Reenviar"
        case .copiar: return "Copiar texto"
        case .fijar: return "Fijar en el chat"
        case .desfijar: return "Desfijar"
        case .verHilo: return respuestas > 0 ? "Ver hilo (\(respuestas))" : "Ver hilo"
        case .crearActividad: return "Crear actividad desde este mensaje"
        case .pasarCarril: return "Pasar a otro carril"
        case .info: return "Info del mensaje"
        case .guardarSticker: return "Guardar en mis stickers"
        case .editar: return "Editar"
        case .verReacciones: return "Ver reacciones"
        case .eliminar: return "Eliminar"
        }
    }

    static func simbolo(_ accion: Accion) -> String {
        switch accion {
        case .responder: return "arrowshape.turn.up.left"
        case .reenviar: return "arrowshape.turn.up.right"
        case .copiar: return "doc.on.doc"
        case .fijar: return "pin"
        case .desfijar: return "pin.slash"
        case .verHilo: return "bubble.left.and.bubble.right"
        case .crearActividad: return "sparkles"
        case .pasarCarril: return "arrow.left.arrow.right"
        case .info: return "info.circle"
        case .guardarSticker: return "face.smiling"
        case .editar: return "pencil"
        case .verReacciones: return "person.2"
        case .eliminar: return "trash"
        }
    }

    /// Un identificador estable para pruebas de interfaz.
    static func identificador(_ accion: Accion) -> String {
        switch accion {
        case .responder: return "responder"
        case .reenviar: return "reenviar"
        case .copiar: return "copiar"
        case .fijar: return "fijar"
        case .desfijar: return "desfijar"
        case .verHilo: return "hilo"
        case .crearActividad: return "actividad"
        case .pasarCarril: return "carril"
        case .info: return "info"
        case .guardarSticker: return "sticker"
        case .editar: return "editar"
        case .verReacciones: return "reacciones"
        case .eliminar: return "eliminar"
        }
    }
}

// MARK: - Lista: «Fijados» y «Recientes»

enum ChatListaSecciones {
    /// Los canales que la persona fijó (favoritos, en este teléfono) y el resto, cada grupo en el orden que ya traía la lista.
    static func dividir(_ canales: [ChatChannelRow], favoritos: Set<Int64>) -> (fijados: [ChatChannelRow], recientes: [ChatChannelRow]) {
        var fijados: [ChatChannelRow] = []
        var recientes: [ChatChannelRow] = []
        for canal in canales {
            if favoritos.contains(canal.id) { fijados.append(canal) } else { recientes.append(canal) }
        }
        return (fijados, recientes)
    }

    /// «12 conversaciones» bajo el título; vacío mientras no haya.
    static func conteo(_ total: Int) -> String {
        switch total {
        case Int.min...0: return ""
        case 1: return "1 conversación"
        default: return "\(total) conversaciones"
        }
    }
}
