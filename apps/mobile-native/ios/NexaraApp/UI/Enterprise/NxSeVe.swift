import SwiftUI

private struct NxMostrarKey: EnvironmentKey {
    static let defaultValue: ((UUID) -> Void)? = nil
}

extension EnvironmentValues {
    /// Quien trae el desplazamiento (`NxDesplazaAlAviso`, que ya usa `NxSheet`) lleva la pantalla hasta el aviso con ese id.
    var nxMostrar: ((UUID) -> Void)? {
        get { self[NxMostrarKey.self] }
        set { self[NxMostrarKey.self] = newValue }
    }
}

/// Un aviso que sale al final de un formulario largo quedaba debajo del botón: se tocaba «Guardar» y parecía que no pasaba nada.
/// Con esto la hoja se desplaza sola hasta él, una vez por mensaje. Gemelo de `nxSeVe` en Android.
private struct NxSeVe: ViewModifier {
    let mensaje: String?
    @Environment(\.nxMostrar) private var mostrar
    @State private var id = UUID()

    func body(content: Content) -> some View {
        content
            .id(id)
            .task(id: mensaje) {
                guard let mensaje, !mensaje.isEmpty else { return }
                // Un instante, para que ya tenga su lugar en la pantalla.
                try? await Task.sleep(nanoseconds: 80_000_000)
                if !Task.isCancelled { mostrar?(id) }
                // Otra vez cuando el teclado ya se fue: al irse, mueve la hoja.
                try? await Task.sleep(nanoseconds: 400_000_000)
                if !Task.isCancelled { mostrar?(id) }
            }
    }
}

/// Envuelve un `ScrollView` para que lo de adentro marcado con `nxSeVe` se pueda traer a la vista.
struct NxDesplazaAlAviso<Contenido: View>: View {
    @ViewBuilder let contenido: () -> Contenido

    var body: some View {
        ScrollViewReader { lector in
            contenido()
                .environment(\.nxMostrar) { id in
                    withAnimation(.easeOut(duration: 0.2)) { lector.scrollTo(id, anchor: .bottom) }
                }
        }
    }
}

extension View {
    func nxSeVe(_ mensaje: String?) -> some View { modifier(NxSeVe(mensaje: mensaje)) }
}
