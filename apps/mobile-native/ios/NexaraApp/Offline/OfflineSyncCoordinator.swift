import Foundation

/// Qué se hace con una mutación encolada después de reenviarla.
enum OfflineReplayVeredicto: Equatable {
    /// El servidor la recibió: sale de la cola.
    case enviada
    /// El servidor la negó (400, 403, 404…). No se borra: se queda con el motivo para que la persona decida.
    case rechazada
    /// Falló por algo pasajero (sin señal, 5xx, una renovación de sesión que no salió): espera otro
    /// turno. Nunca se da por perdida por cansancio.
    case reintentar
    /// El servidor revocó la sesión: se deja de reenviar y la cola no se toca.
    case detener
}

/// Cómo salió la renovación de sesión que se intentó al recibir un 401.
enum OfflineReplayRenovacion: Equatable {
    /// La respuesta no fue 401: no se intentó renovar.
    case noHizoFalta
    /// Se renovó y se volvió a mandar con el token nuevo.
    case renovada
    /// No se pudo renovar (red, 5xx, respuesta rara): la sesión sigue en pie.
    case fallida
    /// El servidor contestó 401 a la renovación: la sesión ya no existe.
    case revocada
}

/// Replay de mutaciones encoladas al recuperar red.
final class OfflineSyncCoordinator {
    static let shared = OfflineSyncCoordinator()

    private let lock = NSLock()
    private var isReplaying = false
    private static let permanentClient: Set<Int> = [400, 401, 403, 404, 409, 410, 422]

    private init() {}

    /// La decisión sobre una respuesta, sin tocar red ni disco (se prueba sola).
    ///
    /// Un 401 que se queda sin renovar por una falla pasajera NO es definitivo: antes se descartaba
    /// como error permanente y una nota guardada sin señal se perdía en silencio. Solo un 401 con la
    /// sesión ya renovada (el token nuevo tampoco sirve) es definitivo, y si el servidor revocó la
    /// sesión se detiene todo sin borrar nada: lo de esa cuenta espera a que vuelva a entrar.
    static func veredicto(estado: Int, renovacion: OfflineReplayRenovacion) -> OfflineReplayVeredicto {
        if (200..<300).contains(estado) { return .enviada }
        if estado == 401 {
            switch renovacion {
            case .revocada: return .detener
            case .fallida: return .reintentar
            case .noHizoFalta, .renovada: return .rechazada
            }
        }
        return permanentClient.contains(estado) ? .rechazada : .reintentar
    }

    /// Manda lo que espera, de lo más viejo a lo más nuevo. Lo que el servidor negó no se reintenta solo.
    /// `forzar`: la persona tocó «Reintentar», sale ya, sin esperar el compás entre intentos.
    func replay(forzar: Bool = false) async {
        lock.lock()
        if isReplaying { lock.unlock(); return }
        isReplaying = true
        lock.unlock()
        defer {
            lock.lock()
            isReplaying = false
            lock.unlock()
        }

        // Modo demostración: la sesión es de mentira, no hay nada real que reenviar.
        guard !DemoMode.isActive else { return }
        guard await NetworkMonitor.shared.isOnline else { return }
        guard var token = SessionStore.shared.token, !token.isEmpty else { return }
        let duenoActual = DuenoDeCola.clave(SessionStore.shared.currentUser)

        let allPending = OfflineMutationQueue.shared.load()
        // Un acceso encolado (contraseña en claro) no se reenvía: se descarta.
        let stale = Set(allPending.filter { OfflineMutationQueue.isSensitive(url: $0.url) }.map(\.id))
        if !stale.isEmpty { OfflineMutationQueue.shared.removeIds(stale) }
        let pending = allPending.filter { !stale.contains($0.id) && $0.rechazo == nil }
        guard !pending.isEmpty else { return }

        var done = Set<String>()
        // Notas del Historial que el servidor negó: su pantalla avisa y devuelve el texto al campo antes de sacarlas de la cola.
        var descartadas: [QueuedMutation] = []
        // Los asuntos con un envío que todavía no sale: lo que sigue de ese mismo asunto espera su turno.
        var detenidos = Set<String>()
        bucle: for item in pending {
            // Lo que encoló otra cuenta del mismo teléfono no se manda con el token de esta: saldría
            // a nombre de otra persona. Se queda en la cola hasta que esa cuenta vuelva a entrar.
            if !DuenoDeCola.esDe(item, clave: duenoActual) { continue }
            let asunto = ReglasDeCola.asunto(item.url)
            if detenidos.contains(asunto) { continue }
            if !forzar, !ReglasDeCola.leToca(intentos: item.attempts, ultimo: item.lastAttemptAt, ahora: Date().timeIntervalSince1970) {
                detenidos.insert(asunto)
                continue
            }
            guard let destino = URL(string: item.url) else {
                done.insert(item.id)
                continue
            }
            var req = URLRequest(url: destino)
            req.httpMethod = item.method
            // La misma identidad que `ApiClient`: una checada que esperó en la cola tiene que
            // llegar como de la app, no como «CFNetwork» (el servidor la tomaría por navegador).
            DeviceIdentity.aplicar(a: &req)
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            req.setValue(item.contentType, forHTTPHeaderField: "Content-Type")
            // La misma clave del primer intento: si aquel sí llegó, el servidor contesta lo ya guardado.
            ApiClient.aplicarClave(item.idempotencyKey, a: &req)
            if let binario = OfflineMediaStore.shared.cuerpoBinario(item.body) {
                req.httpBody = binario
            } else if (item.body ?? "").hasPrefix("nexara-media-bin://") {
                // La foto ya no está en el disco: sin ella el envío saldría vacío.
                var perdida = item
                perdida.rechazo = "La foto ya no está en el teléfono. Tómala otra vez y descarta este cambio."
                OfflineMutationQueue.shared.upsert(perdida)
                continue
            } else if let body = OfflineMediaStore.shared.expandMediaRefs(item.body) {
                req.httpBody = body.data(using: .utf8)
            }
            do {
                var (cuerpo, res) = try await URLSession.shared.data(for: req)
                var renovacion = OfflineReplayRenovacion.noHizoFalta
                // Token vencido mientras la mutación esperaba en cola: se renueva la
                // sesión y se reintenta una vez, en vez de descartarla como 401 permanente.
                if (res as? HTTPURLResponse)?.statusCode == 401 {
                    switch await SessionRefresher.shared.refresh() {
                    case .refreshed(let fresh):
                        token = fresh
                        req.setValue("Bearer \(fresh)", forHTTPHeaderField: "Authorization")
                        (cuerpo, res) = try await URLSession.shared.data(for: req)
                        renovacion = .renovada
                    case .revoked:
                        renovacion = .revocada
                    case .failed:
                        renovacion = .fallida
                    }
                }
                guard let http = res as? HTTPURLResponse else { continue }
                switch Self.veredicto(estado: http.statusCode, renovacion: renovacion) {
                case .enviada:
                    // En el momento, no al final: si la app se cierra a media cola, lo ya enviado no vuelve a salir.
                    OfflineMutationQueue.shared.removeIds([item.id])
                    OfflineMediaStore.shared.purgeRefs(in: item.body)
                case .rechazada:
                    if ReglasDeCola.avisaPorSuCuenta(item.url) {
                        done.insert(item.id)
                        descartadas.append(item)
                        OfflineMediaStore.shared.purgeRefs(in: item.body)
                    } else {
                        var negada = item
                        negada.attempts += 1
                        negada.lastAttemptAt = Date().timeIntervalSince1970
                        negada.lastError = "HTTP \(http.statusCode)"
                        negada.rechazo = ReglasDeCola.motivo(estado: http.statusCode, cuerpo: cuerpo)
                        OfflineMutationQueue.shared.upsert(negada)
                    }
                case .detener:
                    break bucle
                case .reintentar:
                    detenidos.insert(asunto)
                    Self.aplazar(item, error: "HTTP \(http.statusCode)")
                }
            } catch {
                detenidos.insert(asunto)
                Self.aplazar(item, error: error.localizedDescription)
            }
            try? await Task.sleep(nanoseconds: 80_000_000)
        }
        // Primero se avisa y después se saca de la cola: así la pantalla que la tenía a la vista
        // todavía sabe qué texto era cuando llega el aviso.
        for item in descartadas {
            NotificationCenter.default.post(
                name: .nexaraOfflineMutationDiscarded,
                object: nil,
                userInfo: ["id": item.id]
            )
        }
        if !done.isEmpty {
            OfflineMutationQueue.shared.removeIds(done)
        }
    }

    private static func aplazar(_ item: QueuedMutation, error: String) {
        var otra = item
        otra.attempts += 1
        otra.lastAttemptAt = Date().timeIntervalSince1970
        otra.lastError = error
        otra.rechazo = nil
        OfflineMutationQueue.shared.upsert(otra)
    }
}
