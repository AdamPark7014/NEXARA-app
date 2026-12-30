import SwiftUI

/// Pantallas anchas (iPad, iPhone en horizontal; Adam, 16-12-2026: «adaptabilidad de estiramiento horizontal»).
/// La app está diseñada para una mano y una columna: en una pantalla ancha las listas, tarjetas y botones se estiraban
/// de orilla a orilla y se veían raros. El inicio de sesión, la bienvenida y el portal viven en una columna centrada;
/// el personal (Core) lleva riel y contenido con tope de `anchoContenido`, como la web. En un iPhone en
/// vertical no cambia nada.
enum NxColumna {
    /// Ancho máximo de la columna en puntos: cabe un iPad de 11" en vertical casi completo y deja márgenes en
    /// horizontal y en el de 13".
    static let anchoMaximo: CGFloat = 840

    /// Con riel (iPad, horizontal) el contenido llega hasta aquí, como Android (1000 dp) y la web.
    static let anchoContenido: CGFloat = 1000
    /// Entrar y la bienvenida, como Android y la web.
    static let anchoEntrar: CGFloat = 560
    static let anchoBienvenida: CGFloat = 640

    /// ¿Se nota la columna en esta pantalla? (para pruebas y para quien quiera saberlo).
    static func centra(anchoDePantalla: CGFloat) -> Bool { anchoDePantalla > anchoMaximo }
}

extension View {
    /// Toda la interfaz en una columna centrada; el fondo de la app llena el resto. `conLuz`: la pantalla lleva la luz de
    /// `NxFondoProfundo` y sigue de largo a los lados.
    @ViewBuilder
    func nxColumnaLegible(_ ancho: CGFloat = NxColumna.anchoMaximo, conLuz: Bool = false) -> some View {
        if conLuz {
            GeometryReader { geo in
                self
                    .frame(maxWidth: ancho)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .environment(\.nxAnchoDelFondo, geo.size.width > ancho ? geo.size.width : nil)
                    .background(NxFondoProfundo().ignoresSafeArea())
            }
        } else {
            frame(maxWidth: ancho)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(NxColors.surface.ignoresSafeArea())
        }
    }
}

// MARK: - Dos columnas (Inicio en pantallas anchas, mismos números que Android)

private struct NxDosColumnasKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// Verdadero cuando el contenido cabe en dos columnas: pantalla acostada, o 840 pt o más de ancho de contenido.
    /// Lo pone `CoreShellView`; en el iPhone en vertical siempre es falso.
    var nxDosColumnas: Bool {
        get { self[NxDosColumnasKey.self] }
        set { self[NxDosColumnasKey.self] = newValue }
    }
}

extension NxColumna {
    /// Cuándo Inicio va en dos columnas (Android: acostada o 840 dp de ancho).
    static func dosColumnas(anchoContenido: CGFloat, ancho: CGFloat, alto: CGFloat) -> Bool {
        ancho > alto || anchoContenido >= 840
    }
}

/// Pila vertical que solo separa lo que se ve. Una sección sin datos sigue ahí para cargar su tarea, pero mide cero: en un
/// `VStack` dejaba su separación y entre «Accesos rápidos» y «Tu día» quedaba un hueco del doble.
struct NxPilaDeSecciones: Layout {
    var espacio: CGFloat = NxSpacing.sectionGap

    static var layoutProperties: LayoutProperties {
        var propiedades = LayoutProperties()
        propiedades.stackOrientation = .vertical
        return propiedades
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let medidas = subviews.map { $0.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil)) }
        let altos = medidas.map(\.height).filter { $0 > 0 }
        let separaciones = espacio * CGFloat(max(altos.count - 1, 0))
        let ancho = proposal.width ?? medidas.map(\.width).max() ?? 0
        return CGSize(width: ancho, height: altos.reduce(0, +) + separaciones)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let propuesta = ProposedViewSize(width: bounds.width, height: nil)
        var y = bounds.minY
        for vista in subviews {
            let alto = vista.sizeThatFits(propuesta).height
            vista.place(at: CGPoint(x: bounds.minX, y: y), anchor: .topLeading, proposal: propuesta)
            if alto > 0 { y += alto + espacio }
        }
    }
}

/// Dos vistas lado a lado. Con `derechaFija` la derecha mide eso y la izquierda toma lo que sobra; si no, la izquierda
/// mide `fraccion` del ancho útil. `abajo` alinea la derecha con el pie de la izquierda (las acciones de una tarjeta).
struct NxDosColumnas: Layout {
    var fraccion: CGFloat = 0.42
    var derechaFija: CGFloat? = nil
    var espacio: CGFloat = 16
    var abajo = false

    private func anchos(_ total: CGFloat) -> (CGFloat, CGFloat) {
        let util = max(0, total - espacio)
        if let fija = derechaFija {
            let derecha = min(fija, util)
            return (util - derecha, derecha)
        }
        let izquierda = (util * fraccion).rounded(.down)
        return (izquierda, util - izquierda)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let total = proposal.width ?? 0
        let (a, b) = anchos(total)
        let alturas = zip(subviews, [a, b]).map { vista, ancho in
            vista.sizeThatFits(ProposedViewSize(width: ancho, height: nil)).height
        }
        return CGSize(width: total, height: alturas.max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let (a, b) = anchos(bounds.width)
        guard let izquierda = subviews.first else { return }
        izquierda.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(width: a, height: nil))
        guard subviews.count > 1 else { return }
        let derecha = subviews[1]
        let x = bounds.minX + a + espacio
        if abajo {
            derecha.place(at: CGPoint(x: x, y: bounds.maxY), anchor: .bottomLeading, proposal: ProposedViewSize(width: b, height: nil))
        } else {
            derecha.place(at: CGPoint(x: x, y: bounds.minY), anchor: .topLeading, proposal: ProposedViewSize(width: b, height: nil))
        }
    }
}
