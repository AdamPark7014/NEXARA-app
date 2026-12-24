import AVFoundation
import SwiftUI

struct SesionCliente {
    var llamada: LlamadaClienteDto?
    /// El título de la videollamada a la que lo invitaron; `nil` si es «Llamar a NEXARA».
    var reunion: String?
    /// Lo último que dijo el asistente.
    var dice = ""
    var botones = false
    var pensando = false
    /// El asistente está hablando.
    var hablando = false
    /// Se está grabando lo que dice el cliente.
    var escuchando = false
    var error: String?
    var sala = EstadoSala()
    /// Desde cuándo habla con una persona, para el reloj.
    var desde: Date?
    /// Cómo terminó una videollamada con invitación.
    var fin: String?

    var fase: FaseCliente {
        if fin != nil { return .fin }
        if reunion != nil { return sala.conectado ? .hablando : .comunicando }
        return LlamadaClienteRules.fase(llamada)
    }
}

/// La llamada del cliente desde su portal. Contesta el asistente (voz o texto), lo pasa al área y, en cuanto alguien
/// contesta, hablan. También entra a las videollamadas a las que invitaron a su cuenta. Vive aquí y no en la pantalla,
/// igual que la del equipo (`LlamadasCentro`): si sale a otra app, la plática sigue. Gemelo de `LlamadaClienteEnCurso.kt`.
@MainActor
final class LlamadaClienteCentro: ObservableObject {
    static let shared = LlamadaClienteCentro()

    /// `nil`: no hay llamada ni videollamada abierta.
    @Published private(set) var sesion: SesionCliente?

    private let repo = LlamadaClienteRepository.shared
    private var sala: LlamadaSala?
    private var voz: VozAsistente?
    private var microfono: GrabadorVoz?
    private var entrada: EntradaPortalDto?
    private var tareas: [Task<Void, Never>] = []
    private var sondeo: Task<Void, Never>?
    private var corte: Task<Void, Never>?

    private init() {}

    // MARK: Llamar a NEXARA

    func llamar() {
        guard sesion == nil else { return }
        sesion = SesionCliente(pensando: true)
        voz = VozAsistente()
        turno("No se pudo llamar.") { try await $0.iniciar() }
    }

    func decir(_ texto: String) {
        guard let s = sesion, let id = s.llamada?.id, !s.pensando, let limpio = texto.nilSiVacio else { return }
        voz?.callar()
        turno("No le entendí, ¿me lo repite?") { try await $0.decir(id, texto: limpio) }
    }

    /// Toca para hablar y toca al terminar; a los 20 segundos se manda solo.
    func alternarHabla() {
        guard let s = sesion else { return }
        if s.escuchando { return terminarDeHablar() }
        guard !s.pensando, s.llamada?.id != nil, microfono == nil else { return }
        voz?.callar()
        let g = GrabadorVoz()
        microfono = g
        tareas.append(Task {
            if GrabadorVoz.permiso() == .noPreguntado { _ = await GrabadorVoz.pedirPermiso() }
            guard microfono === g else { return }
            guard GrabadorVoz.permiso() == .concedido, g.iniciar() else {
                microfono = nil
                sesion?.error = "Permita el micrófono, o escriba lo que necesita."
                return
            }
            sesion?.escuchando = true
            sesion?.error = nil
            corte = Task {
                try? await Task.sleep(nanoseconds: LlamadaClienteRules.maxHablaSegundos * 1_000_000_000)
                if !Task.isCancelled { terminarDeHablar() }
            }
        })
    }

    private func terminarDeHablar() {
        corte?.cancel()
        corte = nil
        guard let g = microfono else { return }
        microfono = nil
        sesion?.escuchando = false
        guard let audio = g.detener() else { return }
        guard let id = sesion?.llamada?.id else { return LlamadaClienteRepository.borrar(audio) }
        turno("No le escuché, ¿me lo repite?") { try await $0.decir(id, audio: audio) }
    }

    func elegir(_ carril: String) {
        guard let s = sesion, let id = s.llamada?.id, !s.pensando else { return }
        voz?.callar()
        sesion?.botones = false
        turno("No se pudo.") { try await $0.carril(id, carril) }
    }

    /// Un paso con el asistente: pide al servidor, enseña y dice lo que contestó.
    private func turno(_ siFalla: String, _ paso: @escaping (LlamadaClienteRepository) async throws -> LlamadaClienteDto) {
        sesion?.pensando = true
        sesion?.error = nil
        tareas.append(Task {
            do {
                let l = try await paso(repo)
                // Colgó mientras el servidor contestaba: que no se quede sonando.
                guard !Task.isCancelled, sesion != nil else {
                    if let id = l.id, LlamadaClienteRules.sigue(l) { try? await repo.colgar(id) }
                    return
                }
                recibir(l)
            } catch {
                guard !Task.isCancelled else { return }
                sesion?.error = error.toUserMessage(fallback: siFalla)
            }
            sesion?.pensando = false
        })
    }

    private func recibir(_ l: LlamadaClienteDto) {
        var nueva = l
        nueva.pase = l.pase ?? sesion?.llamada?.pase
        sesion?.llamada = nueva
        if let botones = l.botones { sesion?.botones = botones }
        if l.estado == "EN_CURSO", sesion?.desde == nil { sesion?.desde = Date() }
        if let dicho = l.respuesta?.nilSiVacio {
            sesion?.dice = dicho
            sesion?.hablando = true
            voz?.decir(dicho) { [weak self] in self?.sesion?.hablando = false }
        }
        switch sesion?.fase {
        // Mientras le suena al equipo el cliente ya está dentro de la sala: en cuanto contestan, empiezan a hablar.
        case .comunicando, .hablando: if let pase = nueva.pase { conectar(pase, video: l.video == true) }
        case .fin: soltarSala()
        default: break
        }
        if l.estado == "SONANDO" || l.estado == "EN_CURSO", let id = l.id { sondear(id) }
    }

    /// Mientras suena o están hablando: cada 2 s quién contestó y si terminó.
    private func sondear(_ id: Int64) {
        guard sondeo == nil else { return }
        sondeo = Task {
            while !Task.isCancelled, LlamadaClienteRules.sigue(sesion?.llamada) {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                // Sin señal un momento: se vuelve a preguntar, la llamada no se corta por eso.
                if let l = try? await repo.estado(id), !Task.isCancelled { recibir(l) }
            }
        }
    }

    // MARK: Videollamada con invitación

    /// «Entrar a la videollamada» del portal: pasa directo, sin sala de espera ni pedir nombre.
    func entrar(_ codigo: String, titulo: String) {
        guard sesion == nil else { return }
        sesion = SesionCliente(reunion: titulo, pensando: true)
        tareas.append(Task {
            do {
                let e = try await repo.entrarInvitacion(codigo)
                guard !Task.isCancelled else { return await salir(e) }
                entrada = e
                await seguirReunion(e)
            } catch {
                guard !Task.isCancelled else { return }
                sesion?.pensando = false
                sesion?.fin = error.toUserMessage(fallback: "No se pudo entrar. Intenta de nuevo.")
            }
        })
    }

    private func seguirReunion(_ e: EntradaPortalDto) async {
        guard let codigo = e.codigo, let p = e.participanteId, let clave = e.clave else { return terminarReunion("No se pudo entrar. Intenta de nuevo.") }
        while !Task.isCancelled, sesion != nil, sesion?.fin == nil {
            if let s = try? await repo.estadoSala(codigo, participanteId: p, clave: clave), !Task.isCancelled {
                if s.terminada == true {
                    terminarReunion("La reunión terminó.")
                } else if s.estado == "RECHAZO" {
                    terminarReunion("No te dejaron pasar a esta reunión.")
                } else if s.estado == "DENTRO", s.url?.nilSiVacio != nil, s.token?.nilSiVacio != nil {
                    sesion?.pensando = false
                    conectar(LlamadaPaseDto(url: s.url, token: s.token), video: true)
                }
            }
            try? await Task.sleep(nanoseconds: 3_000_000_000)
        }
    }

    private func terminarReunion(_ fin: String) {
        soltarSala()
        sesion?.fin = fin
        sesion?.pensando = false
    }

    private func salir(_ e: EntradaPortalDto) async {
        guard let codigo = e.codigo, let p = e.participanteId, let clave = e.clave else { return }
        try? await repo.salirDeSala(codigo, participanteId: p, clave: clave)
    }

    // MARK: Sala

    private func conectar(_ pase: LlamadaPaseDto, video: Bool) {
        guard sala == nil else { return }
        let nueva = LlamadaSala { [weak self] in self?.sesion?.sala = $0 }
        sala = nueva
        tareas.append(Task {
            if GrabadorVoz.permiso() == .noPreguntado { _ = await GrabadorVoz.pedirPermiso() }
            let conMicrofono = GrabadorVoz.permiso() == .concedido
            let conCamara = video ? await AVCaptureDevice.requestAccess(for: .video) : false
            guard sala === nueva else { return }
            do {
                try await nueva.conectar(pase, microfono: conMicrofono, camara: conCamara)
                guard sala === nueva else { return await nueva.cerrar() }
                if sesion?.reunion != nil, sesion?.desde == nil { sesion?.desde = Date() }
                sesion?.error = conMicrofono ? nil : "Sin permiso de micrófono no se le escucha. Actívelo en Ajustes › NEXARA."
            } catch {
                guard sala === nueva else { return }
                sesion?.error = "No se pudo conectar el audio. Revise su señal."
                // El siguiente aviso del servidor vuelve a intentar.
                sala = nil
                await nueva.cerrar()
            }
        })
    }

    func alternarMicrofono() { sala?.ponerMicrofono(!(sesion?.sala.microfono ?? true)) }

    func alternarCamara() { sala?.alternarCamara() }

    func voltearCamara() { sala?.voltearCamara() }

    private func soltarSala() {
        guard let vieja = sala else { return }
        sala = nil
        sesion?.sala = EstadoSala()
        Task { await vieja.cerrar() }
    }

    /// Colgar o cerrar: avisa al servidor si seguía viva y suelta todo.
    func colgar() {
        guard let s = sesion else { return }
        let e = entrada
        microfono?.cancelar()
        microfono = nil
        voz?.callar()
        voz = nil
        corte?.cancel()
        corte = nil
        sondeo?.cancel()
        sondeo = nil
        tareas.forEach { $0.cancel() }
        tareas = []
        entrada = nil
        soltarSala()
        sesion = nil
        Task {
            if let id = s.llamada?.id, LlamadaClienteRules.sigue(s.llamada) { try? await repo.colgar(id) }
            if let e, s.fin == nil { await salir(e) }
        }
    }

    // MARK: Modo demo (capturas)

    /// Con `NEXARA_DEMO_LLAMADA=cliente|cliente-comunicando|cliente-hablando` pinta la llamada del cliente de muestra.
    func arrancarDemoSiToca() {
        guard let modo = LlamadasCentro.modoDemo, modo.hasPrefix("cliente"), sesion == nil else { return }
        var s = SesionCliente(dice: "Hola, soy el asistente de NEXARA. ¿En qué le ayudo?")
        s.llamada = LlamadaClienteDto(id: 9200, estado: "RECEPCION", respuesta: nil)
        s.botones = true
        if modo != "cliente" {
            let hablando = modo == "cliente-hablando"
            s.botones = false
            s.llamada = LlamadaClienteDto(
                id: 9200, estado: hablando ? "EN_CURSO" : "SONANDO", carril: "SOPORTE", area: "Soporte",
                atiende: hablando ? [LlamadaAtiendeDto(nombre: "Carla", puesto: "Soporte técnico", foto: nil)] : nil,
                pase: LlamadaPaseDto(url: "wss://ejemplo", token: "muestra")
            )
            s.sala = EstadoSala(conectado: true, cuadros: hablando ? [
                CuadroLlamada(id: "yo", nombre: "Tú", video: nil, local: true, hablando: false),
                CuadroLlamada(id: "u:12", nombre: "Carla Jiménez", video: nil, local: false, hablando: true),
            ] : [])
            s.desde = hablando ? Date().addingTimeInterval(-92) : nil
        }
        sesion = s
    }
}
