import SwiftUI

/// «Vas a empezar ésta y tienes otra de más prioridad» (contrato B). Espejo de
/// `JustificarOrdenDialog` de Android.
///
/// Es un aviso suave: «Continuar» sigue **siempre**, con o sin texto. Lo que se
/// escriba viaja como `justificacionOrden` junto con la foto de entrada; el
/// servidor marca `saltoPrioridad` y avisa a los jefes, pero no bloquea a nadie —
/// quien está en campo sabrá por qué lo hace.
///
/// Hoja única (`NxSheet`, ronda 2): «Mejor no» arriba a la izquierda y «Continuar» arriba a la derecha.
struct JustificarOrdenSheet: View {
    let aviso: String
    /// «Mejor no»: ni foto ni justificación. Se queda donde estaba por si prefiere
    /// ir primero a la otra actividad.
    let onCancelar: () -> Void
    let onContinuar: (String?) -> Void

    /// Mismo tope que el API (`justificacionOrden.trim().slice(0, 500)`).
    private static let maximo = 500

    @State private var justificacion = ""

    var body: some View {
        NxSheet(
            title: "¿Empiezas ésta?",
            cancelLabel: "Cancelar",
            actionLabel: "Continuar",
            size: .corta,
            onCancel: { onCancelar() },
            onAction: {
                let texto = justificacion.trimmingCharacters(in: .whitespacesAndNewlines)
                onContinuar(texto.isEmpty ? nil : texto)
            }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Orden de tus actividades")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    Text(aviso)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    Text("Puedes seguir sin escribir nada: si dices por qué, queda guardado junto a la actividad y tus jefes lo ven.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ActivityOutlinedField(
                    label: "¿Por qué ésta primero? (opcional)",
                    text: $justificacion,
                    placeholder: "Ej. Ya estoy en el sitio y la otra es hasta la tarde.",
                    minLines: 3
                )
            }
        }
        .onChange(of: justificacion) { _, nuevo in
            if nuevo.count > Self.maximo {
                justificacion = String(nuevo.prefix(Self.maximo))
            }
        }
    }
}
