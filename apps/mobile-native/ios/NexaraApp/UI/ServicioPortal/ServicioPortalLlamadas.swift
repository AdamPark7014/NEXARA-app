import SwiftUI

/// Videollamadas de hoy a las que invitaron a la cuenta del cliente (web `InvitacionesPortal.tsx`, Android
/// `PortalLlamadas.kt`). Antes de empezar, el botón espera y se enciende solo en cuanto alguien de NEXARA entra; al
/// tocarlo pasa directo, sin sala de espera ni pedir nombre.
struct ServicioPortalInvitaciones: View {
    let lista: [InvitacionPortalDto]
    @ObservedObject private var llamada = LlamadaClienteCentro.shared

    var body: some View {
        if !lista.isEmpty {
            VStack(spacing: NxSpacing.s) {
                ForEach(lista, id: \.codigo) { tarjeta($0) }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("portal-invitaciones")
        }
    }

    private func tarjeta(_ i: InvitacionPortalDto) -> some View {
        let empezo = i.empezo == true
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Image(systemName: "video.fill")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(empezo ? NxColors.success : NxColors.info)
                    .frame(width: 40, height: 40)
                    .background(empezo ? NxColors.successSoft : NxColors.infoSoft, in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(i.titulo?.nilSiVacio ?? "Videollamada")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    Text(LlamadaClienteRules.detalle(i))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            NxPrimaryButton(LlamadaClienteRules.boton(i, entrando: false), enabled: empezo && llamada.sesion == nil) {
                NxHaptics.tick()
                LlamadaClienteCentro.shared.entrar(i.codigo ?? "", titulo: i.titulo?.nilSiVacio ?? "Videollamada")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

/// «Llamar a NEXARA» en Mensajes: contesta el asistente y lo pasa al área. Solo sale con las llamadas encendidas.
struct ServicioPortalLlamar: View {
    var body: some View {
        Button {
            NxHaptics.tick()
            LlamadaClienteCentro.shared.llamar()
        } label: {
            Label("Llamar", systemImage: "phone.fill")
        }
        .buttonStyle(NxPillButtonStyle(fill: NxColors.brandSoft, foreground: NxColors.brandText))
        .accessibilityLabel("Llamar a NEXARA")
        .accessibilityIdentifier("portal-llamar")
    }
}
