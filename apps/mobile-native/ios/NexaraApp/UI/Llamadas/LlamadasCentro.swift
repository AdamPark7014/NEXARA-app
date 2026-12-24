import Foundation
import SwiftUI
import UserNotifications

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
    @Published private(set) var estadoSala = EstadoSala()
    @Published private(set) var aviso: String?
    @Published private(set) var contestada: Date?
    /// La llamada lleva minuta (Parámetros › Llamadas). `grabando`: es este teléfono el que la graba.
    @Published private(set) var minuta = false
    @Published private(set) var grabando = false
    /// Lo que la IA va anotando mientras hablan.
    @Published private(set) var notas: [String] = []

    var conectado: Bool { estadoSala.conectado }
    var reconectando: Bool { estadoSala.reconectando }
    var microfono: Bool { estadoSala.microfono }
    var camara: Bool { estadoSala.camara }
    var cuadros: [CuadroLlamada] { estadoSala.cuadros }

    private let repo = LlamadasRepository.shared
    private var sala: LlamadaSala?
    private var grabadora: GrabadoraLlamada?
    private var seguimiento: Task<Void, Never>?
    private var tareaMinuta: Task<Void, Never>?
    /// Cambia en cada llamada nueva y al colgar: lo que conteste un intento viejo ya no abre nada.
    private var intento = 0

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
        intento += 1
        let este = intento
        aviso = nil
        conectando = true
        estadoSala = EstadoSala(camara: video)
        pantalla = .enCurso
        do {
            let l = try await paso()
            // Colgó mientras el servidor contestaba: no se queda sonando ni abierta en el fondo.
            guard este == intento else {
                if let id = l.id { _ = try? await repo.colgar(id) }
                return
            }
            llamada = l
            contestada = LlamadaTextos.fecha(l.contestadaAt)
            seguir()
            llevarMinuta()
            await conectar(l, video: video)
        } catch {
            guard este == intento else { return }
            conectando = false
            aviso = LlamadaTextos.error(error)
        }
    }

    private func conectar(_ l: LlamadaDto, video: Bool) async {
        guard let id = l.id else { return }
        let nueva = LlamadaSala(foto: { [weak self] in self?.fotoDe($0) }) { [weak self] in self?.estadoSala = $0 }
        sala = nueva
        do {
            var pase = l.pase
            if (pase?.url ?? "").isEmpty || (pase?.token ?? "").isEmpty { pase = try await repo.pase(id) }
            guard let listo = pase, sala === nueva else { return }
            try await nueva.conectar(listo, microfono: true, camara: video)
            // Colgó mientras conectaba: la sala que apenas abrió se cierra.
            guard sala === nueva else { return await nueva.cerrar() }
            conectando = false
            revisarGrabacion()
        } catch {
            guard sala === nueva else { return }
            conectando = false
            aviso = (error as? ApiError) != nil ? LlamadaTextos.error(error) : "No se pudo conectar el audio. Revisa tu señal."
        }
    }

    private func fotoDe(_ identidad: String) -> String? {
        llamada?.participantes?.first { p in p.userId.map { "u:\($0)" } == identidad }?.foto
    }

    /// El servidor manda: quién está, si ya contestaron, si terminó.
    private func seguir() {
        seguimiento?.cancel()
        guard let id = llamadaId else { return }
        seguimiento = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                guard let self, !Task.isCancelled else { return }
                guard let lista = try? await self.repo.activas(), !Task.isCancelled else { continue }
                let l = lista.first { $0.id == id }
                if l == nil || l?.estado == "TERMINADA" || l?.estado == "PERDIDA" || l?.yo?.estado == "SALIO" {
                    self.pantalla = nil
                    await self.cerrarLocal()
                    return
                }
                self.llamada = l
                if self.contestada == nil { self.contestada = LlamadaTextos.fecha(l?.contestadaAt) }
                self.revisarGrabacion()
            }
        }
    }

    /// Lo que contestó el servidor a algo que se pidió desde la pantalla (dejar pasar a alguien).
    func actualizar(_ l: LlamadaDto) {
        if l.id == llamadaId { llamada = l }
    }

    // MARK: Minuta

    /// ¿Lleva minuta? Si sí, trae las notas de la IA cada 30 s mientras hablan (igual que la web).
    private func llevarMinuta() {
        tareaMinuta?.cancel()
        guard let id = llamadaId else { return }
        tareaMinuta = Task { [weak self] in
            guard await LlamadasRepository.shared.minuta(), !Task.isCancelled else { return }
            self?.minuta = true
            self?.revisarGrabacion()
            while !Task.isCancelled {
                if self?.llamada?.estado == "EN_CURSO", let nuevas = try? await LlamadasRepository.shared.notas(id),
                   !nuevas.isEmpty, !Task.isCancelled { self?.notas = nuevas }
                try? await Task.sleep(nanoseconds: 30_000_000_000)
            }
        }
    }

    /// Graba solo un aparato: se revisa cada vez que alguien entra o sale. Si se va quien grababa, sigue el siguiente.
    private func revisarGrabacion() {
        if conectado, let contestada, let id = llamadaId, LlamadaMinuta.meTocaGrabar(llamada, yoId: yoId, minuta: minuta) {
            guard grabadora == nil else { return }
            let nueva = GrabadoraLlamada(contestada: contestada, microfono: microfono) { try await LlamadasRepository.shared.subirParte(id, $0) }
            nueva.iniciar()
            grabadora = nueva
        } else {
            soltarGrabadora()
        }
        grabando = grabadora != nil
    }

    private func soltarGrabadora() {
        grabadora?.terminar()
        grabadora = nil
    }

    // MARK: Botones de la llamada

    func alternarMicrofono() { ponerMicrofono(!microfono) }

    /// También desde el botón de silencio de CallKit (pantalla bloqueada, audífonos).
    func ponerMicrofono(_ prendido: Bool) {
        sala?.ponerMicrofono(prendido)
        grabadora?.microfono(microfono)
    }

    func alternarCamara() { sala?.alternarCamara() }

    func voltearCamara() { sala?.voltearCamara() }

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
        intento += 1
        // Si la contestó CallKit, que el iPhone también la dé por terminada (sin efecto si ya lo sabe).
        if let id = llamada?.id { LlamadaCallKit.shared.termino(id) }
        // Antes de cerrar la sala: el último tramo se corta aquí y sube aunque ya se haya colgado.
        soltarGrabadora()
        seguimiento?.cancel()
        tareaMinuta?.cancel()
        seguimiento = nil
        tareaMinuta = nil
        let vieja = sala
        sala = nil
        llamada = nil
        conectando = false
        contestada = nil
        minuta = false
        grabando = false
        notas = []
        await vieja?.cerrar()
        // Al final: mientras se cierra, la sala todavía avisa cómo quedó. Si ya empezó otra llamada, no se toca.
        if sala == nil { estadoSala = EstadoSala() }
    }

    // MARK: Modo demo (capturas)

    /// Solo en el modo demo (`NEXARA_DEMO_LLAMADA`, ver `modosDemo`): pinta la pantalla de llamada con datos de muestra,
    /// sin servidor ni LiveKit, para las capturas de paridad. Fuera del demo no hace nada.
    func arrancarDemoSiToca() {
        guard DemoMode.isActive, let modo = Self.modoDemo, !modo.hasPrefix("cliente"), pantalla == nil else { return }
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
        if modo == "sala" {
            arrancarDemoDeReunion()
            return
        }
        llamada = LlamadaDto(
            id: 9100, origen: "CLIENTE", carril: "SOPORTE", estado: "EN_CURSO", video: video,
            motivo: "Cámaras del estacionamiento sin imagen", ticketFolio: "TK-2412", cliente: "Constructora Torre A",
            meetingId: nil, contestadaAt: nil, yo: LlamadaYoDto(estado: "DENTRO", rol: "ATIENDE", nota: nil),
            participantes: participantes, pase: nil,
            recepcion: modo == "detalles" ? [
                LlamadaTurnoDto(rol: "asistente", texto: "Hola, soy el asistente de NEXARA. ¿En qué le ayudo?"),
                LlamadaTurnoDto(rol: "cliente", texto: "Las cámaras del estacionamiento se ven en negro"),
                LlamadaTurnoDto(rol: "asistente", texto: "Lo comunico con Soporte."),
            ] : nil
        )
        if modo == "detalles" {
            minuta = true
            grabando = true
            notas = ["Acuerdo: revisar el grabador hoy a las 4 (Carla)", "Cámaras: fallan la 3 y la 4 desde ayer"]
        }
        ponerSalaDeMuestra(participantes, video: video)
    }

    /// La videollamada de una reunión, con minuta y un invitado del enlace pidiendo entrar.
    private func arrancarDemoDeReunion() {
        let dentro = [
            LlamadaParticipanteDto(id: 1, userId: 1, nombre: "Ana López", puesto: "Dirección", foto: nil, rol: "ORGANIZA", estado: "DENTRO"),
            LlamadaParticipanteDto(id: 2, userId: 7, nombre: "Carlos Ruiz", puesto: "Técnico", foto: nil, rol: nil, estado: "DENTRO"),
        ]
        llamada = LlamadaDto(
            id: 9101, origen: "REUNION", carril: nil, estado: "EN_CURSO", video: true,
            motivo: "Avance de obra Torre A", ticketFolio: nil, cliente: nil,
            meetingId: 12, contestadaAt: nil, yo: LlamadaYoDto(estado: "DENTRO", rol: "ORGANIZA", nota: nil),
            participantes: dentro + [
                LlamadaParticipanteDto(id: 3, userId: nil, nombre: "Óscar Ibarra", puesto: nil, foto: nil, rol: "INVITADO", estado: "ESPERANDO", empresa: "Constructora del Valle"),
            ],
            pase: nil
        )
        minuta = true
        grabando = true
        ponerSalaDeMuestra(dentro, video: false)
    }

    private func ponerSalaDeMuestra(_ gente: [LlamadaParticipanteDto], video: Bool) {
        contestada = Date().addingTimeInterval(-252)
        estadoSala = EstadoSala(conectado: true, camara: video, cuadros: gente.enumerated().map { i, p in
            CuadroLlamada(id: "\(p.userId ?? 0)", nombre: i == 0 ? "Tú" : (p.nombre ?? ""), video: nil, local: i == 0, hablando: i == gente.count - 1)
        })
        pantalla = .enCurso
    }

    /// `sala`: reunión con minuta y alguien esperando. `detalles`: la hoja de detalles. `cliente*`: el portal.
    private static let modosDemo = ["entrante", "curso", "video", "agregar", "sala", "detalles", "cliente", "cliente-comunicando", "cliente-hablando"]

    static var modoDemo: String? {
        guard DemoMode.isActive else { return nil }
        let v = ProcessInfo.processInfo.environment["NEXARA_DEMO_LLAMADA"] ?? ""
        return modosDemo.contains(v) ? v : nil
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
