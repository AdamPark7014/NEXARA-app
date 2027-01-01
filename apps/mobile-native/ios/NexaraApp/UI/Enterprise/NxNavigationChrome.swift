import SwiftUI
import UIKit

// MARK: - Cromo de navegación igual a Android
//
// Barra superior de Core clara, sobre el fondo de la pantalla (Android `TopAppBar` con
// `NxCoreTopAppBarColors`, canvas de las apps del 28-10); la verde con letras blancas queda
// para el portal (`NxBrandTopAppBarColors`). Barra inferior: desde la Ola 1 del rediseño (19-12-2026) es la NATIVA del
// sistema (`TabView` de `CoreShellView`), con la pestaña activa en el verde de marca (`NxBarraInferior`); ya no hay barra
// dibujada a mano. Las pantallas solo aplican `.nxBrandNavBar(…)` a lo que ellas mismas empujan o presentan.

// MARK: - Entorno que pone el shell

private struct NxOpenNotificationsKey: EnvironmentKey {
    static let defaultValue: (() -> Void)? = nil
}

private struct NxShellChromeKey: EnvironmentKey {
    static let defaultValue: NxShellChrome? = nil
}

private struct NxOpenPerfilKey: EnvironmentKey {
    static let defaultValue: (() -> Void)? = nil
}

extension EnvironmentValues {
    /// Abre «Mi perfil» desde la foto de la cabecera de las pestañas. Lo pone `CoreShellView`; con `nil` la foto no sale
    /// (en iPad de escritorio la foto y la campana ya están en la barra de arriba).
    var nxOpenPerfil: (() -> Void)? {
        get { self[NxOpenPerfilKey.self] }
        set { self[NxOpenPerfilKey.self] = newValue }
    }

    /// Abre la bandeja de notificaciones. Lo pone `CoreShellView`; fuera del
    /// shell (portal, inicio de sesión) es `nil` y la campana no se dibuja.
    var nxOpenNotifications: (() -> Void)? {
        get { self[NxOpenNotificationsKey.self] }
        set { self[NxOpenNotificationsKey.self] = newValue }
    }

    /// Estado del cromo del shell (barra inferior visible u oculta).
    var nxShellChrome: NxShellChrome? {
        get { self[NxShellChromeKey.self] }
        set { self[NxShellChromeKey.self] = newValue }
    }
}

/// Lo que las pantallas le piden al shell. Hoy, solo ocultar la barra inferior
/// (Android `conBarraInferior`: fuera en el detalle de actividad, que lleva su dock).
final class NxShellChrome: ObservableObject {
    @Published private(set) var ocultanBarraInferior: Set<UUID> = []

    var barraInferiorOculta: Bool { !ocultanBarraInferior.isEmpty }

    /// Módulos abiertos con su propia flecha de volver. No esconden la barra inferior del iPhone; en el iPad evitan
    /// que la barra de arriba repita la flecha.
    @Published private(set) var modulosConFlecha: Set<UUID> = []

    /// La pantalla a la vista ya trae cómo volver.
    var traeSuFlecha: Bool { barraInferiorOculta || !modulosConFlecha.isEmpty }

    func moduloConFlecha(_ token: UUID, visible: Bool) {
        guard modulosConFlecha.contains(token) != visible else { return }
        if visible { modulosConFlecha.insert(token) } else { modulosConFlecha.remove(token) }
    }

    /// Pantallas de iPad que usan todo el ancho (lista con su detalle al lado): sin el tope de lectura del shell.
    @Published private(set) var conAnchoCompleto: Set<UUID> = []

    func anchoCompleto(_ token: UUID, visible: Bool) {
        guard conAnchoCompleto.contains(token) != visible else { return }
        if visible { conAnchoCompleto.insert(token) } else { conAnchoCompleto.remove(token) }
    }

    /// iPad: el detalle que va a la derecha de la lista a la vista (`nxDetalle`).
    @Published private(set) var panel: NxPanelDerecho?

    /// Sin animación: la pila del panel nunca se estrena a media transición de la lista. En una corrida del iPad (29-12-2026) la app
    /// se cerró al armar una pila de navegación; esta es la causa probable, no comprobada.
    func ponerPanel(_ nuevo: NxPanelDerecho) {
        var directo = Transaction(animation: nil)
        directo.disablesAnimations = true
        withTransaction(directo) { panel = nuevo }
    }

    /// Solo lo quita quien lo puso: al cambiar de pantalla, la nueva aparece antes de que se vaya la anterior.
    func quitarPanel(_ token: UUID) {
        if panel?.token == token { panel = nil }
    }

    func ocultarBarraInferior(_ token: UUID) {
        guard !ocultanBarraInferior.contains(token) else { return }
        ocultanBarraInferior.insert(token)
    }

    func mostrarBarraInferior(_ token: UUID) {
        guard ocultanBarraInferior.contains(token) else { return }
        ocultanBarraInferior.remove(token)
    }
}

// MARK: - Barra superior

/// Las dos barras superiores de la app.
enum NxNavBarEstilo {
    /// Core (canvas del 28-10): fondo #EEF1F5 (el de la pantalla), título 17 SemiBold #14171F,
    /// flecha de volver y campana en #14171F.
    case core
    /// Portal de clientes y sucursales: la verde de marca con letras blancas (Android la conserva).
    case portal

    var fondo: Color { self == .portal ? NxColors.brand : NxColors.surface }
    /// Título, campana y botones propios de la barra.
    var tinta: Color { self == .portal ? Color.white : NxColors.fg }
    var tamanoTitulo: CGFloat { self == .portal ? 16 : 17 }
    /// La verde se pinta con rasgo oscuro: así la flecha de volver y los botones con el acento
    /// salen blancos (`AccentColor` es blanco con rasgo oscuro y `NxBarraSuperior.tinte` también).
    /// La de Core NO fuerza nada (`nil`): sigue el tema de la app. Antes se forzaba `.light` y, con el teléfono en
    /// oscuro, la barra salía clara sobre un cuerpo oscuro, con el título y el reloj invisibles (revisión del 05-12).
    var esquema: ColorScheme? { self == .portal ? .dark : nil }
}

/// Lo que SwiftUI no deja pintar por pantalla: el color de la flecha de volver del sistema.
enum NxBarraSuperior {
    /// #14171F en la barra clara de Core y blanco en la verde del portal (la que va con rasgo
    /// oscuro). Sin esto la flecha saldría en el verde del acento.
    static let tinte = UIColor { rasgos in
        rasgos.userInterfaceStyle == .dark
            ? UIColor.white
            : UIColor(red: 0x14 / 255.0, green: 0x17 / 255.0, blue: 0x1F / 255.0, alpha: 1)
    }

    /// Se llama una vez al arrancar (`AppDelegate`, en el hilo principal), antes de crear la
    /// primera barra. Si SwiftUI le pusiera encima el acento, la flecha saldría verde: se ve
    /// igual, solo cambia el tono.
    static func configurar() {
        NxBarraInferior.configurar()
        UINavigationBar.appearance().tintColor = tinte
        // Títulos en IBM Plex Sans SemiBold con trazo apretado (grande 34 y de barra 17), crecen con
        // Dynamic Type. Sin el TTF se queda la del sistema.
        let barra = UINavigationBar.appearance()
        if let grande = UIFont(name: NxFont.seminegrita, size: 34) {
            barra.largeTitleTextAttributes = [
                .font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: grande),
                .kern: -0.6,
            ]
        }
        if let chico = UIFont(name: NxFont.seminegrita, size: 17) {
            barra.titleTextAttributes = [.font: UIFontMetrics(forTextStyle: .headline).scaledFont(for: chico)]
        }
    }
}

/// La barra inferior NATIVA del shell (Ola 1, 19-12-2026): fondo y filo del sistema (translúcida, se aclara sola al
/// desplazar) y la pestaña activa en el verde de marca.
enum NxBarraInferior {
    /// PROPUESTA DE DISEÑO, REVERSIBLE CON UNA LÍNEA: el color de la pestaña activa. Es el verde de texto de marca
    /// (`brandText`: #0B7A63 en claro, #4CC7AB en oscuro; 6.4:1 sobre blanco, AA con letra de 10 pt). Para volver a la tinta
    /// neutra de antes, cambia el valor por `NxBarraSuperior.tinte`.
    static let colorActiva: UIColor = NxColors.uiBrandText

    /// El de las pestañas sin elegir. Adam 21-12 («los íconos de hasta abajo no se ven totalmente bien»): el gris
    /// secundario del sistema (60 % de opacidad) los dejaba deslavados; ahora es el gris de texto secundario de la marca,
    /// sólido (#4B5568 en claro, #A3ACBA en oscuro).
    static let colorInactiva = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0xA3 / 255, green: 0xAC / 255, blue: 0xBA / 255, alpha: 1)
            : UIColor(red: 0x4B / 255, green: 0x55 / 255, blue: 0x68 / 255, alpha: 1)
    }

    /// Se llama desde `NxBarraSuperior.configurar()`, una vez al arrancar y antes de crear el `TabView`.
    static func configurar() {
        let apariencia = UITabBarAppearance()
        apariencia.configureWithDefaultBackground()
        let disposiciones: [UITabBarItemAppearance] = [
            apariencia.stackedLayoutAppearance,
            apariencia.inlineLayoutAppearance,
            apariencia.compactInlineLayoutAppearance,
        ]
        for disposicion in disposiciones {
            disposicion.selected.iconColor = colorActiva
            disposicion.selected.titleTextAttributes = [.foregroundColor: colorActiva]
            disposicion.normal.iconColor = colorInactiva
            disposicion.normal.titleTextAttributes = [.foregroundColor: colorInactiva]
        }
        let barra = UITabBar.appearance()
        barra.standardAppearance = apariencia
        barra.scrollEdgeAppearance = apariencia
        barra.tintColor = colorActiva
        barra.unselectedItemTintColor = colorInactiva
    }
}

/// `true` cuando una vista de DENTRO ya puso su propia barra: la de fuera no repite campana ni
/// título (si el shell y la pantalla la aplican los dos, se ve una sola campana).
private struct NxBrandNavBarInteriorKey: PreferenceKey {
    static let defaultValue = false

    static func reduce(value: inout Bool, nextValue: () -> Bool) {
        value = value || nextValue()
    }
}

/// El título (y el dibujo) que pide la pantalla de adentro: Operativo se abre como «Comercial» desde su cuadro.
struct NxTituloDeAreaKey: PreferenceKey {
    static let defaultValue: String? = nil

    static func reduce(value: inout String?, nextValue: () -> String?) {
        value = value ?? nextValue()
    }
}

private struct NxBrandNavBarModifier: ViewModifier {
    let title: String?
    let showsBell: Bool
    let estilo: NxNavBarEstilo
    /// Clave del módulo (`ModulosRules`): su ícono en un cuadro de su color junto al título (capataz 13-12) y, desde la
    /// Ola 1, su tinta en toda la pantalla (`nxAcentoModulo`).
    let modulo: String?
    /// `true` = título GRANDE (raíz de una pestaña). También lo lleva, sin pedirlo, toda pantalla con `modulo`. `false` = barra compacta de pantallas de detalle y formularios.
    let grande: Bool
    @Environment(\.nxOpenNotifications) private var openNotifications
    @Environment(\.nxAcentoModulo) private var acentoHeredado
    @Environment(\.nxDibujoModulo) private var dibujoHeredado
    @State private var hayOtraDentro = false
    @Environment(\.nxAnchoDelFondo) private var anchoDelFondo
    /// iPad, pantalla en la columna centrada: la barra no lleva fondo ni filo propios (se cortarían a media pantalla); la tapa
    /// el mismo trozo de luz que hay detrás.
    @State private var enColumna = false
    /// «Comercial»: título propio del área; su dibujo es el del mismo nombre.
    @State private var area: String?

    /// «Mi plan» cambia el título, no el dibujo: sigue siendo el de su módulo.
    private var dibujoDelArea: String? { area == ModulosRules.miPlan ? nil : area?.lowercased() }

    private var tintaModulo: NxTinta? {
        guard let modulo, let datos = ModulosRules.porClave(modulo) else { return nil }
        return ModulosRules.tinta(de: datos)
    }

    private var tituloGrande: Bool {
        guard estilo == .core else { return false }
        // Toda raíz de módulo se ve igual: título de 23 y barra que solo se vuelve sólida al desplazar.
        return grande || modulo != nil
    }

    /// Una pantalla de detalle o formulario (apilada, no raíz de módulo) no lleva barra inferior: el contenido manda.
    private var sinBarraInferior: Bool { estilo == .core && modulo == nil && !grande }

    private var fondoBarra: Color {
        estilo.fondo
    }

    private var muestraTitulo: Bool { title != nil && !hayOtraDentro }
    private var muestraCampana: Bool { showsBell && openNotifications != nil && !hayOtraDentro }

    func body(content: Content) -> some View {
        conTitulo(
            content
                .overlay(alignment: .top) {
                    if enColumna { NxFondoDeCabecera().frame(height: 0) }
                }
                .background {
                    GeometryReader { geo in
                        let ahora = estilo == .core && NxLosaInferior.enColumna(propio: geo.size.width, total: anchoDelFondo)
                        Color.clear
                            .onAppear { enColumna = ahora }
                            .onChange(of: ahora) { _, nuevo in enColumna = nuevo }
                    }
                }
                .onPreferenceChange(NxBrandNavBarInteriorKey.self) { hayOtraDentro = $0 }
                .onPreferenceChange(NxTituloDeAreaKey.self) { area = $0 }
                .environment(\.nxAcentoModulo, tintaModulo?.relleno ?? acentoHeredado)
                .environment(\.nxDibujoModulo, dibujoDelArea ?? modulo ?? dibujoHeredado)
        )
        // Homologación con Android (Adam, 24-12-2026: «que sean igualitos»): el título va en la misma fila que la flecha y las
        // acciones, a la izquierda y con el cuadro de su módulo; ya no baja a un segundo renglón (`NxLargeTopBar` de Android).
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(fondoBarra, for: .navigationBar)
        // La raíz de un módulo deja ver la luz del fondo y se vuelve sólida al desplazar; el detalle va siempre sólido.
        .toolbarBackground(enColumna ? Visibility.hidden : (tituloGrande ? Visibility.automatic : Visibility.visible), for: .navigationBar)
        // Core: la barra toma el tema de la app (clara de día, oscura de noche; la hora y la batería las pone
        // `NxStatusBar`). Portal: barra «oscura» para que la flecha y los botones salgan blancos.
        .toolbarColorScheme(estilo.esquema, for: .navigationBar)
        // Volver = solo la flecha, sin el nombre de la pantalla anterior (Android).
        .toolbarRole(.editor)
        .toolbar {
            if muestraTitulo {
                ToolbarItem(placement: .principal) {
                    NxBrandNavTitle(text: area ?? title ?? "", estilo: estilo, modulo: dibujoDelArea ?? modulo, grande: tituloGrande)
                }
            }
            if muestraCampana {
                ToolbarItem(placement: .topBarTrailing) {
                    NxBellButton(tinta: estilo.tinta, action: openNotifications ?? {})
                }
            }
        }
        // SISTEMA-APPS (03-12-2026): fuera la franja degradada bajo la barra. Un divisor neutro de
        // 1 px (`border`). Si otra pantalla de adentro aplica la barra, la pinta ella y aquí no se
        // duplica. Con título grande el filo lo pone la propia barra.
        .safeAreaInset(edge: .top, spacing: 0) {
            if estilo == .core && !hayOtraDentro && !tituloGrande && !enColumna {
                Rectangle()
                    .fill(NxColors.border)
                    .frame(height: 1)
                    .accessibilityHidden(true)
            }
        }
        .modifier(NxOcultaBarraInferiorModifier(activo: sinBarraInferior))
        .modifier(NxModuloConFlechaModifier(activo: estilo == .core && modulo != nil && !grande))
        .preference(key: NxBrandNavBarInteriorKey.self, value: true)
    }

    /// `title` no cambia durante la vida del modificador: la rama es estable y no
    /// recrea la pantalla.
    @ViewBuilder
    private func conTitulo<V: View>(_ view: V) -> some View {
        if let title {
            view.navigationTitle(title)
        } else {
            view
        }
    }
}

/// Título de la barra en una línea. En Core va a la izquierda, junto a la flecha: 24 en la raíz de una pestaña o de un módulo
/// (con el cuadro de su ícono) y 20 en un detalle, como Android. En el portal, 16 blanco y al centro.
struct NxBrandNavTitle: View {
    let text: String
    let estilo: NxNavBarEstilo
    var modulo: String? = nil
    var grande: Bool = false

    private var fuente: Font {
        if estilo == .portal { return .system(size: estilo.tamanoTitulo, weight: .semibold) }
        // La raíz de una pestaña va en 30, como la maqueta v4; la de un módulo lleva su dibujo y va en 23.
        guard grande else { return NxFont.titulo(20, relativeTo: .title3) }
        return NxFont.titulo(modulo == nil ? 30 : 23, relativeTo: .title)
    }

    var body: some View {
        if estilo == .portal {
            contenido
        } else {
            contenido
                // El ancho ideal va más ancho que la pantalla a propósito: sin él, UIKit mide solo el texto y, cuando la barra no
                // trae botones a la derecha, lo centra. Así ocupa siempre lo libre y el título queda a la izquierda.
                .frame(idealWidth: 1200, maxWidth: .infinity, alignment: .leading)
                // La barra del sistema mide 44: la letra crece hasta donde cabe y no se corta.
                .dynamicTypeSize(...DynamicTypeSize.xLarge)
        }
    }

    private var contenido: some View {
        HStack(spacing: 10) {
            if let modulo, NxIconoColor.tiene(modulo) {
                // El dibujo de color de la cuadrícula de Módulos (24-12), el mismo que pinta Android.
                NxIconoColorCuadro(clave: modulo, lado: 34)
            } else if let modulo, let datos = ModulosRules.porClave(modulo) {
                Image(systemName: datos.icono)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Color.white)
                    .frame(width: 32, height: 32)
                    .background(ModulosRules.tinta(de: datos).relleno, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .accessibilityHidden(true)
            }
            Text(text)
                .font(fuente)
                .foregroundStyle(estilo.tinta)
                .tracking(grande ? -0.7 : -0.2)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .truncationMode(.tail)
                .accessibilityAddTraits(.isHeader)
        }
    }
}

/// La cabecera de una pestaña raíz, igual a la de Android: título a la izquierda y, a la derecha, lo propio de la pantalla
/// (`accesorio`), la campana y la foto de quien usa la app.
private struct NxRaizModifier<Accesorio: View>: ViewModifier {
    let titulo: String
    let accesorio: Accesorio
    /// Maqueta v4: en Actividades, Chat y Asistencia la campana y la foto se quedan en Inicio.
    var conPerfil: Bool = true
    @Environment(\.nxOpenNotifications) private var openNotifications
    @Environment(\.nxOpenPerfil) private var openPerfil
    @ObservedObject private var session = SessionStore.shared

    func body(content: Content) -> some View {
        content
            .navigationTitle(titulo)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(NxColors.surface, for: .navigationBar)
            // Volver = solo la flecha, sin el nombre de la pestaña (igual que `nxBrandNavBar`).
            .toolbarRole(.editor)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    NxBrandNavTitle(text: titulo, estilo: .core, grande: true)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    HStack(spacing: 2) {
                        accesorio
                        // Sin foto que abrir (iPad de escritorio), la campana tampoco se repite: las dos están en la barra de arriba.
                        if conPerfil, let openPerfil {
                            if let openNotifications { NxBellButton(action: openNotifications) }
                            foto(openPerfil)
                        }
                    }
                }
            }
            .preference(key: NxBrandNavBarInteriorKey.self, value: true)
    }

    @ViewBuilder
    private func foto(_ abrir: @escaping () -> Void) -> some View {
        if let user = session.currentUser {
            Button {
                NxHaptics.tick()
                abrir()
            } label: {
                NxAvatar(nombre: user.nombre, url: user.avatarUrl, size: 38, estilo: .persona)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityLabel("Tu perfil")
            .accessibilityIdentifier("cabecera-perfil")
        }
    }
}

extension View {
    /// Barra superior de esta pantalla, siempre visible. En Core (por omisión) es la clara del
    /// canvas: fondo #EEF1F5 (el de la pantalla), título 17 SemiBold #14171F en una línea,
    /// flecha de volver #14171F (solo si la pantalla está apilada) y, a la derecha, la campana
    /// #14171F con su insignia roja. La hora y la batería van en oscuro (`NxStatusBar`).
    ///
    /// - `title`: si se da, se pinta con la letra y la posición de Android y se usa como
    ///   `navigationTitle`. Con `nil` se respeta el título que ponga la pantalla.
    /// - `showsBell`: SISTEMA-APPS: una sola campana, solo en las pantallas RAÍZ (Inicio, Actividades,
    ///   Chat, Asistencia, Más), que la piden con `showsBell: true`. Las pantallas de detalle, las
    ///   cubiertas y Notificaciones no llevan campana (por omisión `false`).
    /// - `estilo`: `.portal` para la verde con letras blancas del portal de clientes.
    ///
    /// Regla: lo aplica QUIEN ABRE la pantalla (el shell a sus pestañas y
    /// cubiertas, el hub a sus módulos, cada pantalla a lo que empuja). Si dos lo
    /// aplican a la misma vista no pasa nada: se ve una sola campana.
    /// - `modulo`: clave del módulo (`ModulosRules`); da su tinta a la pantalla (chips, pestañas, avance, vacíos, barra).
    /// - `grande`: título grande nativo para la raíz de un módulo (Ola 1, 19-12-2026). Sin él (y sin `modulo`) la pantalla
    ///   es un detalle o un formulario: barra compacta y SIN barra inferior.
    func nxBrandNavBar(
        title: String? = nil,
        showsBell: Bool = false,
        estilo: NxNavBarEstilo = .core,
        modulo: String? = nil,
        grande: Bool = false
    ) -> some View {
        modifier(NxBrandNavBarModifier(title: title, showsBell: showsBell, estilo: estilo, modulo: modulo, grande: grande))
    }

    /// Pestaña raíz: el título a la izquierda y, en la misma fila, lo propio de la pantalla, la campana y la foto (Android
    /// `NxLargeTopBar`). Las pantallas que se empujan desde aquí siguen con `nxBrandNavBar`.
    func nxRaizGrande(_ title: String) -> some View {
        modifier(NxRaizModifier(titulo: title, accesorio: EmptyView()))
    }

    func nxRaizGrande<Accesorio: View>(_ title: String, conPerfil: Bool = true, @ViewBuilder accesorio: () -> Accesorio) -> some View {
        modifier(NxRaizModifier(titulo: title, accesorio: accesorio(), conPerfil: conPerfil))
    }

    /// Oculta la barra inferior del shell mientras esta pantalla está a la vista
    /// (Android `conBarraInferior = false`). Fuera del shell no hace nada.
    func nxOcultaBarraInferior() -> some View {
        modifier(NxOcultaBarraInferiorModifier(activo: true))
    }
}

/// Avisa al shell que este módulo, abierto desde otra pantalla, ya trae su flecha de volver.
private struct NxModuloConFlechaModifier: ViewModifier {
    var activo: Bool
    @Environment(\.nxShellChrome) private var chrome
    @State private var token = UUID()

    func body(content: Content) -> some View {
        content
            .onAppear { if activo { chrome?.moduloConFlecha(token, visible: true) } }
            .onDisappear { chrome?.moduloConFlecha(token, visible: false) }
    }
}

/// Esconde la barra inferior NATIVA mientras esta pantalla está apilada (`.toolbar(.hidden, for: .tabBar)`) y avisa al
/// shell para que quite también lo que flota sobre ella (mini-reproductor, aviso de demostración).
private struct NxOcultaBarraInferiorModifier: ViewModifier {
    var activo: Bool
    @Environment(\.nxShellChrome) private var chrome
    @State private var token = UUID()

    func body(content: Content) -> some View {
        content
            .toolbar(activo ? Visibility.hidden : Visibility.automatic, for: .tabBar)
            .onAppear { if activo { chrome?.ocultarBarraInferior(token) } }
            .onDisappear { chrome?.mostrarBarraInferior(token) }
    }
}

/// Campana ÚNICA de la app (SISTEMA-APPS): icono de contorno, 44 pt de toque y la misma insignia
/// numérica en todas las pantallas raíz. La usan la barra superior de Actividades, Chat, Asistencia
/// y Más, y la cabecera de Inicio. Identificador `bell-button` para las pruebas de UI.
struct NxBellButton: View {
    var tinta: Color = NxColors.fg
    let action: () -> Void
    @ObservedObject private var badge = NotificationsBadgeStore.shared

    var body: some View {
        Button(action: action) {
            ZStack(alignment: .topTrailing) {
                Image(systemName: "bell")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(tinta)
                    .frame(width: 44, height: 44)
                if badge.unreadCount > 0 {
                    NxCountBadge(count: badge.unreadCount)
                        .fixedSize()
                        .offset(x: -2, y: 4)
                }
            }
            .contentShape(Rectangle())
        }
        .tint(tinta)
        .accessibilityLabel(badge.unreadCount > 0 ? "Notificaciones, \(badge.unreadCount) sin leer" : "Notificaciones")
        .accessibilityIdentifier("bell-button")
    }
}

/// Insignia roja de conteo (Material 3 `Badge`): 18 de alto, «99+» desde 100, letra de 12.
struct NxCountBadge: View {
    let count: Int
    /// Rojo solo para lo no leído (convención de plataforma); un conteo de pendientes va en gris pizarra (Android `badgeNeutro`).
    var neutra: Bool = false
    /// Aro del color de la barra para que la insignia no se funda con el ícono relleno de la pestaña activa.
    var aro: Color? = nil

    var body: some View {
        Text(count > 99 ? "99+" : "\(count)")
            .font(NxFont.fijo(size: 12, weight: .semibold))
            .monospacedDigit()
            .foregroundStyle(neutra ? NxColors.card : Color.white)
            .lineLimit(1)
            .padding(.horizontal, 5)
            .frame(minWidth: 18, minHeight: 18)
            .background(neutra ? NxColors.fg2 : NxColors.insignia, in: Capsule())
            .overlay {
                if let aro { Capsule().strokeBorder(aro, lineWidth: 1.5).padding(-1.5) }
            }
            .accessibilityHidden(true)
    }
}

// MARK: - Destinos de la barra inferior y del riel

/// Un destino de la barra inferior (nativa) y del riel de pantallas anchas (`NxBarraLateral`).
struct NxBottomBarItem: Identifiable {
    /// Clave estable; el botón lleva `accessibilityIdentifier("tab-<id>")`.
    let id: String
    let title: String
    /// SF Symbol de contorno (inactiva), como `Icons.Outlined` de Android.
    let systemImage: String
    /// SF Symbol relleno (activa), como `Icons.Filled` de Android.
    let selectedSystemImage: String
    /// Conteo de la insignia; 0 = sin insignia.
    var badge: Int = 0
    /// Cómo se lee la insignia en VoiceOver: «3 pendientes», «3 sin leer».
    var badgeNoun: String = "pendientes"
    /// Insignia gris pizarra en vez de roja: pendientes que no son mensajes sin leer.
    var badgeNeutra: Bool = false
    /// Dibujo de color (`NxIconoColor`) del destino; sin él, el símbolo.
    var dibujo: String? = nil
}
