import Foundation
import SwiftUI
import UserNotifications
import LiveKit

/// Un cuadro del mosaico: una persona, con su video si lo tiene prendido.
struct CuadroLlamada: Identifiable {
    let id: String
    let nombre: String
    let video: VideoTrack?
    let local: Bool
    let hablando: Bool
}

/// Lo que se muestra encima de todo: la llamada que entra o la que está en curso.
enum PantallaLlamada: Identifiable, Equatable {
    case entrante(id: Int64, de: String, nota: String?, video: Bool)
    case enCurso

    var id: String {
        switch self {
        case .entrante(let id, _, _, _): return "entrante-\(id)"
        case .enCurso: return "en-curso"
        }
    }
}

/// La llamada vive aquí, no en la pantalla: si la persona sale a otra app el audio sigue (modo de fondo `audio`),
/// y al volver la pantalla retoma el mismo estado. Una llamada a la vez. Lo que pasa en la llamada lo decide el
/// servidor; aquí se pide y se muestra (cada 3 s se pregunta cómo va, sin socket).
@MainActor
final class LlamadasCentro: ObservableObject {
    static let shared = LlamadasCentro()

    @Published var pantalla: PantallaLlamada?
    @Published private(set) var llamada: LlamadaDto?
    @Published private(set) var conectando = false
    @Published private(set) var conectado = false
    @Published private(set) var aviso: String?
    @Published private(set) var microfono = true
    @Published private(set) var camara = false
    @Published private(set) var cuadros: [CuadroLlamada] = []
    @Published private(set) var contestada: Date?

    private let repo = LlamadasRepository.shared
    private var room: Room?
    private var seguimiento: Task<Void, Never>?
    private var refresco: Task<Void, Never>?

    var llamadaId: Int64? { llamada?.id }
    var activa: Bool { llamada != nil && pantalla == .enCurso }

    private init() {}

    private var yoId: Int64 { Int64(SessionStore.shared.currentUser?.id ?? "") ?? 0 }

    // MARK: Lo que llega por push

    /// `llamada-entrante` (push con la app abierta, o toque en la notificación).
    func entrante(userInfo: [AnyHashable: Any]) {
        guard let id = Self.texto(userInfo, "relatedEntityId").flatMap({ Int64($0) }) else { return }
        if llamadaId == id && activa { return }
        let titulo = Self.texto(userInfo, "title") ?? (userInfo["aps"] as? [String: Any]).flatMap { ($0["alert"] as? [String: Any])?["title"] as? String } ?? "Llamada"
        let cuerpo = Self.texto(userInfo, "body")
        let de = Self.texto(userInfo, "sender_name") ?? Self.texto(userInfo, "senderName") ?? titulo
        let video = titulo.hasPrefix("Videollamada") || titulo.hasPrefix("Empieza")
        if (Self.texto(userInfo, "url") ?? Self.texto(userInfo, "relatedUrl") ?? "").contains("reuniones") {
            // Reunión que empieza: entrar directo es lo que pidió la persona al tocar.
            pantalla = .entrante(id: id, de: de, nota: cuerpo, video: true)
            return
        }
        // Fuera del demo suena como llamada de teléfono (CallKit); si iOS no la acepta, la pantalla propia.
        guard !DemoMode.isActive else {
            pantalla = .entrante(id: id, de: de, nota: cuerpo, video: video)
            return
        }
        if LlamadaCallKit.shared.yaReportada(id) { return }
        LlamadaCallKit.shared.reportarEntrante(CallKitReglas.Aviso(id: id, de: de, nota: cuerpo, video: video)) { [weak self] ok in
            if !ok { self?.pantalla = .entrante(id: id, de: de, nota: cuerpo, video: video) }
        }
    }

    /// `llamada-cancelada`: dejó de sonar (contestó otro, colgó, pasó a la siguiente tanda).
    func cancelada(_ id: Int64) {
        if case .entrante(let actual, _, _, _)? = pantalla, actual == id { pantalla = nil }
        if llamadaId != id { LlamadaCallKit.shared.termino(id, razon: .answeredElsewhere) }
        Self.quitarAvisos(id)
    }

    // MARK: Acciones

    func contestar(_ id: Int64, video: Bool) {
        Self.quitarAvisos(id)
        Task { await ejecutar(video: video) { try await self.repo.contestar(id) } }
    }

    func rechazar(_ id: Int64) {
        Self.quitarAvisos(id)
        LlamadaCallKit.shared.termino(id, razon: .declinedElsewhere)
        pantalla = nil
        Task { _ = try? await repo.rechazar(id) }
    }

    func llamar(_ userIds: [Int64], video: Bool) {
        guard !userIds.isEmpty else { return }
        Task { await ejecutar(video: video) { try await self.repo.llamar(userIds, video: video) } }
    }

    func entrarReunion(_ meetingId: Int64) {
        Task { await ejecutar(video: true) { try await self.repo.entrarReunion(meetingId) } }
    }

    private func ejecutar(video: Bool, _ paso: @escaping () async throws -> LlamadaDto) async {
        if activa { await cerrarLocal() }
        aviso = nil
        conectando = true
        camara = video
        microfono = true
        pantalla = .enCurso
        do {
            let l = try await paso()
            llamada = l
            contestada = LlamadaTextos.fecha(l.contestadaAt)
            await conectar(l, video: video)
            seguir()
        } catch {
            conectando = false
            aviso = LlamadaTextos.error(error)
        }
    }

    private func conectar(_ l: LlamadaDto, video: Bool) async {
        guard let id = l.id else { return }
        do {
            var pase = l.pase
            if (pase?.url ?? "").isEmpty || (pase?.token ?? "").isEmpty { pase = try await repo.pase(id) }
            let r = Room()
            room = r
            try await r.connect(url: pase?.url ?? "", token: pase?.token ?? "")
            try await r.localParticipant.setMicrophone(enabled: true)
            if video { _ = try? await r.localParticipant.setCamera(enabled: true) }
            conectando = false
            conectado = true
            refrescarSeguido()
        } catch {
            conectando = false
            aviso = (error as? ApiError) != nil ? LlamadaTextos.error(error) : "No se pudo conectar el audio. Revisa tu señal."
        }
    }

    /// El mosaico se arma del estado de la sala cada segundo (quién está, quién habla, quién prendió cámara).
    private func refrescarSeguido() {
        refresco?.cancel()
        refresco = Task { [weak self] in
            while !Task.isCancelled {
                self?.armarMosaico()
                try? await Task.sleep(nanoseconds: 1_000_000_000)
            }
        }
    }

    private func armarMosaico() {
        guard let r = room else { cuadros = []; return }
        var lista: [CuadroLlamada] = [
            CuadroLlamada(id: "yo", nombre: "Tú", video: camara ? r.localParticipant.firstCameraVideoTrack : nil, local: true, hablando: r.localParticipant.isSpeaking),
        ]
        for p in r.remoteParticipants.values {
            lista.append(CuadroLlamada(
                id: p.identity?.stringValue ?? UUID().uuidString,
                nombre: p.name ?? "Invitado",
                video: p.firstCameraVideoTrack,
                local: false,
                hablando: p.isSpeaking
            ))
        }
        cuadros = lista
    }

    /// El servidor manda: quién está, si ya contestaron, si terminó.
    private func seguir() {
        seguimiento?.cancel()
        guard let id = llamadaId else { return }
        seguimiento = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                guard let self, !Task.isCancelled else { return }
                guard let lista = try? await self.repo.activas() else { continue }
                let l = lista.first { $0.id == id }
                if l == nil || l?.estado == "TERMINADA" || l?.estado == "PERDIDA" || l?.yo?.estado == "SALIO" {
                    await self.cerrarLocal()
                    self.pantalla = nil
                    return
                }
                self.llamada = l
                if self.contestada == nil { self.contestada = LlamadaTextos.fecha(l?.contestadaAt) }
            }
        }
    }

    func alternarMicrofono() {
        guard let r = room else { return }
        microfono.toggle()
        let nuevo = microfono
        Task { _ = try? await r.localParticipant.setMicrophone(enabled: nuevo) }
    }

    /// Desde el botón de silencio de CallKit (pantalla bloqueada, audífonos).
    func ponerMicrofono(_ prendido: Bool) {
        guard let r = room, microfono != prendido else { return }
        microfono = prendido
        Task { _ = try? await r.localParticipant.setMicrophone(enabled: prendido) }
    }

    func alternarCamara() {
        guard let r = room else { return }
        camara.toggle()
        let nuevo = camara
        Task {
            _ = try? await r.localParticipant.setCamera(enabled: nuevo)
            armarMosaico()
        }
    }

    func voltearCamara() {
        guard let track = room?.localParticipant.firstCameraVideoTrack as? LocalVideoTrack,
              let camara = track.capturer as? CameraCapturer else { return }
        Task { _ = try? await camara.switchCameraPosition() }
    }

    func colgar() {
        let id = llamadaId
        pantalla = nil
        Task {
            await cerrarLocal()
            if let id { _ = try? await repo.colgar(id) }
        }
    }

    func cerrarPantalla() {
        if !activa { pantalla = nil }
    }

    private func cerrarLocal() async {
        // Si la contestó CallKit, que el iPhone también la dé por terminada (sin efecto si ya lo sabe).
        if let id = llamada?.id { LlamadaCallKit.shared.termino(id) }
        seguimiento?.cancel()
        refresco?.cancel()
        seguimiento = nil
        refresco = nil
        if let r = room { await r.disconnect() }
        room = nil
        llamada = nil
        conectado = false
        conectando = false
        cuadros = []
        contestada = nil
    }

    // MARK: Modo demo (capturas)

    /// Solo en el modo demo (`NEXARA_DEMO_LLAMADA=entrante|curso|video|agregar`): pinta la pantalla de llamada con datos
    /// de muestra, sin servidor ni LiveKit, para las capturas de paridad. Fuera del demo no hace nada.
    func arrancarDemoSiToca() {
        guard DemoMode.isActive, let modo = Self.modoDemo, pantalla == nil else { return }
        let gente: [(Int64, String, String)] = [
            (1, "Ana López", "Soporte"),
            (12, "Carla Jiménez", "Soporte"),
            (40, "Ing. Marta Salas", "Constructora Torre A"),
            (7, "Carlos Ruiz", "Técnico"),
        ]
        let video = modo == "video"
        let cuantos = video ? 4 : 3
        let participantes = gente.prefix(cuantos).enumerated().map { i, g in
            LlamadaParticipanteDto(id: Int64(i + 1), userId: g.0, nombre: g.1, puesto: g.2, foto: nil, rol: i == 0 ? "ATIENDE" : nil, estado: "DENTRO")
        }
        if modo == "entrante" {
            pantalla = .entrante(id: 9100, de: "Ing. Marta Salas", nota: "Constructora Torre A · Cámaras del estacionamiento sin imagen", video: false)
            return
        }
        llamada = LlamadaDto(
            id: 9100, origen: "CLIENTE", carril: "SOPORTE", estado: "EN_CURSO", video: video,
            motivo: "Cámaras del estacionamiento sin imagen", ticketFolio: "TK-2412", cliente: "Constructora Torre A",
            meetingId: nil, contestadaAt: nil, yo: LlamadaYoDto(estado: "DENTRO", rol: "ATIENDE", nota: nil),
            participantes: participantes, pase: nil
        )
        contestada = Date().addingTimeInterval(-252)
        conectado = true
        camara = video
        cuadros = participantes.enumerated().map { i, p in
            CuadroLlamada(id: "\(p.userId ?? 0)", nombre: i == 0 ? "Tú" : (p.nombre ?? ""), video: nil, local: i == 0, hablando: i == 2)
        }
        pantalla = .enCurso
    }

    static var modoDemo: String? {
        guard DemoMode.isActive else { return nil }
        let v = ProcessInfo.processInfo.environment["NEXARA_DEMO_LLAMADA"] ?? ""
        return ["entrante", "curso", "video", "agregar"].contains(v) ? v : nil
    }

    // MARK: Ayudas

    private static func texto(_ userInfo: [AnyHashable: Any], _ clave: String) -> String? {
        if let s = userInfo[clave] as? String {
            let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        return (userInfo[clave] as? NSNumber)?.stringValue
    }

    /// Quita de la bandeja el aviso de esa llamada (ya no suena).
    static func quitarAvisos(_ id: Int64) {
        let centro = UNUserNotificationCenter.current()
        centro.getDeliveredNotifications { avisos in
            let ids = avisos.filter { ($0.request.content.userInfo["relatedEntityId"] as? String) == String(id) }.map { $0.request.identifier }
            if !ids.isEmpty { centro.removeDeliveredNotifications(withIdentifiers: ids) }
        }
    }
}
