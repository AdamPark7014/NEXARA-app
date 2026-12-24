import Foundation

// Nexi en el chat (`POST chat/asistente`) — paridad Android `ui/chat/ChatAsistente.kt` y la regla de la
// web (`send` de `apps/web/components/WorkspaceChat.tsx` y `lib/asistente-chat-api.ts`). Tres maneras de hablarle:
//
//  - Chat privado «Nexi» (`modo: "privado"`): fijado arriba de la lista; se guarda y solo lo ve esa persona.
//  - `@asistente` en un canal (`modo: "grupo"`): el mensaje se publica como cualquiera y el asistente contesta a la
//    vista del grupo solo lo que todos pueden ver; lo personal llega en privado, con el porqué.
//  - API anterior (sin `modo`): `@asistente` en #general NO se publica; va al asistente y la respuesta solo la ve
//    quien preguntó.
//
// En los tres casos solo cuenta un mensaje del canal (no una respuesta de hilo) y sin adjunto.

/// Lo que el asistente tiene encendido (`GET chat/asistente/estado`; Parámetros › Asistente › «Dónde contesta»).
/// Donde se use, `nil` significa «todavía no se sabe o el API es anterior»: queda lo de siempre (`@asistente` en
/// #general, con respuesta privada y sin publicar).
struct ChatEstadoAsistente: Equatable {
    /// El chat privado «Nexi», fijado arriba de la lista.
    var privado: Bool
    /// `@asistente` en cualquier canal, con respuesta a la vista del grupo.
    var grupos: Bool
    /// Hay IA para lo que las reglas no contestan.
    var ia: Bool = true
    /// Preguntas abiertas (las que van a la IA) por persona y día, y las que le quedan hoy.
    var tope: Int = 0
    var restantes: Int = 0
    /// Preguntas de un toque según lo que hace quien entra (al CEO no le ofrece subir evidencias). Vacía: las de siempre.
    var paraEmpezar: [String] = []
    /// Saludo de la conversación vacía según su perfil. `nil`: el de siempre.
    var bienvenida: String?
}

/// Qué se hace con lo que la persona manda desde el redactor de un canal.
enum ChatDestinoMensaje: Equatable {
    /// Un mensaje como cualquiera.
    case publicar
    /// API anterior, en #general: va al asistente y no se publica.
    case preguntarSinPublicar
    /// Grupos encendidos: se publica y después se le pregunta al asistente con `modo: "grupo"`.
    case publicarYPreguntar
}

/// El PDF que hizo Nexi (informe), tal como viene al final de su respuesta: `[Informe-….pdf](/uploads/chat/…)`.
struct ArchivoNexi: Equatable {
    let nombre: String
    let url: String
}

enum ChatAsistente {
    private static let ligaArchivo = try? NSRegularExpression(
        pattern: "\\[([^\\]\\n]+\\.pdf)\\]\\((/uploads/[^)\\s]+)\\)",
        options: [.caseInsensitive]
    )

    /// Separa el PDF del texto para pintarlo como archivo (`separarArchivo` de la web y de Android).
    static func separarArchivo(_ texto: String) -> (texto: String, archivo: ArchivoNexi?) {
        let ns = texto as NSString
        guard let re = ligaArchivo,
              let m = re.firstMatch(in: texto, range: NSRange(location: 0, length: ns.length)),
              m.numberOfRanges == 3 else { return (texto, nil) }
        let archivo = ArchivoNexi(nombre: ns.substring(with: m.range(at: 1)), url: ns.substring(with: m.range(at: 2)))
        let resto = ns.replacingCharacters(in: m.range, with: "")
            .replacingOccurrences(of: "\n\n+", with: "\n", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return (resto, archivo)
    }

    /// `MENCION_ASISTENTE` de la web y del API (`ai/asistente-chat/texto.ts`).
    private static let mencion = try? NSRegularExpression(
        pattern: "\\[@?(?:asistente|nexi)[^\\]]*\\]\\(user:0\\)|(^|\\s)@(?:asistente|nexi)\\b",
        options: [.caseInsensitive]
    )
    private static let pastilla = try? NSRegularExpression(
        pattern: "\\[@?(?:asistente|nexi)[^\\]]*\\]\\(user:0\\)",
        options: [.caseInsensitive]
    )
    private static let escrita = try? NSRegularExpression(
        pattern: "(^|\\s)@(?:asistente|nexi)\\b[,:]?",
        options: [.caseInsensitive]
    )

    /// El asistente solo vive en este canal (el API rechaza cualquier otro con 400).
    static let slugGeneral = "general"
    /// Placeholder del redactor en #general.
    static let placeholderGeneral = "Escribe o pídele algo a @Nexi…"
    /// Cuántos turnos guarda el panel (la web guarda 20).
    static let maxTurnos = 20

    static func esMencion(_ texto: String) -> Bool {
        guard let mencion else { return false }
        return mencion.firstMatch(in: texto, range: NSRange(location: 0, length: (texto as NSString).length)) != nil
    }

    /// API anterior: ¿este envío va al asistente en vez de publicarse? `parentId` es el hilo o
    /// la respuesta a la que iría (con él se publica normal, como en la web).
    static func debePreguntar(_ texto: String, slug: String?, parentId: Int64?, conAdjunto: Bool) -> Bool {
        destino(texto, slug: slug, parentId: parentId, conAdjunto: conAdjunto, estado: nil) == .preguntarSinPublicar
    }

    private static func reemplazar(_ re: NSRegularExpression?, en texto: String) -> String {
        guard let re else { return texto }
        return re.stringByReplacingMatches(
            in: texto,
            range: NSRange(location: 0, length: (texto as NSString).length),
            withTemplate: " "
        )
    }

    /// La pregunta como se ve en el panel: sin la mención al asistente.
    static func preguntaVisible(_ markup: String) -> String {
        reemplazar(escrita, en: reemplazar(pastilla, en: markup))
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
    }

    /// Texto con el que se manda una sugerencia tocada.
    static func textoDeSugerencia(_ sugerencia: String) -> String {
        "@Nexi " + sugerencia.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Pie de cada respuesta: de dónde salió.
    static func etiquetaFuente(_ fuente: String) -> String {
        fuenteEnPalabras(fuente, base: nil)
    }

    // MARK: Chat privado y grupos (16-12-2026)

    static let nombre = "Nexi"
    /// La línea de su fila en la lista de conversaciones.
    static let preguntale = "Pregúntale lo que sea"
    static let soloTuLaVes = "Solo tú ves esta conversación"
    static let modoPrivado = "privado"
    static let modoGrupo = "grupo"
    /// Renglón sobre el redactor del canal mientras el asistente contesta una mención.
    static let contestando = "Nexi está contestando…"
    static let bienvenidaTitulo = "Hola, soy Nexi"
    static let bienvenidaTexto =
        "Pregúntame cómo se hace algo en la plataforma, qué tienes pendiente o pídeme que asigne una actividad. "
        + "Si algo te falló, cuéntamelo: lo reviso contra los registros."
    /// Por dónde empezar: todas las contesta el código con la base, sin gastar una pregunta abierta.
    static let paraEmpezar = [
        "¿Qué tengo pendiente hoy?", "¿Quién está en jornada?", "¿Cómo subo evidencias?", "¿Cómo pido viáticos?",
    ]

    /// El estado tal como llega. Un API anterior no trae `grupos`: entonces no se sabe nada (`nil`) y queda lo de
    /// siempre, igual que hace la web.
    static func estadoDe(
        privado: Bool?, grupos: Bool?, ia: Bool, tope: Int, restantes: Int,
        paraEmpezar: [String]? = nil, bienvenida: String? = nil
    ) -> ChatEstadoAsistente? {
        guard let grupos else { return nil }
        let preguntas = (paraEmpezar ?? [])
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let saludo = bienvenida?.trimmingCharacters(in: .whitespacesAndNewlines)
        return ChatEstadoAsistente(
            privado: privado == true, grupos: grupos, ia: ia, tope: max(0, tope), restantes: max(0, restantes),
            paraEmpezar: Array(preguntas.prefix(4)),
            bienvenida: (saludo?.isEmpty ?? true) ? nil : saludo
        )
    }

    /// Las preguntas de un toque de quien entra; con un API anterior, las de siempre. Misma regla que la web y Android.
    static func preguntasParaEmpezar(_ estado: ChatEstadoAsistente?) -> [String] {
        guard let estado, !estado.paraEmpezar.isEmpty else { return paraEmpezar }
        return estado.paraEmpezar
    }

    /// El saludo de quien entra; con un API anterior, el de siempre.
    static func textoDeBienvenida(_ estado: ChatEstadoAsistente?) -> String {
        guard let saludo = estado?.bienvenida, !saludo.isEmpty else { return bienvenidaTexto }
        return saludo
    }

    /// Lo mismo, leído del JSON de `GET chat/asistente/estado`.
    static func estadoDe(raw: [String: Any]) -> ChatEstadoAsistente? {
        func opcional(_ valor: Any?) -> Bool? {
            guard let valor, !(valor is NSNull) else { return nil }
            return ChatJSON.bool(valor)
        }
        return estadoDe(
            privado: opcional(raw["privado"]),
            grupos: opcional(raw["grupos"]),
            ia: ChatJSON.bool(raw["ia"]),
            tope: StockParse.int(raw["tope"]) ?? 0,
            restantes: StockParse.int(raw["restantes"]) ?? 0,
            paraEmpezar: (raw["paraEmpezar"] as? [Any])?.compactMap { $0 as? String },
            bienvenida: raw["bienvenida"] as? String
        )
    }

    /// ¿Este envío le habla al asistente? Solo un mensaje del canal, con texto y sin adjunto.
    static func mencionaAlAsistente(_ texto: String, parentId: Int64?, conAdjunto: Bool) -> Bool {
        guard parentId == nil, !conAdjunto else { return false }
        guard !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        return esMencion(texto)
    }

    /// Qué pasa con lo que se manda desde el redactor de un canal, según lo que el asistente tenga encendido.
    static func destino(
        _ texto: String,
        slug: String?,
        parentId: Int64?,
        conAdjunto: Bool,
        estado: ChatEstadoAsistente?
    ) -> ChatDestinoMensaje {
        guard mencionaAlAsistente(texto, parentId: parentId, conAdjunto: conAdjunto) else { return .publicar }
        guard let estado else { return esGeneral(slug) ? .preguntarSinPublicar : .publicar }
        return estado.grupos ? .publicarYPreguntar : .publicar
    }

    /// ¿En este canal se le puede arrobar? En todos con los grupos encendidos; con un API anterior, en #general.
    static func sePuedeArrobar(slug: String?, estado: ChatEstadoAsistente?) -> Bool {
        estado?.grupos ?? esGeneral(slug)
    }

    private static func esGeneral(_ slug: String?) -> Bool {
        slug?.trimmingCharacters(in: .whitespaces).lowercased() == slugGeneral
    }

    /// Placeholder del redactor de un canal: donde se le puede arrobar, lo dice.
    static func placeholderDelCanal(slug: String?, estado: ChatEstadoAsistente?) -> String {
        sePuedeArrobar(slug: slug, estado: estado) ? placeholderGeneral : "Escribe un mensaje…"
    }

    /// ¿Se pinta la fila «Nexi» arriba de la lista de conversaciones? Solo con el chat privado encendido,
    /// sin un filtro elegido (esos son de conversaciones con gente) y, si se está buscando, cuando la búsqueda lo nombra.
    static func filaFijada(estado: ChatEstadoAsistente?, busqueda: String, sinFiltro: Bool) -> Bool {
        guard estado?.privado == true, sinFiltro else { return false }
        let q = busqueda.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return q.isEmpty || nombre.lowercased().contains(q) || "asistente ia".contains(q)
    }

    /// De dónde salió una respuesta (`fuenteEnPalabras` de la web).
    static func fuenteEnPalabras(_ fuente: String?, base: String?) -> String {
        guard fuente == "ia" else { return "Respondido con datos de NEXARA" }
        switch base {
        case "empresa": return "Respondido con IA, con los textos de la empresa"
        case "plataforma": return "Respondido con IA, con la guía de la plataforma"
        case "datos": return "Respondido con IA, con tus datos de NEXARA"
        case "oficio": return "Respondido con IA, con conocimiento general del oficio"
        default: return "Respondido con IA"
        }
    }

    /// Aviso sobre el redactor del chat privado: sin IA, sin preguntas abiertas o con pocas. `nil` = nada que decir.
    static func notaDeCupo(_ estado: ChatEstadoAsistente?) -> String? {
        guard let estado else { return nil }
        if !estado.ia {
            return "Por ahora contesto solo con lo que está en la plataforma: tus pendientes, la asistencia, los folios y cómo se hace cada cosa."
        }
        if estado.restantes <= 0 {
            return "Hoy ya usaste tus \(estado.tope) preguntas abiertas. Lo que está en la plataforma (pendientes, asistencia, folios, cómo se hace algo) te lo sigo contestando."
        }
        if estado.restantes == 1 { return "Te queda 1 pregunta abierta hoy. Lo que está en la plataforma no cuenta." }
        if estado.restantes <= 3 {
            return "Te quedan \(estado.restantes) preguntas abiertas hoy. Lo que está en la plataforma no cuenta."
        }
        return nil
    }

    /// Pie de una respuesta que el asistente publicó en un grupo (`pedidoPor` del mensaje): quién la pidió y que la ve
    /// todo el grupo. `nil` en cualquier otro mensaje. Mismas palabras que la web.
    static func pieDePedido(pedidoPorId: Int64?, pedidoPorNombre: String?, yoId: Int64) -> String? {
        guard let pedidoPorId else { return nil }
        let quien: String
        if pedidoPorId == yoId {
            quien = "Lo pediste tú"
        } else {
            let nombre = pedidoPorNombre?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
            quien = "Lo pidió \(nombre ?? "alguien del grupo")"
        }
        return "\(quien) · lo ve todo el grupo"
    }
}

/// Turno con el asistente: solo vive en este teléfono y solo lo ve quien preguntó.
struct ChatTurnoAsistente: Identifiable, Equatable {
    enum Estado: Equatable { case esperando, listo, error }

    let id: String
    /// Lo que se escribió, con la mención al asistente.
    let pregunta: String
    var estado: Estado
    var respuesta: ChatRespuestaAsistente?
    var error: String?
    /// Canal donde se preguntó: el panel de cada canal solo enseña lo suyo. `nil` = cualquiera.
    var canalId: Int64? = nil
}

/// Qué pasó con una propuesta de «asígnale a…».
enum ChatCreacionPropuesta: Equatable {
    case creando
    case creada(id: Int64, anNumber: String?)
    /// Sin señal: la cola la manda al volver la red.
    case enCola
    case fallo(String)
    case descartada
}
