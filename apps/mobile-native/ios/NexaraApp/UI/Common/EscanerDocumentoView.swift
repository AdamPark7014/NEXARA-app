import SwiftUI
import UIKit
import VisionKit

/// Escáner de documentos de Apple (como CamScanner, Adam 18-12-2026): detecta los bordes del ticket, lo endereza y lo
/// limpia, con ajuste manual de esquinas y filtros. Entrega todas las páginas (cada una, un ticket: se pueden escanear
/// varios seguidos); si el teléfono no lo soporta, quien llama usa la cámara de siempre
/// (`EscanerDocumentoView.disponible`).
struct EscanerDocumentoView: UIViewControllerRepresentable {
    let onEscaneado: ([UIImage]) -> Void
    let onCancelar: () -> Void
    var onError: ((Error) -> Void)? = nil

    static var disponible: Bool { VNDocumentCameraViewController.isSupported }

    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let vc = VNDocumentCameraViewController()
        vc.delegate = context.coordinator
        return vc
    }

    func updateUIViewController(_ uiViewController: VNDocumentCameraViewController, context: Context) {}

    func makeCoordinator() -> Coordinador { Coordinador(self) }

    final class Coordinador: NSObject, VNDocumentCameraViewControllerDelegate {
        let padre: EscanerDocumentoView
        init(_ padre: EscanerDocumentoView) { self.padre = padre }

        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
            guard scan.pageCount > 0 else { padre.onCancelar(); return }
            padre.onEscaneado((0..<scan.pageCount).map { scan.imageOfPage(at: $0) })
        }

        func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
            padre.onCancelar()
        }

        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
            if let onError = padre.onError { onError(error) } else { padre.onCancelar() }
        }
    }
}
