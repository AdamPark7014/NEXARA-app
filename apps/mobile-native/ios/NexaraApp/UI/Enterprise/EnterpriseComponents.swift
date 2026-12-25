import SwiftUI
import UIKit

// MARK: - Enterprise design system (paridad Android `ui/enterprise/EnterpriseComponents.kt`)

/// Tono semántico (SISTEMA-APPS): el TEXTO y los iconos van en `fg` (los tokens `*-text`, AA), el
/// fondo suave en `bg` y los puntos, barras y minigráficas en `solid` (el relleno fuerte). Nunca
/// se pinta letra chica con `solid`.
enum NxTone {
    case neutral, success, warning, danger, info, brand

    var fg: Color {
        switch self {
        case .neutral: return NxColors.neutralText
        case .success: return NxColors.successText
        case .warning: return NxColors.warningText
        case .danger:  return NxColors.dangerText
        case .info:    return NxColors.infoText
        case .brand:   return NxColors.brandText
        }
    }

    /// Relleno fuerte para puntos, barras y minigráficas (no para letra).
    var solid: Color {
        switch self {
        case .neutral: return NxColors.muted
        case .success: return NxColors.success
        case .warning: return NxColors.warning
        case .danger:  return NxColors.danger
        case .info:    return NxColors.info
        case .brand:   return NxColors.brand
        }
    }

    var bg: Color {
        switch self {
        case .neutral: return NxColors.sunken
        case .success: return NxColors.successSoft
        case .warning: return NxColors.warningSoft
        case .danger:  return NxColors.dangerSoft
        case .info:    return NxColors.infoSoft
        case .brand:   return NxColors.brandSoft
        }
    }

    var systemImage: String {
        switch self {
        case .neutral: return "info.circle.fill"
        case .success: return "checkmark.circle.fill"
        case .warning: return "exclamationmark.triangle.fill"
        case .danger:  return "xmark.octagon.fill"
        case .info:    return "info.circle.fill"
        case .brand:   return "sparkles"
        }
    }
}

struct NxKpi: Identifiable {
    let id = UUID()
    var label: String
    var value: String
    var hint: String? = nil
    var delta: String? = nil
    var tone: NxTone = .brand
    var sparkline: [CGFloat] = []
}

struct NxAlert: Identifiable {
    let id: String
    var title: String
    var subtitle: String? = nil
    var tone: NxTone = .warning
}

/// Encabezado de sección ÚNICO (SISTEMA-APPS): título 17 seminegrita, subtítulo opcional 13 `fg-3` y,
/// si se da, algo a la derecha (un botón de texto). Sin contador huérfano: si hay un número, va
/// dentro del título («Pendientes · 6»), no suelto a la derecha.
struct NxSectionHeader<Trailing: View>: View {
    let title: String
    var subtitle: String? = nil
    let trailing: Trailing

    init(title: String, subtitle: String? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.title = title
        self.subtitle = subtitle
        self.trailing = trailing()
    }

    var body: some View {
        HStack(alignment: .center, spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 0) {
                // Revisión estricta 07-12: a 17 semibold pesaba igual que el título de una tarjeta; Title 3 en negrita
                // separa las secciones de su contenido (y crece con el tamaño de letra del sistema).
                Text(title)
                    .font(NxV2Type.seccion)
                    .tracking(-0.3)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                if let subtitle, !subtitle.isEmpty {
                    Text(subtitle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
        }
    }
}

extension NxSectionHeader where Trailing == EmptyView {
    init(title: String, subtitle: String? = nil) {
        self.init(title: title, subtitle: subtitle, trailing: { EmptyView() })
    }
}

/// Tarjeta de cifra: etiqueta 12, cifra 22 Bold (tabular), pista y variación 12, minigráfica a la
/// derecha.
struct NxKpiCard: View {
    let kpi: NxKpi

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(kpi.label)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
                .lineLimit(2)
            Text(kpi.value)
                .font(NxType.cifra)
                .foregroundStyle(NxColors.fg)
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 0) {
                    if let hint = kpi.hint, !hint.isEmpty {
                        Text(hint).font(NxType.labelSmall).foregroundStyle(NxColors.muted)
                    }
                    if let delta = kpi.delta, !delta.isEmpty {
                        Text(delta)
                            .font(NxType.chip)
                            .foregroundStyle(kpi.tone.fg)
                    }
                }
                Spacer(minLength: 0)
                if kpi.sparkline.count >= 2 {
                    NxSparkline(values: kpi.sparkline, color: kpi.tone.solid)
                        .frame(width: 64, height: 28)
                        .accessibilityHidden(true)
                }
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
        .accessibilityElement(children: .combine)
    }
}

struct NxKpiGrid: View {
    let items: [NxKpi]
    var columns: Int = 2

    var body: some View {
        let rows = stride(from: 0, to: items.count, by: columns).map {
            Array(items[$0..<min($0 + columns, items.count)])
        }
        VStack(spacing: 10) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                HStack(spacing: 10) {
                    ForEach(row) { kpi in NxKpiCard(kpi: kpi) }
                    if row.count < columns {
                        ForEach(0..<(columns - row.count), id: \.self) { _ in
                            Color.clear.frame(maxWidth: .infinity)
                        }
                    }
                }
            }
        }
    }
}

struct NxSparkline: View {
    let values: [CGFloat]
    var color: Color = NxBrand.primary

    var body: some View {
        GeometryReader { geo in
            let minV = values.min() ?? 0
            let maxV = values.max() ?? 1
            let range = max(maxV - minV, 0.001)
            let stepX = geo.size.width / CGFloat(max(values.count - 1, 1))
            let lastY = geo.size.height - (((values.last ?? 0) - minV) / range) * geo.size.height
            ZStack(alignment: .topLeading) {
                Path { path in
                    for (i, v) in values.enumerated() {
                        let x = stepX * CGFloat(i)
                        let y = geo.size.height - ((v - minV) / range) * geo.size.height
                        if i == 0 { path.move(to: CGPoint(x: x, y: y)) }
                        else { path.addLine(to: CGPoint(x: x, y: y)) }
                    }
                }
                .stroke(color, style: StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round))
                // Punto final, como el `drawCircle` de Android.
                Circle()
                    .fill(color)
                    .frame(width: 3, height: 3)
                    .position(x: stepX * CGFloat(max(values.count - 1, 0)), y: lastY)
            }
        }
    }
}

/// Aviso con tono (Android `NxAlertBanner`): fondo suave del tono, radio 16,
/// cuadrito de color, título 14 SemiBold y acción opcional en negritas.
struct NxAlertBanner: View {
    let alert: NxAlert
    var actionLabel: String? = nil
    var onAction: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Circle()
                .fill(alert.tone.solid)
                .frame(width: 8, height: 8)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text(alert.title)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let sub = alert.subtitle, !sub.isEmpty {
                    Text(sub)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let actionLabel, let onAction {
                Button(action: NxReintento.alTocar(actionLabel, onAction)) {
                    Text(actionLabel)
                        .font(NxType.titleSmall)
                        .foregroundStyle(alert.tone.fg)
                }
                .buttonStyle(.plain)
                .nxTapTarget()
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(alert.tone.bg, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .combine)
        .nxReintentaSolo(NxReintento.siRelee(actionLabel, onAction))
    }
}

/// Chip de estado ÚNICO (SISTEMA-APPS): píldora, fondo `*-bg` del tono, texto `*-text` 12 SemiBold e
/// icono opcional de 12. Mismo vocabulario en todas las pantallas («En curso», no «En Proceso»).
struct NxStatusChip: View {
    let text: String
    var tone: NxTone = .neutral
    /// SF Symbol opcional delante del texto.
    var systemImage: String? = nil

    var body: some View {
        HStack(spacing: 4) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 12, weight: .semibold))
                    .frame(width: 12, height: 12)
                    .accessibilityHidden(true)
            }
            Text(text)
                .font(NxType.chip)
                .lineLimit(1)
        }
        .foregroundStyle(tone.fg)
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(tone.bg, in: Capsule())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Estado: \(text)")
    }
}

extension NxStatusChip {
    /// Chip a partir del estado crudo del API, con etiqueta y color de campo.
    init(status: String?) {
        self.init(text: NxStatusText.label(status), tone: NxStatusText.tone(status))
    }
}

/// Estado vacío ÚNICO (SISTEMA-APPS): icono PROPIO del módulo (pásalo en `systemImage`; no la misma
/// bandeja en todas), título claro, UNA frase de por qué y una acción coherente, o ninguna. Va
/// centrado hacia el ~35 % de la altura. La acción es siempre secundaria (contorno), igual que en
/// Android: la principal de la pantalla es el «+» de la barra.
struct NxEmptyState: View {
    let title: String
    let subtitle: String
    var systemImage: String? = nil
    var actionLabel: String? = nil
    var onAction: (() -> Void)? = nil

    var body: some View {
        VStack(spacing: NxSpacing.s) {
            NxEmptyEmblema(systemImage: systemImage ?? "tray")
                .padding(.bottom, NxSpacing.xs)
            Text(title)
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(subtitle)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if let actionLabel, let onAction {
                NxSecondaryButton(actionLabel, action: NxReintento.alTocar(actionLabel, onAction))
                    .padding(.top, 6)
            }
        }
        .padding(.bottom, 32)
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity)
        .nxCentradoAl35()
        .accessibilityElement(children: .contain)
        .nxReintentaSolo(NxReintento.siRelee(actionLabel, onAction))
    }
}

/// Coloca el vacío con su ícono hacia el 35 % de la altura de la pantalla, mida lo que mida lo que hay arriba (barra,
/// chips, buscador). Mide dónde cae el bloque la primera vez y suma lo que falta. Espejo de `nxCentradoAl35` de Android.
private struct NxCentradoAl35: ViewModifier {
    @State private var arriba: CGFloat?

    private var falta: CGFloat {
        guard let arriba else { return 16 }
        return max(16, UIScreen.main.bounds.height * 0.35 - 28 - arriba)
    }

    func body(content: Content) -> some View {
        content
            .padding(.top, falta)
            .background {
                GeometryReader { marco in
                    Color.clear.onAppear {
                        if arriba == nil { arriba = marco.frame(in: .global).minY }
                    }
                }
            }
    }
}

extension View {
    func nxCentradoAl35() -> some View { modifier(NxCentradoAl35()) }
}

/// El emblema de un estado vacío. Ola 1 (19-12-2026): sin aro de degradado, sombra ni giro (eran adornos de «web»);
/// un círculo suave del color del módulo con su ícono grande. Dentro de un módulo toma su tinta (`nxAcentoModulo`);
/// fuera, el verde de marca. Al aparecer crece un poco (nada si «Reducir movimiento» está activo).
struct NxEmptyEmblema: View {
    let systemImage: String

    @State private var visto = false
    @Environment(\.accessibilityReduceMotion) private var sinMovimiento
    @Environment(\.nxAcentoModulo) private var acento
    @Environment(\.nxDibujoModulo) private var modulo

    /// La lupa, el candado y el filtro explican por qué está vacío: ahí se queda su símbolo y no el dibujo del módulo.
    private var dibujo: String? {
        guard let modulo, NxIconoColor.tiene(modulo) else { return nil }
        let explica = ["magnifyingglass", "lock", "line.3.horizontal"].contains { systemImage.contains($0) }
        return explica ? nil : modulo
    }

    var body: some View {
        Group {
            // Dentro de un módulo, su mismo dibujo de color: el vacío también se reconoce de un vistazo.
            if let dibujo { NxIconoTintado(clave: dibujo, lado: 60) } else { simbolo }
        }
        .scaleEffect(visto || sinMovimiento ? 1 : 0.92)
        .onAppear {
            guard !sinMovimiento else { return }
            withAnimation(.spring(response: 0.45, dampingFraction: 0.8)) { visto = true }
        }
        .accessibilityHidden(true)
    }

    private var simbolo: some View {
        ZStack {
            Circle()
                .fill(acento?.opacity(0.14) ?? NxColors.brandTint)
                .frame(width: 56, height: 56)
            Image(systemName: systemImage)
                .font(.system(size: 26, weight: .medium))
                .symbolRenderingMode(.hierarchical)
                .foregroundStyle(acento ?? NxColors.brandText)
        }
    }
}

/// Aprobar / Rechazar. Se conserva por compatibilidad; dibuja `NxDecisionButtons`.
struct NxDecisionActions: View {
    var approveLabel: String = "Aprobar"
    var rejectLabel: String = "Rechazar"
    var acting: Bool = false
    var onApprove: () -> Void
    var onReject: () -> Void

    var body: some View {
        NxDecisionButtons(
            approveLabel: approveLabel,
            rejectLabel: rejectLabel,
            acting: acting,
            onApprove: onApprove,
            onReject: onReject
        )
    }
}

func sparklineFromCounts(_ counts: [Int], padTo: Int = 7) -> [CGFloat] {
    var padded = counts
    if padded.count < padTo {
        padded = Array(repeating: 0, count: padTo - padded.count) + padded
    } else {
        padded = Array(padded.suffix(padTo))
    }
    return padded.map { CGFloat($0) }
}
