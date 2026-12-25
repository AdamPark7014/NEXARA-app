import SwiftUI

/// Lo que hace «Reintentar» cuando algo no se pudo LEER: un toque vuelve a leer todo lo que falló en la pantalla, y al
/// volver la señal se lee solo. Gemelo de `NxReintento.kt` en Android.
enum NxReintento {
    static let pedido = Notification.Name("nexaraReintentar")

    static func pedir() {
        NotificationCenter.default.post(name: pedido, object: nil)
    }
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
