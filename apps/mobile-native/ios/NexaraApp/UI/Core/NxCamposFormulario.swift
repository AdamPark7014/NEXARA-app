import SwiftUI
import UIKit

// MARK: - Campos y chips de Material que usan Mi perfil, Clientes y Notificaciones
//
// Android pinta estos formularios con `OutlinedTextField` (contorno #CBD5E1 de
// 1, de marca y 2 con foco, radio 6, etiqueta que sube al borde), el
// `DatePickerField` de actividades (campo de solo lectura con calendario) y
// `FilterChip` de Material 3 (32 de alto, radio 8). Aquí están sus gemelos.

// MARK: Hora de México

/// Fechas «yyyy-MM-dd» y horas «HH:mm» siempre en America/Mexico_City, como
/// `CoreActivityKinds.todayInMexico()` / `hhmmMexico` de Android.
enum NxHoraMexico {
    static let zona = TimeZone(identifier: "America/Mexico_City") ?? .current

    private static let formatoDia: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = zona
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let formatoHora: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = zona
        f.dateFormat = "HH:mm"
        return f
    }()

    /// «2026-10-05» de hoy en México.
    static func hoy(_ ahora: Date = NxClock.now) -> String { formatoDia.string(from: ahora) }

    /// «yyyy-MM-dd» de una fecha, contada en México.
    static func dia(_ fecha: Date) -> String { formatoDia.string(from: fecha) }

    /// «HH:mm» de un instante, contada en México.
    static func hora(_ fecha: Date) -> String { formatoHora.string(from: fecha) }

    static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        return c
    }()

    /// «yyyy-MM-dd» (o un ISO que empiece así) → fecha a medianoche de México.
    static func fecha(_ texto: String) -> Date? {
        let limpio = String(texto.trimmingCharacters(in: .whitespacesAndNewlines).prefix(10))
        guard limpio.count == 10 else { return nil }
        return formatoDia.date(from: limpio)
    }

    /// «HH:mm» en México de un instante ISO del servidor; `nil` si no se entiende.
    static func hhmm(_ iso: String?) -> String? {
        guard let date = NxFormat.parseISO(iso) else { return nil }
        return formatoHora.string(from: date)
    }
}

// MARK: Campo con contorno

/// `OutlinedTextField` de Android con etiqueta: contorno #CBD5E1 de 1 (de marca
/// y 2 con foco), radio 6, alto mínimo 56, texto 16 y la etiqueta que sube al
/// borde al escribir. `fondoEtiqueta` es el color de lo que hay detrás del campo
/// (la etiqueta «corta» el contorno pintándose encima con ese color).
struct NxOutlinedCampo: View {
    let label: String
    @Binding var text: String
    var keyboard: UIKeyboardType = .default
    var capitalization: TextInputAutocapitalization = .sentences
    var autocorrect: Bool = true
    var contentType: UITextContentType? = nil
    /// `true` = varias líneas (como `singleLine = false` de Android).
    var multiline: Bool = false
    var minLines: Int = 1
    var fondoEtiqueta: Color = NxColors.card

    @FocusState private var focused: Bool

    init(
        label: String,
        text: Binding<String>,
        keyboard: UIKeyboardType = .default,
        capitalization: TextInputAutocapitalization = .sentences,
        autocorrect: Bool = true,
        contentType: UITextContentType? = nil,
        multiline: Bool = false,
        minLines: Int = 1,
        fondoEtiqueta: Color = NxColors.card
    ) {
        self.label = label
        self._text = text
        self.keyboard = keyboard
        self.capitalization = capitalization
        self.autocorrect = autocorrect
        self.contentType = contentType
        self.multiline = multiline
        self.minLines = minLines
        self.fondoEtiqueta = fondoEtiqueta
    }

    var body: some View {
        let arriba = focused || !text.isEmpty
        ZStack(alignment: .topLeading) {
            campo
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .focused($focused)
                .keyboardType(keyboard)
                .textInputAutocapitalization(capitalization)
                .autocorrectionDisabled(!autocorrect)
                .textContentType(contentType)
                .padding(.horizontal, 16)
                .padding(.vertical, 16)
                .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
                .accessibilityLabel(label)

            Text(label)
                .font(.system(size: arriba ? 12 : 16, weight: .regular))
                .foregroundStyle(focused ? NxColors.brandText : NxColors.muted)
                .lineLimit(1)
                .padding(.horizontal, arriba ? 4 : 0)
                .background(arriba ? fondoEtiqueta : Color.clear)
                .padding(.leading, arriba ? 12 : 16)
                .offset(y: arriba ? -8 : 18)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        .background(
            RoundedRectangle(cornerRadius: NxRadius.campo, style: .continuous)
                .strokeBorder(focused ? NxColors.brand : NxColors.campo, lineWidth: focused ? 2 : 1)
        )
        .contentShape(Rectangle())
        .onTapGesture { focused = true }
        .animation(.easeOut(duration: 0.15), value: arriba)
    }

    @ViewBuilder
    private var campo: some View {
        if multiline {
            TextField("", text: $text, axis: .vertical)
                .lineLimit(max(minLines, 1)...max(minLines, 6))
        } else {
            TextField("", text: $text)
        }
    }
}

// MARK: Chip de filtro de Material 3

/// El chip de filtro de la app (el mismo dibujo que `NxFilterPill`) con un ícono opcional a la izquierda.
struct NxFiltroChipM3: View {
    let label: String
    var systemImage: String? = nil
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(alignment: .center, spacing: 8) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(selected ? NxColors.surface : NxColors.brandText)
                        .frame(width: 18, height: 18)
                        .accessibilityHidden(true)
                }
                Text(label)
                    .font(Font.system(.footnote, weight: .semibold))
                    .foregroundStyle(selected ? NxColors.surface : NxColors.fg2)
                    .lineLimit(1)
            }
            .padding(.leading, systemImage == nil ? 16 : 8)
            .padding(.trailing, 16)
            .frame(height: NxMetrics.chipHeight)
            .background(selected ? NxColors.fg : NxColors.card, in: Capsule())
            .overlay(Capsule().strokeBorder(selected ? Color.clear : NxColors.border, lineWidth: 1))
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? AccessibilityTraits.isSelected : [])
    }
}

/// Separador vertical de 24 entre grupos de chips (Android `VerticalDivider`).
struct NxDivisorVertical: View {
    var body: some View {
        Rectangle()
            .fill(NxColors.border)
            .frame(width: 1, height: 24)
            .accessibilityHidden(true)
    }
}

// MARK: Botones de Material 3

/// `Button` de Material 3 a todo lo ancho (píldora de 40, de marca), con el
/// spinner de 18 mientras guarda. Lo usan «Guardar perfil», «Crear cliente»…
struct NxBotonPildora: View {
    let title: String
    var loading: Bool = false
    var enabled: Bool = true
    var fill: Color = NxColors.brand
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Group {
                if loading {
                    ProgressView()
                        .controlSize(.small)
                        .tint(.white)
                        .frame(width: 18, height: 18)
                } else {
                    Text(title)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(NxPillButtonStyle(fill: fill, foreground: .white))
        .disabled(!enabled || loading)
    }
}

/// `OutlinedButton` de Material 3 (píldora de 40, contorno #CBD5E1, letra de marca).
struct NxBotonContorno: View {
    let title: String
    var enabled: Bool = true
    var tint: Color = NxColors.brand
    let action: () -> Void

    var body: some View {
        Button(title, action: action)
            .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: tint, border: NxColors.borderStrong))
            .disabled(!enabled)
    }
}

// MARK: Aviso corto

/// Aviso corto abajo de la pantalla (Android `NxSnackbarHost`): barra pizarra
/// con letra blanca que se va sola a los 3 segundos.
struct NxAvisoCorto: ViewModifier {
    @Binding var mensaje: String?

    func body(content: Content) -> some View {
        content.overlay(alignment: .bottom) {
            if let mensaje {
                Text(mensaje)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(Color.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(NxColors.fg, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .padding(16)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .task(id: mensaje) {
                        try? await Task.sleep(nanoseconds: 3_000_000_000)
                        withAnimation { self.mensaje = nil }
                    }
                    .accessibilityAddTraits(.isStaticText)
            }
        }
        .animation(.easeOut(duration: 0.2), value: mensaje)
    }
}

extension View {
    /// Aviso corto que se cierra solo (snackbar de Android).
    func nxAvisoCorto(_ mensaje: Binding<String?>) -> some View {
        modifier(NxAvisoCorto(mensaje: mensaje))
    }
}
