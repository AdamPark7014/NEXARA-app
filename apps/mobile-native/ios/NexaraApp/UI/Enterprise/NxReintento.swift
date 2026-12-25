import SwiftUI

/// Lo que hace «Reintentar» cuando algo no se pudo LEER: un toque vuelve a leer todo lo que falló en la pantalla, y al
/// volver la señal se lee solo. Gemelo de `NxReintento.kt` en Android.
enum NxReintento {
    static let pedido = Notification.Name("nexaraReintentar")

    static func pedir() {
        NotificationCenter.default.post(name: pedido, object: nil)
    }

    /// El botón de un aviso o de un vacío dice «Reintentar» solo cuando vuelve a leer: entonces entra al reintento de toda la pantalla.
    static func siRelee(_ rotulo: String?, _ accion: (() -> Void)?) -> (() -> Void)? { rotulo == "Reintentar" ? accion : nil }

    static func alTocar(_ rotulo: String, _ accion: @escaping () -> Void) -> () -> Void { rotulo == "Reintentar" ? pedir : accion }
}

extension View {
    @ViewBuilder
    func nxReintentaSolo(_ accion: (() -> Void)?) -> some View {
        if let accion {
            onReceive(NotificationCenter.default.publisher(for: NxReintento.pedido)) { _ in accion() }
        } else {
            self
        }
    }
}
