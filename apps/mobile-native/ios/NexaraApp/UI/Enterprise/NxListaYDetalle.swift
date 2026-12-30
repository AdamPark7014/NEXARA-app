import SwiftUI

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

/// Lo que va a la derecha de la lista. `CoreShellView` lo pinta AL LADO de la pestaña, no dentro: SwiftUI mezcla una pila metida
/// en otra (abría el detalle encima de la lista y escondía su barra), aunque vaya en su propio controlador.
struct NxPanelDerecho {
    let token: UUID
    let contenido: AnyView
}

/// La lista ocupa su pestaña y entrega su detalle al shell, que lo pinta a su derecha con su propia pila. La raíz de esa pila es
/// «nada abierto»: cerrar el detalle (`dismiss`) regresa ahí y nunca saca del módulo.
private struct NxPanelesView<Lista: View, Detalle: View>: View {
    let abierto: Int?
    /// Lo abierto, completo: al cambiar, el panel se vuelve a entregar.
    let clave: AnyHashable?
    /// Apagado, lo que se ve no abre detalle y la pantalla usa todo el ancho.
    var activo = true
    let lista: Lista
    @ViewBuilder let detalle: () -> Detalle

    @Environment(\.nxAcentoModulo) private var acento
    @Environment(\.nxDibujoModulo) private var dibujo
    @Environment(\.openURL) private var abrirLiga
    @Environment(\.nxShellChrome) private var chrome
    @State private var token = UUID()
    @State private var aLaVista = false

    var body: some View {
        lista
            .transformEnvironment(\.nxDosColumnas) { if activo { $0 = false } }
            .environment(\.nxAbierto, abierto)
            .onAppear {
                aLaVista = true
                entregar()
            }
            .onDisappear {
                aLaVista = false
                chrome?.quitarPanel(token)
            }
            .onChange(of: clave) { _, _ in if aLaVista { entregar() } }
            .onChange(of: activo) { _, _ in if aLaVista { entregar() } }
            .onChange(of: dibujo) { _, _ in if aLaVista { entregar() } }
    }

    private func entregar() {
        guard activo else {
            chrome?.quitarPanel(token)
            return
        }
        chrome?.ponerPanel(NxPanelDerecho(token: token, contenido: AnyView(
            detalle()
                .environment(\.nxAcentoModulo, acento)
                .environment(\.nxDibujoModulo, dibujo)
                .environment(\.openURL, abrirLiga)
        )))
    }
}

/// El panel derecho en el shell: su propia pila. El ancho de paneles y el cromo NO pasan: lo de adentro no parte la pantalla
/// otra vez ni le quita la flecha a la barra de arriba.
struct NxPanelDerechoView: View {
    let panel: NxPanelDerecho
    let ancho: CGFloat

    var body: some View {
        HStack(spacing: 0) {
            Rectangle().fill(NxColors.border).frame(width: 1).ignoresSafeArea(edges: .bottom)
            NavigationStack { panel.contenido }
                .id(panel.token)
                .environmentObject(SessionStore.shared)
                .environment(\.nxAnchoDePaneles, nil)
                .environment(\.nxShellChrome, nil)
                .environment(\.nxDosColumnas, ancho >= 840)
        }
    }
}

private struct NxDetalleDeItemModifier<Item: Hashable, Destino: View>: ViewModifier {
    @Binding var item: Item?
    let id: (Item) -> Int?
    let activo: Bool
    let vacio: NxNadaAbierto
    @ViewBuilder let destino: (Item) -> Destino
    @Environment(\.nxAnchoDePaneles) private var ancho

    func body(content: Content) -> some View {
        if ancho != nil {
            NxPanelesView(abierto: item.flatMap(id), clave: item.map { AnyHashable($0) }, activo: activo || item != nil, lista: content) {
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

private struct NxHojaAcopladaKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
    /// La hoja se pinta en el panel derecho y no como hoja: sin su filo redondeado.
    var nxHojaAcoplada: Bool {
        get { self[NxHojaAcopladaKey.self] }
        set { self[NxHojaAcopladaKey.self] = newValue }
    }
}

/// En el iPhone, la hoja de siempre; en el iPad acostado, la misma hoja en el panel derecho. Espejo de `idEnPanel` en Android.
private struct NxHojaODetalleModifier<Item: Hashable & Identifiable, Hoja: View>: ViewModifier {
    @Binding var item: Item?
    let id: (Item) -> Int?
    let activo: Bool
    let vacio: NxNadaAbierto
    let alCerrar: () -> Void
    @ViewBuilder let hoja: (Item) -> Hoja
    @Environment(\.nxAnchoDePaneles) private var ancho

    /// Lo que mide el panel de un iPad: la hoja acoplada lo llena como las demás fichas (a 680 quedaba más angosta).
    private static var anchoMaximo: CGFloat { 860 }

    func body(content: Content) -> some View {
        if ancho != nil {
            NxPanelesView(abierto: item.flatMap(id), clave: item.map { AnyHashable($0) }, activo: activo || item != nil, lista: content) {
                vacio.navigationDestination(item: $item) { abierto in
                    hoja(abierto)
                        .id(abierto)
                        .environment(\.nxHojaAcoplada, true)
                        .frame(maxWidth: Self.anchoMaximo)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(NxColors.elevada.ignoresSafeArea())
                        .toolbar(.hidden, for: .navigationBar)
                }
            }
            .onChange(of: item) { _, nuevo in if nuevo == nil { alCerrar() } }
        } else {
            content.sheet(item: $item, onDismiss: alCerrar, content: hoja)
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
        if ancho != nil {
            NxPanelesView(abierto: abierto, clave: AnyHashable([presentado ? 1 : 0, abierto ?? 0]), lista: content) {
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

private struct NxAbrirPrimeroModifier: ViewModifier {
    let id: Int?
    /// El filtro de la lista: al cambiarlo, el panel pasa al primero de lo que quedó a la vista.
    var filtro: String = ""
    let abrir: (Int) -> Void
    @Environment(\.nxAnchoDePaneles) private var ancho
    @Environment(\.nxAbierto) private var abierto
    @State private var hecho = false
    /// El filtro cambió antes de que llegara su lista: se abre el primero en cuanto llegue.
    @State private var debe = false

    func body(content: Content) -> some View {
        content
            .onAppear(perform: intentar)
            .onChange(of: id) { _, _ in intentar() }
            .onChange(of: ancho != nil) { _, _ in intentar() }
            .onChange(of: filtro) { _, _ in
                guard ancho != nil else { return }
                guard let id else {
                    debe = true
                    return
                }
                debe = false
                hecho = true
                if abierto != id { abrir(id) }
            }
    }

    private func intentar() {
        guard ancho != nil else { return }
        if debe, let id {
            debe = false
            hecho = true
            if abierto != id { abrir(id) }
            return
        }
        guard !hecho else { return }
        if abierto != nil {
            hecho = true
        } else if let id {
            hecho = true
            abrir(id)
        }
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
        activo: Bool = true,
        vacio titulo: String,
        _ detalle: String,
        @ViewBuilder destino: @escaping (Item) -> Destino
    ) -> some View {
        modifier(NxDetalleDeItemModifier(item: item, id: id, activo: activo, vacio: NxNadaAbierto(titulo: titulo, detalle: detalle), destino: destino))
    }

    /// Un detalle que en el iPhone es una hoja: en el iPad acostado se pinta a la derecha de su lista.
    func nxHojaODetalle<Item: Hashable & Identifiable, Hoja: View>(
        item: Binding<Item?>,
        id: @escaping (Item) -> Int?,
        activo: Bool = true,
        vacio titulo: String,
        _ detalle: String,
        alCerrar: @escaping () -> Void = {},
        @ViewBuilder hoja: @escaping (Item) -> Hoja
    ) -> some View {
        modifier(NxHojaODetalleModifier(item: item, id: id, activo: activo, vacio: NxNadaAbierto(titulo: titulo, detalle: detalle), alCerrar: alCerrar, hoja: hoja))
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

    /// Al entrar, el panel derecho abre el primer renglón, como el correo en el iPad: dos tercios de pantalla que solo decían «Elige…»
    /// no servían de nada. Una vez por visita. En el iPhone no hace nada.
    func nxAbrirPrimero(_ id: Int?, filtro: String = "", _ abrir: @escaping (Int) -> Void) -> some View {
        modifier(NxAbrirPrimeroModifier(id: id, filtro: filtro, abrir: abrir))
    }

    /// El renglón de lo que está abierto a la derecha, en el verde suave de la marca.
    func nxRenglonAbierto(_ id: Int) -> some View { modifier(NxRenglonAbiertoModifier(id: id)) }
}
