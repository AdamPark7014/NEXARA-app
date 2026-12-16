import SwiftUI

/// Pantallas anchas (iPad, iPhone en horizontal; Adam, 16-12-2026: «adaptabilidad de estiramiento horizontal»).
/// La app está diseñada para una mano y una columna: en una pantalla ancha las listas, tarjetas y botones se estiraban
/// de orilla a orilla y se veían raros. El inicio de sesión, la bienvenida y el portal viven en una columna centrada;
/// el personal (Core) lleva menú lateral y contenido con tope de `anchoContenido`, como la web. En un iPhone en
/// vertical no cambia nada.
enum NxColumna {
    /// Ancho máximo de la columna en puntos: cabe un iPad de 11" en vertical casi completo y deja márgenes en
    /// horizontal y en el de 13".
    static let anchoMaximo: CGFloat = 840

    /// Con menú lateral (iPad, horizontal) el contenido llega hasta aquí, como Android (1000 dp) y la web.
    static let anchoContenido: CGFloat = 1000
    /// Entrar y la bienvenida, como Android y la web.
    static let anchoEntrar: CGFloat = 560
    static let anchoBienvenida: CGFloat = 640

    /// ¿Se nota la columna en esta pantalla? (para pruebas y para quien quiera saberlo).
    static func centra(anchoDePantalla: CGFloat) -> Bool { anchoDePantalla > anchoMaximo }
}

extension View {
    /// Toda la interfaz en una columna centrada; el fondo de la app llena el resto.
    func nxColumnaLegible(_ ancho: CGFloat = NxColumna.anchoMaximo) -> some View {
        frame(maxWidth: ancho)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(NxColors.surface.ignoresSafeArea())
    }
}
