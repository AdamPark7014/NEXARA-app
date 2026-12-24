import AVFoundation
import UIKit

// Grabadora de juntas (Adam, 20-12-2026: «grabar reuniones… como en la web»). Graba con `AVAudioRecorder` (AAC en m4a,
// mono, 16 kHz: voz) y entrega el audio en partes de ~20 s, cada una en su propio archivo, igual que la web con
// `MediaRecorder`. Cada parte se guarda en una carpeta del teléfono (`Application Support/ReunionesGrabacion/<reunión>`) con
// todo lo que hace falta para subirla otra vez en su nombre (`GrabacionReglas.nombreDeParte`): si no hay señal, o la app se
// cierra, no se pierde nada.
//
// El tiempo de cada parte se mide con el reloj del sistema (`systemUptime`) y no con `currentTime` de la grabadora, que
// se reinicia al cortarse. Las pausas no cuentan: `inicioMs` de cada parte es lo realmente grabado antes de ella.
//
// Esta clase solo graba; subir, reintentar y concluir es de `MotorGrabacionReunion`.

enum PermisoMicrofonoReunion: Equatable {
    case noPreguntado, concedido, negado
}

enum ErrorGrabadoraReunion: Error {
    case noPudoAbrirMicrofono
}

@MainActor
final class GrabadoraReunion: NSObject {
    /// Una parte ya cerrada y guardada en disco.
    struct ParteLista: Equatable {
        let numero: Int
        let archivo: URL
        let inicioMs: Int
        let duracionMs: Int
    }

    enum Estado: Equatable {
        case detenida
        case grabando
        /// El sistema se llevó el micrófono (llamada, Siri, otra app).
        case interrumpida
    }

    private(set) var estado: Estado = .detenida

    /// Una parte quedó lista en disco.
    var onParte: ((ParteLista) -> Void)?
    /// El sistema cortó la grabación; lo grabado hasta ahí ya salió por `onParte`.
    var onInterrupcion: (() -> Void)?
    /// La interrupción terminó y el sistema dice que se puede seguir.
    var onPuedeRetomar: (() -> Void)?

    private let carpeta: URL
    private var siguienteParte: Int
    private var acumuladoMs: Int
    private var grabadora: AVAudioRecorder?
    private var archivoActual: URL?
    private var inicioDeParteMs = 0
    private var inicioDeParteReloj: TimeInterval = 0
    private var ultimoPulso: TimeInterval = 0
    private var observador: NSObjectProtocol?

    /// - Parameters:
    ///   - carpeta: donde se guardan las partes.
    ///   - baseParte: número de la última parte que ya existe (la primera nueva es `baseParte + 1`).
    ///   - baseMs: milisegundos ya grabados antes de esta sesión.
    init(carpeta: URL, baseParte: Int, baseMs: Int) {
        self.carpeta = carpeta
        self.siguienteParte = max(0, baseParte) + 1
        self.acumuladoMs = max(0, baseMs)
        super.init()
    }

    // MARK: Permiso

    static func permiso() -> PermisoMicrofonoReunion {
        switch AVAudioApplication.shared.recordPermission {
        case .granted: return .concedido
        case .denied: return .negado
        default: return .noPreguntado
        }
    }

    /// Sale el aviso del sistema. Devuelve si la persona lo concedió.
    nonisolated static func pedirPermiso() async -> Bool {
        await withCheckedContinuation { (continuacion: CheckedContinuation<Bool, Never>) in
            AVAudioApplication.requestRecordPermission { otorgado in
                continuacion.resume(returning: otorgado)
            }
        }
    }

    static func abrirAjustes() {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }

    // MARK: Carpeta

    /// `Application Support/ReunionesGrabacion/<reunión>`; se crea si falta y no se respalda en iCloud.
    static func carpeta(reunionId: Int) -> URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        var carpeta = base
            .appendingPathComponent("ReunionesGrabacion", isDirectory: true)
            .appendingPathComponent(String(reunionId), isDirectory: true)
        try? FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
        var valores = URLResourceValues()
        valores.isExcludedFromBackup = true
        try? carpeta.setResourceValues(valores)
        return carpeta
    }

    // MARK: Tiempo

    private func ahora() -> TimeInterval { ProcessInfo.processInfo.systemUptime }

    /// Milisegundos grabados en total (con lo de antes de esta sesión), sin contar pausas.
    var totalMs: Int {
        guard grabadora != nil else { return acumuladoMs }
        return inicioDeParteMs + max(0, Int((ahora() - inicioDeParteReloj) * 1000))
    }

    // MARK: Grabar

    private static let ajustes: [String: Any] = [
        AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
        AVSampleRateKey: 16_000,
        AVNumberOfChannelsKey: 1,
        AVEncoderBitRateKey: 48_000,
        AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
    ]

    /// Abre el micrófono y empieza la primera parte. Lanza si no se pudo (ya está en uso, llamada en curso…).
    func iniciar() throws {
        guard estado != .grabando else { return }
        let sesion = AVAudioSession.sharedInstance()
        do {
            try sesion.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try sesion.setActive(true)
        } catch {
            throw ErrorGrabadoraReunion.noPudoAbrirMicrofono
        }
        try empezarParte()
        estado = .grabando
        escucharInterrupciones()
    }

    /// Retoma después de una pausa o de una interrupción: abre una parte nueva.
    func continuar() throws {
        guard estado != .grabando else { return }
        let sesion = AVAudioSession.sharedInstance()
        do {
            try sesion.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try sesion.setActive(true)
        } catch {
            throw ErrorGrabadoraReunion.noPudoAbrirMicrofono
        }
        try empezarParte()
        estado = .grabando
    }

    /// Pausa: cierra la parte en curso (sale por `onParte`) y deja el micrófono libre.
    func pausar() {
        guard estado == .grabando else { return }
        cerrarParte(hasta: ahora())
        estado = .detenida
    }

    /// Termina: cierra la última parte y suelta el micrófono.
    func detener() {
        if estado == .grabando { cerrarParte(hasta: ahora()) }
        estado = .detenida
        liberar()
    }

    /// Quita el aviso de interrupciones y suelta la sesión de audio.
    func liberar() {
        if let observador { NotificationCenter.default.removeObserver(observador) }
        observador = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    /// Cada ~200 ms: rota la parte cuando cumple 20 s y se da cuenta si el sistema cortó la grabación.
    func pulso() {
        guard estado == .grabando, let grabadora else { return }
        if !grabadora.isRecording {
            // El sistema la cortó: lo que ya estaba grabado se guarda hasta el último pulso bueno.
            cerrarParte(hasta: ultimoPulso)
            estado = .interrumpida
            onInterrupcion?()
            return
        }
        let t = ahora()
        ultimoPulso = t
        if Int((t - inicioDeParteReloj) * 1000) >= GrabacionReglas.parteMs {
            cerrarParte(hasta: t)
            do {
                try empezarParte()
            } catch {
                estado = .interrumpida
                onInterrupcion?()
            }
        }
    }

    /// Lo que capta el micrófono ahora (−160 silencio, 0 máximo).
    func decibeles() -> Double {
        guard let grabadora, grabadora.isRecording else { return -160 }
        grabadora.updateMeters()
        return Double(grabadora.averagePower(forChannel: 0))
    }

    // MARK: Partes

    private func empezarParte() throws {
        let url = carpeta.appendingPathComponent("grabando-\(siguienteParte).m4a")
        try? FileManager.default.removeItem(at: url)
        let nueva: AVAudioRecorder
        do {
            nueva = try AVAudioRecorder(url: url, settings: Self.ajustes)
        } catch {
            throw ErrorGrabadoraReunion.noPudoAbrirMicrofono
        }
        nueva.isMeteringEnabled = true
        guard nueva.prepareToRecord(), nueva.record() else { throw ErrorGrabadoraReunion.noPudoAbrirMicrofono }
        grabadora = nueva
        archivoActual = url
        inicioDeParteMs = acumuladoMs
        inicioDeParteReloj = ahora()
        ultimoPulso = inicioDeParteReloj
    }

    /// Cierra la parte en curso y la entrega. Una parte de menos de medio segundo es ruido del corte y se tira.
    private func cerrarParte(hasta fin: TimeInterval) {
        guard let grabadora, let archivo = archivoActual else { return }
        grabadora.stop()
        self.grabadora = nil
        archivoActual = nil
        let medido = Int((max(fin, inicioDeParteReloj) - inicioDeParteReloj) * 1000)
        let duracion = min(medido, GrabacionReglas.maxDuracionParteMs)
        guard duracion >= GrabacionReglas.minParteMs else {
            try? FileManager.default.removeItem(at: archivo)
            return
        }
        let numero = siguienteParte
        let destino = carpeta.appendingPathComponent(
            GrabacionReglas.nombreDeParte(numero: numero, inicioMs: inicioDeParteMs, duracionMs: duracion)
        )
        try? FileManager.default.removeItem(at: destino)
        do {
            try FileManager.default.moveItem(at: archivo, to: destino)
        } catch {
            return
        }
        siguienteParte += 1
        acumuladoMs = inicioDeParteMs + duracion
        onParte?(ParteLista(numero: numero, archivo: destino, inicioMs: inicioDeParteMs, duracionMs: duracion))
    }

    // MARK: Interrupciones

    private func escucharInterrupciones() {
        guard observador == nil else { return }
        observador = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: nil,
            queue: .main
        ) { [weak self] nota in
            let tipo = (nota.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) ?? 0
            let opciones = (nota.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt) ?? 0
            Task { @MainActor [weak self] in
                self?.alInterrumpirse(tipo: tipo, opciones: opciones)
            }
        }
    }

    private func alInterrumpirse(tipo: UInt, opciones: UInt) {
        guard let tipoSesion = AVAudioSession.InterruptionType(rawValue: tipo) else { return }
        switch tipoSesion {
        case .began:
            guard estado == .grabando else { return }
            cerrarParte(hasta: ultimoPulso)
            estado = .interrumpida
            onInterrupcion?()
        case .ended:
            guard estado == .interrumpida else { return }
            if AVAudioSession.InterruptionOptions(rawValue: opciones).contains(.shouldResume) {
                onPuedeRetomar?()
            }
        @unknown default:
            break
        }
    }
}

/// Lo que quedó en el teléfono de una grabación que no terminó de subir.
enum PartesEnDisco {
    struct Parte: Equatable {
        let archivo: URL
        let datos: GrabacionReglas.DatosDeParte
    }

    /// Las partes guardadas (por número) y se borra lo que quedó a medias (`grabando-*`: sin cierre, no se puede oír).
    static func leer(carpeta: URL) -> [Parte] {
        let archivos = (try? FileManager.default.contentsOfDirectory(at: carpeta, includingPropertiesForKeys: nil)) ?? []
        var partes: [Parte] = []
        for archivo in archivos {
            let nombre = archivo.lastPathComponent
            if nombre.hasPrefix("grabando-") {
                try? FileManager.default.removeItem(at: archivo)
            } else if let datos = GrabacionReglas.leerNombreDeParte(nombre) {
                partes.append(Parte(archivo: archivo, datos: datos))
            }
        }
        return partes.sorted { $0.datos.numero < $1.datos.numero }
    }

    /// Cuántas quedaron, sin tocar nada: se puede preguntar mientras se graba.
    static func cuantas(carpeta: URL) -> Int {
        let archivos = (try? FileManager.default.contentsOfDirectory(at: carpeta, includingPropertiesForKeys: nil)) ?? []
        return archivos.filter { GrabacionReglas.leerNombreDeParte($0.lastPathComponent) != nil }.count
    }

    /// Borra la carpeta de una reunión (ya se concluyó o se descartó).
    static func borrar(carpeta: URL) {
        try? FileManager.default.removeItem(at: carpeta)
    }
}
