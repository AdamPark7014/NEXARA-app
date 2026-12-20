import SwiftUI

/// Texto del aviso de celebraciones, sin adornos: el texto del API lleva un emoji al final y
/// SISTEMA-APPS pide íconos de línea, nunca emojis en los textos.
enum CelebracionesTexto {
    /// Quita emojis (y sus selectores) y deja el texto recortado: «Hoy es cumpleaños de Ana 🎂»
    /// → «Hoy es cumpleaños de Ana».
    static func sinEmoji(_ texto: String) -> String {
        var limpio = String()
        for escalar in texto.unicodeScalars {
            let esEmoji = escalar.properties.isEmojiPresentation
                || escalar.value == 0xFE0F
                || escalar.value == 0x200D
            if !esEmoji { limpio.unicodeScalars.append(escalar) }
        }
        return limpio.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Una sola frase: la primera celebración y, si hay más, «· y 1 más» / «· y N más».
    static func resumen(titulos: [String]) -> String {
        guard let primero = titulos.first else { return "" }
        let base = sinEmoji(primero)
        let resto = titulos.count - 1
        if resto <= 0 { return base }
        return resto == 1 ? "\(base) · y 1 más" : "\(base) · y \(resto) más"
    }
}

/// Aviso de cumpleaños y aniversarios arriba de Actividades (`GET me/celebraciones/hoy`).
/// Quien celebra se ve primero; «Cerrar» lo oculta hasta el día siguiente.
///
/// Una tira de una línea (dos como máximo) en tinte suave de marca, con un ícono de línea:
/// sin degradado, sin emojis y con la X en 44 pt de toque. Ola 2 (19-12-2026): ya NO va arriba dentro del
/// desplazamiento (al cargar empujaba toda la lista hacia abajo); `ActividadesHomeView` la pone como
/// `safeAreaInset(edge: .bottom)`, sobre la barra de pestañas, y trae sus propios márgenes cuando se ve.
/// Sin celebración (o ya cerrada) mide 0.
struct CelebracionesBanner: View {
    @ObservedObject private var session = SessionStore.shared
    @State private var hoy: CelebracionesHoy?
    @State private var cerrado = false

    private var lista: [CelebracionHoy] {
        (hoy?.celebraciones ?? []).sorted { $0.soyYo && !$1.soyYo }
    }

    var body: some View {
        VStack(spacing: 0) {
            if let hoy, !cerrado, !lista.isEmpty {
                card(fecha: hoy.fecha)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 8)
                    // Ronda 3: fondo opaco de lado a lado; sin él la lista se veía entre la tarjeta y los bordes.
                    .frame(maxWidth: .infinity)
                    .background(NxColors.surface)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .frame(maxWidth: .infinity)
        .task(id: session.currentUser?.id) { await load() }
    }

    private func card(fecha: String) -> some View {
        let cumple = lista.first?.esCumpleanos ?? true
        let forma = RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
        return HStack(alignment: .center, spacing: 10) {
            Image(systemName: cumple ? "birthday.cake" : "party.popper")
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(NxColors.brandText)
                .frame(width: 32, height: 32)
                .background(NxColors.brandSoft2, in: Circle())
                .accessibilityHidden(true)

            // Sin palabra suelta al final: «Hernández Vega · y 1 más» se parte junto.
            Text(CelebracionesTexto.resumen(titulos: lista.map(\.titulo)).nxSinHuerfano(palabras: 3))
                .font(NxType.bodySmall.weight(.semibold))
                .foregroundStyle(NxColors.fg)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)

            Button {
                withAnimation { cerrado = true }
                CelebracionesAviso.cerrar(fecha: fecha, userId: session.currentUser?.id)
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.fg2)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cerrar aviso de celebraciones")
        }
        .padding(.leading, 12)
        .padding(.trailing, 0)
        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap, alignment: .leading)
        .background(NxColors.brandSoft, in: forma)
        // Opaco por debajo: la lista pasa por detrás del aviso al desplazarse y el tinte suave solo no la tapa.
        .background(NxColors.surface, in: forma)
        .overlay(forma.strokeBorder(NxColors.brandSoft2, lineWidth: 1))
        .accessibilityElement(children: .contain)
    }

    @MainActor
    private func load() async {
        // Sin sesión de personal (o si falla) simplemente no hay aviso.
        guard let user = session.currentUser, !user.isClient, !user.isBranchUser,
              let data = try? await CelebracionesRepository.shared.deHoy() else { return }
        cerrado = CelebracionesAviso.cerrado(fecha: data.fecha, userId: user.id)
        hoy = data
    }
}
