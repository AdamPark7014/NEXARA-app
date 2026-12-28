import Foundation

// Lo compartido en una conversación y quién vio un mensaje (27-12-2026). Paridad Android `ChatCompartidoDto` y `ChatLecturasDto`.

/// Las tres pestañas de lo compartido, con la clave que entiende la API.
enum ChatTipoCompartido: String, CaseIterable, Identifiable {
    case fotos, links, archivos

    var id: String { rawValue }

    var etiqueta: String {
        switch self {
        case .fotos: return "Fotos"
        case .links: return "Links"
        case .archivos: return "Archivos"
        }
    }

    var vacio: String {
        switch self {
        case .fotos: return "Aquí van a salir las fotos y videos que se manden."
        case .links: return "Aquí van a salir los links y las ligas que se manden."
        case .archivos: return "Aquí van a salir los documentos que se manden."
        }
    }

    var systemImage: String {
        switch self {
        case .fotos: return "photo"
        case .links: return "link"
        case .archivos: return "doc"
        }
    }
}

struct ChatCompartidoItem: Identifiable, Equatable {
    struct Link: Equatable, Hashable {
        let texto: String
        let href: String
    }

    let id: Int64
    let parentId: Int64?
    let createdAt: String
    let autor: String
    let esVideo: Bool
    let url: String
    let nombre: String
    let links: [Link]

    init(raw: [String: Any]) {
        let padre = StockParse.int64(raw["parentId"]) ?? 0
        id = StockParse.int64(raw["id"]) ?? 0
        parentId = padre > 0 ? padre : nil
        createdAt = StockParse.str(raw["createdAt"])
        autor = StockParse.str(raw["autor"])
        esVideo = StockParse.str(raw["clase"]) == "video"
        url = StockParse.str(raw["url"])
        nombre = StockParse.str(raw["nombre"])
        links = ((raw["links"] as? [[String: Any]]) ?? []).map {
            Link(texto: StockParse.str($0["texto"], $0["href"]), href: StockParse.str($0["href"]))
        }
    }
}

/// `GET chat/channels/:id/compartido?tipo=`: del más nuevo al más viejo, con cuántos hay de cada cosa.
struct ChatCompartidoPagina {
    let conteos: [ChatTipoCompartido: Int]
    let hayMas: Bool
    let items: [ChatCompartidoItem]

    init(raw: [String: Any]) {
        let n = (raw["conteos"] as? [String: Any]) ?? [:]
        conteos = Dictionary(uniqueKeysWithValues: ChatTipoCompartido.allCases.map { ($0, StockParse.int(n[$0.rawValue]) ?? 0) })
        hayMas = ChatJSON.bool(raw["hasMore"])
        items = ((raw["items"] as? [[String: Any]]) ?? []).map(ChatCompartidoItem.init).filter { $0.id > 0 }
    }
}

struct ChatLector: Identifiable, Equatable {
    let id: Int64
    let nombre: String
    let avatarUrl: String
    let readAt: String
    /// Ya le llegó al teléfono, aunque no lo haya abierto.
    let entregado: Bool

    init(raw: [String: Any]) {
        id = StockParse.int64(raw["id"]) ?? 0
        nombre = StockParse.str(raw["nombre"])
        avatarUrl = StockParse.str(raw["avatarUrl"])
        readAt = StockParse.str(raw["readAt"])
        entregado = ChatJSON.bool(raw["delivered"])
    }
}

/// `GET chat/messages/:id/reads`: solo para quien escribió el mensaje.
struct ChatLecturas: Equatable {
    let vieron: [ChatLector]
    let faltan: [ChatLector]

    init(raw: [String: Any]) {
        vieron = ((raw["seen"] as? [[String: Any]]) ?? []).map(ChatLector.init)
        faltan = ((raw["pending"] as? [[String: Any]]) ?? []).map(ChatLector.init)
    }

    /// Los renglones de «Info del mensaje», sin los grupos vacíos.
    var grupos: [(titulo: String, gente: [ChatLector])] {
        [
            ("Lo vieron", vieron),
            ("Les llegó, no lo han visto", faltan.filter(\.entregado)),
            ("Todavía no les llega", faltan.filter { !$0.entregado }),
        ].filter { !$0.1.isEmpty }.map { (titulo: $0.0, gente: $0.1) }
    }
}
