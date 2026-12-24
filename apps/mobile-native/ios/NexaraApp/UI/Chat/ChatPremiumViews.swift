import SwiftUI
import UIKit

// Piezas del Chat premium (maqueta aprobada 19-12-2026, `pantallas-premium/chat.html`), sobre la base de Inicio premium
// (`NxInicioPremium.swift`): fondo con dos halos, superficies de vidrio, botón de marca con degradado. Las reglas viven en
// `ChatPremiumRules.swift`; aquí solo se pinta. Todo respeta tema claro y oscuro, letra grande (los textos crecen y se
// parten, no se cortan), toques de 44 pt y «reducir transparencia» (el vidrio pasa a tarjeta lisa).

// MARK: - Lista

/// La pantalla raíz de la lista: lo mismo que `NxPantallaGrande` (título grande nativo, tirar para actualizar, accesorio a
/// la derecha) pero sobre el fondo de Inicio premium.
struct ChatPantallaPremium<Accesorio: View, Content: View>: View {
    let titulo: String
    let accesorio: Accesorio
    let content: Content
    var refrescar: (() async -> Void)?

    init(
        titulo: String,
        refrescar: (() async -> Void)? = nil,
        @ViewBuilder accesorio: () -> Accesorio,
        @ViewBuilder content: () -> Content
    ) {
        self.titulo = titulo
        self.refrescar = refrescar
        self.accesorio = accesorio()
        self.content = content()
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                content
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.s)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .refreshable { await refrescar?() }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NxFondoProfundo().ignoresSafeArea())
        .nxRaizGrande(titulo)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                accesorio
            }
        }
    }
}

/// «FIJADOS» / «RECIENTES» sobre cada grupo de la lista.
struct ChatSeccionTitulo: View {
    let texto: String
    var systemImage: String?

    var body: some View {
        HStack(spacing: 6) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 12, weight: .semibold))
                    .accessibilityHidden(true)
            }
            Text(texto.uppercased())
                .font(NxV2Type.notaFuerte)
        }
        .foregroundStyle(NxColors.muted)
        .padding(.horizontal, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// «N conversaciones» bajo el título grande.
struct ChatConteoConversaciones: View {
    let total: Int

    var body: some View {
        let texto = ChatListaSecciones.conteo(total)
        if !texto.isEmpty {
            Text(texto)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .padding(.horizontal, 4)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityIdentifier("chat-conteo")
        }
    }
}

/// «Nueva conversación»: el círculo con el degradado de marca de la cabecera.
struct ChatBotonNuevo: View {
    let accion: () -> Void

    var body: some View {
        // Estilo de listas v4 (maqueta 09 aprobada 21-12-2026): píldora de tinta «Nuevo» con lápiz.
        Button(action: accion) {
            Label("Nuevo", systemImage: "pencil")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(NxColors.surface)
                .padding(.horizontal, 16)
                .frame(height: 40)
                .background(NxColors.fg, in: Capsule())
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Nueva conversación")
        .accessibilityIdentifier("chat-nueva-conversacion")
    }
}

/// La píldora «Asistente» de la cabecera: abre el chat privado con Nexi (solo con ese chat encendido).
struct ChatPildoraAsistente: View {
    let accion: () -> Void

    var body: some View {
        Button(action: accion) {
            HStack(spacing: 6) {
                Image(systemName: "sparkles")
                    .font(.system(size: 14, weight: .semibold))
                    .accessibilityHidden(true)
                Text("Asistente")
                    .font(NxV2Type.secundarioFuerte)
                    .lineLimit(1)
            }
            .foregroundStyle(NxColors.brandText)
            .padding(.horizontal, 12)
            .frame(minHeight: 36)
            .background { NxVidrioFondo(forma: Capsule()) }
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Asistente Nexi")
        .accessibilityHint("Abre tu chat privado con el asistente")
        .accessibilityIdentifier("chat-asistente")
    }
}

// MARK: - Franja de mensaje fijado

/// «Fijado · 1 de 2»: arriba de la conversación, en vidrio. Un toque lleva al mensaje fijado que se ve y pasa al siguiente.
struct ChatFranjaFijado: View {
    /// Ya ordenados (`ChatFijadoRules.ordenar`).
    let fijados: [ChatMessageRow]
    let indice: Int
    let onTocar: () -> Void

    var body: some View {
        let total = fijados.count
        if total > 0 {
            let actual = ChatFijadoRules.indiceValido(indice, total: total)
            let mensaje = fijados[actual]
            let resumen = ChatFijadoRules.resumen(mensaje)
            let contador = ChatFijadoRules.contador(indice: actual, total: total)
            Button(action: onTocar) {
                HStack(spacing: 10) {
                    Image(systemName: "pin.fill")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .frame(width: 28, height: 28)
                        .background(NxColors.brandSoft, in: Circle())
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 0) {
                        Text("Fijado")
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.brandText)
                        Text(resumen)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 8)
                    if !contador.isEmpty {
                        Text(contador)
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.fg2)
                            .padding(.horizontal, 10)
                            .frame(minHeight: 28)
                            .background(NxColors.sunken, in: Capsule())
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                .background { NxVidrioFondo(forma: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)) }
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 6)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(ChatFijadoRules.etiquetaAccesible(indice: actual, total: total, resumen: resumen))
            .accessibilityHint("Va al mensaje fijado")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("chat-franja-fijado")
        }
    }
}

// MARK: - Glifo del canal

/// El cuadro de un canal cuando no hay foto ni ícono del API: el glifo de su tipo sobre su degradado (herramienta,
/// candado, megáfono o #). Lo usa `ChatCuadroCanal`.
struct ChatGlifoCanal: View {
    let tipo: ChatGlifoRules.Tipo
    let lado: CGFloat

    var body: some View {
        if let simbolo = ChatGlifoRules.simbolo(tipo) {
            // Ícono de color sobre su tinte suave, como los módulos (estilo de listas v4, 21-12-2026).
            Image(systemName: simbolo)
                .font(.system(size: lado * 0.4, weight: .semibold))
                .foregroundStyle(fondo)
                .frame(width: lado, height: lado)
                .background(tinte)
        }
    }

    private var tinte: Color {
        let par = ChatGlifoRules.degradado(tipo) ?? (arriba: 0x64748B, abajo: 0x475569)
        return NxColors.rgb(par.arriba).opacity(0.14)
    }

    private var fondo: LinearGradient {
        let par = ChatGlifoRules.degradado(tipo) ?? (arriba: 0x64748B, abajo: 0x475569)
        return LinearGradient(
            colors: [NxColors.rgb(par.arriba), NxColors.rgb(par.abajo)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }
}

// MARK: - Menú abierto (entorno)

private struct ChatMenuAbiertoIdKey: EnvironmentKey {
    static let defaultValue: Int64? = nil
}

extension EnvironmentValues {
    /// El mensaje cuyo menú de mantener pulsado está abierto (`nil` = ninguno). Lo pone la conversación; cada burbuja lo lee
    /// para ignorar sus botones mientras su menú esté abierto (`ChatMenuGuarda`).
    var chatMenuAbiertoId: Int64? {
        get { self[ChatMenuAbiertoIdKey.self] }
        set { self[ChatMenuAbiertoIdKey.self] = newValue }
    }
}

// MARK: - Mensaje reenviado y ubicación (dentro de la burbuja)

/// «↪ Reenviado de Fernanda · #operaciones», arriba del texto reenviado.
struct ChatEncabezadoReenviado: View {
    let encabezado: ChatReenvio.Encabezado
    let color: Color

    private var texto: String {
        encabezado.canal.isEmpty ? "Reenviado de \(encabezado.autor)" : "Reenviado de \(encabezado.autor) · \(encabezado.canal)"
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Image(systemName: "arrowshape.turn.up.right")
                .font(.system(size: 12, weight: .semibold))
                .accessibilityHidden(true)
            Text(texto)
                .font(NxV2Type.nota)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(color)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("chat-reenviado")
    }
}

/// La ubicación compartida como tarjeta: un mapa dibujado, las coordenadas y «Abrir en Maps» (la app Mapas del iPhone).
struct ChatTarjetaUbicacion: View {
    let punto: ChatUbicacion.Punto
    let propia: Bool
    /// El menú de su mensaje está abierto: el toque con que se soltó la pulsación larga no abre Mapas.
    var bloqueada: Bool = false

    private var primario: Color { propia ? Color.white : NxColors.fg }
    private var secundario: Color { propia ? ChatColores.metaPropia : NxColors.muted }
    private var relleno: Color { propia ? Color.white.opacity(0.16) : NxColors.sunken }

    var body: some View {
        Button(action: abrir) {
            VStack(alignment: .leading, spacing: 0) {
                ZStack {
                    Rectangle()
                        .fill(propia ? Color.white.opacity(0.10) : NxColors.brandSoft)
                    Image(systemName: "map.fill")
                        .font(.system(size: 54, weight: .regular))
                        .foregroundStyle(propia ? Color.white.opacity(0.22) : NxColors.brand.opacity(0.22))
                    Image(systemName: "mappin.circle.fill")
                        .font(.system(size: 32, weight: .semibold))
                        .foregroundStyle(propia ? Color.white : NxColors.brandText)
                }
                .frame(height: 76)
                .accessibilityHidden(true)
                HStack(alignment: .center, spacing: 8) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(ChatUbicacion.titulo)
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(primario)
                        Text(ChatUbicacion.coordenadasLegibles(punto))
                            .font(NxV2Type.nota)
                            .foregroundStyle(secundario)
                    }
                    Spacer(minLength: 6)
                    Text("Abrir en Maps")
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(propia ? Color.white : NxColors.brandText)
                        .multilineTextAlignment(.trailing)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .frame(minHeight: NxMetrics.minTap)
            }
            .frame(minWidth: 220, alignment: .leading)
            .background(relleno)
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(ChatUbicacion.titulo), \(ChatUbicacion.coordenadasLegibles(punto))")
        .accessibilityHint("Abre el punto en Mapas")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("chat-ubicacion")
    }

    private func abrir() {
        if bloqueada { return }
        NxHaptics.tick()
        if let url = URL(string: ChatUbicacion.enlaceApple(punto)) {
            UIApplication.shared.open(url)
        }
    }
}

// MARK: - Menú del mensaje

/// El menú que sale al mantener pulsado un mensaje (maqueta `chat-menu`): la barra de reacciones, el mensaje enfocado y la
/// lista de acciones, sobre un velo. Cierra con un toque fuera, con «escape» de VoiceOver o al elegir algo.
struct ChatMenuMensaje: View {
    let mensaje: ChatMessageRow
    let esPropio: Bool
    let acciones: [ChatMenuRules.Accion]
    let onReaccion: (String) -> Void
    let onAccion: (ChatMenuRules.Accion) -> Void
    let onCerrar: () -> Void

    @State private var verMas = false

    private var alineacion: HorizontalAlignment { esPropio ? .trailing : .leading }

    var body: some View {
        ZStack {
            Color.black.opacity(0.38)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture(perform: onCerrar)
                .accessibilityLabel("Cerrar menú")
                .accessibilityAddTraits(.isButton)
            ScrollView {
                VStack(alignment: alineacion, spacing: 10) {
                    barraDeReacciones
                    if verMas { reaccionesExtra }
                    mensajeEnfocado
                    listaDeAcciones
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, 56)
                .padding(.bottom, 32)
                .frame(maxWidth: .infinity, alignment: esPropio ? .trailing : .leading)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) { onCerrar() }
        .accessibilityIdentifier("chat-menu-mensaje")
    }

    // MARK: Reacciones

    private var barraDeReacciones: some View {
        HStack(spacing: 0) {
            ForEach(ChatMenuRules.reaccionesRapidas, id: \.self) { emoji in
                botonDeReaccion(emoji)
            }
            Button {
                NxHaptics.tick()
                verMas.toggle()
            } label: {
                Image(systemName: verMas ? "chevron.up" : "plus")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(NxColors.fg2)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(verMas ? "Menos reacciones" : "Más reacciones")
            .accessibilityIdentifier("chat-menu-mas-reacciones")
        }
        .padding(.horizontal, 4)
        .background { NxVidrioFondo(forma: Capsule()) }
    }

    private var reaccionesExtra: some View {
        HStack(spacing: 0) {
            ForEach(ChatMenuRules.reaccionesExtra, id: \.self) { emoji in
                botonDeReaccion(emoji)
            }
        }
        .padding(.horizontal, 4)
        .background { NxVidrioFondo(forma: Capsule()) }
    }

    private func botonDeReaccion(_ emoji: String) -> some View {
        Button {
            NxHaptics.tick()
            onReaccion(emoji)
        } label: {
            Text(emoji)
                .font(.system(size: 25))
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Reaccionar con \(emoji)")
    }

    // MARK: Mensaje enfocado

    private var mensajeEnfocado: some View {
        VStack(alignment: .leading, spacing: 3) {
            if !esPropio {
                Text(ChatReenvio.autor(mensaje))
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.brandText)
            }
            Text(ChatFijadoRules.resumen(mensaje, maximo: 280))
                .font(NxV2Type.cuerpo)
                .foregroundStyle(esPropio ? Color.white : NxColors.fg)
                .lineLimit(6)
                .fixedSize(horizontal: false, vertical: true)
            Text(ChatTime.messageTime(mensaje.createdAt))
                .font(NxV2Type.nota)
                .foregroundStyle(esPropio ? ChatColores.metaPropia : NxColors.muted)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .frame(maxWidth: 300, alignment: .leading)
        .background(
            esPropio ? ChatColores.burbujaPropia : NxColors.card,
            in: RoundedRectangle(cornerRadius: ChatV2Rules.radioBurbuja, style: .continuous)
        )
        .overlay {
            if !esPropio {
                RoundedRectangle(cornerRadius: ChatV2Rules.radioBurbuja, style: .continuous)
                    .strokeBorder(NxColors.border, lineWidth: 1)
            }
        }
        .accessibilityElement(children: .combine)
    }

    // MARK: Acciones

    private var listaDeAcciones: some View {
        VStack(spacing: 0) {
            ForEach(Array(acciones.enumerated()), id: \.offset) { posicion, accion in
                if posicion > 0 {
                    Rectangle()
                        .fill(NxColors.borderSubtle)
                        .frame(height: 1)
                }
                filaDeAccion(accion)
            }
        }
        .frame(maxWidth: 300)
        .background { NxVidrioFondo(forma: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)) }
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }

    private func filaDeAccion(_ accion: ChatMenuRules.Accion) -> some View {
        let destructiva = accion == .eliminar
        return Button {
            NxHaptics.tick()
            onAccion(accion)
        } label: {
            HStack(spacing: 12) {
                Text(ChatMenuRules.titulo(accion, respuestas: mensaje.replyCount))
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(destructiva ? NxColors.dangerText : NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Image(systemName: ChatMenuRules.simbolo(accion))
                    .font(.system(size: 16, weight: .regular))
                    .foregroundStyle(destructiva ? NxColors.dangerText : NxColors.fg2)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("chat-menu-\(ChatMenuRules.identificador(accion))")
    }
}

// MARK: - Reenviar

/// «Reenviar a…»: elige el chat de destino (con búsqueda) y manda un mensaje nuevo con la cita del original.
struct ChatReenviarSheet: View {
    @ObservedObject var store: ChatStore
    let mensaje: ChatMessageRow
    let onCerrar: () -> Void

    private enum Fase: Equatable {
        case eligiendo
        case enviando(Int64)
        case listo(String)
        case fallo(String)
    }

    @State private var busqueda = ""
    @State private var fase: Fase = .eligiendo

    private var destinos: [ChatChannelRow] {
        ChatReenvio.destinos(store.channels, busqueda: busqueda, excluirId: store.selectedChannel?.id)
    }

    private var enviando: Bool {
        if case .enviando = fase { return true }
        return false
    }

    var body: some View {
        NxSheet(title: "Reenviar a…", cancelLabel: "Cerrar", size: .alta, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: 14) {
                if case .listo(let texto) = fase {
                    confirmacion(texto)
                } else {
                    original
                    NxSearchField(text: $busqueda, placeholder: "Buscar chat")
                    if case .fallo(let texto) = fase {
                        Text(texto)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.dangerText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    lista
                }
            }
        }
        .accessibilityIdentifier("chat-reenviar")
    }

    private var original: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(ChatReenvio.autor(mensaje))
                .font(NxV2Type.notaFuerte)
                .foregroundStyle(NxColors.brandText)
            Text(ChatFijadoRules.resumen(mensaje, maximo: 140))
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.fg)
                .lineLimit(3)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var lista: some View {
        if destinos.isEmpty {
            Text(busqueda.isEmpty ? "No hay chats a donde reenviar." : "Ningún chat coincide con la búsqueda.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
        } else {
            NxFormGroup {
                ForEach(Array(destinos.enumerated()), id: \.element.id) { posicion, canal in
                    if posicion > 0 { NxInsetDivider() }
                    fila(canal)
                }
            }
        }
    }

    private func fila(_ canal: ChatChannelRow) -> some View {
        Button {
            enviar(a: canal)
        } label: {
            HStack(spacing: 12) {
                if canal.isDirect {
                    NxAvatar(nombre: canal.name, url: canal.peerAvatarUrl.nilIfEmpty, size: 40, estilo: .persona)
                        .accessibilityHidden(true)
                } else {
                    ChatCuadroCanal(canal: canal, lado: 40)
                }
                VStack(alignment: .leading, spacing: 1) {
                    Text(ChatChannelKind.title(canal))
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    Text(ChatChannelKind.subtitle(canal))
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
                Spacer(minLength: 8)
                if case .enviando(let id) = fase, id == canal.id {
                    ProgressView().tint(NxColors.brand)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(enviando)
        .accessibilityLabel("Reenviar a \(ChatChannelKind.title(canal))")
        .accessibilityIdentifier("chat-reenviar-\(canal.id)")
    }

    private func confirmacion(_ texto: String) -> some View {
        VStack(spacing: 10) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 44, weight: .regular))
                .foregroundStyle(NxColors.brand)
                .accessibilityHidden(true)
            Text(texto)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 24)
        .accessibilityElement(children: .combine)
    }

    private func enviar(a canal: ChatChannelRow) {
        if enviando { return }
        fase = .enviando(canal.id)
        Task {
            let resultado = await store.reenviar(mensaje, a: canal)
            switch resultado {
            case .enviado:
                finalizar(ChatReenvio.confirmacion(canal))
            case .enCola:
                finalizar("Se reenviará a \(ChatReenvio.etiquetaCanal(canal)) cuando haya señal")
            case .fallo(let texto):
                fase = .fallo(texto)
                NxHaptics.rechazo()
            }
        }
    }

    private func finalizar(_ texto: String) {
        fase = .listo(texto)
        NxHaptics.exito()
        UIAccessibility.post(notification: .announcement, argument: texto)
        Task {
            try? await Task.sleep(nanoseconds: 1_200_000_000)
            onCerrar()
        }
    }
}

// MARK: - Adjuntar

/// Un mosaico de la hoja «Adjuntar o ligar»: cuadro con degradado y glifo blanco, de 72 pt.
struct ChatMosaicoAdjuntar: View {
    let mosaico: ChatV2Rules.Mosaico
    let onElegir: () -> Void

    private var degradado: LinearGradient {
        let par: (UInt32, UInt32)
        switch mosaico {
        case .camara: par = (0x4F86B3, 0x2E5E86)
        case .fotos: par = (0x9A6AA3, 0x6E4577)
        case .archivo: par = (0xB98152, 0x8A5A33)
        case .ubicacion: par = (0x4FA06A, 0x2F7348)
        case .cotizacion: par = (NxProfundidad.botonArriba, NxProfundidad.botonAbajo)
        case .actividad: par = (0x3F9BBE, 0x2B7592)
        case .evidencia: par = (0x8E5A9B, 0x683F74)
        }
        return LinearGradient(
            colors: [NxColors.rgb(par.0), NxColors.rgb(par.1)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }

    var body: some View {
        Button {
            NxHaptics.tick()
            onElegir()
        } label: {
            VStack(spacing: 6) {
                Image(systemName: mosaico.systemImage)
                    .font(.system(size: 27, weight: .regular))
                    .foregroundStyle(Color.white)
                    .frame(width: ChatV2Rules.ladoMosaico, height: ChatV2Rules.ladoMosaico)
                    .background(
                        degradado,
                        in: RoundedRectangle(cornerRadius: ChatV2Rules.radioBurbuja, style: .continuous)
                    )
                Text(mosaico.titulo)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .minimumScaleFactor(0.8)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(mosaico.titulo)
        .accessibilityHint(mosaico.ayuda)
        .accessibilityIdentifier("chat-adjuntar-\(mosaico.rawValue)")
    }
}

// MARK: - Búsqueda: filtros por tipo

/// Las píldoras Todo / Mensajes / Archivos / Fotos / Voz / @ y «De: persona». Se aplican en el cliente a lo que ya llegó
/// (`GET chat/search` no filtra por tipo): ver `ChatBusquedaFiltro`.
struct ChatBusquedaFiltrosFila: View {
    let resultados: [ChatSearchHit]
    @Binding var filtro: ChatBusquedaFiltro
    @Binding var autor: String?

    var body: some View {
        NxFilterBar(horizontalPadding: 0) {
            ForEach(ChatBusquedaFiltro.allCases) { opcion in
                let cuantos = ChatBusquedaFiltro.conteo(resultados, filtro: opcion, autor: autor)
                NxFilterPill(
                    label: opcion.etiqueta,
                    count: (opcion == .todo || cuantos == 0) ? nil : cuantos,
                    selected: filtro == opcion
                ) {
                    NxHaptics.tick()
                    filtro = opcion
                }
                .accessibilityLabel(opcion.etiquetaAccesible)
            }
            filtroDeAutor
        }
    }

    @ViewBuilder
    private var filtroDeAutor: some View {
        if let elegido = autor {
            Button {
                NxHaptics.tick()
                autor = nil
            } label: {
                HStack(spacing: 6) {
                    Text("De: \(elegido)")
                        .font(NxV2Type.secundarioFuerte)
                        .lineLimit(1)
                    Image(systemName: "xmark")
                        .font(.system(size: 11, weight: .bold))
                        .accessibilityHidden(true)
                }
                .foregroundStyle(NxColors.brandText)
                .padding(.horizontal, 12)
                .frame(minHeight: NxMetrics.chipHeight)
                .background(NxColors.brandSoft, in: Capsule())
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("De \(elegido). Quitar filtro")
        } else if !ChatBusquedaFiltro.autores(resultados).isEmpty {
            Menu {
                ForEach(ChatBusquedaFiltro.autores(resultados), id: \.self) { nombre in
                    Button(nombre) { autor = nombre }
                }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "person")
                        .font(.system(size: 12, weight: .semibold))
                        .accessibilityHidden(true)
                    Text("De…")
                        .font(NxV2Type.secundarioFuerte)
                }
                .foregroundStyle(NxColors.fg2)
                .padding(.horizontal, 12)
                .frame(minHeight: NxMetrics.chipHeight)
                .background(NxColors.sunken, in: Capsule())
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
            .accessibilityLabel("Filtrar por persona")
        }
    }
}
