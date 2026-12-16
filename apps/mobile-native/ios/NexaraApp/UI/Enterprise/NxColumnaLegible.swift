import SwiftUI

/// Pantallas anchas (iPad, iPhone en horizontal; Adam, 16-12-2026: «adaptabilidad de estiramiento horizontal»).
/// La app está diseñada para una mano y una columna: en una pantalla ancha las listas, tarjetas y botones se estiraban
/// de orilla a orilla y se veían raros. Aquí la app entera vive en una columna centrada de ancho de lectura; a los lados
/// queda el mismo fondo. En un iPhone en vertical no cambia nada (es más angosto que la columna).
enum NxColumna {
    /// Ancho máximo de la columna en puntos: cabe un iPad de 11" en vertical casi completo y deja márgenes en
    /// horizontal y en el de 13".
    static let anchoMaximo: CGFloat = 840

    /// ¿Se nota la columna en esta pantalla? (para pruebas y para quien quiera saberlo).
    static func centra(anchoDePantalla: CGFloat) -> Bool { anchoDePantalla > anchoMaximo }
}

extension View {
    /// Toda la interfaz en una columna centrada; el fondo de la app llena el resto.
    func nxColumnaLegible() -> some View {
        frame(maxWidth: NxColumna.anchoMaximo)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(NxColors.surface.ignoresSafeArea())
    }
}
