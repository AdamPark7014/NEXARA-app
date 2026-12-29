import SwiftUI
import UIKit

// MARK: - Paridad visual con Android
//
// Componentes con el MISMO aspecto que los de la app Android (la referencia que
// aprobó el dueño): radios, rellenos, tamaños de letra, pesos, bordes y sombras.
// Cada uno dice de qué pieza de Android sale. Los colores salen de `NxColors`.
//
// Regla para las pantallas: nada de `List(.insetGrouped)`, `Form` ni
// `ContentUnavailableView` para imitar a Android; fondo `NxColors.surface`,
// tarjetas blancas (`NxPanelShell`, `MoreTarjeta`, `.nxCard()`) y estas piezas.

// MARK: - Tipografía

/// Escala tipográfica ÚNICA (Ola 1 del rediseño, 19-12-2026): cinco tamaños — título 22, sección 17, cuerpo 15,
/// secundario 13, mínima 12 — que ahora SIGUEN el Dynamic Type (antes eran fijos y la letra de «Ajustes → Pantalla y
/// brillo → Tamaño del texto» no hacía nada en media app). Cada escalón es un estilo de texto del sistema, que a
/// tamaño normal mide EXACTO lo mismo que antes (title2 22, headline 17, subheadline 15, footnote 13, caption 12):
/// el diseño no se mueve, solo crece o encoge cuando la persona lo pide. `NxV2Type` (Inicio, listas agrupadas, título
/// grande) usa los mismos escalones y la misma familia: ya no hay dos tipografías. Nada por debajo de 12.
enum NxType {
    /// 22 SemiBold: título de pantalla (como el título grande y las cifras de `NxV2Type`).
    static let headlineSmall = NxFont.titulo(22, relativeTo: .title2)
    /// 22 SemiBold: título de pantalla (mismo que `headlineSmall`; un solo escalón).
    static let titleLarge = NxFont.titulo(22, relativeTo: .title2)
    /// 18 SemiBold: encabezado de sección.
    static let titleMedium = NxFont.titulo(18, relativeTo: .headline)
    /// 15 SemiBold: título de tarjeta y de fila.
    static let titleSmall = NxFont.texto(15, weight: .semibold, relativeTo: .subheadline)
    /// 15 normal: cuerpo.
    static let bodyLarge = NxFont.texto(15, weight: .regular, relativeTo: .subheadline)
    /// 15 normal: cuerpo.
    static let bodyMedium = NxFont.texto(15, weight: .regular, relativeTo: .subheadline)
    /// 13 normal: secundario.
    static let bodySmall = NxFont.texto(13, weight: .regular, relativeTo: .footnote)
    /// 15 SemiBold (texto de botones).
    static let labelLarge = NxFont.texto(15, weight: .semibold, relativeTo: .subheadline)
    /// 12 Medium: la mínima.
    static let labelMedium = NxFont.texto(12, weight: .medium, relativeTo: .caption)
    /// 12 Medium: la mínima.
    static let labelSmall = NxFont.texto(12, weight: .medium, relativeTo: .caption)
    /// 12 SemiBold: chips, insignias y estados.
    static let chip = NxFont.texto(12, weight: .semibold, relativeTo: .caption)
    /// 22 Bold: la cifra de una tira o de una tarjeta de dato (usa `.monospacedDigit()` al pintarla).
    static let cifra = NxFont.texto(22, weight: .bold, relativeTo: .title2)
}

/// Letra de toda la app: IBM Plex Sans (Adam, 28-12-2026; Android `LetraNexara` de `ui/theme/Type.kt`, web
/// `--ui-font`). Los TTF van en `Resources/Fonts/` y se registran con `UIAppFonts` (Info.plist).
///
/// Si un TTF no llegó al paquete, cae a la del sistema con el mismo tamaño y peso en vez de a la regular que daría
/// `Font.custom` por su cuenta. Los íconos (`Image(systemName:)`) siguen con `.system`: son símbolos, no letra.
enum NxFont {
    /// Nombres PostScript de los TTF (así los abrevia IBM).
    static let normal = "IBMPlexSans"
    static let media = "IBMPlexSans-Medm"
    static let seminegrita = "IBMPlexSans-SmBld"
    static let negrita = "IBMPlexSans-Bold"

    private static let disponibles = Set(
        [normal, media, seminegrita, negrita].filter { UIFont(name: $0, size: 12) != nil }
    )

    /// El TTF de cada peso; nil si no está en el paquete.
    private static func nombre(_ peso: Font.Weight) -> String? {
        let elegido: String
        switch peso {
        case .bold, .heavy, .black: elegido = negrita
        case .semibold: elegido = seminegrita
        case .medium: elegido = media
        default: elegido = normal
        }
        return disponibles.contains(elegido) ? elegido : nil
    }

    /// Texto de tamaño fijo (el que antes era `.system(size:weight:)`).
    static func fijo(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        guard let nombre = nombre(weight) else { return Font.system(size: size, weight: weight) }
        return Font.custom(nombre, fixedSize: size)
    }

    /// Texto que crece con Dynamic Type.
    static func texto(_ size: CGFloat, weight: Font.Weight = .regular, relativeTo estilo: Font.TextStyle) -> Font {
        guard let nombre = nombre(weight) else { return Font.system(estilo, weight: weight) }
        return Font.custom(nombre, size: size, relativeTo: estilo)
    }

    /// Título de Core de tamaño fijo.
    static func display(size: CGFloat, weight: Font.Weight = .bold) -> Font {
        fijo(size: size, weight: weight)
    }

    /// Título en seminegrita que crece con Dynamic Type.
    static func titulo(_ size: CGFloat, relativeTo estilo: Font.TextStyle) -> Font {
        texto(size, weight: .semibold, relativeTo: estilo)
    }
}

/// Estilo de texto con interlineado de Android (`lineHeight`), para párrafos.
/// `Text("…").nxTextStyle(.bodyMedium)` = 14 normal con alto de línea 20.
enum NxTextStyle {
    case headlineSmall, titleLarge, titleMedium, titleSmall
    case bodyLarge, bodyMedium, bodySmall
    case labelLarge, labelMedium, labelSmall

    var font: Font {
        switch self {
        case .headlineSmall: return NxType.headlineSmall
        case .titleLarge: return NxType.titleLarge
        case .titleMedium: return NxType.titleMedium
        case .titleSmall: return NxType.titleSmall
        case .bodyLarge: return NxType.bodyLarge
        case .bodyMedium: return NxType.bodyMedium
        case .bodySmall: return NxType.bodySmall
        case .labelLarge: return NxType.labelLarge
        case .labelMedium: return NxType.labelMedium
        case .labelSmall: return NxType.labelSmall
        }
    }

    /// Interlineado de 1,3–1,45× (SISTEMA-APPS): ≈ 1,37× el tamaño. IBM Plex Sans ya mide 1,3× por sí sola, así que
    /// solo se le suma 0,07 × tamaño.
    var lineSpacing: CGFloat {
        switch self {
        case .headlineSmall, .titleLarge: return 1.5   // 22
        case .titleMedium: return 1.3                  // 18
        case .titleSmall, .bodyLarge, .bodyMedium, .labelLarge: return 1   // 15
        case .bodySmall: return 0.9                    // 13
        case .labelMedium, .labelSmall: return 0.8     // 12
        }
    }
}

extension View {
    /// Fuente + interlineado de Android para un estilo de `NxTextStyle`.
    func nxTextStyle(_ style: NxTextStyle) -> some View {
        font(style.font).lineSpacing(style.lineSpacing)
    }
}

// MARK: - Superficies, sombras y fondo de pantalla

/// El fondo de una tarjeta: superficie blanca sobre el fondo gris, SIN borde de caja en claro (como una lista agrupada
/// de iOS: el contraste del blanco sobre el gris ya la separa) y con el filo de 1 px solo en oscuro, donde dos grises casi
/// iguales no se distinguen (`NxColors.bordeDeTarjeta`). Dentro de una lista agrupada (`\.nxEnLista`) no pinta nada:
/// la superficie y los separadores son los del grupo.
private struct NxCardSurfaceModifier: ViewModifier {
    let radius: CGFloat
    let fill: Color
    @Environment(\.nxEnLista) private var enLista

    func body(content: Content) -> some View {
        content.background {
            if !enLista {
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .fill(fill)
                    .overlay(
                        RoundedRectangle(cornerRadius: radius, style: .continuous)
                            .strokeBorder(NxColors.borderSubtle, lineWidth: 1)
                    )
                    .nxSombraTarjeta()
            }
        }
    }
}

extension View {
    /// Sin sombra (SISTEMA-APPS, ronda 2: «sombras fuera»). Se conserva el nombre para quien aún lo llama;
    /// la separación la hacen el borde de 1 px o un divisor, nunca un halo.
    func nxElevation(_ dp: CGFloat) -> some View {
        self
    }

    /// Sin sombra (ver `nxElevation`). Solo queda el borde de 1 px de la tarjeta.
    func nxFlotante(_ fuerza: CGFloat = 1) -> some View {
        self
    }

    /// Tarjeta ÚNICA: forma redondeada de superficie con borde de 1 px `border` y un hilo de sombra.
    /// No recorta ni rellena: solo pinta el fondo. `elevation` 0 la deja plana (sin hilo).
    func nxCardSurface(
        radius: CGFloat = NxRadius.l,
        elevation: CGFloat = 2,
        fill: Color = NxColors.card
    ) -> some View {
        modifier(NxCardSurfaceModifier(radius: radius, fill: fill))
    }

    /// Fondo de pantalla de Core hasta los bordes, con la retícula fina de las maquetas
    /// (líneas de 1 px cada 24 pt, casi invisibles). Para pantallas con `ScrollView` / `VStack`.
    func nxScreenBackground() -> some View {
        frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(NxFondoReticula().ignoresSafeArea())
    }

    /// Igual que `nxScreenBackground`, pero además quita el gris de iOS de las
    /// `List` / `Form` de dentro (`scrollContentBackground(.hidden)`). Úsalo solo
    /// en la pantalla que tiene la lista: también vale para sus hojas hijas.
    func nxListBackground() -> some View {
        scrollContentBackground(.hidden)
            .nxScreenBackground()
    }
}

/// Estilo de botón para tarjetas tocables: no cambia colores, solo se atenúa al
/// pulsar (el «ripple» de Android).
struct NxPressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.88 : 1)
            .scaleEffect(configuration.isPressed ? 0.995 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

// MARK: - Tarjetas

/// Tarjeta blanca estándar: radio 16, borde 1 px, relleno 16. Su contenido va en columna SIN
/// separación; pasa `spacing` si la quieres. Con `onClick` toda la tarjeta se toca.
struct NxPanelShell<Content: View>: View {
    var padding: CGFloat
    var spacing: CGFloat
    var onClick: (() -> Void)?
    let content: Content

    init(
        padding: CGFloat = 16,
        spacing: CGFloat = 0,
        onClick: (() -> Void)? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self.padding = padding
        self.spacing = spacing
        self.onClick = onClick
        self.content = content()
    }

    var body: some View {
        if let onClick {
            Button(action: onClick) { panel }
                .buttonStyle(NxPressableStyle())
        } else {
            panel
        }
    }

    private var panel: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCardSurface()
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }
}

/// Renglón-tarjeta (Android `NxListRow`): título 14 SemiBold (2 líneas),
/// subtítulo 12,5 gris (2 líneas), meta 11, chip de estado y algo opcional a la
/// derecha. Usa las etiquetas: `NxListRow(title:…, onClick: { }, trailing: { … })`.
struct NxListRow<Trailing: View>: View {
    let title: String
    var subtitle: String?
    var meta: String?
    var chipText: String?
    var chipTone: NxTone
    var onClick: (() -> Void)?
    /// Si llega, el renglón abre con el monograma de ese nombre en su tinta (clientes, proveedores): identidad a la
    /// vista, como el mosaico de Android, en vez de una lista de solo texto.
    var monograma: String?
    let trailing: Trailing

    init(
        title: String,
        subtitle: String? = nil,
        meta: String? = nil,
        chipText: String? = nil,
        chipTone: NxTone = .neutral,
        monograma: String? = nil,
        onClick: (() -> Void)? = nil,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.monograma = monograma
        self.title = title
        self.subtitle = subtitle
        self.meta = meta
        self.chipText = chipText
        self.chipTone = chipTone
        self.onClick = onClick
        self.trailing = trailing()
    }

    var body: some View {
        NxPanelShell(onClick: onClick) {
            HStack(alignment: .center, spacing: 10) {
                if let monograma, !monograma.isEmpty {
                    NxAvatar(nombre: monograma, size: 40, estilo: .persona)
                        .padding(.trailing, 2)
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    if let subtitle, !subtitle.isEmpty {
                        Text(subtitle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(2)
                    }
                    if let meta, !meta.isEmpty {
                        Text(meta)
                            .font(NxType.labelSmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let chipText, !chipText.isEmpty {
                    NxStatusChip(text: chipText, tone: chipTone)
                }
                trailing
            }
        }
        .accessibilityElement(children: .combine)
    }
}

extension NxListRow where Trailing == EmptyView {
    init(
        title: String,
        subtitle: String? = nil,
        meta: String? = nil,
        chipText: String? = nil,
        chipTone: NxTone = .neutral,
        onClick: (() -> Void)? = nil
    ) {
        self.init(
            title: title,
            subtitle: subtitle,
            meta: meta,
            chipText: chipText,
            chipTone: chipTone,
            onClick: onClick,
            trailing: { EmptyView() }
        )
    }
}

/// Encabezado de sección (alias histórico de `NxSectionHeader`): SISTEMA-APPS pide UN solo
/// encabezado, así que lleva la misma letra: título 17 seminegrita y pista 13 `fg-3`.
struct NxDenseSectionHeader<Trailing: View>: View {
    let title: String
    var hint: String?
    let trailing: Trailing

    init(title: String, hint: String? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.title = title
        self.hint = hint
        self.trailing = trailing()
    }

    var body: some View {
        HStack(alignment: .center, spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 0) {
                Text(title)
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .accessibilityAddTraits(.isHeader)
                if let hint, !hint.isEmpty {
                    Text(hint)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
        }
    }
}

extension NxDenseSectionHeader where Trailing == EmptyView {
    init(title: String, hint: String? = nil) {
        self.init(title: title, hint: hint, trailing: { EmptyView() })
    }
}

/// Separador de 1 px entre filas de una misma superficie (Android `NxRowDivider`).
struct NxRowDivider: View {
    var body: some View {
        Rectangle()
            .fill(NxColors.borderSubtle)
            .frame(height: 1)
            .accessibilityHidden(true)
    }
}

// MARK: - Errores

/// Mensajes técnicos de red → frase que entiende un técnico en campo
/// (Android `nxFriendlyError`).
enum NxFriendlyError {
    static func text(_ raw: String?) -> String {
        let msg = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if msg.isEmpty { return "Revisa tu conexión e inténtalo de nuevo." }
        let lower = msg.lowercased()
        if lower.contains("unable to resolve host") || lower.contains("failed to connect")
            || lower.contains("no address associated") || lower.contains("network is unreachable")
            || lower.contains("offline") || lower.contains("not connected to the internet") {
            return "Sin conexión a internet. Revisa tus datos o Wi‑Fi."
        }
        if lower.contains("timeout") || lower.contains("timed out") {
            return "El servidor tardó demasiado. Inténtalo de nuevo."
        }
        if lower.contains("http 401") || lower.contains("unauthorized") {
            return "Tu sesión expiró. Vuelve a iniciar sesión."
        }
        if lower.contains("http 403") || lower.contains("forbidden") {
            return "No tienes permiso para ver esto."
        }
        if lower.contains("http 404") {
            return "No se encontró la información."
        }
        if lower.hasPrefix("http 5") || lower.contains("internal server error") {
            return "El servidor tuvo un problema. Inténtalo en un momento."
        }
        return msg
    }
}

/// Bloque de error dentro de una pantalla con más cosas (Android `NxErrorBlock`):
/// tarjeta roja suave, «No se pudo cargar», la causa y «Reintentar».
struct NxErrorBlock: View {
    let message: String?
    var onRetry: (() -> Void)? = nil
    /// `false`: solo con su botón (lo que cuesta o abre algo); lo demás también se reintenta al volver la señal.
    var solo = true

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            // Sin «Reintentar» es algo que se mandó, no que se leyó.
            Text(onRetry == nil ? "No se pudo completar" : "No se pudo cargar")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.dangerText)
            Text(NxFriendlyError.text(message))
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            if let onRetry {
                Button("Reintentar", action: solo ? NxReintento.pedir : onRetry)
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .contain)
        // Lo que no se pudo leer sale en su lugar; solo se trae a la vista lo que se mandó y no pasó.
        .nxSeVe(onRetry == nil ? message : nil)
        .nxReintentaSolo(solo ? onRetry : nil)
    }
}

/// Falló una recarga pero la pantalla ya tiene datos (Android
/// `NxRefreshErrorBanner`): cinta ámbar, «No se pudo actualizar…», «Reintentar»
/// y cerrar opcional. Nunca borra lo que ya se veía.
struct NxRefreshErrorBanner: View {
    let message: String?
    var onRetry: (() -> Void)? = nil
    var onDismiss: (() -> Void)? = nil

    private static let tinta = NxColors.warningText
    private static let texto = NxColors.warningText

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            Image(systemName: "icloud.slash")
                .font(.system(size: 15, weight: .regular))
                .foregroundStyle(Self.tinta)
                .frame(width: 18, height: 18)
                .padding(.trailing, 10)
                .accessibilityHidden(true)
            Text("No se pudo actualizar. \(NxFriendlyError.text(message))")
                .font(NxType.bodySmall)
                .foregroundStyle(Self.texto)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
            if onRetry != nil {
                Button(action: NxReintento.pedir) {
                    Text("Reintentar")
                        .font(NxType.titleSmall)
                        .foregroundStyle(Self.tinta)
                        .padding(.horizontal, 8)
                        .nxTapTarget()
                }
                .buttonStyle(.plain)
            }
            if let onDismiss {
                Button(action: onDismiss) {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Self.texto)
                        .nxTapTarget()
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Cerrar aviso")
            }
        }
        .padding(.leading, 14)
        .padding(.trailing, 4)
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .contain)
        .nxReintentaSolo(onRetry)
    }
}

// MARK: - Carga

/// Bloque gris con brillo que barre de izquierda a derecha cada 1,2 s (Android
/// `NxSkeletonBlock`: #E2E8F0 ↔ #F8FAFC). Sin brillo si «Reducir movimiento».
struct NxSkeletonBlock: View {
    var height: CGFloat = 16
    var cornerRadius: CGFloat = 8
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let base = NxColors.border
    private static let brillo = NxColors.surface
    /// Capturas de «cargando» (`NEXARA_DEMO_LENTO=1`): sin brillo, para que la pantalla quede quieta (una animación
    /// continua impide que las pruebas de interfaz detecten la app en reposo).
    private static let quieto = ProcessInfo.processInfo.environment["NEXARA_DEMO_LENTO"] == "1"

    var body: some View {
        let sinMovimiento = reduceMotion || Self.quieto
        TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: sinMovimiento)) { timeline in
            // Sin degradado (SISTEMA-APPS): relleno plano que respira entre la base y el brillo.
            let segundos = timeline.date.timeIntervalSinceReferenceDate
            let fase = segundos.truncatingRemainder(dividingBy: 1.2) / 1.2
            let respiro = sinMovimiento ? 0.0 : 0.5 - 0.5 * cos(fase * 2 * Double.pi)
            Self.base.overlay(Self.brillo.opacity(0.7 * respiro))
        }
        .frame(height: height)
        .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
        .accessibilityHidden(true)
    }
}

/// Lista de carga con la FORMA REAL de las tarjetas (SISTEMA-APPS: «esqueleto con la forma real de
/// la lista»): cada elemento es una tarjeta con borde (radio 16) que lleva un avatar redondo, dos
/// renglones de texto y una píldora, todo con el brillo de `NxSkeletonBlock`. `itemHeight` es el
/// alto mínimo de cada tarjeta; el espacio entre tarjetas es el de la lista (12).
struct NxSkeletonList: View {
    var itemCount: Int = 5
    var itemHeight: CGFloat = 72

    var body: some View {
        VStack(spacing: NxSpacing.listGap) {
            ForEach(0..<max(itemCount, 0), id: \.self) { indice in
                NxSkeletonCard(minHeight: itemHeight, lineas: indice % 2 == 0 ? 2 : 3)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando")
    }
}

/// Una tarjeta de esqueleto: avatar, renglones y píldora.
private struct NxSkeletonCard: View {
    let minHeight: CGFloat
    let lineas: Int

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            NxSkeletonBlock(height: 40, cornerRadius: 20)
                .frame(width: 40)
            VStack(alignment: .leading, spacing: 8) {
                NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 220, alignment: .leading)
                NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s)
                if lineas > 2 {
                    NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s)
                        .frame(maxWidth: 160, alignment: .leading)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            NxSkeletonBlock(height: 22, cornerRadius: 11)
                .frame(width: 56)
        }
        .padding(16)
        .frame(maxWidth: .infinity, minHeight: minHeight, alignment: .topLeading)
        .nxCardSurface(elevation: 0)
    }
}

// MARK: - Chips y estados

/// Píldora de color: fondo al 12 % del color, punto u icono opcional y texto 12 SemiBold en el
/// color. Mismo aspecto que `NxStatusChip`. Pásale un color de TEXTO (`NxColors.successText`,
/// `.warningText`…; `CorePalette` ya lo es), nunca un relleno fuerte, para que la letra pase AA.
struct NxChip: View {
    let text: String
    let color: Color
    var systemImage: String? = nil
    var dot: Bool = false

    var body: some View {
        HStack(spacing: 5) {
            if dot {
                Circle().fill(color).frame(width: 7, height: 7)
            }
            if let systemImage {
                Image(systemName: systemImage)
                    .font(NxType.chip)
                    .frame(width: 14, height: 14)
            }
            Text(text)
                .font(NxType.chip)
                .lineLimit(1)
        }
        .foregroundStyle(color)
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(color.opacity(0.12), in: Capsule())
        .accessibilityElement(children: .combine)
    }
}

/// Estado como punto y palabra (Android `NxStatusDot`). `color == nil` = el gris
/// del flujo normal; se pone color solo cuando ese renglón pide acción.
struct NxStatusDot: View {
    let text: String
    var color: Color? = nil
    var fontSize: CGFloat = 13
    var fontWeight: Font.Weight = .medium
    var maxLines: Int = 1

    var body: some View {
        let tinta = color ?? NxColors.fg2
        // Escala con el texto del sistema: `fontSize` solo elige el escalón (≤ 12 mínimo, el resto secundario).
        let estilo: Font.TextStyle = fontSize <= 12 ? Font.TextStyle.caption : Font.TextStyle.footnote
        HStack(alignment: .center, spacing: 6) {
            Circle().fill(tinta).frame(width: 6, height: 6)
            Text(text)
                .font(NxFont.texto(fontSize <= 12 ? 12 : 13, weight: fontWeight, relativeTo: estilo))
                .foregroundStyle(tinta)
                .lineLimit(maxLines)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Tira de cifras

/// Una celda de la tira de cifras (Android `NxMetric`). `color` tiñe solo la
/// cifra, y solo cuando pide que alguien haga algo.
struct NxMetric: Identifiable {
    /// Identificador estable; la pantalla lo usa para saber qué celda se tocó.
    let clave: String
    let etiqueta: String
    let valor: String
    /// De qué se compone la cifra: «de 8 en el equipo», «1 urgente».
    var pista: String? = nil
    /// `nil` = tinta normal.
    var color: Color? = nil
    /// Renglones que puede ocupar la pista (Android `pistaLineas`): casi siempre uno; un
    /// desglose que no se puede cortar («2 atrasados · 4 sin entrada») pide más.
    var pistaLineas: Int = 1

    var id: String { clave }
}

/// Tira de cifras: UNA caja con borde y celdas divididas; con 4 o más cifras, 2 columnas. Etiqueta
/// 12 Medium, cifra 22 Bold tabular, pista 12. La cifra se tiñe SOLO cuando pide acción y con un color
/// de TEXTO semántico (rojo solo para alarma; los conteos neutros van en `fg`). Con `onSelect`, cada celda filtra y la elegida se tiñe de marca.
/// Vacía no dibuja nada (una fila de ceros no informa).
struct NxMetricStrip: View {
    let items: [NxMetric]
    var seleccion: String? = nil
    var onSelect: ((String) -> Void)? = nil

    private var columnas: Int { items.count >= 4 ? 2 : max(items.count, 1) }

    private var filas: [[NxMetric]] {
        stride(from: 0, to: items.count, by: columnas).map {
            Array(items[$0..<min($0 + columnas, items.count)])
        }
    }

    var body: some View {
        if !items.isEmpty {
            VStack(spacing: 0) {
                ForEach(Array(filas.enumerated()), id: \.offset) { indice, celdas in
                    if indice > 0 {
                        Rectangle().fill(NxColors.borderSubtle).frame(height: 1)
                    }
                    HStack(spacing: 0) {
                        ForEach(Array(celdas.enumerated()), id: \.offset) { i, metric in
                            if i > 0 {
                                Rectangle().fill(NxColors.borderSubtle).frame(width: 1)
                            }
                            celda(metric)
                        }
                        // Hueco de la última fila incompleta: sin borde, para no fingir una celda.
                        ForEach(0..<(columnas - celdas.count), id: \.self) { _ in
                            Color.clear.frame(maxWidth: .infinity)
                        }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
            }
            .background(NxColors.card)
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .strokeBorder(NxColors.bordeDeTarjeta, lineWidth: 1)
            )
        }
    }

    @ViewBuilder
    private func celda(_ metric: NxMetric) -> some View {
        let activa = seleccion != nil && seleccion == metric.clave
        let contenido = VStack(alignment: .leading, spacing: 1) {
            Text(metric.etiqueta)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
            // Si la cifra es dinero («$1,234.50»), los centavos van más chicos (`NxDinero`).
            NxDinero.cifra(metric.valor)
                .foregroundStyle(metric.color ?? NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            if let pista = metric.pista, !pista.isEmpty {
                Text(pista)
                    .font(NxFont.texto(12, relativeTo: .caption))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(max(metric.pistaLineas, 1))
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(activa ? NxColors.brandSoft.opacity(0.55) : Color.clear)
        .contentShape(Rectangle())

        if let onSelect {
            Button { onSelect(metric.clave) } label: { contenido }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(activa ? AccessibilityTraits.isSelected : [])
        } else {
            contenido
                .accessibilityElement(children: .combine)
        }
    }
}

// MARK: - Filtros y controles

/// Carrusel de filtros ÚNICO (SISTEMA-APPS): fila que se desliza, sin fondo ni recuadro, con el
/// primer chip alineado al margen de 16 y un degradado (fade) de 24 en el borde derecho que avisa
/// de que hay más. Los chips son `NxFilterPill`.
struct NxFilterBar<Content: View>: View {
    var horizontalPadding: CGFloat
    let content: Content

    init(horizontalPadding: CGFloat = NxSpacing.screenH, @ViewBuilder content: () -> Content) {
        self.horizontalPadding = horizontalPadding
        self.content = content()
    }

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(alignment: .center, spacing: 8) { content }
                .padding(.horizontal, horizontalPadding)
        }
        // Fade de 24 pt en el borde derecho: el último chip que no cabe se desvanece en vez de cortarse.
        .mask {
            HStack(spacing: 0) {
                Rectangle().fill(Color.black)
                LinearGradient(colors: [Color.black, Color.black.opacity(0)], startPoint: .leading, endPoint: .trailing)
                    .frame(width: 24)
            }
        }
    }
}

/// Chip de filtro ÚNICO (SISTEMA-APPS): píldora de 36 pt visibles con área táctil de 44; elegido =
/// tinta llena; sin elegir = tarjeta y borde `border`.
/// El recuento va sin paréntesis («Todos 10»). `color` pone un punto de estado delante.
struct NxFilterPill: View {
    let label: String
    var count: Int?
    let selected: Bool
    var color: Color?
    let onClick: () -> Void

    init(label: String, count: Int? = nil, selected: Bool, color: Color? = nil, onClick: @escaping () -> Void) {
        self.label = label
        self.count = count
        self.selected = selected
        self.color = color
        self.onClick = onClick
    }

    // Maqueta v4 (24-12): un solo chip en toda la app, el elegido en tinta y los demás en blanco con un filo fino.
    private var fondo: Color { selected ? NxColors.fg : NxColors.card }
    private var tinta: Color { selected ? NxColors.surface : NxColors.fg2 }

    var body: some View {
        Button(action: onClick) {
            HStack(alignment: .center, spacing: 6) {
                if let color {
                    Circle().fill(color).frame(width: 8, height: 8)
                }
                Text(label)
                    .font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
                    .foregroundStyle(tinta)
                    .lineLimit(1)
                if let count {
                    Text(NxFormat.integer(count))
                        .font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
                        .monospacedDigit()
                        .foregroundStyle(tinta.opacity(0.7))
                        .lineLimit(1)
                }
            }
            .padding(.horizontal, 14)
            .frame(minHeight: NxMetrics.chipHeight)
            .background(fondo, in: Capsule())
            .overlay(Capsule().strokeBorder(selected ? Color.clear : NxColors.border, lineWidth: 1))
            .animation(.snappy(duration: 0.2), value: selected)
            // Área táctil de 44 pt aunque la píldora se vea de 36.
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? AccessibilityTraits.isSelected : [])
    }
}

/// Control segmentado ÚNICO (SISTEMA-APPS): segmentos de IGUAL ancho dentro de un contenedor de
/// radio 12 con borde; el activo va en `brand-soft` con letra `brand-text` (el relleno sólido es solo
/// del botón primario). Con `fullWidth` (por
/// omisión) ocupa todo el ancho que le den; pon `false` solo si no cabe.
struct NxSegmented: View {
    let options: [String]
    let selectedIndex: Int
    var fullWidth: Bool = true
    let onSelect: (Int) -> Void

    init(options: [String], selectedIndex: Int, fullWidth: Bool = true, onSelect: @escaping (Int) -> Void) {
        self.options = options
        self.selectedIndex = selectedIndex
        self.fullWidth = fullWidth
        self.onSelect = onSelect
    }

    init(options: [String], selection: Binding<Int>, fullWidth: Bool = true) {
        self.init(
            options: options,
            selectedIndex: selection.wrappedValue,
            fullWidth: fullWidth,
            onSelect: { selection.wrappedValue = $0 }
        )
    }

    var body: some View {
        // Línea aprobada 21-12 («Exacto de eso hablo»): el segmentado gris pasa a chips como los de Chat, el elegido en
        // tinta. Mismo API; con `fullWidth` la fila ocupa el ancho alineada a la izquierda (y se desliza si no cabe).
        Group {
            if fullWidth {
                ViewThatFits(in: .horizontal) {
                    chips
                    // La que no cabe se desvanece, como en los filtros.
                    ScrollView(.horizontal, showsIndicators: false) { chips }
                        .mask {
                            HStack(spacing: 0) {
                                Rectangle().fill(Color.black)
                                LinearGradient(colors: [Color.black, Color.black.opacity(0)], startPoint: .leading, endPoint: .trailing)
                                    .frame(width: 24)
                            }
                        }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                chips
            }
        }
        .animation(.snappy(duration: 0.2), value: selectedIndex)
    }

    private var chips: some View {
        HStack(spacing: 8) {
            ForEach(Array(options.enumerated()), id: \.offset) { i, label in
                let on = i == selectedIndex
                Button { onSelect(i) } label: {
                    Text(label)
                        .font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
                        .foregroundStyle(on ? NxColors.surface : NxColors.fg2)
                        .lineLimit(1)
                        .padding(.horizontal, 14)
                        .frame(height: NxMetrics.chipHeight)
                        .background(on ? NxColors.fg : NxColors.card, in: Capsule())
                        .overlay(Capsule().strokeBorder(on ? Color.clear : NxColors.border, lineWidth: 1))
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? AccessibilityTraits.isSelected : [])
            }
        }
    }
}

/// Campo de búsqueda: contorno `border-strong` (2 de marca con foco), radio 8 (campo), lupa y botón
/// para borrar. 48 de alto.
struct NxSearchField: View {
    @Binding var text: String
    var placeholder: String
    var enabled: Bool
    /// Toma el foco al aparecer si está vacío: es el campo que se abre con la lupa.
    var tomaFoco: Bool
    @FocusState private var focused: Bool

    init(text: Binding<String>, placeholder: String = "Buscar…", enabled: Bool = true, tomaFoco: Bool = false) {
        self.tomaFoco = tomaFoco
        self._text = text
        self.placeholder = placeholder
        self.enabled = enabled
    }

    var body: some View {
        // Maqueta v4: blanco con filo fino, lupa a la izquierda y 48 pt de alto. Igual que `NxSearchField` de Android.
        HStack(alignment: .center, spacing: 0) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(NxColors.muted)
                .frame(width: 36, height: 44)
                .padding(.leading, 4)
                .accessibilityHidden(true)
            TextField("", text: $text, prompt: Text(placeholder).foregroundColor(NxColors.muted))
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .focused($focused)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .accessibilityLabel(placeholder)
            if !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 17, weight: .regular))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Limpiar búsqueda")
            } else {
                Spacer().frame(width: 12)
            }
        }
        .frame(minHeight: 48)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
        .contentShape(Rectangle())
        .onTapGesture { if enabled { focused = true } }
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.6)
    }
}

// MARK: - Botones

/// Botón de NIVEL 1 (principal): 54 de alto, radio único `NxRadius.boton`, relleno de tinta, spinner o icono de 18 a la
/// izquierda. Ancho completo por omisión. Una sola acción primaria visible por pantalla. Los tres niveles de botón de la
/// app (Ola 1, 19-12-2026) comparten el radio: 1 = `NxPrimaryButton` (lleno), 2 = `NxSecondaryButton` (tintado),
/// 3 = `NxTextButton` (solo texto). `NxPillButtonStyle` es el mismo par 1/2 en tamaño compacto (44) para filas y tarjetas.
struct NxPrimaryButton: View {
    let title: String
    var systemImage: String?
    var loading: Bool
    var enabled: Bool
    var fullWidth: Bool
    var tint: Color?
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        loading: Bool = false,
        enabled: Bool = true,
        fullWidth: Bool = true,
        tint: Color? = nil,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.loading = loading
        self.enabled = enabled
        self.fullWidth = fullWidth
        self.tint = tint
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            NxButtonContent(title: title, systemImage: systemImage, loading: loading, progressTint: tint == nil ? NxColors.primarioTexto : .white)
        }
        .buttonStyle(NxPrimaryButtonStyle(tint: tint, fullWidth: fullWidth))
        // Cargando NO es deshabilitado: conserva el relleno `brand` (con el spinner blanco encima) y solo
        // ignora toques. Gris sobre gris con un spinner blanco no se veía.
        .disabled(!enabled)
        .allowsHitTesting(!loading)
    }
}

/// Botón de NIVEL 2 (secundario): misma altura y radio, relleno suave del color de su letra (`brand-text`) y sin marco.
/// Del ancho de su texto por omisión. Destructivo: `tint: NxColors.dangerText`.
struct NxSecondaryButton: View {
    let title: String
    var systemImage: String?
    var loading: Bool
    var enabled: Bool
    var fullWidth: Bool
    var tint: Color
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        loading: Bool = false,
        enabled: Bool = true,
        fullWidth: Bool = false,
        tint: Color = NxColors.brandText,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.loading = loading
        self.enabled = enabled
        self.fullWidth = fullWidth
        self.tint = tint
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            NxButtonContent(title: title, systemImage: systemImage, loading: loading, progressTint: tint)
        }
        .buttonStyle(NxSecondaryButtonStyle(tint: tint, fullWidth: fullWidth))
        .disabled(!enabled)
        .allowsHitTesting(!loading)
    }
}

/// Contenido de los botones de Android: spinner de 18 (o icono de 18) y el texto.
private struct NxButtonContent: View {
    let title: String
    let systemImage: String?
    let loading: Bool
    let progressTint: Color

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            if loading {
                ProgressView()
                    .controlSize(.small)
                    .tint(progressTint)
                    .frame(width: 18, height: 18)
                    .padding(.trailing, 10)
            } else if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 17, weight: .semibold))
                    .frame(width: 18, height: 18)
                    .padding(.trailing, 8)
                    .accessibilityHidden(true)
            }
            Text(title).lineLimit(1)
        }
    }
}

/// Botón compacto (radio único `NxRadius.boton`, 44 de alto, letra 15 SemiBold) para acciones de fila y de tarjeta:
/// Aprobar / Rechazar, «Detalle»… Mismos niveles que los botones grandes (lleno o tintado); la píldora es solo para chips
/// e insignias. El nombre se conserva por compatibilidad con las pantallas.
struct NxPillButtonStyle: ButtonStyle {
    var fill: Color
    var foreground: Color
    var border: Color? = nil
    var fullWidth: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        NxPillButtonBody(configuration: configuration, fill: fill, foreground: foreground, border: border, fullWidth: fullWidth)
    }
}

private struct NxPillButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let fill: Color
    let foreground: Color
    let border: Color?
    let fullWidth: Bool
    @Environment(\.isEnabled) private var isEnabled

    /// Sin relleno y con contorno = el botón secundario: desde la revisión estricta 07-12 se pinta «tintado»
    /// (relleno suave del color de la letra, sin marco), igual que `NxSecondaryButton`.
    private var tintado: Bool { fill == .clear && border != nil }

    var body: some View {
        configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(isEnabled ? foreground : NxColors.muted)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: NxMetrics.minTap)
            .background(
                tintado
                    ? (isEnabled ? foreground.opacity(configuration.isPressed ? 0.2 : 0.11) : NxColors.sunken)
                    : (isEnabled ? fill : (border == nil ? NxColors.border : Color.clear)),
                in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
            )
            .overlay {
                if let border, !tintado {
                    RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
                        .strokeBorder(isEnabled ? border : NxColors.border, lineWidth: 1)
                }
            }
            .opacity(configuration.isPressed ? 0.85 : 1)
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
    }
}

/// Aprobar (relleno `brand`, el verde único) / Rechazar (contorno, letra `danger-text`). Los dos
/// del mismo alto y ancho; nunca un tercer color.
struct NxDecisionButtons: View {
    var approveLabel: String = "Aprobar"
    var rejectLabel: String = "Rechazar"
    var acting: Bool = false
    let onApprove: () -> Void
    let onReject: () -> Void

    var body: some View {
        HStack(spacing: NxSpacing.s) {
            Button(approveLabel, action: onApprove)
                .buttonStyle(NxPillButtonStyle(fill: NxColors.brand, foreground: .white, fullWidth: true))
            Button(rejectLabel, action: onReject)
                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.dangerText, border: NxColors.borderStrong, fullWidth: true))
        }
        .disabled(acting)
    }
}

/// Botón de NIVEL 3 (de texto): solo la letra en el verde de texto de marca, sin fondo ni marco, con 44 pt de toque.
/// «Cancelar», «Ver todo», «Limpiar búsqueda»… Destructivo: `tint: NxColors.dangerText`.
struct NxTextButtonStyle: ButtonStyle {
    var tint: Color = NxColors.brandText

    func makeBody(configuration: Configuration) -> some View {
        NxTextButtonBody(configuration: configuration, tint: tint)
    }
}

private struct NxTextButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let tint: Color
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(isEnabled ? tint : NxColors.muted)
            .padding(.horizontal, 12)
            .frame(minHeight: NxMetrics.minTap)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .contentShape(Rectangle())
    }
}

/// Botón de nivel 3 listo para usar: `NxTextButton("Ver todo") { … }`.
struct NxTextButton: View {
    let title: String
    var tint: Color
    let action: () -> Void

    init(_ title: String, tint: Color = NxColors.brandText, action: @escaping () -> Void) {
        self.title = title
        self.tint = tint
        self.action = action
    }

    var body: some View {
        Button(title, action: action)
            .buttonStyle(NxTextButtonStyle(tint: tint))
    }
}

// MARK: - Pestañas subrayadas

/// Una pestaña de `NxUnderlineTabs`.
struct NxUnderlineTab<ID: Hashable>: Identifiable {
    let id: ID
    let title: String
    var systemImage: String? = nil
}

/// Pestañas subrayadas (pestañas internas de una pantalla): texto 15 (SemiBold y `brand-text` la
/// activa, Medium `fg-2` las demás), icono opcional de 17, subrayado de marca de 2 y un divisor
/// debajo. Con 4 pestañas o menos se reparten el ancho POR IGUAL (sin amontonar a la izquierda);
/// con más (o `scrollable: true` y más de 4) se deslizan. Nombres cortos: una palabra o dos.
struct NxUnderlineTabs<ID: Hashable>: View {
    let tabs: [NxUnderlineTab<ID>]
    @Binding var selection: ID
    var scrollable: Bool
    /// Tinta del módulo (`nxAcentoModulo`): el subrayado de la pestaña activa la toma.
    @Environment(\.nxAcentoModulo) private var acento

    init(tabs: [NxUnderlineTab<ID>], selection: Binding<ID>, scrollable: Bool = false) {
        self.tabs = tabs
        self._selection = selection
        self.scrollable = scrollable
    }

    var body: some View {
        // Línea aprobada 21-12 («Exacto de eso hablo»): las pestañas internas son chips como los de Chat, el elegido en
        // tinta. Se deslizan si no caben; `scrollable` se conserva por compatibilidad.
        ScrollViewReader { lector in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(tabs) { tab in pestana(tab).id(tab.id) }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 2)
            }
            // La que no cabe se desvanece, como en los filtros; cortada en seco parecía un error.
            .mask {
                HStack(spacing: 0) {
                    Rectangle().fill(Color.black)
                    LinearGradient(colors: [Color.black, Color.black.opacity(0)], startPoint: .leading, endPoint: .trailing)
                        .frame(width: 24)
                }
            }
            .onAppear { lector.scrollTo(selection, anchor: .center) }
            .onChange(of: selection) { _, nueva in
                withAnimation(.snappy) { lector.scrollTo(nueva, anchor: .center) }
            }
            // Si un aviso o un enlace elige la pestaña mientras la pantalla va entrando, la fila todavía no tiene su ancho y no se
            // mueve: ya acomodada, se vuelve a pedir. Gemelo de `nxElegidoALaVista` en Android.
            .task(id: [selection] + tabs.map(\.id)) {
                try? await Task.sleep(nanoseconds: 450_000_000)
                guard !Task.isCancelled else { return }
                withAnimation(.snappy) { lector.scrollTo(selection, anchor: .center) }
            }
        }
    }

    private func pestana(_ tab: NxUnderlineTab<ID>) -> some View {
        let on = tab.id == selection
        return Button {
            NxHaptics.tick()
            selection = tab.id
        } label: {
            HStack(spacing: 6) {
                if let systemImage = tab.systemImage {
                    Image(systemName: systemImage)
                        .font(Font.system(.footnote, weight: .medium))
                        .frame(width: 15, height: 15)
                        .accessibilityHidden(true)
                }
                Text(tab.title)
                    .font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
                    .lineLimit(1)
            }
            .foregroundStyle(on ? NxColors.surface : NxColors.fg2)
            .padding(.horizontal, 14)
            .frame(height: NxMetrics.chipHeight)
            .background(on ? NxColors.fg : NxColors.card, in: Capsule())
            .overlay(Capsule().strokeBorder(on ? Color.clear : NxColors.border, lineWidth: 1))
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? AccessibilityTraits.isSelected : [])
    }
}

// MARK: - Botón flotante

/// Botón flotante extendido (Android `ExtendedFloatingActionButton`). En iOS YA NO se usa en
/// pantalla: SISTEMA-APPS pide el alta como botón «+» en la barra superior (`nxAddButton`), que nunca
/// tapa la última fila. Se conserva el tipo para quien lo necesite en una hoja propia.
struct NxFab: View {
    let title: String
    var systemImage: String = "plus"
    let action: () -> Void

    init(_ title: String, systemImage: String = "plus", action: @escaping () -> Void) {
        self.title = title
        self.systemImage = systemImage
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(alignment: .center, spacing: 12) {
                Image(systemName: systemImage)
                    .font(.system(size: 22, weight: .semibold))
                    .frame(width: 24, height: 24)
                    .accessibilityHidden(true)
                Text(title)
                    .font(NxType.labelLarge)
                    .lineLimit(1)
            }
            .foregroundStyle(NxColors.primarioTexto)
            .padding(.leading, 16)
            .padding(.trailing, 20)
            .frame(height: 56)
            .background(
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .fill(NxColors.primario)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
    }
}

extension View {
    /// Crear algo nuevo: botón «+» en la barra superior (SISTEMA-APPS, iOS). 44 × 44 de toque y
    /// `label` para VoiceOver. `visible: false` lo quita (sin permiso, lista vacía que ya invita).
    /// Solo funciona en una pantalla que vive dentro de un `NavigationStack`.
    func nxAddButton(_ label: String, visible: Bool = true, action: @escaping () -> Void) -> some View {
        toolbar {
            if visible {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(action: action) {
                        Image(systemName: "plus")
                            .font(.system(size: 17, weight: .semibold))
                            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel(label)
                    .accessibilityIdentifier("add-button")
                }
            }
        }
    }

    /// Compatibilidad: el antiguo botón flotante ahora es el «+» de la barra (`nxAddButton`).
    func nxFab(
        _ title: String,
        systemImage: String = "plus",
        visible: Bool = true,
        action: @escaping () -> Void
    ) -> some View {
        nxAddButton(title, visible: visible, action: action)
    }
}

// MARK: - Avatar

/// Avatar único de la app: foto protegida en círculo o iniciales.
///
/// - `.suave` (Android `PersonAvatar`): fondo `brandSoft`, iniciales de marca
///   en ExtraBold al 34 % del lado.
/// - `.marca` (cabecera del hub «Más»): círculo de marca con iniciales blancas.
///
/// `borde` dibuja un aro de 2 (el de la foto de perfil del hub).
struct NxAvatar: View {
    /// `persona` (dirección v2): iniciales blancas sobre una de 8 tintas apagadas que sale del nombre (la
    /// misma persona, el mismo color, en las dos apps). `punto` es el estado: un círculo de 12 pt.
    enum Estilo { case suave, marca, persona }

    let nombre: String
    var url: String? = nil
    var size: CGFloat = 44
    var estilo: Estilo = .suave
    var borde: Color? = nil
    var punto: Color? = nil
    /// La foto ya bajada (los pines del mapa la traen lista); nil = la baja el avatar con `url`.
    var imagen: UIImage? = nil

    private var relleno: Color {
        switch estilo {
        case .suave: return NxColors.brandSoft
        case .marca: return NxColors.brand
        case .persona: return NxTintas.dePersona(nombre)
        }
    }

    private var letras: Color {
        estilo == .suave ? NxColors.brandText : Color.white
    }

    var body: some View {
        // Las iniciales sobre el color de la persona van SIEMPRE debajo; la foto, si hay, se pinta encima cuando llega
        // (sin círculo gris, ruedita ni ícono roto: SISTEMA-APPS, ronda 5).
        ZStack {
            Circle().fill(relleno)
            Text(Self.iniciales(nombre))
                .font(NxFont.fijo(
                    size: size * (estilo == .suave ? 0.34 : 0.31),
                    weight: estilo == .suave ? .heavy : .bold
                ))
                .foregroundStyle(letras)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            if let retrato = DemoRetratos.imagen(para: nombre) {
                // Solo con el demo activo: rostros sintéticos (ver `DemoRetratos`).
                Image(uiImage: retrato)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } else if let imagen {
                Image(uiImage: imagen)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } else if let url, !url.isEmpty {
                NxAvatarFoto(url: url)
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay {
            if let borde {
                Circle().strokeBorder(borde, lineWidth: 2)
            }
        }
        .overlay(alignment: .bottomTrailing) {
            if let punto {
                Circle()
                    .fill(punto)
                    .frame(width: 12, height: 12)
                    .overlay(Circle().strokeBorder(NxColors.card, lineWidth: 2))
                    .offset(x: 2, y: 2)
            }
        }
        .accessibilityHidden(true)
    }

    /// «CG»: primeras letras de las dos primeras palabras; «?» sin nombre.
    static func iniciales(_ nombre: String) -> String {
        let letras = nombre
            .split(whereSeparator: { $0.isWhitespace })
            .prefix(2)
            .compactMap { $0.first }
        let texto = String(letras).uppercased()
        return texto.isEmpty ? "?" : texto
    }
}

/// La foto de un avatar: se pide con la sesión y solo se pinta cuando ya llegó; mientras tanto, o si falla, no
/// pinta nada y se ven las iniciales de abajo.
struct NxAvatarFoto: View {
    let url: String

    @State private var imagen: UIImage?

    var body: some View {
        Group {
            if let imagen {
                Image(uiImage: imagen)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } else {
                Color.clear
            }
        }
        .task(id: url) { await cargar() }
    }

    @MainActor
    private func cargar() async {
        imagen = nil
        guard !url.isEmpty else { return }
        if let datos = try? await AuthenticatedAssetLoader.shared.data(for: url), let foto = UIImage(data: datos) {
            imagen = foto
        }
    }
}

// MARK: - Piezas de «Más» (Android `ui/console/more/MoreScreenParts.kt`)

/// Tarjeta blanca de las pantallas de consulta (Android `MoreTarjeta`): radio 16,
/// elevación 2, relleno 14 y 8 entre sus elementos.
struct MoreTarjeta<Contenido: View>: View {
    var onClick: (() -> Void)?
    let contenido: Contenido

    init(onClick: (() -> Void)? = nil, @ViewBuilder contenido: () -> Contenido) {
        self.onClick = onClick
        self.contenido = contenido()
    }

    var body: some View {
        NxPanelShell(spacing: NxSpacing.s, onClick: onClick) { contenido }
    }
}

/// Cabecera de un bloque: el MISMO encabezado de sección de todas las pantallas (título 17
/// seminegrita, subtítulo 13 `fg-3`). Sin contador huérfano: la cuenta que antes iba a la derecha
/// ahora va dentro del título, «Pendientes · 6».
struct MoreCabecera: View {
    let titulo: String
    var subtitulo: String? = nil
    var trailing: String? = nil

    private var tituloCompleto: String {
        guard let trailing, !trailing.isEmpty else { return titulo }
        return "\(titulo) · \(trailing)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(tituloCompleto)
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            if let subtitulo, !subtitulo.isEmpty {
                Text(subtitulo)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Lo que la pantalla NO hace, al pie y SIN botón (Android `MoreNotaDeAlcance`). Revisión estricta 07-12: el
/// recuadro azul (color que no es de la marca) competía con el contenido; ahora es un pie de grupo como los de
/// Ajustes: ícono y letra secundarios, sin caja.
struct MoreNotaDeAlcance: View {
    let texto: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Image(systemName: "info.circle")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
            Text(texto)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Un número con su etiqueta, su pie y su tono (Android `KpisEquipoRules.Dato`).
struct MoreDato: Identifiable {
    let etiqueta: String
    let valor: String
    let pie: String
    var tono: NxTone = .neutral

    var id: String { etiqueta }
}

/// Tarjeta de dato (Android `MoreDatoCard`): etiqueta 12 gris, cuadrito del tono
/// y cifra 22 Bold, pie 11. El color nunca va solo: el pie lo dice con palabras.
struct MoreDatoCard: View {
    let dato: MoreDato

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(dato.etiqueta)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
            HStack(alignment: .center, spacing: 6) {
                Circle()
                    .fill(dato.tono.solid)
                    .frame(width: 8, height: 8)
                Text(dato.valor)
                    .font(NxType.cifra)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
            Text(dato.pie)
                .font(NxType.labelSmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(dato.etiqueta): \(dato.valor). \(dato.pie)")
    }
}

/// Los datos en rejilla (Android `MoreRejillaDeDatos`): 2 columnas, 10 de separación.
struct MoreRejillaDeDatos: View {
    let datos: [MoreDato]
    var columnas: Int = 2

    var body: some View {
        let cols = max(columnas, 1)
        let filas = stride(from: 0, to: datos.count, by: cols).map {
            Array(datos[$0..<min($0 + cols, datos.count)])
        }
        VStack(spacing: NxSpacing.listGap) {
            ForEach(Array(filas.enumerated()), id: \.offset) { _, fila in
                HStack(alignment: .top, spacing: NxSpacing.listGap) {
                    ForEach(Array(fila.enumerated()), id: \.offset) { _, dato in
                        MoreDatoCard(dato: dato)
                    }
                    ForEach(0..<(cols - fila.count), id: \.self) { _ in
                        Color.clear.frame(maxWidth: .infinity)
                    }
                }
            }
        }
    }
}

/// Barra de avance con su texto (Android `MoreBarra`). `progreso == nil` es
/// desconocido, no cero: barra vacía en gris y el texto lo dice.
struct MoreBarra: View {
    let progreso: Double?
    let etiqueta: String
    var tono: NxTone = .brand
    /// En un módulo, la barra «de marca» toma la tinta del módulo (Ola 1: identidad de módulo); los demás tonos no cambian.
    @Environment(\.nxAcentoModulo) private var acento

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(tono == .brand ? (acento?.opacity(0.18) ?? tono.bg) : tono.bg)
                    Capsule()
                        .fill(progreso == nil ? NxColors.muted : (tono == .brand ? (acento ?? tono.solid) : tono.solid))
                        .frame(width: geo.size.width * CGFloat(min(max(progreso ?? 0, 0), 1)))
                }
            }
            .frame(height: 8)
            .accessibilityHidden(true)
            Text(etiqueta)
                .font(NxType.labelSmall)
                .foregroundStyle(NxColors.muted)
        }
    }
}

/// Lo que acaba de quedar hecho («REQ-000002 enviado»): en verde, no con la cinta de «sin conexión» (Android `MoreAvisoHecho`).
struct MoreAvisoHecho: View {
    let mensaje: String
    var fallo = false
    let onCerrar: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: fallo ? "exclamationmark.circle" : "checkmark.circle.fill")
                .font(.system(size: 18))
                .foregroundStyle(fallo ? NxColors.dangerText : NxColors.brand)
                .accessibilityHidden(true)
            Text(mensaje)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 12)
            Button(action: onCerrar) {
                Image(systemName: "xmark")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Ocultar el aviso")
        }
        .padding(.leading, 16)
        .padding(.trailing, 4)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }
}

/// Cinta de «esto que ves es de hace un momento» (Android `MoreAvisoDesactualizado`).
struct MoreAvisoDesactualizado: View {
    let mensaje: String
    var onCerrar: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Image(systemName: "icloud.slash")
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(NxColors.warningText)
                .frame(width: 20, height: 20)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text("Sigues viendo lo último que se pudo cargar")
                    .font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
                    .foregroundStyle(NxColors.fg)
                Text(mensaje)
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.fg2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let onCerrar {
                Button(action: onCerrar) {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .nxTapTarget()
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Ocultar el aviso")
            }
        }
        .padding(.leading, 14)
        .padding(.trailing, 4)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .contain)
    }
}

/// Chip de semáforo con su palabra; el color solo acompaña (Android `MoreChipSemaforo`).
struct MoreChipSemaforo: View {
    let semaforo: CoreExtrasSemaforo
    var etiqueta: String? = nil

    var body: some View {
        NxStatusChip(text: etiqueta ?? semaforo.etiqueta, tone: semaforo.tono)
    }
}


/// Fondo de las pantallas: el gris de superficie, PLANO. Ola 1 (19-12-2026): se quitó la retícula de 24 pt de las
/// maquetas 16-12 (la auditoría de iOS la marcó como «cuadrícula» que ensucia las listas y no se parece a ninguna app del
/// sistema). Se conserva el nombre y el parámetro `paso` para quien aún lo construye; `NxColors.reticula` queda sin uso.
struct NxFondoReticula: View {
    var paso: CGFloat = 24

    var body: some View {
        // Maqueta v4 (24-12-2026): la misma luz suave de Inicio arriba de todas las pantallas.
        NxFondoProfundo()
    }
}
