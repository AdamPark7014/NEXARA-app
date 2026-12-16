import AVFoundation
import UIKit

/// La cámara sigue a la pantalla (iPad y horizontal, 16-12-2026). Antes la app solo corría en vertical y cada salida
/// fijaba 90°; ahora la vista previa y la foto o el video toman el ángulo de como está la pantalla en ese momento.
/// Ángulos de `AVCaptureConnection.videoRotationAngle` (el sensor es horizontal de origen).
enum NxGiroCamara {
    static func angulo(_ orientacion: UIInterfaceOrientation?) -> CGFloat {
        switch orientacion {
        case .landscapeRight: return 0
        case .landscapeLeft: return 180
        case .portraitUpsideDown: return 270
        default: return 90
        }
    }

    /// Como está la pantalla de la app ahora. Solo desde el hilo principal.
    @MainActor
    static var actual: CGFloat {
        let escena = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive }
            ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return angulo(escena?.interfaceOrientation)
    }

    /// Endereza una conexión (vista previa o salida) si el ángulo se puede usar.
    static func aplicar(_ angulo: CGFloat, a conexion: AVCaptureConnection?) {
        guard let conexion, conexion.isVideoRotationAngleSupported(angulo) else { return }
        conexion.videoRotationAngle = angulo
    }

    /// Para la vista previa: lee la orientación de la escena de esa vista.
    static func enderezar(_ capa: AVCaptureVideoPreviewLayer, en vista: UIView) {
        aplicar(angulo(vista.window?.windowScene?.interfaceOrientation), a: capa.connection)
    }
}
