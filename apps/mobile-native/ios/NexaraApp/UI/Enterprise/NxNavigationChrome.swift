import SwiftUI
import UIKit

// MARK: - Cromo de navegación igual a Android
//
// Barra superior de Core clara, sobre el fondo de la pantalla (Android `TopAppBar` con
// `NxCoreTopAppBarColors`, canvas de las apps del 28-10); la verde con letras blancas queda
// para el portal (`NxBrandTopAppBarColors`). Barra inferior propia, blanca (Android
// `NxBottomTabBar`). Las usa `CoreShellView`; las pantallas solo aplican `.nxBrandNavBar(…)`
// a lo que ellas mismas empujan o presentan.

// MARK: - Entorno que pone el shell

private struct NxOpenNotificationsKey: EnvironmentKey {
    static let defaultValue: (() -> Void)? = nil
}

private struct NxShellChromeKey: EnvironmentKey {
    static let defaultValue: NxShellChrome? = nil
}

extension EnvironmentValues {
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
        UINavigationBar.appearance().tintColor = tinte
        // Maquetas 16-12: títulos en Inter Tight SemiBold con trazo apretado (grande 34 y de barra 17), crecen con
        // Dynamic Type. Sin el TTF se queda la del sistema.
        let barra = UINavigationBar.appearance()
        if let grande = UIFont(name: NxFont.interTightSemiBold, size: 34) {
            barra.largeTitleTextAttributes = [
                .font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: grande),
                .kern: -0.6,
            ]
        }
        if let chico = UIFont(name: NxFont.interTightSemiBold, size: 17) {
            barra.titleTextAttributes = [.font: UIFontMetrics(forTextStyle: .headline).scaledFont(for: chico)]
        }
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

private struct NxBrandNavBarModifier: ViewModifier {
    let title: String?
    let showsBell: Bool
    let estilo: NxNavBarEstilo
    /// Clave del módulo (`ModulosRules`): su ícono en un cuadro de su color junto al título (capataz 13-12).
    let modulo: String?
    @Environment(\.nxOpenNotifications) private var openNotifications
    @State private var hayOtraDentro = false

    private var muestraTitulo: Bool { title != nil && !hayOtraDentro }
    private var muestraCampana: Bool { showsBell && openNotifications != nil && !hayOtraDentro }

    func body(content: Content) -> some View {
        conTitulo(
            content.onPreferenceChange(NxBrandNavBarInteriorKey.self) { hayOtraDentro = $0 }
        )
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(estilo.fondo, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        // Core: la barra toma el tema de la app (clara de día, oscura de noche; la hora y la batería las pone
        // `NxStatusBar`). Portal: barra «oscura» para que la flecha y los botones salgan blancos.
        .toolbarColorScheme(estilo.esquema, for: .navigationBar)
        // Volver = solo la flecha, sin el nombre de la pantalla anterior (Android).
        .toolbarRole(.editor)
        .toolbar {
            if muestraTitulo {
                ToolbarItem(placement: .principal) {
                    NxBrandNavTitle(text: title ?? "", estilo: estilo, modulo: modulo)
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
        // duplica.
        .safeAreaInset(edge: .top, spacing: 0) {
            if estilo == .core && !hayOtraDentro {
                Rectangle()
                    .fill(NxColors.border)
                    .frame(height: 1)
                    .accessibilityHidden(true)
            }
        }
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

/// Título de la barra en una línea: 17 SemiBold #14171F en Core, 16 SemiBold blanco en el
/// portal (Android `titleMedium`).
private struct NxBrandNavTitle: View {
    let text: String
    let estilo: NxNavBarEstilo
    var modulo: String? = nil

    var body: some View {
        HStack(spacing: 10) {
            if let modulo, let datos = ModulosRules.porClave(modulo) {
                Image(systemName: datos.icono)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Color.white)
                    .frame(width: 28, height: 28)
                    .background(ModulosRules.tinta(de: datos).relleno, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .accessibilityHidden(true)
            }
            Text(text)
                .font(.system(size: estilo.tamanoTitulo, weight: .semibold))
                .foregroundStyle(estilo.tinta)
                .lineLimit(1)
                .truncationMode(.tail)
                .accessibilityAddTraits(.isHeader)
        }
    }
}

extension View {
    /// Barra superior de esta pantalla, siempre visible. En Core (por omisión) es la clara del
    /// canvas: fondo #EEF1F5 (el de la pantalla), título 17 SemiBold #14171F en una línea,
    /// flecha de volver #14171F (solo si la pantalla está apilada) y, a la derecha, la campana
    /// #14171F con su insignia roja. La hora y la batería van en oscuro (`NxStatusBar`).
    ///
    /// - `title`: si se da, se pinta con la letra exacta de Android y se usa como
    ///   `navigationTitle`. Con `nil` se respeta el título que ponga la pantalla.
    /// - `showsBell`: SISTEMA-APPS: una sola campana, solo en las pantallas RAÍZ (Inicio, Actividades,
    ///   Chat, Asistencia, Más), que la piden con `showsBell: true`. Las pantallas de detalle, las
    ///   cubiertas y Notificaciones no llevan campana (por omisión `false`).
    /// - `estilo`: `.portal` para la verde con letras blancas del portal de clientes.
    ///
    /// Regla: lo aplica QUIEN ABRE la pantalla (el shell a sus pestañas y
    /// cubiertas, el hub a sus módulos, cada pantalla a lo que empuja). Si dos lo
    /// aplican a la misma vista no pasa nada: se ve una sola campana.
    func nxBrandNavBar(title: String? = nil, showsBell: Bool = false, estilo: NxNavBarEstilo = .core, modulo: String? = nil) -> some View {
        modifier(NxBrandNavBarModifier(title: title, showsBell: showsBell, estilo: estilo, modulo: modulo))
    }

    /// Pestaña raíz con el título GRANDE del sistema (34, el mismo de Chat y Módulos con `NxPantallaGrande`):
    /// «una sola cabecera por pestaña raíz» de la dirección v2. Capataz de apps 06-12: Actividades y Asistencia
    /// llevaban la barra compacta de 17 de las pantallas de detalle y en Android van con título grande.
    /// Las pantallas que se empujan desde aquí siguen con `nxBrandNavBar` (compacta).
    func nxRaizGrande(_ title: String) -> some View {
        self
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.large)
            .toolbarBackground(NxColors.surface, for: .navigationBar)
            // Volver = solo la flecha, sin el nombre de la pestaña (igual que `nxBrandNavBar`).
            .toolbarRole(.editor)
            .preference(key: NxBrandNavBarInteriorKey.self, value: true)
    }

    /// Oculta la barra inferior del shell mientras esta pantalla está a la vista
    /// (Android `conBarraInferior = false`). Fuera del shell no hace nada.
    func nxOcultaBarraInferior() -> some View {
        modifier(NxOcultaBarraInferiorModifier())
    }
}

private struct NxOcultaBarraInferiorModifier: ViewModifier {
    @Environment(\.nxShellChrome) private var chrome
    @State private var token = UUID()

    func body(content: Content) -> some View {
        content
            .onAppear { chrome?.ocultarBarraInferior(token) }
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
            .font(.system(size: 12, weight: .semibold))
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

// MARK: - Barra inferior

/// Un destino de la barra inferior.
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
}

/// Barra inferior de Core (Android `NxBottomTabBar`, canvas «App · Mi día» del 28-10):
/// blanca, con una sombra suave hacia arriba, 80 de alto más el área segura. La activa va en
/// el verde de marca #168570 (icono relleno y texto 12 SemiBold), sin pastilla; las demás,
/// icono de contorno y texto 12 Medium #5B6272. Insignia roja con «99+» en la esquina del
/// icono. Vibración ligera al cambiar de pestaña; tocar la activa no hace nada (como Android).
struct NxBottomBar: View {
    let items: [NxBottomBarItem]
    let selectedId: String
    let onSelect: (String) -> Void

    static let height: CGFloat = 80

    var body: some View {
        HStack(alignment: .top, spacing: NxSpacing.xs) {
            ForEach(items) { item in
                NxBottomBarButton(item: item, selected: item.id == selectedId) {
                    guard item.id != selectedId else { return }
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    onSelect(item.id)
                }
            }
        }
        .padding(.horizontal, NxSpacing.xs)
        .frame(maxWidth: .infinity)
        .frame(height: Self.height)
        .background {
            // Vidrio hasta el borde de abajo, con un filo de 1 px arriba (maquetas 16-12-2026: limpio, tipo Apple).
            Rectangle()
                .fill(.ultraThinMaterial)
                .overlay(NxColors.card.opacity(0.72))
                .overlay(alignment: .top) {
                    Rectangle().fill(NxColors.border).frame(height: 1)
                }
                .ignoresSafeArea(edges: .bottom)
        }
        .accessibilityElement(children: .contain)
    }
}

private struct NxBottomBarButton: View {
    let item: NxBottomBarItem
    let selected: Bool
    let action: () -> Void

    private var etiquetaAccesible: String {
        item.badge > 0 ? "\(item.title), \(item.badge) \(item.badgeNoun)" : item.title
    }

    var body: some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: selected ? item.selectedSystemImage : item.systemImage)
                    .font(.system(size: 21, weight: .medium))
                    .foregroundStyle(selected ? NxColors.fg : NxColors.muted)
                    .frame(width: 24, height: 24)
                    .overlay(alignment: .topLeading) {
                        if item.badge > 0 {
                            NxCountBadge(count: item.badge, neutra: item.badgeNeutra, aro: NxColors.card)
                                .fixedSize()
                                .offset(x: 12, y: -4)
                        }
                    }
                    .frame(width: 64, height: 32)
                    // La pestaña activa: tinta sobre una pastilla suave (`sel`), sin verde.
                    .background(selected ? NxColors.seleccion : Color.clear, in: Capsule())
                Text(item.title)
                    .font(.system(size: 12, weight: selected ? .semibold : .medium))
                    .foregroundStyle(selected ? NxColors.fg : NxColors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .padding(.top, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .contentShape(Rectangle())
            .animation(.easeOut(duration: 0.2), value: selected)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(etiquetaAccesible)
        .accessibilityAddTraits(selected ? AccessibilityTraits.isSelected : [])
        .accessibilityIdentifier("tab-\(item.id)")
    }
}
