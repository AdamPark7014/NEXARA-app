import SwiftUI
import AVFoundation
import UIKit

/// Lo que entrega la grabación de la vuelta: el archivo, cuándo empezó y dónde (si hubo GPS). La duración exacta la
/// lee quien lo recibe del propio archivo (`CuadrosVuelta.duracionSeg`).
struct GrabacionVuelta {
    let archivo: URL
    let inicio: Date
    let coords: DeviceCoords?
}

// MARK: - Sesión de cámara de video

/// `AVCaptureSession` con salida de video y SIN entrada de audio (no se graban conversaciones): 720p, vertical,
/// unos 2.5 Mbps. Una vuelta de 20 s pesa unos 6 MB y sube aun con señal floja. Toda la configuración corre en una
/// cola propia; lo que ve la interfaz se publica en el hilo principal.
final class VueltaCamaraControlador: NSObject, ObservableObject, AVCaptureFileOutputRecordingDelegate {
    @Published private(set) var lista = false
    @Published private(set) var grabando = false
    @Published private(set) var transcurridoSeg: Double = 0
    @Published private(set) var error: String?

    let session = AVCaptureSession()
    /// Quién recibe la grabación cuando termina; `nil` si falló o se descartó.
    var alTerminar: ((GrabacionVuelta?) -> Void)?

    private let salida = AVCaptureMovieFileOutput()
    private let cola = DispatchQueue(label: "mx.nexara.camera.vuelta")
    private var configurada = false
    private var inicio: Date?
    private var coordsDeLaVuelta: DeviceCoords?
    private var descartar = false
    private var reloj: Task<Void, Never>?

    static let mensajePermiso = "Da permiso de cámara en Ajustes › NEXARA para grabar la vuelta."

    // MARK: Preparar

    func preparar() {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            arrancar()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] concedido in
                if concedido {
                    self?.arrancar()
                } else {
                    self?.publicar(error: VueltaCamaraControlador.mensajePermiso)
                }
            }
        default:
            publicar(error: VueltaCamaraControlador.mensajePermiso)
        }
    }

    /// Apaga la cámara al salir de la pantalla.
    func apagar() {
        reloj?.cancel()
        cola.async { [session] in
            if session.isRunning { session.stopRunning() }
        }
    }

    private func arrancar() {
        cola.async { [weak self] in
            guard let self else { return }
            if !self.configurada { self.configurar() }
            if self.configurada, !self.session.isRunning {
                self.session.startRunning()
            }
            let preparada = self.configurada
            DispatchQueue.main.async { self.lista = preparada }
        }
    }

    /// Solo desde `cola`.
    private func configurar() {
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        if session.canSetSessionPreset(.hd1280x720) {
            session.sessionPreset = .hd1280x720
        }
        guard let dispositivo = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let entrada = try? AVCaptureDeviceInput(device: dispositivo),
              session.canAddInput(entrada),
              session.canAddOutput(salida) else {
            publicar(error: "No hay cámara disponible en este dispositivo.")
            return
        }
        session.addInput(entrada)
        session.addOutput(salida)
        // Tope duro por si el reloj de la pantalla se atrasa: la API acepta hasta 21 s.
        salida.maxRecordedDuration = CMTime(
            seconds: Double(CapturaGuiadaRules.duracionMaxSeg) + 0.8,
            preferredTimescale: 600
        )
        if let conexion = salida.connection(with: .video) {
            // Vertical, como el resto de la app.
            if conexion.isVideoRotationAngleSupported(90) {
                conexion.videoRotationAngle = 90
            }
            if conexion.isVideoStabilizationSupported {
                conexion.preferredVideoStabilizationMode = .auto
            }
            if salida.availableVideoCodecTypes.contains(.h264) {
                let compresion: [String: Any] = [AVVideoAverageBitRateKey: CapturaGuiadaRules.videoBitsPorSegundo]
                let ajustes: [String: Any] = [
                    AVVideoCodecKey: AVVideoCodecType.h264.rawValue,
                    AVVideoCompressionPropertiesKey: compresion,
                ]
                salida.setOutputSettings(ajustes, for: conexion)
            }
        }
        configurada = true
    }

    // MARK: Grabar

    func empezar(coords: DeviceCoords?) {
        guard lista, !grabando else { return }
        coordsDeLaVuelta = coords
        descartar = false
        error = nil
        let destino = FileManager.default.temporaryDirectory
            .appendingPathComponent("vuelta-\(UUID().uuidString)")
            .appendingPathExtension("mov")
        let angulo = Thread.isMainThread ? MainActor.assumeIsolated { NxGiroCamara.actual } : 90
        cola.async { [weak self] in
            guard let self, self.session.isRunning, !self.salida.isRecording else { return }
            // El video sale derecho aunque la pantalla esté en horizontal.
            NxGiroCamara.aplicar(angulo, a: self.salida.connection(with: .video))
            self.salida.startRecording(to: destino, recordingDelegate: self)
        }
    }

    func detener() {
        cola.async { [weak self] in
            guard let self, self.salida.isRecording else { return }
            self.salida.stopRecording()
        }
    }

    /// Cancelar tira lo grabado: nadie recibe nada.
    func cancelar() {
        descartar = true
        alTerminar = nil
        reloj?.cancel()
        cola.async { [weak self] in
            guard let self else { return }
            if self.salida.isRecording { self.salida.stopRecording() }
        }
    }

    private func arrancarReloj() {
        reloj?.cancel()
        reloj = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 200_000_000)
                guard let self, self.grabando, let comienzo = self.inicio else { return }
                self.transcurridoSeg = Date().timeIntervalSince(comienzo)
                if CapturaGuiadaFlujoRules.debeDetenerse(transcurridoSeg: self.transcurridoSeg) {
                    self.detener()
                    return
                }
            }
        }
    }

    private func publicar(error mensaje: String) {
        DispatchQueue.main.async { [weak self] in
            self?.error = mensaje
            self?.lista = false
        }
    }

    // MARK: AVCaptureFileOutputRecordingDelegate

    func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL, from connections: [AVCaptureConnection]) {
        DispatchQueue.main.async {
            self.inicio = Date()
            self.transcurridoSeg = 0
            self.grabando = true
            self.arrancarReloj()
        }
    }

    func fileOutput(
        _ output: AVCaptureFileOutput,
        didFinishRecordingTo outputFileURL: URL,
        from connections: [AVCaptureConnection],
        error: Error?
    ) {
        // Un tope de duración o de espacio también entrega el archivo con un «error» que dice que sí terminó bien.
        var terminoBien = error == nil
        if let error {
            let info = (error as NSError).userInfo
            terminoBien = (info[AVErrorRecordingSuccessfullyFinishedKey] as? Bool) == true
        }
        DispatchQueue.main.async {
            self.reloj?.cancel()
            self.grabando = false
            if self.descartar {
                try? FileManager.default.removeItem(at: outputFileURL)
                return
            }
            let receptor = self.alTerminar
            self.alTerminar = nil
            if terminoBien {
                receptor?(GrabacionVuelta(archivo: outputFileURL, inicio: self.inicio ?? Date(), coords: self.coordsDeLaVuelta))
            } else {
                try? FileManager.default.removeItem(at: outputFileURL)
                self.error = "No se pudo guardar el video. Vuelve a grabar la vuelta."
                receptor?(nil)
            }
        }
    }
}

// MARK: - Pantalla del grabador

/// La vuelta completa en video (paso 1 de la captura guiada): cámara en vivo y sin audio, de 10 a 20 segundos. No se
/// puede detener antes del mínimo y se detiene sola en el máximo. Nunca de la galería: el servidor rechaza un
/// video sin la hora de la grabación. «Cancelar» descarta lo grabado.
struct VueltaVideoView: View {
    let onGrabada: (GrabacionVuelta) -> Void
    let onCancel: () -> Void

    @StateObject private var camara = VueltaCamaraControlador()
    @State private var coords: DeviceCoords?

    private var instruccion: String { CapturaGuiadaRules.pasos[0].instruccion }

    var body: some View {
        ZStack {
            NxTokens.Dark.bg.ignoresSafeArea()
            CameraPreview(session: camara.session)
                .ignoresSafeArea()
            VStack(spacing: 12) {
                barraSuperior
                if let error = camara.error {
                    aviso(error)
                    if error == VueltaCamaraControlador.mensajePermiso { NxAbrirAjustesOscuro() }
                }
                Spacer()
                pie
            }
        }
        .onAppear {
            camara.alTerminar = { grabacion in
                if let grabacion { onGrabada(grabacion) }
            }
            camara.preparar()
        }
        .onDisappear { camara.apagar() }
        // El permiso de ubicación se pide al abrir, no a media vuelta.
        .task { coords = await DeviceLocation.shared.current() }
    }

    private var barraSuperior: some View {
        HStack {
            Button {
                camara.cancelar()
                onCancel()
            } label: {
                Text("Cancelar")
                    .font(NxType.labelLarge)
                    .foregroundStyle(NxTokens.Dark.fg)
                    .padding(.horizontal, 14)
                    .frame(minHeight: NxMetrics.minTap)
                    .background(NxTokens.Dark.bg.opacity(0.6), in: Capsule())
            }
            .buttonStyle(.plain)
            Spacer()
            Text("Vuelta completa")
                .font(NxType.labelLarge)
                .foregroundStyle(NxTokens.Dark.fg)
                .padding(.horizontal, 14)
                .frame(minHeight: NxMetrics.minTap)
                .background(NxTokens.Dark.bg.opacity(0.6), in: Capsule())
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 8)
    }

    private func aviso(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxTokens.Dark.fg)
            .multilineTextAlignment(.center)
            .padding(12)
            .background(NxColors.danger, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .padding(.horizontal, NxSpacing.screenH)
    }

    private var pie: some View {
        VStack(spacing: 14) {
            if camara.grabando {
                VStack(spacing: 8) {
                    Text(CapturaGuiadaFlujoRules.relojTexto(transcurridoSeg: camara.transcurridoSeg))
                        .font(NxFont.fijo(size: 22, weight: .bold).monospacedDigit())
                        .foregroundStyle(NxTokens.Dark.fg)
                    NxProgressBar(
                        valor: min(camara.transcurridoSeg / Double(CapturaGuiadaRules.duracionMaxSeg), 1),
                        tint: NxColors.danger,
                        mostrarNumero: false
                    )
                    .padding(.horizontal, 48)
                    Text(CapturaGuiadaFlujoRules.pistaGrabando(transcurridoSeg: camara.transcurridoSeg))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxTokens.Dark.fg)
                }
                .padding(12)
                .background(NxTokens.Dark.bg.opacity(0.6), in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            } else {
                Text(instruccion)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxTokens.Dark.fg)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(12)
                    .background(NxTokens.Dark.bg.opacity(0.6), in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                Text("Sin audio: no se graban conversaciones.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxTokens.Dark.fg2)
            }
            botonGrabar
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.bottom, 24)
    }

    /// Empezar (círculo) o detener (cuadro). Antes del mínimo no se puede detener y la pista de arriba dice cuánto falta.
    private var botonGrabar: some View {
        let puedeDetener = CapturaGuiadaFlujoRules.puedeDetener(transcurridoSeg: camara.transcurridoSeg)
        let activo = camara.grabando ? puedeDetener : camara.lista
        return Button {
            if camara.grabando {
                camara.detener()
            } else {
                camara.empezar(coords: coords)
            }
        } label: {
            ZStack {
                Circle()
                    .stroke(NxTokens.Dark.fg.opacity(0.8), lineWidth: 4)
                    .frame(width: 86, height: 86)
                if camara.grabando {
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .fill(NxColors.danger)
                        .frame(width: 34, height: 34)
                } else {
                    Circle()
                        .fill(NxColors.danger)
                        .frame(width: 66, height: 66)
                }
            }
            .frame(width: 96, height: 96)
            .contentShape(Circle())
            .opacity(activo ? 1 : 0.45)
        }
        .buttonStyle(.plain)
        .disabled(!activo)
        .accessibilityLabel(camara.grabando ? "Detener la grabación" : "Empezar a grabar la vuelta")
        .accessibilityHint(camara.grabando && !puedeDetener ? "Todavía faltan segundos para poder detenerla" : "")
    }
}
