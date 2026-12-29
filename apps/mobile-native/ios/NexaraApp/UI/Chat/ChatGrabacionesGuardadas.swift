import Foundation

/// Notas de voz y mensajes de video que todavía no salen (gemelo de `ChatGrabacionesGuardadas.kt`). Viven fuera de lo temporal,
/// que el teléfono vacía cuando quiere, en una carpeta por persona: si otra entra en el mismo teléfono, ni los ve ni los manda.
struct ChatGrabacionesGuardadas {
    let carpeta: URL
    private var lista: URL { carpeta.appendingPathComponent("pendientes.json") }

    init(usuarioId: Int64, raiz: URL? = nil) {
        let base = raiz ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        carpeta = base.appendingPathComponent("chat-grabaciones/\(usuarioId)", isDirectory: true)
    }

    /// Solo el nombre del archivo: la carpeta de la app cambia de lugar entre una versión y otra.
    private struct Guardada: Codable {
        let id: UUID
        let archivo: String
        let esVideo: Bool
        let canalId: Int64
        let padreId: Int64?
        let nombre: String
        let duracionMs: Int
        let creadoEn: Date
        let carrilId: Int64?
        let subida: ChatPendiente.Subida?
    }

    /// Pasa la grabación a su carpeta. Si no se puede, se queda donde está y se manda igual.
    func mudar(_ archivo: URL) -> URL {
        let destino = carpeta.appendingPathComponent(archivo.lastPathComponent)
        do {
            try FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: archivo, to: destino)
            return destino
        } catch {
            return archivo
        }
    }

    /// Las que siguen teniendo su archivo, listas para «Reintentar».
    func leer() -> [ChatPendiente] {
        guard let datos = try? Data(contentsOf: lista),
              let guardadas = try? JSONDecoder().decode([Guardada].self, from: datos) else { return [] }
        return guardadas.compactMap { g in
            let archivo = carpeta.appendingPathComponent(g.archivo)
            guard FileManager.default.fileExists(atPath: archivo.path) else { return nil }
            return ChatPendiente(
                id: g.id, channelId: g.canalId, parentId: g.padreId, tipo: g.esVideo ? .video : .nota, texto: "",
                archivo: archivo, nombreArchivo: g.nombre, duracionMs: g.duracionMs,
                estado: .fallo("La app se cerró antes de mandarlo."), creadoEn: g.creadoEn, audienciaId: g.carrilId, subida: g.subida
            )
        }
    }

    /// Escribe las grabaciones de la lista; los textos los guarda la cola sin conexión.
    func guardar(_ pendientes: [ChatPendiente]) {
        let guardadas = pendientes.compactMap { p -> Guardada? in
            guard p.tipo != .texto, let archivo = p.archivo else { return nil }
            return Guardada(
                id: p.id, archivo: archivo.lastPathComponent, esVideo: p.tipo == .video, canalId: p.channelId, padreId: p.parentId,
                nombre: p.nombreArchivo, duracionMs: p.duracionMs, creadoEn: p.creadoEn, carrilId: p.audienciaId, subida: p.subida
            )
        }
        if guardadas.isEmpty {
            try? FileManager.default.removeItem(at: lista)
            return
        }
        guard let datos = try? JSONEncoder().encode(guardadas) else { return }
        try? FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
        try? datos.write(to: lista, options: .atomic)
    }
}
