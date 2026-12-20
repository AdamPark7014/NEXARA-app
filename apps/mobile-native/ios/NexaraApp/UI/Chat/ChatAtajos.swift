import SwiftUI

/// Atajos al chat desde otras pantallas (tanda 1 de «funciones que faltan», 20-12-2026): «Escribir» en la fila o la ficha
/// de una persona, «Pedir más información» en una aprobación y «Copiar» / «Eliminar» en un mensaje.
///
/// Las reglas son puras (se prueban en `ChatAtajosTests`). Abrir el mensaje directo reutiliza lo que ya hace la app:
/// `POST chat/dm` (`ChatRepository.openDm`) y el mismo camino de un push o una liga (`DeepLinkCoordinator` →
/// `CoreShellView` abre la pestaña Chat en ese canal). Así no hay un segundo flujo de chat que mantener.
enum ChatAtajos {

    /// Christian (usuario 1) borra cualquier mensaje, sin ventana de tiempo: es la lista cerrada del API
    /// (`puedeEliminarMensajesDeChat`) y de la web (`esCeoChristian`).
    static let usuarioQueElimina = 1

    /// Cuánto después de enviarlo una persona (que no es el CEO) puede borrar su propio mensaje: 24 horas
    /// (`PLAZO_ELIMINAR_PROPIO_MS` del API, tanda 2 de «funciones que faltan», 20-12-2026).
    static let ventanaEliminarPropio: TimeInterval = 24 * 60 * 60

    /// ¿Se ofrece «Eliminar» en este mensaje? Espejo de `motivoParaNoEliminarPropio` del API: el CEO borra cualquiera; los
    /// demás solo el suyo, durante las primeras 24 horas, y nunca una respuesta del asistente ni un mensaje que el cliente
    /// escribió desde el portal. Es una pista para no ofrecer un botón que el servidor va a negar con 403; decide el servidor
    /// (también revisa que siga siendo miembro del canal con permiso de escribir).
    static func puedeEliminar(_ mensaje: ChatMessageRow, miId: Int64?, ahora: Date = NxClock.now) -> Bool {
        guard let miId, miId > 0, mensaje.id > 0 else { return false }
        if miId == Int64(usuarioQueElimina) { return true }
        if mensaje.asistente || !mensaje.portalAutor.isEmpty { return false }
        guard mensaje.authorId == miId else { return false }
        guard let enviado = ChatTime.parse(mensaje.createdAt) else { return false }
        return ahora.timeIntervalSince(enviado) <= ventanaEliminarPropio
    }

    /// Lo que dice la confirmación de eliminar: el CEO quita lo de otros; cada quien, lo suyo. Siempre es para todos.
    static func textoConfirmarEliminar(miId: Int64?, mensaje: ChatMessageRow) -> String {
        if mensaje.authorId == miId { return "Tu mensaje se quita para todos y no se puede deshacer." }
        return "Se quita para todos y no se puede deshacer."
    }

    /// Se ofrece «Escribir» a otra persona, con el módulo Chat a la vista y sin escribirse a uno mismo.
    static func puedeEscribir(a userId: Int?, miId: Int?, tieneChat: Bool) -> Bool {
        guard tieneChat, let userId, userId > 0 else { return false }
        return userId != miId
    }

    /// ¿Esta sesión ve el módulo Chat? (la misma regla que arma las pestañas).
    static func sesionTieneChat(_ usuario: SessionUser?) -> Bool {
        CoreNavigation.modules(for: usuario).contains(.chat)
    }

    /// El texto que queda escrito (sin enviar) al pedir más información de una aprobación:
    /// «Hola, sobre «Gasto · Folio 482» (OC-1187 · Distribuidora): necesito más información antes de decidir.».
    /// Con el folio en el texto, el solicitante sabe de cuál se habla sin abrir nada.
    static func borradorPedirInformacion(solicitud: String, concepto: String?) -> String {
        let nombre = solicitud.trimmingCharacters(in: .whitespacesAndNewlines)
        var texto = nombre.isEmpty ? "Hola, sobre tu solicitud" : "Hola, sobre «\(nombre)»"
        if let detalle = concepto?.trimmingCharacters(in: .whitespacesAndNewlines), !detalle.isEmpty {
            texto += " (\(detalle))"
        }
        return texto + ": necesito más información antes de decidir. "
    }

    /// El texto que se copia de un mensaje: legible (`[@Ana](user:2)` → `@Ana`, `[Actividad 12](/erp/…)` → `Actividad 12`),
    /// con sus saltos de línea y sus emojis (no usa `ChatMarkup.readable`, que los quita para las vistas previas); nil si no
    /// hay texto (solo adjunto o nota de voz).
    static func textoParaCopiar(cuerpo: String, nombreAdjunto: String = "") -> String? {
        // Un mensaje reenviado se copia sin su línea «↪ Reenviado de…» (20-12-2026).
        let visible = ChatReenvio.sinEncabezado(ChatV2Rules.textoVisible(cuerpo: cuerpo, nombreAdjunto: nombreAdjunto))
        var legible = ""
        for pieza in ChatMarkup.pieces(visible) {
            switch pieza {
            case .text(let plano):
                legible += plano
            case .link(let etiqueta, let destino):
                if destino.hasPrefix("user:") {
                    legible += etiqueta.hasPrefix("@") ? etiqueta : "@" + etiqueta
                } else {
                    legible += etiqueta
                }
            }
        }
        let limpio = legible.trimmingCharacters(in: .whitespacesAndNewlines)
        return limpio.isEmpty ? nil : limpio
    }

    /// Abre (o crea) el mensaje directo con esa persona y lleva a la pestaña Chat, con un borrador escrito si se da.
    /// Devuelve el texto del error si no se pudo; nil si ya se pidió la apertura.
    @MainActor
    static func escribir(a userId: Int, borrador: String? = nil) async -> String? {
        do {
            let canal = try await ChatRepository.shared.openDm(userId: Int64(userId))
            guard canal.id > 0 else { return "No se pudo abrir el mensaje directo" }
            var enlace = CoreLink(module: .chat, chatChannelId: canal.id)
            enlace.chatBorrador = borrador
            DeepLinkCoordinator.shared.ingest(destination: .core(enlace))
            return nil
        } catch {
            return error.toUserMessage(fallback: "No se pudo abrir el mensaje directo")
        }
    }
}

/// Pide confirmación antes de eliminar un mensaje. Se ofrece al CEO (cualquiera) y a cada quien en el suyo durante las
/// primeras 24 horas (`ChatAtajos.puedeEliminar`); borrar quita el mensaje para todos y no se deshace.
struct ChatEliminarAlerta: ViewModifier {
    @Binding var mensaje: ChatMessageRow?
    let onEliminar: (ChatMessageRow) -> Void

    func body(content: Content) -> some View {
        content.alert(
            "¿Eliminar este mensaje?",
            isPresented: Binding(get: { mensaje != nil }, set: { if !$0 { mensaje = nil } }),
            presenting: mensaje
        ) { msg in
            Button("Eliminar", role: .destructive) { onEliminar(msg) }
            Button("Cancelar", role: .cancel) {}
        } message: { msg in
            Text(ChatAtajos.textoConfirmarEliminar(miId: SessionStore.shared.currentUser.flatMap { Int64($0.id) }, mensaje: msg))
        }
    }
}

/// Pulsación larga en una fila de persona → «Escribir». Se esconde con las mismas reglas que `EscribirBoton`.
struct EscribirMenuContextual: ViewModifier {
    let userId: Int?

    @ObservedObject private var sesion = SessionStore.shared
    @State private var error: String?

    private var miId: Int? { sesion.currentUser.flatMap { Int($0.id) } }

    func body(content: Content) -> some View {
        content
            .contextMenu {
                if let userId, ChatAtajos.puedeEscribir(a: userId, miId: miId, tieneChat: ChatAtajos.sesionTieneChat(sesion.currentUser)) {
                    Button {
                        Task { @MainActor in error = await ChatAtajos.escribir(a: userId) }
                    } label: {
                        Label("Escribir", systemImage: "bubble.left")
                    }
                }
            }
            .alert(
                "No se pudo abrir el chat",
                isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })
            ) {
                Button("Aceptar", role: .cancel) { error = nil }
            } message: {
                Text(error ?? "")
            }
    }
}

extension View {
    /// Agrega «Escribir» al menú de pulsación larga de una fila de persona.
    func escribirMenu(userId: Int?) -> some View {
        modifier(EscribirMenuContextual(userId: userId))
    }
}

/// «Escribir» a una persona: abre su mensaje directo en el chat. Se esconde solo si no hay Chat, si la persona soy yo o si
/// no se sabe quién es. Por omisión es la píldora de contorno de las fichas; con `contorno` es el botón compacto de 44 pt
/// de las filas desplegables (radio 12, el mismo de «Mapa de entrada» en Asistencia). El error sale en una alerta.
struct EscribirBoton: View {
    let userId: Int?
    var borrador: String? = nil
    var titulo: String = "Escribir"
    var contorno = false

    @ObservedObject private var sesion = SessionStore.shared
    @State private var abriendo = false
    @State private var error: String?

    private var miId: Int? { sesion.currentUser.flatMap { Int($0.id) } }

    private var permitido: Bool {
        ChatAtajos.puedeEscribir(a: userId, miId: miId, tieneChat: ChatAtajos.sesionTieneChat(sesion.currentUser))
    }

    var body: some View {
        if permitido {
            Group {
                if contorno {
                    Button(action: abrir) { etiquetaContorno }
                        .buttonStyle(.plain)
                } else {
                    Button(action: abrir) { etiquetaPildora }
                        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
                }
            }
            .disabled(abriendo)
            .accessibilityIdentifier("escribir-boton")
            .alert(
                "No se pudo abrir el chat",
                isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })
            ) {
                Button("Aceptar", role: .cancel) { error = nil }
            } message: {
                Text(error ?? "")
            }
        }
    }

    private var etiquetaPildora: some View {
        HStack(spacing: 6) {
            if abriendo {
                ProgressView().controlSize(.small)
            } else {
                Image(systemName: "bubble.left")
                    .font(.system(size: 15, weight: .semibold))
                    .accessibilityHidden(true)
            }
            Text(titulo)
        }
    }

    private var etiquetaContorno: some View {
        HStack(spacing: 6) {
            if abriendo { ProgressView().controlSize(.small) }
            Text(titulo)
        }
        .font(NxType.labelLarge)
        .foregroundStyle(NxColors.brandText)
        .lineLimit(1)
        .padding(.horizontal, 16)
        .frame(minHeight: NxMetrics.minTap)
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                .strokeBorder(NxColors.borderStrong, lineWidth: 1)
        )
        .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }

    private func abrir() {
        guard let userId, !abriendo else { return }
        NxHaptics.tick()
        abriendo = true
        Task { @MainActor in
            error = await ChatAtajos.escribir(a: userId, borrador: borrador)
            abriendo = false
        }
    }
}
