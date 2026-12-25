import SwiftUI
import UIKit

/// Qué campos de una hoja tienen algo escrito por la persona. Con eso, `NxSheet` no se cierra por jalarla sin querer y «Cancelar» pregunta
/// antes de tirarlo. El sistema solo avisa de lo que se teclea, así que lo que se llenó solo no cuenta. Gemelo de `NxHojaEscrita.kt`.
@MainActor
final class NxHojaEscrita: ObservableObject {
    /// Ya se tecleó algo: la hoja deja de cerrarse al jalarla.
    @Published private(set) var tocada = false
    /// Una vista de la hoja, para saber si el campo que avisa es de ella o de otra que quedó detrás o encima.
    weak var ancla: UIView?
    private var campos: [ObjectIdentifier: Campo] = [:]

    private struct Campo {
        weak var vista: UIView?
        var conAlgo: Bool
    }

    /// Al querer salir: el campo que se vació solo (porque ya se envió) no cuenta.
    var conAlgo: Bool {
        campos.values.contains { campo in campo.vista.map { Self.escrito($0) } ?? campo.conAlgo }
    }

    func cambio(_ objeto: Any?) {
        guard let vista = objeto as? UIView, let ancla, Self.hoja(de: vista) === Self.hoja(de: ancla) else { return }
        // Buscar en una lista no es capturar.
        if (vista as? UITextField)?.returnKeyType == .search { return }
        campos[ObjectIdentifier(vista)] = Campo(vista: vista, conAlgo: Self.escrito(vista))
        let hay = conAlgo
        if tocada != hay { tocada = hay }
    }

    private static func escrito(_ vista: UIView) -> Bool {
        let texto = (vista as? UITextField)?.text ?? (vista as? UITextView)?.text ?? ""
        return !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// La pantalla presentada que contiene la vista.
    private static func hoja(de vista: UIView) -> UIViewController? {
        var paso: UIResponder? = vista
        var ultima: UIViewController?
        while let actual = paso {
            if let vc = actual as? UIViewController {
                ultima = vc
                if vc.parent == nil, vc.presentingViewController != nil { return vc }
            }
            paso = actual.next
        }
        return ultima
    }
}

/// Punto invisible dentro de la hoja.
private struct NxAnclaDeHoja: UIViewRepresentable {
    let hoja: NxHojaEscrita

    func makeUIView(context: Context) -> UIView {
        let vista = UIView(frame: .zero)
        vista.isUserInteractionEnabled = false
        vista.isAccessibilityElement = false
        hoja.ancla = vista
        return vista
    }

    func updateUIView(_ uiView: UIView, context: Context) { hoja.ancla = uiView }
}

extension View {
    /// Escucha lo que se teclea en esta hoja.
    func nxEscuchaEscritura(_ hoja: NxHojaEscrita) -> some View {
        background(NxAnclaDeHoja(hoja: hoja).frame(width: 0, height: 0).accessibilityHidden(true))
            .onReceive(NotificationCenter.default.publisher(for: UITextField.textDidChangeNotification)) { hoja.cambio($0.object) }
            .onReceive(NotificationCenter.default.publisher(for: UITextView.textDidChangeNotification)) { hoja.cambio($0.object) }
    }
}
