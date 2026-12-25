import Foundation

struct QueuedMutation: Codable, Identifiable {
    let id: String
    let method: String
    let url: String
    let body: String?
    let contentType: String
    var attempts: Int
    var lastAttemptAt: Double?
    var lastError: String?
    /// Quién la encoló (`DuenoDeCola.clave`). La cola vive en el teléfono y no se vacía al cerrar sesión:
    /// con este dato lo de una cuenta no se reenvía con el token de otra ni se enseña como suyo.
    /// `nil` en lo que se guardó antes de que existiera el campo (se trata como hasta hoy).
    let ownerKey: String?
    /// `Idempotency-Key` con la que salió (o saldrá) esta petición. Si el primer intento sí llegó al
    /// servidor y solo se perdió la respuesta, el reenvío lleva la misma clave y el servidor contesta
    /// lo que ya guardó en vez de crearlo otra vez. `nil` si quien llamó no mandó una.
    let idempotencyKey: String?
    /// El servidor lo negó y por qué. Ya no se reintenta solo: espera a que la persona lo revise; `nil` = por enviar.
    var rechazo: String?

    init(
        id: String,
        method: String,
        url: String,
        body: String?,
        contentType: String,
        attempts: Int = 0,
        lastAttemptAt: Double? = nil,
        lastError: String? = nil,
        ownerKey: String? = nil,
        idempotencyKey: String? = nil,
        rechazo: String? = nil
    ) {
        self.id = id
        self.method = method
        self.url = url
        self.body = body
        self.contentType = contentType
        self.attempts = attempts
        self.lastAttemptAt = lastAttemptAt
        self.lastError = lastError
        self.ownerKey = ownerKey
        self.idempotencyKey = idempotencyKey
        self.rechazo = rechazo
    }

    enum CodingKeys: String, CodingKey {
        case id, method, url, body, contentType, attempts, lastAttemptAt, lastError, ownerKey, idempotencyKey, rechazo
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        method = try c.decode(String.self, forKey: .method)
        url = try c.decode(String.self, forKey: .url)
        body = try c.decodeIfPresent(String.self, forKey: .body)
        contentType = try c.decodeIfPresent(String.self, forKey: .contentType) ?? "application/json"
        attempts = try c.decodeIfPresent(Int.self, forKey: .attempts) ?? 0
        lastAttemptAt = try c.decodeIfPresent(Double.self, forKey: .lastAttemptAt)
        lastError = try c.decodeIfPresent(String.self, forKey: .lastError)
        ownerKey = try c.decodeIfPresent(String.self, forKey: .ownerKey)
        idempotencyKey = try c.decodeIfPresent(String.self, forKey: .idempotencyKey)
        rechazo = try c.decodeIfPresent(String.self, forKey: .rechazo)
    }
}

/// Quién es el dueño de lo que espera en la cola (paridad con `DuenoDeCola` de Android). El archivo de la
/// cola es uno por teléfono y un teléfono puede pasar de una persona a otra: lo que una escribió sin señal
/// no se enseña ni se reenvía con la sesión de la siguiente. Lo guardado espera a que su dueña vuelva a entrar.
enum DuenoDeCola {
    /// La clave de quien tiene la sesión abierta; `nil` si no hay sesión o no se pudo leer.
    static func clave(_ sesion: SessionUser?) -> String? {
        guard let sesion, !sesion.id.isEmpty else { return nil }
        // Un usuario de portal y uno del personal pueden compartir id: no son la misma persona.
        let tipo = (sesion.isClient || sesion.isBranchUser) ? "p" : "u"
        return tipo + sesion.id
    }

    /// ¿Esta mutación se puede ver y reenviar con la sesión `clave`? Sí si es de esa persona, y también si
    /// no se sabe de quién es (la de una versión anterior) o no se sabe quién mira: en esos casos la cola
    /// se porta como siempre.
    static func esDe(_ mutacion: QueuedMutation, clave: String?) -> Bool {
        mutacion.ownerKey == nil || clave == nil || mutacion.ownerKey == clave
    }
}

/// Cola de mutaciones offline — paridad Android `OfflineMutationQueue`.
final class OfflineMutationQueue {
    static let shared = OfflineMutationQueue()

    private let file: URL
    private let queue = DispatchQueue(label: "mx.nexara.offline.queue")

    private init() {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let dir = base.appendingPathComponent("nexara-offline", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        file = dir.appendingPathComponent("mutations.json")
        // Versiones anteriores encolaban `auth/login` con el correo y la contraseña en
        // claro. Si quedó alguno en el archivo, se borra en cuanto arranca la cola.
        purgeSensitive()
    }

    /// ¿Esta petición encolada es de acceso (`auth/*`, `portal/login`) o de registro del
    /// teléfono? Nunca debe persistirse ni reenviarse: lleva la contraseña.
    static func isSensitive(url: String) -> Bool {
        let path = (URL(string: url)?.path ?? url).lowercased()
        return path.contains("/auth/")
            || path.hasSuffix("/auth")
            || path.contains("/portal/login")
            || path.contains("/devices/push-token")
            || path.contains("/devices/voip-token")
    }

    private func purgeSensitive() {
        queue.sync {
            let all = loadUnlocked()
            let kept = all.filter { !Self.isSensitive(url: $0.url) }
            if kept.count != all.count { saveUnlocked(kept) }
        }
    }

    func load() -> [QueuedMutation] {
        queue.sync {
            guard let data = try? Data(contentsOf: file) else { return [] }
            return (try? JSONDecoder().decode([QueuedMutation].self, from: data)) ?? []
        }
    }

    func enqueue(_ item: QueuedMutation) {
        // Jamás se guarda un cuerpo de acceso (contraseña en claro).
        guard !Self.isSensitive(url: item.url) else { return }
        queue.sync {
            var all = loadUnlocked()
            // El mismo envío tocado otra vez sin señal ya está esperando: no se guarda dos veces.
            if let clave = item.idempotencyKey, all.contains(where: { $0.idempotencyKey == clave && $0.rechazo == nil }) { return }
            all.append(item)
            saveUnlocked(all)
        }
        NotificationCenter.default.post(name: .nexaraOfflineQueueChanged, object: nil)
    }

    func upsert(_ item: QueuedMutation) {
        queue.sync {
            var all = loadUnlocked()
            if let idx = all.firstIndex(where: { $0.id == item.id }) {
                all[idx] = item
            } else {
                all.append(item)
            }
            saveUnlocked(all)
        }
        NotificationCenter.default.post(name: .nexaraOfflineQueueChanged, object: nil)
    }

    func removeIds(_ ids: Set<String>) {
        queue.sync {
            let all = loadUnlocked().filter { !ids.contains($0.id) }
            saveUnlocked(all)
        }
        NotificationCenter.default.post(name: .nexaraOfflineQueueChanged, object: nil)
    }

    /// Lo que espera de la persona que tiene la sesión abierta (y lo que no tiene dueño conocido).
    /// Lo de otra cuenta del mismo teléfono se queda guardado, pero no se cuenta ni se enseña aquí:
    /// no se puede reenviar con esta sesión y el aviso de «pendientes» no se acabaría nunca.
    func loadDeLaSesion() -> [QueuedMutation] {
        let clave = DuenoDeCola.clave(SessionStore.shared.currentUser)
        return load().filter { DuenoDeCola.esDe($0, clave: clave) }
    }

    /// Lo que está por salir. Lo que el servidor negó se cuenta aparte (`rechazadas`): eso no se va a ir solo.
    var pendingCount: Int { loadDeLaSesion().filter { $0.rechazo == nil }.count }
    var rechazadas: Int { loadDeLaSesion().filter { $0.rechazo != nil }.count }

    private func loadUnlocked() -> [QueuedMutation] {
        guard let data = try? Data(contentsOf: file) else { return [] }
        return (try? JSONDecoder().decode([QueuedMutation].self, from: data)) ?? []
    }

    private func saveUnlocked(_ items: [QueuedMutation]) {
        if let data = try? JSONEncoder().encode(items) {
            try? data.write(to: file, options: .atomic)
        }
    }
}
