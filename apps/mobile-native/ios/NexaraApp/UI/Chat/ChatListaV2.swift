import SwiftUI

// MARK: - Lista de conversaciones de la dirección v2 (04-12-2026)
//
// Lista agrupada SIN borde (superficie blanca, separador fino, radio 20): avatar de persona (`NxAvatar` con
// estilo `.persona`) o monograma del canal sobre su tinta (`NxTintas.dePersona`), nombre y hora, vista previa y
// la insignia de no leídos. Deslizar a la derecha = «Fijar» y «Leído»; a la izquierda = «Silenciar» (solo lo que
// la API soporta). Mantener pulsada = el mismo menú. VoiceOver las trae como acciones de la fila.

/// Separador de la lista de conversaciones: alineado con el texto (después del avatar de 52 pt).
struct ChatV2Divisor: View {
    var body: some View {
        Rectangle()
            .fill(NxColors.borderSubtle)
            .frame(height: 1)
            .padding(.leading, NxSpacing.screenH + 52 + 12)
            .accessibilityHidden(true)
    }
}

struct ChatV2FilaCanal: View {
    let canal: ChatChannelRow
    let esFavorito: Bool
    let onAbrir: () -> Void
    let onFijar: () -> Void
    let onLeido: () -> Void
    let onSilenciar: () -> Void
    /// Tocar la foto: la ficha de la persona o la info del grupo.
    var onFoto: (() -> Void)? = nil

    private var hayNoLeidos: Bool { canal.unreadCount > 0 || canal.unread }

    private var acciones: ChatV2Rules.AccionesDeFila {
        ChatV2Rules.accionesDeFila(
            esFavorito: esFavorito,
            sinLeer: hayNoLeidos,
            silenciado: canal.muted,
            puedeSilenciar: ChatV2Rules.puedeSilenciar(supervisado: canal.supervised, soloLectura: canal.readOnly)
        )
    }

    private var hora: String { ChatTime.channelTime(canal.lastMessageAt) }

    private var vistaPrevia: ChatV2Rules.VistaPrevia? { ChatV2Rules.vistaPrevia(canal.lastMessagePreview) }

    var body: some View {
        NxSwipeFila(
            trailing: acciones.fin.map(accionDeslizar),
            leading: acciones.inicio.map(accionDeslizar)
        ) {
            Button(action: onAbrir) {
                contenido
            }
            .buttonStyle(NxPressableStyle())
            // La foto tiene su propio toque, encima del de la fila.
            .overlay(alignment: .leading) {
                if let onFoto {
                    Button(action: onFoto) {
                        Color.clear.frame(width: NxSpacing.screenH + 58).frame(maxHeight: .infinity).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(canal.isDirect ? "Ver la ficha de \(canal.name)" : "Ver la info de \(canal.name)")
                }
            }
        }
        // La vista previa del menú es un rectángulo: sin esto, iOS 26 recorta cada fila con esquinas redondeadas y la
        // lista agrupada parece una pila de píldoras.
        .contentShape(.contextMenuPreview, Rectangle())
        .contextMenu { menu }
        .accessibilityIdentifier("chat-fila-\(canal.id)")
    }

    // MARK: Acciones

    private func accionDeslizar(_ accion: ChatV2Rules.AccionFila) -> NxAccionDeslizar {
        NxAccionDeslizar(
            id: accion.rawValue,
            titulo: ChatV2Rules.titulo(accion),
            systemImage: ChatV2Rules.icono(accion),
            fondo: fondo(accion),
            accion: { ejecutar(accion) }
        )
    }

    /// Fondos con letra blanca en claro y en oscuro: nada de tokens que en oscuro se vuelven claros.
    private func fondo(_ accion: ChatV2Rules.AccionFila) -> Color {
        switch accion {
        case .fijar, .quitarFijado: return NxColors.brand
        case .marcarLeido: return NxColors.brandDeep
        case .silenciar, .activarSonido: return NxTokens.Light.fg2
        }
    }

    private func ejecutar(_ accion: ChatV2Rules.AccionFila) {
        NxHaptics.tick()
        switch accion {
        case .fijar, .quitarFijado: onFijar()
        case .marcarLeido: onLeido()
        case .silenciar, .activarSonido: onSilenciar()
        }
    }

    @ViewBuilder
    private var menu: some View {
        Button(action: onAbrir) {
            Label("Abrir", systemImage: "bubble.left")
        }
        ForEach(acciones.inicio + acciones.fin, id: \.self) { accion in
            Button {
                ejecutar(accion)
            } label: {
                Label(ChatV2Rules.tituloLargo(accion), systemImage: ChatV2Rules.icono(accion))
            }
        }
    }

    // MARK: Contenido

    private var contenido: some View {
        HStack(alignment: .center, spacing: 12) {
            avatar
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(canal.isDirect ? canal.name : "# \(canal.name)")
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .truncationMode(.tail)
                    if let candado = ChatChannelKind.systemImage(canal.kind) {
                        Image(systemName: candado)
                            .font(.system(size: 12, weight: .regular))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    if esFavorito {
                        Image(systemName: "pin.fill")
                            .font(.system(size: 12, weight: .regular))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    if canal.muted {
                        Image(systemName: "bell.slash.fill")
                            .font(.system(size: 12, weight: .regular))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    Spacer(minLength: 4)
                    if !hora.isEmpty {
                        Text(hora)
                            .font(NxV2Type.nota)
                            .monospacedDigit()
                            .foregroundStyle(hayNoLeidos && !canal.muted ? NxColors.brandText : NxColors.muted)
                            .lineLimit(1)
                    }
                }
                HStack(alignment: .center, spacing: 8) {
                    previa
                    Spacer(minLength: 0)
                    insignia
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            ChatV2Rules.etiquetaDeFila(
                nombre: canal.name,
                sinLeer: canal.unreadCount,
                fijado: esFavorito,
                silenciado: canal.muted,
                hora: hora,
                vistaPrevia: previaTexto
            )
        )
        .accessibilityAddTraits(.isButton)
    }

    private var previaTexto: String {
        let texto = ChatV2Rules.textoDeVistaPrevia(vistaPrevia)
        return texto.isEmpty ? ChatChannelKind.subtitle(canal) : texto
    }

    @ViewBuilder
    private var previa: some View {
        let color = hayNoLeidos ? NxColors.fg : NxColors.muted
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            if let vista = vistaPrevia {
                switch vista {
                case .notaDeVoz:
                    Image(systemName: "mic.fill")
                        .font(.system(size: 13, weight: .regular))
                        .accessibilityHidden(true)
                case .adjunto:
                    Image(systemName: "paperclip")
                        .font(.system(size: 13, weight: .regular))
                        .accessibilityHidden(true)
                case .texto:
                    EmptyView()
                }
            }
            Text(previaTexto)
                .lineLimit(1)
                .multilineTextAlignment(.leading)
        }
        .font(NxV2Type.secundario)
        .foregroundStyle(color)
    }

    /// Roja solo para no leídos (convención de plataforma); gris si la conversación está silenciada.
    @ViewBuilder
    private var insignia: some View {
        if canal.unreadCount > 0 {
            if canal.muted {
                Text(canal.unreadCount > 99 ? "99+" : "\(canal.unreadCount)")
                    .font(NxV2Type.notaFuerte)
                    .monospacedDigit()
                    .foregroundStyle(Color.white)
                    .padding(.horizontal, 6)
                    .frame(minWidth: 20, minHeight: 20)
                    .background(NxTokens.Light.fg3, in: Capsule())
                    .accessibilityHidden(true)
            } else {
                // Verde de la marca, como la maqueta de Chat aprobada (21-12-2026).
                Text(canal.unreadCount > 99 ? "99+" : "\(canal.unreadCount)")
                    .font(NxV2Type.notaFuerte)
                    .monospacedDigit()
                    .foregroundStyle(Color.white)
                    .padding(.horizontal, 6)
                    .frame(minWidth: 22, minHeight: 22)
                    .background(NxColors.brand, in: Capsule())
                    .fixedSize()
                    .accessibilityHidden(true)
            }
        } else if canal.unread {
            Circle()
                .fill(NxColors.brand)
                .frame(width: 10, height: 10)
                .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var avatar: some View {
        if canal.isDirect {
            NxAvatar(nombre: canal.name, url: canal.peerAvatarUrl.nilIfEmpty, size: 52, estilo: .persona)
        } else {
            // Foto del canal; si no, el emoji de la IA sobre su color; si no, iniciales (18-12-2026).
            ChatCuadroCanal(canal: canal, lado: 52)
        }
    }
}

// MARK: - Esqueleto con la forma real

/// Cargando: la misma lista agrupada, con avatar, dos renglones y la hora, y el brillo de `NxSkeletonBlock`.
struct ChatV2EsqueletoLista: View {
    var filas = 7

    var body: some View {
        NxAgrupada {
            ForEach(0..<filas, id: \.self) { indice in
                if indice > 0 { ChatV2Divisor() }
                HStack(alignment: .center, spacing: 12) {
                    NxSkeletonBlock(height: 52, cornerRadius: 26)
                        .frame(width: 52)
                    VStack(alignment: .leading, spacing: 8) {
                        NxSkeletonBlock(height: 14, cornerRadius: 7)
                            .frame(maxWidth: indice % 2 == 0 ? 170 : 120, alignment: .leading)
                        NxSkeletonBlock(height: 12, cornerRadius: 6)
                    }
                    NxSkeletonBlock(height: 12, cornerRadius: 6)
                        .frame(width: 36)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando conversaciones")
        .accessibilityIdentifier("chat-cargando")
    }
}

// MARK: - Sin conexión

/// La franja ámbar de 32 pt de la lista cuando no hay señal: dice desde cuándo es lo que se ve («Sin conexión ·
/// 09:12»). La cola de envíos pendientes se ve en la conversación, con el reloj en cada mensaje.
struct ChatV2FranjaConexion: View {
    var horaDeActualizacion: Date?

    @ObservedObject private var red = NetworkMonitor.shared
    @State private var enCola = 0

    private var texto: String? {
        guard !red.isOnline else { return nil }
        let hora = horaDeActualizacion.map { NxFormat.time($0) } ?? ""
        return ChatV2Rules.franjaDeConexion(enLinea: false, pendientes: enCola, hora: hora)
    }

    var body: some View {
        Group {
            if let texto {
                HStack(spacing: 6) {
                    Image(systemName: "wifi.slash")
                        .font(.system(size: 13, weight: .semibold))
                        .accessibilityHidden(true)
                    Text(texto)
                        .font(NxV2Type.notaFuerte)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                }
                .foregroundStyle(NxColors.warningText)
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
                .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("chat-franja-conexion")
            }
        }
        .task { enCola = OfflineMutationQueue.shared.pendingCount }
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                .receive(on: DispatchQueue.main)
        ) { _ in
            enCola = OfflineMutationQueue.shared.pendingCount
        }
    }
}

// MARK: - Aviso de abajo

/// «Silenciaste operaciones · Deshacer»: 5 s y se va. Siempre oscuro, como los avisos del sistema.
struct ChatV2AvisoListaVista: View {
    let aviso: ChatAvisoLista
    let onCerrar: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Text(aviso.mensaje)
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(Color.white)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let deshacer = aviso.deshacer {
                Button {
                    deshacer()
                    onCerrar()
                } label: {
                    Text("Deshacer")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxTokens.Dark.brandText)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("chat-aviso-deshacer")
            }
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, minHeight: 52)
        .background(NxTokens.Dark.surface, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .contain)
        .task(id: aviso.id) {
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            if !Task.isCancelled { onCerrar() }
        }
    }
}

// MARK: - Esqueleto de la conversación

/// Cargando una conversación: burbujas grises a izquierda y derecha, con el brillo de `NxSkeletonBlock`.
struct ChatV2EsqueletoMensajes: View {
    var body: some View {
        VStack(spacing: 10) {
            burbuja(ancho: 230, propia: false)
            burbuja(ancho: 170, propia: true)
            burbuja(ancho: 260, propia: false)
            burbuja(ancho: 200, propia: true)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando mensajes")
    }

    private func burbuja(ancho: CGFloat, propia: Bool) -> some View {
        NxSkeletonBlock(height: 44, cornerRadius: ChatV2Rules.radioBurbuja)
            .frame(width: ancho)
            .frame(maxWidth: .infinity, alignment: propia ? .trailing : .leading)
    }
}
