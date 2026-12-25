import SwiftUI
import UIKit

// Lista a la izquierda y detalle a la derecha en el iPad acostado (Adam, 25-12-2026: que la tableta se vea como el
// escritorio). En el iPhone no existe: ahí la lista empuja su detalle como siempre. Espejo de `NxListaYDetalle.kt`,
// con los mismos cortes (`NxPanelesTests`).

enum NxPaneles {
    /// Desde aquí caben la lista y un detalle cómodo: iPad acostado de 11" y de 13", y el de 13" parado.
    static let anchoMinimo: CGFloat = 1000
    static let altoMinimo: CGFloat = 600
    static let listaMin: CGFloat = 360
    static let listaMax: CGFloat = 440

    static func dos(ancho: CGFloat, alto: CGFloat) -> Bool { ancho >= anchoMinimo && alto >= altoMinimo }

    /// La lista toma un tercio, entre `listaMin` y `listaMax`.
    static func anchoLista(_ ancho: CGFloat) -> CGFloat { min(max((ancho / 3).rounded(.down), listaMin), listaMax) }
}

private struct NxAnchoDePanelesKey: EnvironmentKey { static let defaultValue: CGFloat? = nil }
private struct NxAbiertoKey: EnvironmentKey { static let defaultValue: Int? = nil }

extension EnvironmentValues {
    /// El ancho a repartir entre lista y detalle; `nil` donde no caben los dos. Lo pone `CoreShellView`.
    var nxAnchoDePaneles: CGFloat? {
        get { self[NxAnchoDePanelesKey.self] }
        set { self[NxAnchoDePanelesKey.self] = newValue }
    }

    /// El id de lo que está abierto a la derecha, para marcar su renglón en la lista. `nil` en el iPhone.
    var nxAbierto: Int? {
        get { self[NxAbiertoKey.self] }
        set { self[NxAbiertoKey.self] = newValue }
    }
}

/// Qué dice el panel derecho sin nada abierto.
struct NxNadaAbierto: View {
    let titulo: String
    let detalle: String
    @Environment(\.nxDibujoModulo) private var dibujo

    var body: some View {
        VStack(spacing: 6) {
            if let dibujo, NxIconoColor.tiene(dibujo) {
                NxIconoColorCuadro(clave: dibujo, lado: 72).padding(.bottom, 14)
            }
            Text(titulo).font(NxFont.titulo(17, relativeTo: .headline)).foregroundStyle(NxColors.fg)
            Text(detalle).font(NxV2Type.secundario).foregroundStyle(NxColors.fg2)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: 340)
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .nxScreenBackground()
        .toolbar(.hidden, for: .navigationBar)
        .accessibilityElement(children: .combine)
    }
}

/// La lista y, a su derecha, una pila propia para lo que se abre. La raíz de esa pila es «nada abierto»: cerrar el
/// detalle (`dismiss`) regresa ahí y nunca saca del módulo.
private struct NxPanelesView<Lista: View, Detalle: View>: View {
    let ancho: CGFloat
    let abierto: Int?
    let lista: Lista
    @ViewBuilder let detalle: () -> Detalle

    @Environment(\.nxAcentoModulo) private var acento
    @Environment(\.nxDibujoModulo) private var dibujo
    @Environment(\.openURL) private var abrirLiga
    @Environment(\.dynamicTypeSize) private var letra

    private var anchoLista: CGFloat { NxPaneles.anchoLista(ancho) }

    var body: some View {
        HStack(spacing: 0) {
            lista
                .frame(width: anchoLista)
                .environment(\.nxDosColumnas, false)
                .environment(\.nxAbierto, abierto)
            Rectangle().fill(NxColors.border).frame(width: 1).ignoresSafeArea(edges: .bottom)
            NxPilaAparte(
                NavigationStack { detalle() }
                    // Lo de afuera que sí necesita. El ancho de paneles y el cromo NO pasan: lo de adentro no parte la
                    // pantalla otra vez ni le quita la flecha a la barra de arriba.
                    .environmentObject(SessionStore.shared)
                    .environment(\.nxAcentoModulo, acento)
                    .environment(\.nxDibujoModulo, dibujo)
                    .environment(\.openURL, abrirLiga)
                    .environment(\.dynamicTypeSize, letra)
                    .environment(\.nxDosColumnas, ancho - anchoLista >= 840)
            )
        }
        .nxAnchoCompleto()
    }
}

/// Una pila de navegación dentro de otra: SwiftUI mezcla las rutas de las dos (y truena si son de tipos distintos). Con
/// su propio controlador, la de la derecha no sabe de la de afuera, ni sus títulos y botones suben a la barra del módulo.
private struct NxPilaAparte<Contenido: View>: UIViewControllerRepresentable {
    let contenido: Contenido

    init(_ contenido: Contenido) { self.contenido = contenido }

    func makeUIViewController(context: Context) -> UIHostingController<Contenido> {
        let controlador = UIHostingController(rootView: contenido)
        controlador.view.backgroundColor = .clear
        return controlador
    }

    func updateUIViewController(_ controlador: UIHostingController<Contenido>, context: Context) {
        controlador.rootView = contenido
    }
}

private struct NxDetalleDeItemModifier<Item: Hashable, Destino: View>: ViewModifier {
    @Binding var item: Item?
    let id: (Item) -> Int?
    let vacio: NxNadaAbierto
    @ViewBuilder let destino: (Item) -> Destino
    @Environment(\.nxAnchoDePaneles) private var ancho

    func body(content: Content) -> some View {
        if let ancho {
            NxPanelesView(ancho: ancho, abierto: item.flatMap(id), lista: content) {
                // Con `.id`, tocar otro renglón estrena la pantalla en vez de reciclar la del anterior.
                vacio.navigationDestination(item: $item) { abierto in
                    // La lista está a la vista: su detalle no lleva flecha de volver. Un formulario (sin id) sí.
                    destino(abierto).id(abierto).navigationBarBackButtonHidden(id(abierto) != nil)
                }
            }
        } else {
            content.navigationDestination(item: $item, destination: destino)
        }
    }
}

private struct NxDetallePresentadoModifier<Destino: View>: ViewModifier {
    @Binding var presentado: Bool
    let abierto: Int?
    let vacio: NxNadaAbierto
    @ViewBuilder let destino: () -> Destino
    @Environment(\.nxAnchoDePaneles) private var ancho

    func body(content: Content) -> some View {
        if let ancho {
            NxPanelesView(ancho: ancho, abierto: abierto, lista: content) {
                vacio.navigationDestination(isPresented: $presentado) { destino().id(abierto).navigationBarBackButtonHidden(true) }
            }
        } else {
            content.navigationDestination(isPresented: $presentado, destination: destino)
        }
    }
}

private struct NxAnchoCompletoModifier: ViewModifier {
    @Environment(\.nxShellChrome) private var chrome
    @State private var token = UUID()

    func body(content: Content) -> some View {
        content
            .onAppear { chrome?.anchoCompleto(token, visible: true) }
            .onDisappear { chrome?.anchoCompleto(token, visible: false) }
    }
}

private struct NxRenglonAbiertoModifier: ViewModifier {
    let id: Int
    @Environment(\.nxAbierto) private var abierto

    func body(content: Content) -> some View {
        content
            .background(abierto == id ? NxColors.brandSoft : Color.clear)
            .accessibilityAddTraits(abierto == id ? .isSelected : [])
    }
}

extension View {
    /// En el iPhone, `navigationDestination(item:)`; en el iPad acostado, la lista se queda y el detalle abre a su derecha.
    func nxDetalle<Item: Hashable, Destino: View>(
        item: Binding<Item?>,
        id: @escaping (Item) -> Int?,
        vacio titulo: String,
        _ detalle: String,
        @ViewBuilder destino: @escaping (Item) -> Destino
    ) -> some View {
        modifier(NxDetalleDeItemModifier(item: item, id: id, vacio: NxNadaAbierto(titulo: titulo, detalle: detalle), destino: destino))
    }

    /// Lo mismo para quien abre con un interruptor (la conversación del chat).
    func nxDetalle<Destino: View>(
        presentado: Binding<Bool>,
        abierto: Int?,
        vacio titulo: String,
        _ detalle: String,
        @ViewBuilder destino: @escaping () -> Destino
    ) -> some View {
        modifier(NxDetallePresentadoModifier(presentado: presentado, abierto: abierto, vacio: NxNadaAbierto(titulo: titulo, detalle: detalle), destino: destino))
    }

    /// Esta pantalla usa todo el ancho del iPad, sin el tope de lectura de `CoreShellView`.
    func nxAnchoCompleto() -> some View { modifier(NxAnchoCompletoModifier()) }

    /// El renglón de lo que está abierto a la derecha, en el verde suave de la marca.
    func nxRenglonAbierto(_ id: Int) -> some View { modifier(NxRenglonAbiertoModifier(id: id)) }
}
