import SwiftUI

/// Pestaña Mensajes (18-12-2026) — Android `PortalMensajesScreen`, web `SalaPortal.tsx`. La sala del cliente: la cuenta
/// escribe a NEXARA en «Tu cuenta» y en cada una de sus sucursales; la sucursal, solo en la suya. Tu mensaje a la derecha,
/// el de NEXARA a la izquierda. El sondeo cada 6 s lo corre `ServicioPortalMensajesTab` mientras la pestaña está a la vista.
struct ServicioPortalMensajesView: View {
    @ObservedObject var modelo: ServicioPortalModel
    @State private var texto = ""
    @StateObject private var visor = ChatAttachmentViewer()

    var body: some View {
        Group {
            if modelo.cargandoSala && modelo.carriles.isEmpty {
                ScrollView { NxSkeletonList(itemCount: 4).padding(NxSpacing.screenH) }
            } else if modelo.carriles.isEmpty {
                ScrollView {
                    if let e = modelo.errorSala {
                        NxErrorState(message: e, retry: { Task { await modelo.cargarSala() } })
                    } else {
                        NxEmptyState(
                            title: "Mensajes",
                            subtitle: "Tu cuenta todavía no tiene conversación con NEXARA. Llámanos o levanta un ticket.",
                            systemImage: "bubble.left.and.bubble.right",
                            actionLabel: modelo.puedeLlamar ? "Llamar a NEXARA" : nil,
                            onAction: modelo.puedeLlamar ? { LlamadaClienteCentro.shared.llamar() } : nil
                        )
                    }
                }
            } else {
                conversacion
            }
        }
        .nxScreenBackground()
        .modifier(ChatAttachmentPresenter(viewer: visor, uploading: false))
    }

    private var carril: ServicioPortalCarril? {
        modelo.carriles.first { $0.id == modelo.carrilId }
    }

    private var conversacion: some View {
        let filas = ServicioPortalRules.filas(ServicioPortalRules.delCarril(modelo.mensajes, carrilId: modelo.carrilId))
        return VStack(spacing: 0) {
            // Con varias conversaciones (la cuenta del cliente y sus sucursales) se elige arriba, como en WhatsApp.
            if ServicioPortalRules.muestraCarriles(esSucursal: modelo.esSucursal, carriles: modelo.carriles) {
                chips
            }
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(modelo.proyecto?.nombre ?? ServicioPortalRules.tituloCarril(carril))
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                    Text(modelo.proyecto != nil ? ServicioPortalRules.avisoProyecto : ServicioPortalRules.avisoCarril(esSucursal: modelo.esSucursal))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if modelo.puedeLlamar { ServicioPortalLlamar() }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            lista(filas)
            if let e = modelo.errorSala {
                Text(e)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.dangerText)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 4)
            }
            redactor
        }
        .accessibilityIdentifier("portal-mensajes")
    }

    // MARK: Carriles

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(modelo.carriles) { c in
                    let color = ChatSalaRules.color(c.clave ?? "")
                    let elegido = c.id == modelo.carrilId
                    Button {
                        modelo.elegirCarril(c.id)
                        NxHaptics.tick()
                    } label: {
                        HStack(spacing: 6) {
                            Circle().fill(color).frame(width: 8, height: 8)
                            Text(ServicioPortalRules.nombreCarril(c))
                                .font(NxFont.fijo(size: 13, weight: elegido ? .semibold : .medium))
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                        }
                        .padding(.horizontal, 12)
                        .frame(minHeight: NxMetrics.chipHeight)
                        .background(elegido ? color.opacity(0.18) : NxColors.card, in: Capsule())
                        .overlay(Capsule().strokeBorder(elegido ? color : NxColors.borderStrong, lineWidth: 1))
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(elegido ? .isSelected : [])
                    .accessibilityIdentifier("carril-\(c.id)")
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
        }
    }

    // MARK: Burbujas

    private func lista(_ filas: [ServicioPortalRules.FilaMensaje]) -> some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 8) {
                    if filas.isEmpty {
                        NxEmptyState(
                            title: "Escríbenos aquí",
                            subtitle: modelo.proyecto != nil
                                ? "Una duda, un cambio o un aviso de tu proyecto."
                                : "Una falla, una duda o un cambio. Si es urgente, levanta un ticket y llega directo al técnico.",
                            systemImage: "bubble.left.and.bubble.right"
                        )
                    }
                    ForEach(filas) { fila in
                        VStack(spacing: 4) {
                            if let dia = fila.dia {
                                Text(dia)
                                    .font(NxType.labelMedium)
                                    .foregroundStyle(NxColors.muted)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 4)
                            }
                            ServicioPortalBurbuja(mensaje: fila.mensaje) { url, nombre in visor.open(url: url, name: nombre) }
                        }
                        .id(fila.id)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 8)
            }
            .scrollDismissesKeyboard(.interactively)
            // Siempre al último mensaje: al abrir, al llegar uno nuevo y al cambiar de conversación.
            .onAppear { alFinal(proxy, filas, animado: false) }
            .onChange(of: filas.last?.id) { _, _ in alFinal(proxy, filas, animado: true) }
            .onChange(of: modelo.carrilId) { _, _ in alFinal(proxy, filas, animado: false) }
        }
    }

    private func alFinal(_ proxy: ScrollViewProxy, _ filas: [ServicioPortalRules.FilaMensaje], animado: Bool) {
        guard let ultimo = filas.last?.id else { return }
        if animado {
            withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(ultimo, anchor: .bottom) }
        } else {
            proxy.scrollTo(ultimo, anchor: .bottom)
        }
    }

    // MARK: Redactor

    private var puedeMandar: Bool {
        !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !modelo.enviando
    }

    private var redactor: some View {
        HStack(alignment: .bottom, spacing: 8) {
            TextField("Escribe a NEXARA", text: $texto, axis: .vertical)
                .lineLimit(1...5)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .frame(minHeight: NxMetrics.minTap)
                .background(NxColors.surface, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                        .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                )
                .onChange(of: texto) { _, v in
                    if v.count > ServicioPortalRules.textoMax { texto = String(v.prefix(ServicioPortalRules.textoMax)) }
                }
                .accessibilityIdentifier("portal-redactor")
            Button(action: mandar) {
                Image(systemName: "arrow.up.circle.fill")
                    .font(.system(size: 34))
                    .foregroundStyle(puedeMandar ? NxColors.brand : NxColors.muted)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
            }
            .buttonStyle(.plain)
            .disabled(!puedeMandar)
            .accessibilityLabel("Mandar")
            .accessibilityIdentifier("portal-mandar")
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(NxColors.card)
    }

    private func mandar() {
        let enviado = texto
        Task {
            // Se vacía solo si salió, y solo si no se siguió escribiendo mientras viajaba.
            if await modelo.escribir(enviado), texto == enviado { texto = "" }
        }
    }
}

// MARK: - Burbuja

/// Un mensaje: el tuyo a la derecha en verde suave, el de NEXARA a la izquierda con su nombre de pila.
private struct ServicioPortalBurbuja: View {
    let mensaje: ServicioPortalMensaje
    let onAbrir: (_ url: String, _ nombre: String) -> Void

    private var mio: Bool { mensaje.deNexara != true }

    var body: some View {
        HStack(spacing: 0) {
            if mio { Spacer(minLength: 40) }
            VStack(alignment: .leading, spacing: 2) {
                Text((mensaje.autor ?? "") + (mio ? "" : " · NEXARA"))
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                Text(mensaje.cuerpo ?? "")
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let url = mensaje.adjunto?.url?.nilSiVacio {
                    adjunto(url: url, nombre: mensaje.adjunto?.nombre?.nilSiVacio ?? "Archivo")
                }
                if let hora = ServicioPortalRules.horaMensaje(mensaje.at) {
                    Text(hora)
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.muted)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(mio ? NxColors.brandSoft : NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .frame(maxWidth: 320, alignment: mio ? .trailing : .leading)
            if !mio { Spacer(minLength: 40) }
        }
        .frame(maxWidth: .infinity, alignment: mio ? .trailing : .leading)
        // Con un archivo que abrir, cada pieza se queda por su cuenta: combinada, VoiceOver no llegaría al botón.
        .accessibilityElement(children: mensaje.adjunto?.url?.nilSiVacio == nil ? .combine : .contain)
    }

    /// El archivo que mandó NEXARA: la foto se ve aquí mismo; cualquiera se abre al tocarlo, con la sesión del cliente.
    private func adjunto(url: String, nombre: String) -> some View {
        Button { onAbrir(url, nombre) } label: {
            if ServicioPortalRules.esImagen(nombre) {
                AuthenticatedImage(url: url)
                    .frame(width: 240, height: 180)
                    .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    .padding(.vertical, 4)
            } else {
                HStack(spacing: 6) {
                    Image(systemName: "paperclip")
                    Text(nombre).multilineTextAlignment(.leading)
                }
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.brandText)
                .frame(minHeight: NxMetrics.minTap)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Abrir \(nombre)")
    }
}
