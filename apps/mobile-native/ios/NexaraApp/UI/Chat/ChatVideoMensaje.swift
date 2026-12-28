import AVFoundation
import SwiftUI
import UIKit

/// Un mensaje de video recién grabado, listo para subir.
struct ChatVideoGrabado: Equatable {
    let archivo: URL
    let duracionMs: Int
}

// MARK: - El video dentro del círculo

final class ChatCapaDeVideo: UIView {
    override static var layerClass: AnyClass { AVPlayerLayer.self }
    var capa: AVPlayerLayer { layer as! AVPlayerLayer }
}

struct ChatVideoEnCirculo: UIViewRepresentable {
    let player: AVPlayer

    func makeUIView(context: Context) -> ChatCapaDeVideo {
        let vista = ChatCapaDeVideo()
        vista.capa.videoGravity = .resizeAspectFill
        vista.capa.player = player
        return vista
    }

    func updateUIView(_ vista: ChatCapaDeVideo, context: Context) {
        if vista.capa.player !== player { vista.capa.player = player }
    }
}

/// Un mensaje de video en la burbuja: redondo; se toca para verlo con sonido y se vuelve a tocar para pararlo.
struct ChatVideoRedondo: View {
    private enum Estado { case quieto, cargando, andando, pausa, error }

    let url: String
    let nombre: String
    let duracionMs: Int?
    let propia: Bool
    /// El menú de mantener pulsado está abierto: el toque no hace nada (`ChatMenuGuarda`).
    var bloqueado = false

    @State private var estado = Estado.quieto
    @State private var player: AVPlayer?
    @State private var archivo: URL?

    private var dura: String? { duracionMs.map { ChatV2Rules.reloj(milisegundos: $0) } }
    private var tono: Color { propia ? ChatColores.metaPropia : NxColors.fg2 }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Button {
                if !bloqueado { tocar() }
            } label: {
                ZStack {
                    Circle().fill(NxTokens.Dark.bg)
                    if let player { ChatVideoEnCirculo(player: player).allowsHitTesting(false) }
                    if estado == .cargando {
                        ProgressView().tint(.white)
                    } else if estado != .andando {
                        Image(systemName: "play.fill")
                            .font(.system(size: 22, weight: .semibold))
                            .foregroundStyle(Color.white)
                            .frame(width: 52, height: 52)
                            .background(Color.black.opacity(0.55), in: Circle())
                    }
                }
                .frame(width: 208, height: 208)
                .clipShape(Circle())
                .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Mensaje de video" + (dura.map { ", dura \($0)" } ?? ""))
            .accessibilityHint(estado == .andando ? "Pausar" : "Ver")
            .accessibilityIdentifier("chat-video")
            if estado == .error {
                Text("No se pudo ver; toca para reintentar").font(NxV2Type.nota).foregroundStyle(tono)
            } else if let dura {
                Label(dura, systemImage: "video").font(NxV2Type.nota).monospacedDigit().foregroundStyle(tono).accessibilityHidden(true)
            }
        }
        .task(id: url) {
            // Un video corto se baja solo: así se ve su primer cuadro.
            if let duracionMs, duracionMs <= ChatMedios.videoSoloMs { _ = await preparar() }
        }
        .onReceive(NotificationCenter.default.publisher(for: AVPlayerItem.didPlayToEndTimeNotification)) { aviso in
            guard let item = aviso.object as? AVPlayerItem, item === player?.currentItem else { return }
            player?.seek(to: .zero)
            estado = .quieto
        }
        .onDisappear {
            player?.pause()
            player = nil
            estado = .quieto
            if let archivo { try? FileManager.default.removeItem(at: archivo) }
            archivo = nil
        }
    }

    private func tocar() {
        switch estado {
        case .cargando: return
        case .andando:
            player?.pause()
            estado = .pausa
        case .pausa: reproducir()
        case .quieto, .error:
            estado = .cargando
            Task {
                let listo = await preparar()
                guard estado == .cargando else { return }
                if listo { reproducir() } else { estado = .error }
            }
        }
    }

    private func reproducir() {
        let sesion = AVAudioSession.sharedInstance()
        try? sesion.setCategory(.playback, mode: .default)
        try? sesion.setActive(true)
        player?.play()
        estado = .andando
    }

    /// Baja el video con la sesión y lo deja en un archivo: `AVPlayer` no manda el permiso del servidor.
    private func preparar() async -> Bool {
        if player != nil { return true }
        guard let datos = try? await AuthenticatedAssetLoader.shared.data(for: url), !Task.isCancelled else { return false }
        if player != nil { return true }
        let ext = (nombre as NSString).pathExtension.lowercased()
        let destino = FileManager.default.temporaryDirectory
            .appendingPathComponent("video-\(UUID().uuidString).\(ext.isEmpty ? "mp4" : ext)")
        guard (try? datos.write(to: destino, options: .atomic)) != nil else { return false }
        let recurso = AVURLAsset(url: destino)
        // Un video que este iPhone no sabe leer (WebM de algunos navegadores) se dice, no se queda en negro.
        guard (try? await recurso.load(.isPlayable)) == true, !Task.isCancelled else {
            try? FileManager.default.removeItem(at: destino)
            return false
        }
        archivo = destino
        player = AVPlayer(playerItem: AVPlayerItem(asset: recurso))
        return true
    }
}

// MARK: - Grabar

/// Cámara con micrófono para un mensaje de video: 480p, unos 1.2 Mbps, hasta un minuto. La sesión se configura en su propia
/// cola; lo que ve la pantalla se publica en el hilo principal.
final class ChatVideoCamara: NSObject, ObservableObject, AVCaptureFileOutputRecordingDelegate {
    @Published private(set) var lista = false
    @Published private(set) var grabando = false
    @Published private(set) var transcurridoSeg: Double = 0
    @Published private(set) var sinPermiso = false
    @Published var error: String?
    @Published var hecho: ChatVideoGrabado?

    let session = AVCaptureSession()
    private let salida = AVCaptureMovieFileOutput()
    private let cola = DispatchQueue(label: "mx.nexara.chat.video")
    /// Solo desde `cola`.
    private var frontal = true
    private var entradaDeVideo: AVCaptureDeviceInput?
    /// Solo desde el hilo principal.
    private var empezarSolo = true
    private var cerrada = false
    private var reloj: Task<Void, Never>?

    func preparar() {
        Task { @MainActor [weak self] in
            var permitido = await AVCaptureDevice.requestAccess(for: .video)
            if permitido { permitido = await AVCaptureDevice.requestAccess(for: .audio) }
            guard let self, !self.cerrada else { return }
            self.sinPermiso = !permitido
            if permitido { self.arrancar() }
        }
    }

    private func arrancar() {
        cola.async { [weak self] in
            guard let self else { return }
            let lista = self.entradaDeVideo != nil || self.configurar()
            if lista, !self.session.isRunning { self.session.startRunning() }
            DispatchQueue.main.async {
                guard !self.cerrada else { return }
                self.lista = lista
                if !lista { self.error = "No hay cámara disponible en este teléfono." }
                if lista, self.empezarSolo {
                    self.empezarSolo = false
                    self.empezar()
                }
            }
        }
    }

    /// Solo desde `cola`.
    private func configurar() -> Bool {
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        if session.canSetSessionPreset(.vga640x480) { session.sessionPreset = .vga640x480 }
        guard let microfono = AVCaptureDevice.default(for: .audio),
              let audio = try? AVCaptureDeviceInput(device: microfono),
              session.canAddInput(audio), session.canAddOutput(salida),
              let camara = ponerCamara(frontal: frontal) else { return false }
        session.addInput(audio)
        session.addOutput(salida)
        entradaDeVideo = camara
        salida.maxRecordedDuration = CMTime(seconds: ChatMedios.videoMaxSeg, preferredTimescale: 600)
        return true
    }

    /// Solo desde `cola`, con la configuración abierta.
    private func ponerCamara(frontal: Bool) -> AVCaptureDeviceInput? {
        guard let dispositivo = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: frontal ? .front : .back),
              let entrada = try? AVCaptureDeviceInput(device: dispositivo), session.canAddInput(entrada) else { return nil }
        session.addInput(entrada)
        return entrada
    }

    func cambiarCamara() {
        guard lista, !grabando else { return }
        cola.async { [weak self] in
            guard let self, let anterior = self.entradaDeVideo else { return }
            self.session.beginConfiguration()
            self.session.removeInput(anterior)
            if let nueva = self.ponerCamara(frontal: !self.frontal) {
                self.entradaDeVideo = nueva
                self.frontal.toggle()
            } else {
                // Sin la otra cámara se queda la que estaba.
                self.session.addInput(anterior)
            }
            self.session.commitConfiguration()
        }
    }

    func empezar() {
        guard lista, !grabando, hecho == nil else { return }
        error = nil
        let destino = FileManager.default.temporaryDirectory.appendingPathComponent("grabado-\(UUID().uuidString).mov")
        let angulo = Thread.isMainThread ? MainActor.assumeIsolated { NxGiroCamara.actual } : 90
        cola.async { [weak self] in
            guard let self, self.session.isRunning, !self.salida.isRecording else { return }
            if let conexion = self.salida.connection(with: .video) {
                NxGiroCamara.aplicar(angulo, a: conexion)
                if self.salida.availableVideoCodecTypes.contains(.h264) {
                    let compresion: [String: Any] = [AVVideoAverageBitRateKey: 1_200_000]
                    let ajustes: [String: Any] = [
                        AVVideoCodecKey: AVVideoCodecType.h264.rawValue,
                        AVVideoCompressionPropertiesKey: compresion,
                    ]
                    self.salida.setOutputSettings(ajustes, for: conexion)
                }
            }
            self.salida.startRecording(to: destino, recordingDelegate: self)
        }
    }

    func terminar() {
        cola.async { [weak self] in
            guard let self, self.salida.isRecording else { return }
            self.salida.stopRecording()
        }
    }

    func repetir() {
        if let hecho { try? FileManager.default.removeItem(at: hecho.archivo) }
        hecho = nil
        transcurridoSeg = 0
        error = nil
    }

    /// Al salir: apaga la cámara y tira lo que no se mandó.
    func cerrar(conservar: Bool) {
        cerrada = true
        reloj?.cancel()
        if !conservar, let hecho { try? FileManager.default.removeItem(at: hecho.archivo) }
        cola.async { [salida, session] in
            if salida.isRecording { salida.stopRecording() }
            if session.isRunning { session.stopRunning() }
        }
    }

    func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL, from connections: [AVCaptureConnection]) {
        DispatchQueue.main.async {
            self.transcurridoSeg = 0
            self.grabando = true
            let inicio = Date()
            self.reloj?.cancel()
            self.reloj = Task { @MainActor [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(nanoseconds: 200_000_000)
                    guard let self, self.grabando else { return }
                    self.transcurridoSeg = min(Date().timeIntervalSince(inicio), ChatMedios.videoMaxSeg)
                }
            }
        }
    }

    func fileOutput(
        _ output: AVCaptureFileOutput,
        didFinishRecordingTo outputFileURL: URL,
        from connections: [AVCaptureConnection],
        error: Error?
    ) {
        // Llegar al minuto también entrega el archivo, con un «error» que dice que sí terminó bien.
        let info = (error as NSError?)?.userInfo
        let completo = error == nil || (info?[AVErrorRecordingSuccessfullyFinishedKey] as? Bool) == true
        Task { @MainActor in
            self.reloj?.cancel()
            defer { try? FileManager.default.removeItem(at: outputFileURL) }
            guard !self.cerrada else { return }
            guard completo else {
                self.grabando = false
                self.error = "No se pudo grabar. Intenta de nuevo."
                return
            }
            let recurso = AVURLAsset(url: outputFileURL)
            let segundos = ((try? await recurso.load(.duration)) ?? .zero).seconds
            guard segundos >= 0.7 else {
                self.grabando = false
                self.error = "Quedó muy corto. Graba de nuevo."
                return
            }
            let mp4 = await Self.comoMp4(recurso)
            self.grabando = false
            guard !self.cerrada else {
                if let mp4 { try? FileManager.default.removeItem(at: mp4) }
                return
            }
            if let mp4 {
                self.hecho = ChatVideoGrabado(archivo: mp4, duracionMs: min(Int(segundos * 1000), Int(ChatMedios.videoMaxSeg * 1000)))
            } else {
                self.error = "No se pudo guardar el video. Graba de nuevo."
            }
        }
    }

    /// El iPhone graba en MOV; se pasa a MP4 sin volver a comprimir para que Android y los navegadores lo abran.
    private static func comoMp4(_ recurso: AVURLAsset) async -> URL? {
        guard let exportador = AVAssetExportSession(asset: recurso, presetName: AVAssetExportPresetPassthrough) else { return nil }
        let destino = FileManager.default.temporaryDirectory.appendingPathComponent("mensaje-\(UUID().uuidString).mp4")
        exportador.outputURL = destino
        exportador.outputFileType = .mp4
        exportador.shouldOptimizeForNetworkUse = true
        await exportador.export()
        if exportador.status == .completed { return destino }
        try? FileManager.default.removeItem(at: destino)
        return nil
    }
}

/// Mensaje de video: se abre al mantener apretada la cámara y empieza a grabar en cuanto está lista (hasta un minuto). Al
/// terminar se ve antes de mandarlo. Salirse borra lo grabado.
struct ChatGrabarVideoView: View {
    let onEnviar: (ChatVideoGrabado) -> Void
    @Environment(\.dismiss) private var dismiss
    @StateObject private var camara = ChatVideoCamara()
    @State private var player: AVPlayer?
    @State private var enviado = false

    private var texto: String {
        let ms = camara.hecho?.duracionMs ?? Int(camara.transcurridoSeg * 1000)
        return "\(ChatV2Rules.reloj(milisegundos: ms)) de \(ChatV2Rules.reloj(milisegundos: Int(ChatMedios.videoMaxSeg * 1000)))"
    }

    var body: some View {
        ZStack {
            NxTokens.Dark.bg.ignoresSafeArea()
            VStack(spacing: 14) {
                Text("Mensaje de video").font(NxType.titleMedium).foregroundStyle(NxTokens.Dark.fg).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                if camara.sinPermiso { permiso } else { circulo }
                Spacer(minLength: 0)
                if camara.grabando || camara.hecho != nil {
                    Text(texto).font(NxType.titleMedium).monospacedDigit().foregroundStyle(NxTokens.Dark.fg)
                }
                if camara.grabando {
                    ProgressView(value: camara.transcurridoSeg, total: ChatMedios.videoMaxSeg).tint(NxColors.brand).accessibilityHidden(true)
                }
                if let error = camara.error {
                    Text(error).font(NxType.bodyMedium).foregroundStyle(NxTokens.Dark.fg).multilineTextAlignment(.center)
                }
                principal
                secundarios
            }
            .padding(16)
        }
        .preferredColorScheme(.dark)
        .onAppear { camara.preparar() }
        .onDisappear {
            player?.pause()
            camara.cerrar(conservar: enviado)
        }
        .onChange(of: camara.hecho) { _, hecho in
            player?.pause()
            player = hecho.map { AVPlayer(url: $0.archivo) }
            player?.play()
        }
        // Se repite solo: se ve cuantas veces se quiera antes de mandarlo.
        .onReceive(NotificationCenter.default.publisher(for: AVPlayerItem.didPlayToEndTimeNotification)) { aviso in
            guard let item = aviso.object as? AVPlayerItem, item === player?.currentItem else { return }
            player?.seek(to: .zero)
            player?.play()
        }
    }

    private var circulo: some View {
        ZStack {
            Circle().fill(Color.black)
            if let player, camara.hecho != nil {
                ChatVideoEnCirculo(player: player)
            } else {
                CameraPreview(session: camara.session)
                if !camara.lista && camara.error == nil {
                    Text("Abriendo la cámara…").font(NxType.bodyMedium).foregroundStyle(Color.white)
                }
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .frame(maxWidth: 420)
        .clipShape(Circle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(camara.hecho != nil ? "Tu mensaje de video" : (camara.grabando ? "Grabando" : "Cámara"))
    }

    private var permiso: some View {
        VStack(spacing: 14) {
            Text("El permiso de cámara o de micrófono está negado. Actívalo en Ajustes para grabar.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxTokens.Dark.fg)
                .multilineTextAlignment(.center)
            NxAbrirAjustesOscuro()
        }
    }

    @ViewBuilder
    private var principal: some View {
        if let hecho = camara.hecho {
            boton("Enviar", id: "chat-video-enviar") {
                enviado = true
                onEnviar(hecho)
                dismiss()
            }
        } else if camara.grabando {
            boton("Terminar", id: "chat-video-terminar") { camara.terminar() }
        } else if !camara.sinPermiso {
            boton("Grabar", id: "chat-video-grabar") { camara.empezar() }
                .disabled(!camara.lista)
                .opacity(camara.lista ? 1 : 0.5)
        }
    }

    private func boton(_ titulo: String, id: String, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            Text(titulo)
                .font(NxType.titleMedium)
                .foregroundStyle(Color.white)
                .frame(maxWidth: .infinity, minHeight: 56)
                .background(NxColors.brand, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
    }

    private var secundarios: some View {
        HStack(spacing: 24) {
            Button("Cancelar") { dismiss() }.foregroundStyle(NxTokens.Dark.fg2)
            if camara.hecho != nil {
                Button("Repetir") { camara.repetir() }.foregroundStyle(NxTokens.Dark.fg)
            } else if !camara.grabando && camara.lista {
                Button("Cambiar de cámara") { camara.cambiarCamara() }.foregroundStyle(NxTokens.Dark.fg)
            }
        }
        .font(NxType.labelLarge)
        .buttonStyle(.plain)
        .frame(minHeight: NxMetrics.minTap)
    }
}
