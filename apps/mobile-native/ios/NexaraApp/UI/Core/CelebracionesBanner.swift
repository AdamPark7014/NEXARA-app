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

    /// Con varias, la mía manda; si no, un título de grupo (Android `Celebraciones.titulo`). `lista` ya trae la mía primero.
    static func titulo(_ lista: [CelebracionHoy]) -> String {
        guard let primera = lista.first else { return "" }
        if lista.count == 1 || primera.soyYo { return sinEmoji(primera.titulo) }
        return "\(lista.count) celebraciones hoy"
    }

    /// Las que se ven al abrir el aviso: todas menos la que ya dice el título.
    static func enFila(_ lista: [CelebracionHoy]) -> [CelebracionHoy] {
        if lista.count <= 1 { return [] }
        return lista[0].soyYo ? Array(lista.dropFirst()) : lista
    }

    /// «Ana López», «Pedro Ruiz · 3 años».
    static func etiqueta(_ c: CelebracionHoy) -> String {
        let quien = c.soyYo ? "Tú" : CoreFormat.shortName(c.nombre)
        guard !c.esCumpleanos, let anios = c.anios, anios > 0 else { return quien }
        return "\(quien) · \(anios == 1 ? "1 año" : "\(anios) años")"
    }
}

/// Aviso de cumpleaños y aniversarios arriba de Actividades (`GET me/celebraciones/hoy`).
/// Quien celebra se ve primero; «Cerrar» lo oculta hasta el día siguiente.
///
/// Una tira de una línea en tinte suave de marca, con un ícono de línea y la X en 44 pt de toque; con varias celebraciones se
/// abre y dice quiénes son. Igual que Android (`CelebracionesBanner`). Sin celebración (o ya cerrada) mide 0.
struct CelebracionesBanner: View {
    @ObservedObject private var session = SessionStore.shared
    @State private var hoy: CelebracionesHoy?
    @State private var cerrado = false
    @State private var abierta = false

    private var lista: [CelebracionHoy] {
        (hoy?.celebraciones ?? []).sorted { $0.soyYo && !$1.soyYo }
    }

    var body: some View {
        VStack(spacing: 0) {
            if let hoy, !cerrado, !lista.isEmpty {
                card(fecha: hoy.fecha)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.top, 8)
                    .padding(.bottom, 4)
                    .transition(.opacity)
            }
        }
        .frame(maxWidth: .infinity)
        .task(id: session.currentUser?.id) { await load() }
    }

    private func card(fecha: String) -> some View {
        let fila = CelebracionesTexto.enFila(lista)
        let pastel = (lista.first?.soyYo == true ? Array(lista.prefix(1)) : lista).allSatisfy(\.esCumpleanos)
        let forma = RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                Button {
                    guard !fila.isEmpty else { return }
                    withAnimation(.snappy) { abierta.toggle() }
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: pastel ? "birthday.cake" : "party.popper")
                            .font(.system(size: 17))
                            .foregroundStyle(NxColors.brandText)
                            .accessibilityHidden(true)
                        Text(CelebracionesTexto.titulo(lista))
                            .font(NxType.labelMedium.weight(.semibold))
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        if !fila.isEmpty {
                            Image(systemName: abierta ? "chevron.up" : "chevron.down")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(NxColors.brandText)
                                .accessibilityHidden(true)
                        }
                    }
                    .frame(minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(fila.isEmpty ? "" : (abierta ? "Oculta quiénes" : "Dice quiénes"))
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
            if abierta && !fila.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(fila) { c in
                            HStack(spacing: 8) {
                                NxAvatar(nombre: c.nombre, url: c.avatarUrl, size: 24).nxCaraAbre(c.userId)
                                Text(CelebracionesTexto.etiqueta(c))
                                    .font(NxType.labelMedium)
                                    .foregroundStyle(NxColors.fg)
                                    .lineLimit(1)
                            }
                            .padding(.leading, 4)
                            .padding(.trailing, 12)
                            .padding(.vertical, 4)
                            .background(NxColors.card, in: Capsule())
                            .overlay(Capsule().strokeBorder(NxColors.border, lineWidth: 1))
                        }
                    }
                    .padding(.trailing, 16)
                }
                .padding(.bottom, 12)
            }
        }
        .padding(.leading, 16)
        .background(NxColors.brandSoft, in: forma)
        .overlay(forma.strokeBorder(NxColors.brand.opacity(0.25), lineWidth: 1))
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
