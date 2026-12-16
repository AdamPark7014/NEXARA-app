import Foundation

// Mesa de clientes (`chat/mesa-clientes`) — paridad Android `Mesa*Dto` (`data/api/ChatApi.kt`) y la web
// (`apps/web/lib/mesa-clientes.ts`). Las reglas de lo que se pinta están en `UI/Chat/ChatMesa.swift`.
//
// Cada `init(raw:)` va en una extensión para conservar el inicializador por campos, que usan las pruebas.

/// Una persona dentro del hilo de un prospecto.
struct ChatMesaPersona: Identifiable, Equatable {
    let id: Int64
    var nombre: String? = nil
    var puesto: String? = nil
    /// Gerencia está en todos los hilos y no se puede quitar.
    var gerencia: Bool = false
}

extension ChatMesaPersona {
    init(raw: [String: Any]) {
        self.init(
            id: StockParse.int64(raw["id"]) ?? 0,
            nombre: StockParse.str(raw["nombre"]).nilIfEmpty,
            puesto: StockParse.str(raw["puesto"]).nilIfEmpty,
            gerencia: ChatJSON.bool(raw["gerencia"])
        )
    }
}

/// Lo último que se escribió en el hilo.
struct ChatMesaUltimo: Equatable {
    let texto: String
    var cuando: String = ""
    var de: String? = nil
}

/// El hilo de un prospecto: lo ven gerencia y quien gerencia agregue.
struct ChatMesaHilo: Identifiable, Equatable {
    let leadId: Int64
    var audienciaId: Int64 = 0
    let nombre: String
    /// Ya viene legible («222 123 4567»).
    var telefono: String? = nil
    var correo: String? = nil
    /// Liga `wa.me` con el saludo escrito; `nil` si el teléfono no sirve para WhatsApp.
    var whatsapp: String? = nil
    var estado: String? = nil
    var creado: String? = nil
    var personas: [ChatMesaPersona] = []
    var ultimo: ChatMesaUltimo? = nil

    var id: Int64 { leadId }
}

extension ChatMesaHilo {
    init(raw: [String: Any]) {
        var ultimo: ChatMesaUltimo?
        if let u = raw["ultimo"] as? [String: Any] {
            ultimo = ChatMesaUltimo(
                texto: StockParse.str(u["texto"]),
                cuando: StockParse.str(u["cuando"]),
                de: StockParse.str(u["de"]).nilIfEmpty
            )
        }
        self.init(
            leadId: StockParse.int64(raw["leadId"]) ?? 0,
            audienciaId: StockParse.int64(raw["audienciaId"]) ?? 0,
            nombre: StockParse.str(raw["nombre"]),
            telefono: StockParse.str(raw["telefono"]).nilIfEmpty,
            correo: StockParse.str(raw["correo"]).nilIfEmpty,
            whatsapp: StockParse.str(raw["whatsapp"]).nilIfEmpty,
            estado: StockParse.str(raw["estado"]).nilIfEmpty,
            creado: StockParse.str(raw["creado"]).nilIfEmpty,
            personas: ((raw["personas"] as? [[String: Any]]) ?? []).map { ChatMesaPersona(raw: $0) }.filter { $0.id > 0 },
            ultimo: ultimo
        )
    }
}

/// `GET chat/mesa-clientes`: los hilos que la persona puede ver.
struct ChatMesaLista: Equatable {
    var canalId: Int64? = nil
    /// Quien pregunta lleva la mesa (gerencia): puede meter y sacar gente de un hilo.
    var lleva: Bool = false
    var hilos: [ChatMesaHilo] = []
}

extension ChatMesaLista {
    init(raw: [String: Any]) {
        let canal = StockParse.int64(raw["canalId"]) ?? 0
        self.init(
            canalId: canal > 0 ? canal : nil,
            lleva: ChatJSON.bool(raw["lleva"]),
            hilos: ((raw["hilos"] as? [[String: Any]]) ?? []).map { ChatMesaHilo(raw: $0) }.filter { $0.leadId > 0 }
        )
    }
}

/// Una nota del hilo (o la ficha que deja el asistente cuando llega el prospecto).
struct ChatMesaMensaje: Identifiable, Equatable {
    let id: Int64
    let texto: String
    var cuando: String = ""
    /// La ficha que deja el asistente cuando llega el prospecto.
    var asistente: Bool = false
    var autorId: Int64? = nil
    var autorNombre: String? = nil
    var autorAvatarUrl: String? = nil
}

extension ChatMesaMensaje {
    init(raw: [String: Any]) {
        let autor = raw["autor"] as? [String: Any]
        let quien = StockParse.int64(autor?["id"]) ?? 0
        self.init(
            id: StockParse.int64(raw["id"]) ?? 0,
            texto: StockParse.str(raw["texto"]),
            cuando: StockParse.str(raw["cuando"]),
            asistente: ChatJSON.bool(raw["asistente"]),
            autorId: quien > 0 ? quien : nil,
            autorNombre: StockParse.str(autor?["nombre"]).nilIfEmpty,
            autorAvatarUrl: StockParse.str(autor?["avatarUrl"]).nilIfEmpty
        )
    }
}

/// Alguien del personal a quien gerencia puede agregar a un hilo (`GET chat/mesa-clientes/personal`).
struct ChatMesaPersonal: Identifiable, Equatable {
    let id: Int64
    var nombre: String? = nil
    var puesto: String? = nil
}

extension ChatMesaPersonal {
    init(raw: [String: Any]) {
        self.init(
            id: StockParse.int64(raw["id"]) ?? 0,
            nombre: StockParse.str(raw["nombre"]).nilIfEmpty,
            puesto: StockParse.str(raw["puesto"]).nilIfEmpty
        )
    }
}
