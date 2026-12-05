import SwiftUI

/// Piezas de Material 3 que usan Gastos y su hoja de alta: el campo con contorno y etiqueta flotante
/// (`OutlinedTextField` / `NxFormTextField`), el campo de importe (`CampoImporte`) y la cinta
/// `NxSnackbarHost`. Medidas y colores salen del tema de Android (`ui/theme/Theme.kt`): contorno
/// #CBD5E1, foco de marca de 2, radio 6 de los campos.
///
/// Ronda 2 (04-12): los chips de opción, los botones de píldora y la fila con pesos ya no existen aquí. Para
/// elegir se usa `NxChoiceList`, los botones son `NxPrimaryButton` / `NxSecondaryButton` y las hojas son
/// `NxSheet`.

// MARK: - Campo con contorno

/// `OutlinedTextField` de Material 3: contorno de 1 (#CBD5E1), 2 de marca con
/// foco, radio 6, etiqueta que flota sobre el borde al escribir y texto de
/// ayuda o de error debajo.
struct FinanzasCampoContorno: View {
    let etiqueta: String
    @Binding var texto: String
    var placeholder: String? = nil
    var error: String? = nil
    var ayuda: String? = nil
    var multilinea: Bool = false
    var lineasMinimas: Int = 1
    var habilitado: Bool = true
    /// Color de lo que hay detrás: la etiqueta flotante lo usa para «cortar» el borde.
    var fondo: Color = NxColors.card

    @FocusState private var foco: Bool

    private var flotante: Bool { foco || !texto.isEmpty }

    private var colorBorde: Color {
        if error != nil { return NxColors.danger }
        return foco ? NxColors.brand : NxColors.borderStrong
    }

    private var colorEtiqueta: Color {
        if error != nil { return NxColors.dangerText }
        return foco ? NxColors.brandText : NxColors.fg2
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack(alignment: .topLeading) {
                campo
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .focused($foco)
                    .disabled(!habilitado)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 16)
                    .frame(maxWidth: .infinity, minHeight: 56, alignment: .topLeading)
                    .background(
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(colorBorde, lineWidth: foco || error != nil ? 2 : 1)
                    )
                etiquetaFlotante
            }
            .contentShape(Rectangle())
            .onTapGesture { if habilitado { foco = true } }
            .opacity(habilitado ? 1 : 0.6)
            .animation(.easeOut(duration: 0.15), value: flotante)

            if let error {
                Text(error)
                    .font(.system(size: 12))
                    .foregroundStyle(NxColors.dangerText)
                    .padding(.horizontal, 16)
                    .fixedSize(horizontal: false, vertical: true)
            } else if let ayuda, !ayuda.isEmpty {
                Text(ayuda)
                    .font(.system(size: 12))
                    .foregroundStyle(NxColors.fg2)
                    .padding(.horizontal, 16)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder
    private var campo: some View {
        let prompt = flotante ? placeholder.map { Text($0).foregroundColor(NxColors.muted) } : nil
        if multilinea {
            TextField("", text: $texto, prompt: prompt, axis: .vertical)
                .lineLimit(max(lineasMinimas, 1)...max(lineasMinimas, 6))
                .accessibilityLabel(etiqueta)
        } else {
            TextField("", text: $texto, prompt: prompt)
                .accessibilityLabel(etiqueta)
        }
    }

    @ViewBuilder
    private var etiquetaFlotante: some View {
        if flotante {
            Text(etiqueta)
                .font(.system(size: 12))
                .foregroundStyle(colorEtiqueta)
                .lineLimit(1)
                .padding(.horizontal, 4)
                .background(fondo)
                .offset(x: 12, y: -7)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        } else {
            Text(etiqueta)
                .font(NxType.bodyLarge)
                .foregroundStyle(colorEtiqueta)
                .lineLimit(1)
                .padding(.leading, 16)
                .padding(.top, 16)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }
}

// MARK: - Campo de importe

/// `CampoImporte` de Android (Viáticos y Gastos): contorno con «$» de 20 Bold
/// gris a la izquierda, cifra de 22 Bold alineada a la derecha, 64 de alto y
/// teclado numérico. Guarda el texto **sin formato** (dígitos y un punto) y
/// solo pinta las comas de millares.
struct FinanzasCampoImporte: View {
    let etiqueta: String
    @Binding var crudo: String
    var ayuda: String? = nil
    var error: String? = nil
    var habilitado: Bool = true
    var fondo: Color = NxColors.card

    @FocusState private var foco: Bool

    private var texto: Binding<String> {
        Binding(
            get: { Dinero.formatearEntrada(crudo) },
            set: { crudo = Dinero.sanitizarEntrada($0) }
        )
    }

    private var colorBorde: Color {
        if error != nil { return NxColors.danger }
        return foco ? NxColors.brand : NxColors.borderStrong
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack(alignment: .topLeading) {
                HStack(spacing: 8) {
                    Text("$")
                        .font(.system(size: 22, weight: .bold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                    TextField("", text: texto, prompt: Text("0.00").foregroundColor(NxColors.fg4))
                        .keyboardType(.decimalPad)
                        .font(.system(size: 22, weight: .bold).monospacedDigit())
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.trailing)
                        .tint(NxColors.brand)
                        .focused($foco)
                        .disabled(!habilitado)
                        .accessibilityLabel(etiqueta)
                        .accessibilityValue(Dinero.parsearCentavos(crudo).map { Dinero.pesos($0) } ?? "sin capturar")
                }
                .padding(.horizontal, 16)
                .frame(maxWidth: .infinity, minHeight: 64)
                .background(
                    RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                        .strokeBorder(colorBorde, lineWidth: foco || error != nil ? 2 : 1)
                )

                Text(etiqueta)
                    .font(.system(size: 12))
                    .foregroundStyle(error != nil ? NxColors.dangerText : (foco ? NxColors.brandText : NxColors.fg2))
                    .padding(.horizontal, 4)
                    .background(fondo)
                    .offset(x: 12, y: -7)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .contentShape(Rectangle())
            .onTapGesture { if habilitado { foco = true } }
            .opacity(habilitado ? 1 : 0.6)

            if let error {
                Text(error)
                    .font(.system(size: 12))
                    .foregroundStyle(NxColors.dangerText)
                    .padding(.horizontal, 16)
            } else if let ayuda, !ayuda.isEmpty {
                Text(ayuda)
                    .font(.system(size: 12))
                    .foregroundStyle(NxColors.fg2)
                    .padding(.horizontal, 16)
            }
        }
    }
}

// MARK: - Cinta de aviso

/// `NxSnackbarHost` de Android: fondo #0F172A, letra blanca de 14, radio 16.
struct FinanzasSnackbar: View {
    let mensaje: String

    var body: some View {
        Text(mensaje)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.card)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .background(NxColors.fg, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .padding(.horizontal, NxSpacing.screenH)
            .accessibilityAddTraits(.updatesFrequently)
    }
}
