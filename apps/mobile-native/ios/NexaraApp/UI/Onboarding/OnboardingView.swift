import SwiftUI

/// Bienvenida de tres pantallas — igual que `OnboardingScreen` de Android: los mismos tres
/// mensajes, los mismos colores (marca, azul y morado de categoría), el icono de 64 en una baldosa de
/// 140, los puntos que se alargan, UN solo botón primario («Siguiente» / «Comenzar», `NxPrimaryButton`)
/// y «Omitir» arriba a la derecha.
///
/// «Omitir» va DENTRO del área segura (debajo de la hora y la batería) y con 44 pt de toque. Esta
/// pantalla no lleva logo: los iconos son SF Symbols vectoriales, así que no hay nada que se pixele.
///
/// Se enseña una sola vez, después del primer inicio de sesión, y no vuelve a
/// salir aunque se cierre sesión (ver `OnboardingStore`).
struct OnboardingView: View {
    let onFinish: () -> Void

    @State private var pagina = 0

    var body: some View {
        ZStack(alignment: .topTrailing) {
            // Solo el fondo llega hasta los bordes; el contenido respeta el área segura.
            NxColors.surface.ignoresSafeArea()

            VStack(spacing: 0) {
                // Deja libre la fila de «Omitir» (44 pt + su margen).
                Spacer().frame(height: 56)

                TabView(selection: $pagina) {
                    ForEach(Self.laminas.indices, id: \.self) { indice in
                        OnboardingSlideView(lamina: Self.laminas[indice])
                            .tag(indice)
                    }
                }
                // Los puntos se dibujan abajo a mano para poder alargar el activo,
                // como en Android; los de serie no se pueden alargar.
                .tabViewStyle(.page(indexDisplayMode: .never))

                puntos
                    .padding(.bottom, NxSpacing.xl)

                NxPrimaryButton(esUltima ? "Comenzar" : "Siguiente") {
                    if esUltima {
                        onFinish()
                    } else {
                        withAnimation { pagina += 1 }
                    }
                }

                Spacer().frame(height: NxSpacing.xxl)
            }
            .padding(.horizontal, NxSpacing.screenH)

            Button { onFinish() } label: {
                Text("Omitir")
                    .font(NxType.labelLarge)
                    .foregroundStyle(NxColors.fg2)
                    .padding(.horizontal, NxSpacing.m)
                    .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.top, NxSpacing.xs)
            .padding(.trailing, NxSpacing.xs)
        }
    }

    private var esUltima: Bool { pagina == Self.laminas.count - 1 }

    private var puntos: some View {
        HStack(spacing: 0) {
            ForEach(Self.laminas.indices, id: \.self) { indice in
                let activo = indice == pagina
                Capsule()
                    .fill(activo ? Self.laminas[indice].acento : NxColors.borderStrong)
                    .frame(width: activo ? 24 : 8, height: activo ? 8 : 6)
                    .padding(.horizontal, 4)
                    .animation(.easeInOut(duration: 0.2), value: pagina)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Pantalla \(pagina + 1) de \(Self.laminas.count)")
    }

    // MARK: Contenido

    /// Los tres mensajes y colores son los de Android. La hora de comida va en 24 h, como toda la
    /// app («de 15:00 a 16:00», no «3 a 4 pm»).
    private static let laminas: [OnboardingLamina] = [
        OnboardingLamina(
            simbolo: "wrench.and.screwdriver",
            titulo: "Tus actividades",
            texto: "Recibe tus servicios y proyectos, registra entrada y salida con ubicación, y sube evidencias con foto y PDF.",
            acento: NxColors.brand,
            acentoSuave: NxColors.brandSoft
        ),
        OnboardingLamina(
            simbolo: "calendar.badge.checkmark",
            titulo: "Asistencia y comida",
            texto: "Checa tu jornada con GPS y registra tu hora de comida; fuera del horario de 15:00 a 16:00, tu jefe revisa la justificación.",
            acento: NxColors.info,
            acentoSuave: NxColors.infoSoft
        ),
        OnboardingLamina(
            simbolo: "text.bubble",
            titulo: "Equipo conectado",
            texto: "Chat en tiempo real, avisos al instante y la revisión de tus evidencias por tus superiores.",
            acento: NxColors.categoryMagenta,
            acentoSuave: NxColors.categoryMagenta.opacity(0.14)
        ),
    ]
}

struct OnboardingLamina {
    let simbolo: String
    let titulo: String
    let texto: String
    let acento: Color
    let acentoSuave: Color
}

private struct OnboardingSlideView: View {
    let lamina: OnboardingLamina

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 0)

            Image(systemName: lamina.simbolo)
                .font(.system(size: 52, weight: .regular))
                .foregroundStyle(lamina.acento)
                .frame(width: 64, height: 64)
                .frame(width: 140, height: 140)
                .background(
                    lamina.acentoSuave,
                    in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                )
                .accessibilityHidden(true)

            Text(lamina.titulo)
                .font(NxType.titleLarge)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
                .padding(.top, 40)

            Text(lamina.texto)
                .nxTextStyle(.bodyLarge)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, NxSpacing.s)
                .padding(.horizontal, NxSpacing.s)

            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
