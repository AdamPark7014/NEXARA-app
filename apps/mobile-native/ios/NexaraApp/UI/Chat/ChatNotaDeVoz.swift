import SwiftUI
import AVFoundation
import UIKit

// MARK: - Nota de voz del chat (dirección v2, punto 5) — paridad Android `NotaDeVoz.kt`
//
// Mantener el micrófono graba; soltar envía; deslizar hacia ARRIBA bloquea (manos libres) y hacia la
// IZQUIERDA cancela. La nota sale como un adjunto de audio por la misma ruta que cualquier adjunto del chat
// (`POST chat/upload` + `POST chat/channels/:id/messages` con `attachmentUrl` y `attachmentName`); el servidor
// acepta cualquier extensión que no sea ejecutable, así que no hay una ruta aparte.
//
// El permiso del micrófono se pide EN CONTEXTO: la primera vez que se mantiene pulsado el botón sale una
// frase que dice para qué, y después el aviso del sistema. Si está negado, se explica y se ofrece abrir Ajustes.

private enum ChatNotaError: Error {
    case noAbrio
}

enum ChatPermisoMicrofono: Equatable {
    case noPreguntado, concedido, negado
}

// MARK: - Grabadora

@MainActor
final class ChatNotaGrabador: ObservableObject {
    enum Fase: Equatable { case reposo, grabando, bloqueada }
    enum Dialogo: Equatable { case explicar, negado }

    @Published private(set) var fase: Fase = .reposo
    @Published private(set) var milisegundos = 0
    @Published private(set) var ondas: [CGFloat] = Array(repeating: 0.06, count: ChatV2Rules.barrasDeOnda)
    /// Una frase corta para quien graba («Mantén pulsado para grabar y suelta para enviar»).
    @Published var aviso: String?
    @Published var dialogo: Dialogo?

    /// Se llama cuando la grabación llega sola al tope de dos minutos (la nota ya está lista).
    var alAlcanzarTope: ((ChatNotaGrabada) -> Void)?

    private var grabadora: AVAudioRecorder?
    private var bucle: Task<Void, Never>?

    var grabando: Bool { fase != .reposo }

    // MARK: Permiso

    static func permiso() -> ChatPermisoMicrofono {
        switch AVAudioApplication.shared.recordPermission {
        case .granted: return .concedido
        case .denied: return .negado
        default: return .noPreguntado
        }
    }

    static func abrirAjustes() {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }

    /// Lo que pasa al tocar «Continuar» en la frase que explica el permiso: sale el aviso del sistema.
    func pedirPermiso() async {
        let concedido: Bool = await withCheckedContinuation { (continuacion: CheckedContinuation<Bool, Never>) in
            AVAudioApplication.requestRecordPermission { otorgado in
                continuacion.resume(returning: otorgado)
            }
        }
        if concedido {
            aviso = "Listo: mantén pulsado el micrófono para grabar"
        } else {
            dialogo = .negado
        }
    }

    // MARK: Grabar

    /// Se pulsó el micrófono. Con permiso graba; sin permiso (o sin haberlo pedido) explica antes.
    func alPresionar() {
        switch Self.permiso() {
        case .concedido: empezar()
        case .noPreguntado: dialogo = .explicar
        case .negado: dialogo = .negado
        }
    }

    /// Para VoiceOver y Control por botón, que no pueden mantener pulsado: empieza ya en manos libres.
    func iniciarBloqueada() {
        alPresionar()
        bloquear()
    }

    private func empezar() {
        guard fase == .reposo else { return }
        aviso = nil
        do {
            let sesion = AVAudioSession.sharedInstance()
            try sesion.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try sesion.setActive(true)
            let destino = FileManager.default.temporaryDirectory
                .appendingPathComponent("nota-de-voz-\(UUID().uuidString).m4a")
            let ajustes: [String: Any] = [
                AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                AVSampleRateKey: 16_000,
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: 32_000,
                AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
            ]
            let nueva = try AVAudioRecorder(url: destino, settings: ajustes)
            nueva.isMeteringEnabled = true
            let tope = Double(ChatV2Rules.maximoNotaMs) / 1000
            guard nueva.prepareToRecord(), nueva.record(forDuration: tope) else {
                throw ChatNotaError.noAbrio
            }
            grabadora = nueva
            fase = .grabando
            milisegundos = 0
            ondas = Array(repeating: 0.06, count: ChatV2Rules.barrasDeOnda)
            NxHaptics.tick()
            iniciarBucle()
        } catch {
            aviso = "No se pudo abrir el micrófono"
            liberarSesion()
        }
    }

    /// Manos libres: el dedo puede soltarse y se sigue grabando hasta «Enviar» o «Cancelar».
    func bloquear() {
        guard fase == .grabando else { return }
        fase = .bloqueada
        NxHaptics.impacto()
    }

    func cancelar() {
        guard fase != .reposo else { return }
        _ = terminar(enviar: false)
        NxHaptics.rechazo()
    }

    /// Detiene la grabación. Con `enviar` devuelve la nota lista para subir; menos de un segundo no es una nota.
    @discardableResult
    func terminar(enviar: Bool) -> ChatNotaGrabada? {
        guard fase != .reposo, let grabadora else { return nil }
        bucle?.cancel()
        bucle = nil
        // `currentTime` vuelve a cero al parar: se toma antes (o lo último que midió el reloj si ya se detuvo sola).
        let duracion = max(milisegundos, Int(grabadora.currentTime * 1000))
        grabadora.stop()
        let archivo = grabadora.url
        self.grabadora = nil
        fase = .reposo
        milisegundos = 0
        ondas = Array(repeating: 0.06, count: ChatV2Rules.barrasDeOnda)
        liberarSesion()
        guard enviar else {
            borrar(archivo)
            return nil
        }
        guard ChatV2Rules.debeEnviar(milisegundos: duracion) else {
            borrar(archivo)
            aviso = "Mantén pulsado para grabar y suelta para enviar"
            return nil
        }
        return ChatNotaGrabada(archivo: archivo, duracionMs: duracion)
    }

    private func iniciarBucle() {
        bucle?.cancel()
        bucle = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 80_000_000)
                guard let self, !Task.isCancelled else { return }
                self.actualizar()
            }
        }
    }

    private func actualizar() {
        guard let grabadora, fase != .reposo else { return }
        milisegundos = Int(grabadora.currentTime * 1000)
        grabadora.updateMeters()
        let nivel = ChatV2Rules.amplitud(decibeles: grabadora.averagePower(forChannel: 0))
        ondas = Array(ondas.dropFirst()) + [nivel]
        if !grabadora.isRecording {
            // Llegó al tope de dos minutos o el sistema la cortó (una llamada): lo grabado se manda.
            if let nota = terminar(enviar: true) { alAlcanzarTope?(nota) }
        }
    }

    private func liberarSesion() {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func borrar(_ archivo: URL) {
        try? FileManager.default.removeItem(at: archivo)
    }
}

// MARK: - Reproductor

/// Una nota de voz de un mensaje. El audio se baja una sola vez (con la sesión) y se reproduce desde un archivo
/// temporal; la velocidad (1×, 1.5×, 2×) usa `enableRate`.
@MainActor
final class ChatNotaReproductor: ObservableObject {
    enum Estado: Equatable {
        case lista, cargando, reproduciendo, pausa
        case error(String)
    }

    @Published private(set) var estado: Estado = .lista
    @Published private(set) var posicion: TimeInterval = 0
    @Published private(set) var duracion: TimeInterval = 0
    @Published private(set) var velocidad: Float = 1

    private var player: AVAudioPlayer?
    private var archivo: URL?
    private var bucle: Task<Void, Never>?
    /// Solo suena una nota a la vez.
    private static weak var sonando: ChatNotaReproductor?

    var avance: Double {
        duracion > 0 ? min(max(posicion / duracion, 0), 1) : 0
    }

    func alternar(url: String, nombre: String) {
        switch estado {
        case .reproduciendo:
            pausar()
        case .pausa:
            reanudar()
        case .cargando:
            break
        case .lista, .error:
            if player != nil { reanudar() } else { cargar(url: url, nombre: nombre) }
        }
    }

    func cambiarVelocidad() {
        velocidad = ChatV2Rules.siguienteVelocidad(velocidad)
        player?.rate = velocidad
        NxHaptics.tick()
    }

    func detener() {
        bucle?.cancel()
        bucle = nil
        player?.stop()
        player = nil
        if let archivo { try? FileManager.default.removeItem(at: archivo) }
        archivo = nil
        posicion = 0
        estado = .lista
    }

    private func cargar(url: String, nombre: String) {
        estado = .cargando
        Task { [weak self] in
            do {
                let datos = try await AuthenticatedAssetLoader.shared.data(for: url)
                guard let self else { return }
                try self.preparar(datos: datos, nombre: nombre)
                self.reanudar()
            } catch {
                guard let self else { return }
                self.estado = .error("No se pudo reproducir. Toca para reintentar.")
            }
        }
    }

    private func preparar(datos: Data, nombre: String) throws {
        let extensionDelNombre = (nombre as NSString).pathExtension.lowercased()
        let extensionDeArchivo = extensionDelNombre.isEmpty ? "m4a" : extensionDelNombre
        let destino = FileManager.default.temporaryDirectory
            .appendingPathComponent("nota-\(UUID().uuidString).\(extensionDeArchivo)")
        try datos.write(to: destino, options: .atomic)
        let nuevo = try AVAudioPlayer(contentsOf: destino)
        nuevo.enableRate = true
        nuevo.prepareToPlay()
        player = nuevo
        archivo = destino
        duracion = nuevo.duration
    }

    private func reanudar() {
        guard let player else { return }
        if let otro = Self.sonando, otro !== self { otro.pausar() }
        Self.sonando = self
        let sesion = AVAudioSession.sharedInstance()
        try? sesion.setCategory(.playback, mode: .default)
        try? sesion.setActive(true)
        player.rate = velocidad
        if player.play() {
            estado = .reproduciendo
            iniciarBucle()
        } else {
            estado = .error("No se pudo reproducir. Toca para reintentar.")
        }
    }

    private func pausar() {
        guard estado == .reproduciendo else { return }
        player?.pause()
        bucle?.cancel()
        bucle = nil
        estado = .pausa
    }

    private func iniciarBucle() {
        bucle?.cancel()
        bucle = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 100_000_000)
                guard let self, !Task.isCancelled else { return }
                self.actualizar()
            }
        }
    }

    private func actualizar() {
        guard let player else { return }
        posicion = player.currentTime
        if estado == .reproduciendo, !player.isPlaying {
            // Terminó: vuelve al principio, lista para otra vez.
            bucle?.cancel()
            bucle = nil
            player.currentTime = 0
            posicion = 0
            estado = .lista
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
}

// MARK: - Botón del micrófono

/// El micrófono del compositor: mantener = grabar; soltar = enviar; arriba = bloquear; izquierda = cancelar.
/// Con VoiceOver, tocar dos veces empieza una nota en manos libres.
struct ChatV2BotonMicrofono: View {
    @ObservedObject var grabador: ChatNotaGrabador
    let habilitado: Bool
    let onNota: (ChatNotaGrabada) -> Void

    @State private var iniciado = false

    private var enGrabacion: Bool { grabador.fase == .grabando }

    var body: some View {
        ZStack {
            Circle()
                .fill(enGrabacion ? NxColors.danger : (habilitado ? NxColors.brand : NxColors.sunken))
                .frame(width: 40, height: 40)
                .scaleEffect(enGrabacion ? 1.3 : 1)
            Image(systemName: "mic.fill")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(habilitado ? Color.white : NxColors.muted)
        }
        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
        .contentShape(Rectangle())
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { valor in
                    guard habilitado else { return }
                    if !iniciado {
                        iniciado = true
                        grabador.alPresionar()
                        return
                    }
                    guard grabador.fase == .grabando else { return }
                    let movimiento = ChatV2Rules.gesto(
                        izquierda: -valor.translation.width,
                        arriba: -valor.translation.height
                    )
                    switch movimiento {
                    case .seguir: break
                    case .bloquear: grabador.bloquear()
                    case .cancelar: grabador.cancelar()
                    }
                }
                .onEnded { _ in
                    let habiaEmpezado = iniciado
                    iniciado = false
                    guard habiaEmpezado, grabador.fase == .grabando else { return }
                    if let nota = grabador.terminar(enviar: true) {
                        onNota(nota)
                    }
                }
        )
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Nota de voz")
        .accessibilityHint("Mantén pulsado para grabar y suelta para enviar. Con VoiceOver, toca dos veces para grabar sin mantener.")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction {
            guard habilitado else { return }
            grabador.iniciarBloqueada()
        }
        .accessibilityIdentifier("chat-microfono")
    }
}

/// Enviar la nota de la grabación bloqueada (manos libres).
struct ChatV2BotonEnviarNota: View {
    @ObservedObject var grabador: ChatNotaGrabador
    let onNota: (ChatNotaGrabada) -> Void

    var body: some View {
        Button {
            if let nota = grabador.terminar(enviar: true) {
                NxHaptics.exito()
                onNota(nota)
            }
        } label: {
            Image(systemName: "paperplane.fill")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(Color.white)
                .frame(width: 40, height: 40)
                .background(NxColors.brand, in: Circle())
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Enviar la nota de voz")
        .accessibilityIdentifier("chat-nota-enviar")
    }
}

// MARK: - Barra de grabación

/// Lo que sustituye al campo de texto mientras se graba: punto rojo, reloj, onda en vivo y qué gesto hace qué.
struct ChatV2BarraGrabando: View {
    @ObservedObject var grabador: ChatNotaGrabador

    private var bloqueada: Bool { grabador.fase == .bloqueada }

    var body: some View {
        HStack(spacing: 10) {
            if bloqueada {
                Button {
                    grabador.cancelar()
                } label: {
                    Image(systemName: "trash")
                        .font(.system(size: 17, weight: .regular))
                        .foregroundStyle(NxColors.dangerText)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Cancelar la nota de voz")
                .accessibilityIdentifier("chat-nota-cancelar")
            }
            Circle()
                .fill(NxColors.danger)
                .frame(width: 10, height: 10)
                .accessibilityHidden(true)
            // El reloj no se anuncia cada segundo (crítica): VoiceOver oye «Grabando» una vez.
            Text(ChatV2Rules.reloj(milisegundos: grabador.milisegundos))
                .font(NxV2Type.cuerpoFuerte)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .accessibilityHidden(true)
            ChatV2Onda(alturas: grabador.ondas)
                .frame(height: 28)
                .accessibilityHidden(true)
            if !bloqueada {
                VStack(alignment: .trailing, spacing: 0) {
                    HStack(spacing: 4) {
                        Image(systemName: "lock")
                            .font(.system(size: 12, weight: .regular))
                        Text("Sube para bloquear")
                    }
                    Text("‹ Izquierda para cancelar")
                }
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .accessibilityHidden(true)
            }
        }
        .padding(.leading, bloqueada ? 0 : 14)
        .padding(.trailing, 8)
        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Grabando nota de voz")
        .accessibilityIdentifier("chat-nota-grabando")
    }
}

/// Onda de barras con la altura que dé cada una (0 a 1). Cada barra ocupa el mismo ancho. Con `avance` (0 a 1)
/// las barras ya escuchadas van en el color de marca y las demás en gris.
struct ChatV2Onda: View {
    let alturas: [CGFloat]
    var avance: Double? = nil
    var color: Color = NxColors.brand
    /// Las barras que faltan por sonar.
    var pendiente: Color = NxColors.muted.opacity(0.75)

    var body: some View {
        GeometryReader { geo in
            HStack(alignment: .center, spacing: 2) {
                ForEach(Array(alturas.enumerated()), id: \.offset) { indice, altura in
                    Capsule()
                        .fill(colorDeBarra(indice))
                        .frame(height: max(4, geo.size.height * min(max(altura, 0.06), 1)))
                }
            }
            .frame(maxHeight: .infinity)
        }
    }

    private func colorDeBarra(_ indice: Int) -> Color {
        guard let avance else { return color }
        let hecha = (Double(indice) + 1) / Double(max(alturas.count, 1)) <= avance
        return hecha ? color : pendiente
    }
}

// MARK: - Frase del permiso

/// «Para mandar notas de voz hace falta el micrófono» y, si está negado, cómo prenderlo.
struct ChatV2DialogoMicrofono: ViewModifier {
    @ObservedObject var grabador: ChatNotaGrabador

    private var visible: Binding<Bool> {
        Binding(
            get: { grabador.dialogo != nil },
            set: { nuevo in if !nuevo { grabador.dialogo = nil } }
        )
    }

    private var esNegado: Bool { grabador.dialogo == .negado }

    func body(content: Content) -> some View {
        content.alert(esNegado ? "Micrófono apagado" : "Notas de voz", isPresented: visible) {
            if esNegado {
                Button("Abrir Ajustes") { ChatNotaGrabador.abrirAjustes() }
                Button("Ahora no", role: .cancel) {}
            } else {
                Button("Continuar") { Task { await grabador.pedirPermiso() } }
                Button("Ahora no", role: .cancel) {}
            }
        } message: {
            Text(esNegado
                 ? "NEXARA no tiene permiso para usar el micrófono. Puedes activarlo en Ajustes para mandar notas de voz."
                 : "Para mandar una nota de voz, NEXARA necesita usar el micrófono. Solo graba mientras mantienes pulsado el botón.")
        }
    }
}

// MARK: - Reproductor dentro de la burbuja

/// La nota de voz de un mensaje: reproducir/pausar, onda con el avance, duración y velocidad 1×/1.5×/2×.
struct ChatNotaDeVozReproductor: View {
    let url: String
    let nombre: String
    let propia: Bool
    /// `duracionMs` del mensaje (lo que guardó el API). Si es `nil` (notas de antes) se lee del nombre del archivo.
    var duracionMs: Int? = nil
    /// El menú de mantener pulsado del mensaje está abierto: reproducir y velocidad ignoran el toque (`ChatMenuGuarda`).
    var bloqueada: Bool = false

    @StateObject private var repro = ChatNotaReproductor()

    private var onda: [CGFloat] {
        // Un `data:` (el demo) es larguísimo: la onda sale del nombre.
        let semilla = url.hasPrefix("data:") ? nombre : url
        return ChatV2Rules.ondaDeAdorno(semilla: semilla, barras: ChatV2Rules.barrasDeOnda)
    }

    private var anunciada: Int? { ChatV2Rules.duracionDeNota(duracionMs: duracionMs, nombre: nombre) }

    private var textoDeTiempo: String {
        switch repro.estado {
        case .error(let mensaje):
            return mensaje
        case .reproduciendo, .pausa:
            let total = repro.duracion > 0 ? Int(repro.duracion * 1000) : (anunciada ?? 0)
            return "\(ChatV2Rules.reloj(milisegundos: Int(repro.posicion * 1000))) / \(ChatV2Rules.reloj(milisegundos: total))"
        default:
            // Antes de reproducir manda la duración que guardó el API; sin ella, el nombre o el audio ya bajado.
            if let anunciada { return ChatV2Rules.reloj(milisegundos: anunciada) }
            if repro.duracion > 0 { return ChatV2Rules.reloj(milisegundos: Int(repro.duracion * 1000)) }
            return "Nota de voz"
        }
    }

    private var etiquetaDeAccion: String {
        switch repro.estado {
        case .reproduciendo: return "Pausar nota de voz"
        case .cargando: return "Cargando nota de voz"
        default: return "Reproducir nota de voz"
        }
    }

    private var hayError: Bool {
        if case .error = repro.estado { return true }
        return false
    }

    var body: some View {
        HStack(spacing: 8) {
            Button {
                if bloqueada { return }
                repro.alternar(url: url, nombre: nombre)
            } label: {
                ZStack {
                    // En mi burbuja (verde lleno) el botón se invierte: disco blanco con el ícono verde.
                    Circle().fill(propia ? Color.white : NxColors.brand).frame(width: 40, height: 40)
                    if repro.estado == .cargando {
                        ProgressView().controlSize(.small).tint(propia ? ChatColores.burbujaPropia : Color.white)
                    } else {
                        Image(systemName: repro.estado == .reproduciendo ? "pause.fill" : "play.fill")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(propia ? ChatColores.burbujaPropia : Color.white)
                    }
                }
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(etiquetaDeAccion)
            .accessibilityValue(textoDeTiempo)
            .accessibilityIdentifier("chat-nota-reproducir")

            VStack(alignment: .leading, spacing: 2) {
                ChatV2Onda(
                    alturas: onda,
                    avance: repro.avance,
                    color: propia ? Color.white : NxColors.brand,
                    pendiente: propia ? Color.white.opacity(0.4) : NxColors.muted.opacity(0.75)
                )
                    .frame(height: 24)
                    .accessibilityHidden(true)
                Text(textoDeTiempo)
                    .font(NxV2Type.nota)
                    .monospacedDigit()
                    .foregroundStyle(hayError && !propia ? NxColors.dangerText : (propia ? ChatColores.metaPropia : NxColors.fg2))
                    .lineLimit(2)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Button {
                if bloqueada { return }
                repro.cambiarVelocidad()
            } label: {
                Text(ChatV2Rules.textoDeVelocidad(repro.velocidad))
                    .font(NxV2Type.notaFuerte)
                    .monospacedDigit()
                    .foregroundStyle(propia ? Color.white : NxColors.brandText)
                    .padding(.horizontal, 8)
                    .frame(minWidth: 40, minHeight: 28)
                    .background(propia ? Color.white.opacity(0.18) : NxColors.surface.opacity(0.7), in: Capsule())
                    .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Velocidad \(ChatV2Rules.textoDeVelocidad(repro.velocidad))")
            .accessibilityHint("Cambia entre 1×, 1.5× y 2×")
            .accessibilityIdentifier("chat-nota-velocidad")
        }
        .frame(minHeight: NxMetrics.minTap)
        .onDisappear { repro.detener() }
    }
}
