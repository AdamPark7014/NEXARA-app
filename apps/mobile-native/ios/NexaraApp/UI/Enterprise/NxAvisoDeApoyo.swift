import SwiftUI

/// Las listas de un formulario que no se pudieron leer, con «Reintentar»; si todo llegó no pinta nada. Android `NxAvisoDeApoyo`, web
/// `AvisoDeApoyo`. Se suma al «Reintentar» de toda la pantalla y se relee solo cuando vuelve la señal.
struct NxAvisoDeApoyo: View {
    let noCargaron: [String]
    let onReintentar: () -> Void

    init(_ noCargaron: [String], onReintentar: @escaping () -> Void) {
        self.noCargaron = noCargaron
        self.onReintentar = onReintentar
    }

    var body: some View {
        if !noCargaron.isEmpty {
            NxAlertBanner(
                alert: NxAlert(id: "listas-de-apoyo", title: ListaDeApoyoRules.titulo(noCargaron), tone: .danger),
                actionLabel: "Reintentar",
                onAction: onReintentar
            )
        }
    }
}
