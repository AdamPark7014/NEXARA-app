import SwiftUI

/// Tocar la cara abre la ficha de la persona aunque el renglón entero ya sea un botón que hace otra cosa (abrir su recibo,
/// su día, su solicitud). Un `Button` dentro de otro no siempre recibe el toque; un gesto con prioridad, sí.
/// Paridad Android `Modifier.abrePersona`. Sin ficha disponible o sin id no cambia nada.
private struct NxCaraQueAbre: ViewModifier {
    let id: Int?
    @Environment(\.nxAbrirPersona) private var abrir

    @ViewBuilder
    func body(content: Content) -> some View {
        if let abrir, let id, id > 0 {
            content
                .contentShape(Rectangle())
                .highPriorityGesture(TapGesture().onEnded { abrir(Int64(id)) })
        } else {
            content
        }
    }
}

extension View {
    /// La cara de un renglón: tocarla abre la ficha de esa persona.
    func nxCaraAbre(_ id: Int?) -> some View { modifier(NxCaraQueAbre(id: id)) }
}
