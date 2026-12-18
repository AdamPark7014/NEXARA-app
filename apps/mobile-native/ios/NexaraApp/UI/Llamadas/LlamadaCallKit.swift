import AVFoundation
import CallKit
import Foundation
import LiveKit
import PushKit

/// Reglas puras de CallKit (sin sistema), para las pruebas.
enum CallKitReglas {
    /// ¿Sigue sonándome esta llamada? Con la lista de `llamadas/activas`: si ya no está, si terminó o si yo ya no
    /// estoy «sonando» (contestó otro, me pasaron de tanda), deja de sonar.
    static func sigueSonando(_ id: Int64, en activas: [LlamadaDto]) -> Bool {
        guard let l = activas.first(where: { $0.id == id }) else { return false }
        if l.estado == "TERMINADA" || l.estado == "PERDIDA" { return false }
        if let mio = l.yo?.estado { return mio == "SONANDO" }
        return l.estado == "SONANDO" || l.estado == "RECEPCION"
    }

    /// Lo que trae el aviso VoIP del servidor (`apns-push-type: voip`). Sin id válido no hay llamada que mostrar.
    struct Aviso: Equatable {
        let id: Int64
        let de: String
        let nota: String?
        let video: Bool
    }

    static func aviso(_ datos: [AnyHashable: Any]) -> Aviso? {
        func texto(_ k: String) -> String? {
            if let s = datos[k] as? String {
                let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
                return t.isEmpty ? nil : t
            }
            return (datos[k] as? NSNumber)?.stringValue
        }
        guard let id = texto("llamadaId").flatMap({ Int64($0) }), id > 0 else { return nil }
        let video = (datos["video"] as? Bool) ?? (texto("video") == "true" || texto("video") == "1")
        return Aviso(id: id, de: texto("de") ?? "Llamada", nota: texto("nota"), video: video)
    }

    /// Tope para que una llamada no suene para siempre si el servidor no responde (la web suelta a los 45 s).
    static let maximoSonando: TimeInterval = 60
}

/// Llamada entrante nativa del iPhone (CallKit) y su aviso con la app cerrada (PushKit, VoIP).
///
/// - CallKit: la llamada suena como una de teléfono (pantalla bloqueada, Bluetooth, auto, «Silencio» del sistema)
///   y se contesta o rechaza desde ahí. Solo las ENTRANTES pasan por CallKit; las que uno hace y las reuniones
///   siguen como antes (la pantalla propia, con la sesión de audio que arma LiveKit).
/// - PushKit: el servidor manda un aviso VoIP que despierta la app aunque esté cerrada. iOS exige que cada aviso
///   VoIP se reporte a CallKit en el acto; si no, cierra la app y deja de entregar avisos. Por eso aquí SIEMPRE se
///   reporta, aunque el aviso venga incompleto (y en ese caso se termina enseguida).
/// - Audio: mientras CallKit maneja la llamada, LiveKit no toca la sesión de audio (`isAutomaticConfigurationEnabled
///   = false`) y su motor espera a que CallKit la active (`didActivate`). Al terminar se regresa al modo automático.
///
/// Todo corre en el hilo principal: CXProvider y PKPushRegistry se crean con la cola principal.
@MainActor
final class LlamadaCallKit: NSObject {
    static let shared = LlamadaCallKit()

    private let provider: CXProvider
    private var registro: PKPushRegistry?

    /// Llamada del servidor → su UUID en CallKit.
    private var uuids: [Int64: UUID] = [:]
    private var videoDe: [Int64: Bool] = [:]
    /// Las que ya se contestaron (colgar en vez de rechazar).
    private var contestadas: Set<Int64> = []
    private var vigilancia: Task<Void, Never>?
    /// CallKit lleva el audio de la llamada en curso.
    private(set) var manejaAudio = false

    private var tokenVoip: String?
    private var tokenEnviado: String?

    private override init() {
        let config = CXProviderConfiguration()
        config.supportsVideo = true
        config.maximumCallGroups = 1
        config.maximumCallsPerCallGroup = 1
        config.supportedHandleTypes = [.generic]
        // Las llamadas de trabajo no se mezclan con las recientes del teléfono.
        config.includesCallsInRecents = false
        provider = CXProvider(configuration: config)
        super.init()
        provider.setDelegate(self, queue: .main)
    }

    // MARK: PushKit

    /// Se llama al arrancar la app (antes de que termine `didFinishLaunching`), para que iOS entregue el aviso
    /// VoIP que la despertó. En el modo demo no se registra nada.
    func arrancar() {
        guard registro == nil, !DemoMode.isActive else { return }
        let r = PKPushRegistry(queue: .main)
        r.delegate = self
        r.desiredPushTypes = [.voIP]
        registro = r
    }

    /// Manda el token VoIP a `POST devices/voip-token` si hay sesión y no se ha mandado ya. Si el servidor aún no
    /// tiene esa ruta (404), no pasa nada: las llamadas siguen llegando por el aviso normal.
    func enviarToken() async {
        guard let token = tokenVoip, token != tokenEnviado, !DemoMode.isActive,
              let sesion = SessionStore.shared.currentUser, !sesion.token.isEmpty else { return }
        struct Cuerpo: Encodable { let token: String; let sandbox: Bool }
        #if DEBUG
        let sandbox = true
        #else
        let sandbox = false
        #endif
        do {
            _ = try await ApiClient.shared.postJSON("devices/voip-token", body: Cuerpo(token: token, sandbox: sandbox))
            tokenEnviado = token
        } catch {
            print("CallKit: no se registró el token VoIP - \(error.localizedDescription)")
        }
    }

    // MARK: Entrante

    func yaReportada(_ id: Int64) -> Bool { uuids[id] != nil }

    /// Reporta la llamada a CallKit (suena como una de teléfono). `listo(false)` si iOS no la aceptó (por ejemplo,
    /// «No molestar» de enfoque que bloquea llamadas): quien llama pone la pantalla propia.
    func reportarEntrante(_ aviso: CallKitReglas.Aviso, listo: ((Bool) -> Void)? = nil) {
        if uuids[aviso.id] != nil {
            listo?(true)
            return
        }
        let uuid = UUID()
        uuids[aviso.id] = uuid
        videoDe[aviso.id] = aviso.video
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: "nexara-\(aviso.id)")
        update.localizedCallerName = aviso.de
        update.hasVideo = aviso.video
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        provider.reportNewIncomingCall(with: uuid, update: update) { [weak self] error in
            Task { @MainActor in
                guard let self else { return }
                if error != nil {
                    self.olvidar(aviso.id)
                    listo?(false)
                    return
                }
                LlamadasCentro.quitarAvisos(aviso.id)
                self.vigilar(aviso.id)
                listo?(true)
            }
        }
    }

    /// Mientras suena, cada 3 s se pregunta si sigue sonando (con la app cerrada no hay socket y el aviso de
    /// «dejó de sonar» es silencioso, iOS no siempre lo entrega).
    private func vigilar(_ id: Int64) {
        vigilancia?.cancel()
        let inicio = Date()
        vigilancia = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                guard let self, !Task.isCancelled, self.uuids[id] != nil, !self.contestadas.contains(id) else { return }
                if Date().timeIntervalSince(inicio) > CallKitReglas.maximoSonando {
                    self.termino(id, razon: .unanswered)
                    return
                }
                guard let lista = try? await LlamadasRepository.shared.activas() else { continue }
                if !CallKitReglas.sigueSonando(id, en: lista) {
                    self.termino(id, razon: .answeredElsewhere)
                    return
                }
            }
        }
    }

    // MARK: Fin

    /// La llamada terminó fuera de CallKit (colgó la otra persona, la colgué en la pantalla propia, dejó de sonar).
    func termino(_ id: Int64, razon: CXCallEndedReason = .remoteEnded) {
        guard let uuid = uuids[id] else { return }
        provider.reportCall(with: uuid, endedAt: Date(), reason: razon)
        olvidar(id)
    }

    private func olvidar(_ id: Int64) {
        uuids[id] = nil
        videoDe[id] = nil
        contestadas.remove(id)
        if uuids.isEmpty {
            vigilancia?.cancel()
            vigilancia = nil
            devolverAudio()
        }
    }

    private func id(de uuid: UUID) -> Int64? { uuids.first { $0.value == uuid }?.key }

    // MARK: Audio

    /// CallKit activa la sesión: LiveKit deja de configurarla y su motor espera a `didActivate`.
    private func tomarAudio(video: Bool) {
        manejaAudio = true
        AudioManager.shared.audioSession.isAutomaticConfigurationEnabled = false
        try? AudioManager.shared.setEngineAvailability(.none)
        let sesion = AVAudioSession.sharedInstance()
        try? sesion.setCategory(.playAndRecord, mode: video ? .videoChat : .voiceChat,
                                options: [.allowBluetooth, .allowBluetoothA2DP])
    }

    private func devolverAudio() {
        guard manejaAudio else { return }
        manejaAudio = false
        AudioManager.shared.audioSession.isAutomaticConfigurationEnabled = true
        try? AudioManager.shared.setEngineAvailability(.default)
    }
}

// MARK: - CXProviderDelegate

extension LlamadaCallKit: CXProviderDelegate {
    nonisolated func providerDidReset(_ provider: CXProvider) {
        MainActor.assumeIsolated {
            for id in Array(uuids.keys) { olvidar(id) }
            devolverAudio()
        }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        MainActor.assumeIsolated {
            guard let id = id(de: action.callUUID) else {
                action.fail()
                return
            }
            contestadas.insert(id)
            vigilancia?.cancel()
            let video = videoDe[id] ?? false
            tomarAudio(video: video)
            LlamadasCentro.shared.contestar(id, video: video)
            action.fulfill()
        }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        MainActor.assumeIsolated {
            guard let id = id(de: action.callUUID) else {
                action.fulfill()
                return
            }
            let centro = LlamadasCentro.shared
            if contestadas.contains(id) {
                if centro.llamadaId == id { centro.colgar() }
            } else {
                centro.rechazar(id)
            }
            olvidar(id)
            action.fulfill()
        }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        MainActor.assumeIsolated {
            LlamadasCentro.shared.ponerMicrofono(!action.isMuted)
            action.fulfill()
        }
    }

    nonisolated func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        MainActor.assumeIsolated {
            guard manejaAudio else { return }
            // Ya con la sesión activa, el motor de LiveKit puede abrir micrófono y bocina.
            try? AudioManager.shared.setEngineAvailability(.default)
        }
    }

    nonisolated func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
        MainActor.assumeIsolated {
            guard manejaAudio else { return }
            try? AudioManager.shared.setEngineAvailability(.none)
        }
    }
}

// MARK: - PKPushRegistryDelegate

extension LlamadaCallKit: PKPushRegistryDelegate {
    nonisolated func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        let token = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
        MainActor.assumeIsolated {
            tokenVoip = token
            Task { await enviarToken() }
        }
    }

    nonisolated func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        MainActor.assumeIsolated {
            tokenVoip = nil
            tokenEnviado = nil
        }
    }

    nonisolated func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload,
                                  for type: PKPushType, completion: @escaping () -> Void) {
        let datos = payload.dictionaryPayload
        MainActor.assumeIsolated {
            guard let aviso = CallKitReglas.aviso(datos) else {
                // iOS exige reportar una llamada por cada aviso VoIP: se reporta y se termina en el acto.
                let falsa = CallKitReglas.Aviso(id: -Int64(Date().timeIntervalSince1970), de: "Llamada", nota: nil, video: false)
                reportarEntrante(falsa) { [weak self] _ in
                    self?.termino(falsa.id, razon: .failed)
                    completion()
                }
                return
            }
            reportarEntrante(aviso) { _ in completion() }
        }
    }
}
