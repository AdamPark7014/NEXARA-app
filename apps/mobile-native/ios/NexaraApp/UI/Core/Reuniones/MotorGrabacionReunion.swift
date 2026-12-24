import Combine
import SwiftUI
import UIKit

/// Graba una reunión y la concluye: une la grabadora (`GrabadoraReunion`) con la cola que sube las partes. La minuta y sus notas las
/// pregunta la reunión que se está viendo (`ReunionDetalleModelo`), como en Android y en la web.
///
/// Mantiene la pantalla encendida mientras graba. El audio sigue con la pantalla bloqueada gracias al modo de fondo `audio` de la
/// app; una llamada o Siri cortan la grabación y se retoma con un toque. En la demostración no abre el micrófono.
@MainActor
final class MotorGrabacionReunion: ObservableObject {
    enum Fase: Equatable {
        case grabando
        /// La persona pausó.
        case pausada
        /// El sistema se llevó el micrófono.
        case interrumpida
        /// Terminó de grabar y espera a que suban las partes.
        case subiendo
        case concluyendo
        /// El servidor ya la tiene: escribe la minuta.
        case concluida
        /// Se dejó para después, o el servidor no la quiso concluir. Lo que falta sigue en el teléfono.
        case sinConcluir
        /// El micrófono no abrió.
        case fallo(String)

        /// Ocupa el teléfono: no se puede empezar otra.
        var activa: Bool {
            switch self {
            case .grabando, .pausada, .interrumpida, .subiendo, .concluyendo: return true
            case .concluida, .sinConcluir, .fallo: return false
            }
        }
    }

    @Published private(set) var fase: Fase
    @Published private(set) var transcurridoMs = 0
    @Published private(set) var nivel = 0.0
    /// Lleva unos segundos sin oír nada.
    @Published private(set) var sinSonido = false
    /// Al concluir no hubo señal: se reintenta solo.
    @Published private(set) var sinRed = false
    @Published private(set) var aviso: String?

    let reunionId: Int
    let cola: ColaDePartes
    private let repo = ReunionesRepository.shared
    private let esDemo = DemoMode.isActive
    private var grabadora: GrabadoraReunion?
    private var reloj: Task<Void, Never>?
    private var callada: Date?

    /// Empieza a grabar donde se quedaron el servidor y el teléfono. El permiso ya se pidió.
    init(reunionId: Int, servidor: GrabacionEstado?) {
        self.reunionId = reunionId
        cola = ColaDePartes(reunionId: reunionId)
        fase = .grabando
        // En la demostración no hay micrófono: se avisa que empezó, para que se vea lo que se va anotando.
        if esDemo {
            Task { [repo] in try? await repo.subirParte(reunionId: reunionId, parte: 1, inicioMs: 0, duracionMs: 60_000, audio: Data()) }
        } else {
            abrirMicrofono(servidor)
        }
        if case .fallo = fase { return }
        UIApplication.shared.isIdleTimerDisabled = true
        arrancarReloj()
    }

    private func abrirMicrofono(_ servidor: GrabacionEstado?) {
        let carpeta = GrabadoraReunion.carpeta(reunionId: reunionId)
        let enDisco = PartesEnDisco.leer(carpeta: carpeta)
        let base = GrabacionReglas.continuar(
            servidorUltima: servidor?.ultima ?? 0, servidorDuracionMs: servidor?.duracionMs ?? 0, enDisco: enDisco.map(\.datos)
        )
        let g = GrabadoraReunion(carpeta: carpeta, baseParte: base.baseParte, baseMs: base.baseMs)
        g.onParte = { [weak self] p in
            self?.cola.agregar([.init(datos: .init(numero: p.numero, inicioMs: p.inicioMs, duracionMs: p.duracionMs), archivo: p.archivo)])
        }
        g.onInterrupcion = { [weak self] in
            guard let self, self.fase == .grabando else { return }
            self.fase = .interrumpida
            NxHaptics.rechazo()
        }
        g.onPuedeRetomar = { [weak self] in self?.reanudar() }
        do {
            try g.iniciar()
        } catch {
            fase = .fallo("No se pudo abrir el micrófono. Revisa que no haya una llamada ni otra app grabando.")
            return
        }
        grabadora = g
        transcurridoMs = g.totalMs
        cola.agregar(enDisco.map { .init(datos: $0.datos, archivo: $0.archivo) })
    }

    // MARK: Pausa y reanudar

    func pausar() {
        guard fase == .grabando else { return }
        grabadora?.pausar()
        fase = .pausada
        NxHaptics.tick()
    }

    func reanudar() {
        guard fase == .pausada || fase == .interrumpida else { return }
        do {
            try grabadora?.continuar()
            fase = .grabando
            aviso = nil
            NxHaptics.tick()
        } catch {
            // El micrófono sigue ocupado: se queda donde estaba y se dice por qué.
            fase = .interrumpida
            aviso = "El micrófono sigue ocupado. Cuando termine la llamada, toca «Reanudar»."
        }
    }

    // MARK: Terminar

    /// «Concluir y escribir la minuta»: cierra la grabación, espera a que suba todo y concluye.
    func terminar() async {
        guard [.grabando, .pausada, .interrumpida].contains(fase) else { return }
        fase = .subiendo
        soltarMicrofono()
        // Con la pantalla apagada, iOS da unos segundos más para acabar de subir.
        let permiso = UIApplication.shared.beginBackgroundTask(withName: "Subir la reunión")
        defer { UIApplication.shared.endBackgroundTask(permiso) }
        await cola.esperar()
        guard fase == .subiendo else { return } // se dejó para después
        fase = .concluyendo
        while fase == .concluyendo {
            do {
                _ = try await repo.concluirGrabacion(reunionId: reunionId)
                PartesEnDisco.borrar(carpeta: GrabadoraReunion.carpeta(reunionId: reunionId))
                fase = .concluida
            } catch {
                if case ApiError.http(let codigo, _) = error, GrabacionReglas.esRechazoDefinitivo(codigo: codigo) {
                    aviso = error.toUserMessage(fallback: "No se pudo concluir la grabación")
                    fase = .sinConcluir
                    return
                }
                sinRed = true
                try? await Task.sleep(nanoseconds: 5_000_000_000)
            }
        }
    }

    /// Para donde esté: lo grabado que no subió queda en el teléfono y se retoma desde la reunión.
    func dejarParaDespues() {
        guard fase.activa else { return }
        fase = .sinConcluir
        soltarMicrofono()
        cola.detener()
    }

    private func soltarMicrofono() {
        reloj?.cancel()
        reloj = nil
        if let g = grabadora {
            g.detener()
            transcurridoMs = g.totalMs
        }
        grabadora = nil
        nivel = 0
        sinSonido = false
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // MARK: Reloj

    private func arrancarReloj() {
        reloj = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 200_000_000)
                guard let self, !Task.isCancelled else { return }
                self.pulso()
            }
        }
    }

    private func pulso() {
        if esDemo {
            guard fase == .grabando else { return }
            transcurridoMs += 200
            nivel = 0.25 + 0.6 * abs(sin(Double(transcurridoMs) / 700))
        } else if let g = grabadora {
            g.pulso()
            transcurridoMs = g.totalMs
            escuchar(fase == .grabando ? g.decibeles() : nil)
        }
        if fase == .grabando, transcurridoMs >= GrabacionReglas.maxMs {
            NxHaptics.exito()
            Task { await terminar() }
        }
    }

    private func escuchar(_ decibeles: Double?) {
        nivel = decibeles.map { GrabacionReglas.nivel(decibeles: $0) } ?? 0
        guard let decibeles, decibeles <= GrabacionReglas.decibelesDeSilencio else {
            (callada, sinSonido) = (nil, false)
            return
        }
        let desde = callada ?? Date()
        callada = desde
        sinSonido = GrabacionReglas.sinSonido(msSeguidos: Int(Date().timeIntervalSince(desde) * 1000))
    }
}

/// La grabación de este teléfono: sigue aunque se salga de la reunión (a ver otra, o a otro módulo).
@MainActor
final class GrabacionReunionActiva: ObservableObject {
    static let shared = GrabacionReunionActiva()

    @Published private(set) var motor: MotorGrabacionReunion?
    /// La del motor, aparte: quien solo pregunta si se está grabando no se repinta con el cronómetro.
    @Published private(set) var fase: MotorGrabacionReunion.Fase?

    private var sigue: AnyCancellable?
    private var sesion: AnyCancellable?

    var activa: Bool { fase?.activa == true }

    private init() {
        // Al cerrar sesión se suelta el micrófono; lo que no subió queda guardado.
        sesion = SessionStore.shared.$currentUser.dropFirst().filter { $0 == nil }.sink { [weak self] _ in self?.soltar() }
    }

    /// Regresa por qué no se pudo, o `nil` si ya está grabando.
    func iniciar(reunionId: Int, servidor: GrabacionEstado?) -> String? {
        if activa { return motor?.reunionId == reunionId ? nil : "Ya estás grabando otra reunión. Termínala primero." }
        if LlamadasCentro.shared.activa { return "Hay una llamada en curso. Cuélgala para grabar la reunión." }
        let nuevo = MotorGrabacionReunion(reunionId: reunionId, servidor: servidor)
        sigue = nuevo.$fase.removeDuplicates().sink { [weak self] f in self?.fase = f }
        motor = nuevo
        return nil
    }

    func soltar() {
        motor?.dejarParaDespues()
        (sigue, motor, fase) = (nil, nil, nil)
    }
}
