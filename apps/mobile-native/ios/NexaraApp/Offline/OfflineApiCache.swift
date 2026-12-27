import CryptoKit
import Foundation

/// Cache GET JSON — paridad Android `OfflineApiCache`.
final class OfflineApiCache {
    static let shared = OfflineApiCache()

    private let dir: URL
    private let queue = DispatchQueue(label: "mx.nexara.offline.cache")

    private init() {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first!
        dir = base.appendingPathComponent("nexara-api-cache-2", isDirectory: true)
        // La carpeta de antes no distinguía de quién era cada lectura: se borra completa.
        try? FileManager.default.removeItem(at: base.appendingPathComponent("nexara-api-cache", isDirectory: true))
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    /// De quién es la lectura. El principio del token es igual para todas las cuentas, así que no sirve para separarlas: va la
    /// persona en sesión (sobrevive a la renovación del token) o, si el token no es el suyo, la huella del token completo.
    static func cuenta(sesion: SessionUser?, autorizacion: String?) -> String {
        guard let autorizacion, !autorizacion.isEmpty else { return "anon" }
        if let sesion, autorizacion == "Bearer \(sesion.token)", let clave = DuenoDeCola.clave(sesion) { return clave }
        return huella(autorizacion)
    }

    /// Nombre de archivo de largo fijo: con la dirección completa, las consultas largas pasaban del límite y no se guardaban.
    static func huella(_ texto: String) -> String {
        SHA256.hash(data: Data(texto.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    private func key(url: String, authTag: String) -> String { Self.huella("\(authTag)|\(url)") }

    /// Al cerrar sesión no queda en el teléfono lo que leyó esa cuenta (Android hace lo mismo).
    func clear() {
        queue.async {
            let archivos = (try? FileManager.default.contentsOfDirectory(at: self.dir, includingPropertiesForKeys: nil)) ?? []
            archivos.forEach { try? FileManager.default.removeItem(at: $0) }
        }
    }

    func get(url: String, authTag: String) -> Data? {
        queue.sync {
            let file = dir.appendingPathComponent(key(url: url, authTag: authTag))
            return try? Data(contentsOf: file)
        }
    }

    func put(url: String, authTag: String, data: Data) {
        queue.async {
            let file = self.dir.appendingPathComponent(self.key(url: url, authTag: authTag))
            try? data.write(to: file, options: .atomic)
        }
    }
}
