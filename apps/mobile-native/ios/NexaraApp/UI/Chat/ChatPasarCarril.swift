import SwiftUI

// Pasar un mensaje a otro carril (26-12-2026; web `PasarCarrilDialog.tsx`, Android `ChatPasarCarril.kt`). Entre carriles
// del equipo se mueve con sus respuestas; hacia uno que ve el cliente sale un mensaje nuevo con el texto que se revisa
// aquí: la IA propone la redacción y no envía. Las reglas viven en la API (`chat/pasar-de-carril.ts`).

/// Lo que pasaría con el mensaje, sin haber escrito nada todavía.
struct ChatPropuestaPase: Equatable {
    /// «mueve» o «copia».
    let modo: String
    /// «ia», «original» o «interno» (la IA no vio nada que decirle al cliente).
    let via: String
    let texto: String
    let original: String
    let adjunto: String?
    let motivos: [ChatMotivoGuardia]

    init(raw: [String: Any]) {
        modo = StockParse.str(raw["modo"])
        via = StockParse.str(raw["via"])
        texto = StockParse.str(raw["texto"])
        original = StockParse.str(raw["original"])
        adjunto = StockParse.str(raw["adjunto"]).nilIfEmpty
        motivos = ((raw["motivos"] as? [[String: Any]]) ?? []).map(ChatMotivoGuardia.init(raw:))
    }

    var esCopia: Bool { modo == "copia" }
}

enum ChatPaseRules {
    static func destinos(_ mensaje: ChatMessageRow, _ carriles: [ChatCarril]) -> [ChatCarril] {
        carriles.filter { $0.id != mensaje.audienciaId }
    }

    /// Solo el mensaje principal, ya en el servidor y con otro carril a donde ir.
    static func sePuede(_ mensaje: ChatMessageRow, _ carriles: [ChatCarril]) -> Bool {
        mensaje.id > 0 && mensaje.isRoot && carriles.count > 1 && !destinos(mensaje, carriles).isEmpty
    }

    /// Al cliente no sale un mensaje vacío: hace falta texto o el archivo.
    static func puedePasar(_ propuesta: ChatPropuestaPase?, texto: String, conAdjunto: Bool) -> Bool {
        guard let propuesta else { return false }
        return !propuesta.esCopia || conAdjunto || !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    static func accion(_ propuesta: ChatPropuestaPase?, hayMotivos: Bool) -> String {
        if hayMotivos { return "Enviar así" }
        guard let propuesta, !propuesta.esCopia else { return "Enviar" }
        return "Mover"
    }

    static func nota(via: String) -> String {
        via == "ia"
            ? "Redactado con IA. Revísalo antes de enviar; el original se queda donde está."
            : "El original se queda donde está."
    }

    static func hecho(modo: String, destino: String) -> String {
        modo == "mueve" ? "Mensaje movido a «\(destino)»" : "Mensaje enviado a «\(destino)»"
    }
}

/// Leyendo «Todo»: de qué carril es el mensaje y si lo ve el cliente.
struct ChatEtiquetaCarril: View {
    let carril: ChatCarril
    let color: Color

    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(ChatSalaRules.color(carril.clave)).frame(width: 8, height: 8)
            Text(carril.externa ? "\(carril.nombre) · lo ve el cliente" : carril.nombre)
                .font(NxV2Type.nota)
                .foregroundStyle(color)
                .lineLimit(1)
        }
        .accessibilityElement(children: .combine)
    }
}

struct ChatPasarCarrilSheet: View {
    @ObservedObject var store: ChatStore
    let mensaje: ChatMessageRow
    let onCerrar: () -> Void

    @State private var destinoId: Int64?
    @State private var propuesta: ChatPropuestaPase?
    @State private var texto = ""
    @State private var conAdjunto = false
    @State private var motivos: [ChatMotivoGuardia] = []
    @State private var cargando = false
    @State private var enviando = false
    @State private var error: String?
    @State private var listo: String?

    private var destinos: [ChatCarril] { ChatPaseRules.destinos(mensaje, store.carriles) }
    private var destino: ChatCarril? { destinos.first { $0.id == destinoId } }

    var body: some View {
        NxSheet(
            title: "Pasar a otro carril",
            cancelLabel: listo == nil ? "Cancelar" : "Cerrar",
            actionLabel: listo == nil ? ChatPaseRules.accion(propuesta, hayMotivos: !motivos.isEmpty) : nil,
            actionEnabled: !cargando && ChatPaseRules.puedePasar(propuesta, texto: texto, conAdjunto: conAdjunto),
            actionLoading: enviando,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: pasar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                if let listo {
                    confirmacion(listo)
                } else {
                    lista
                    if cargando {
                        HStack(spacing: 10) {
                            ProgressView().tint(NxColors.brand)
                            Text("Preparando el mensaje…").font(NxV2Type.secundario).foregroundStyle(NxColors.muted)
                        }
                    }
                    if let propuesta { detalle(propuesta) }
                    avisos
                }
            }
        }
        .accessibilityIdentifier("chat-pasar-carril")
    }

    private var lista: some View {
        NxFormGroup {
            ForEach(Array(destinos.enumerated()), id: \.element.id) { posicion, carril in
                if posicion > 0 { NxInsetDivider() }
                fila(carril)
            }
        }
    }

    private func fila(_ carril: ChatCarril) -> some View {
        Button { elegir(carril.id) } label: {
            HStack(spacing: 12) {
                Circle().fill(ChatSalaRules.color(carril.clave)).frame(width: 10, height: 10)
                VStack(alignment: .leading, spacing: 1) {
                    Text(carril.nombre)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                    Text(carril.externa ? "Lo ve el cliente" : "Solo el equipo")
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                }
                Spacer(minLength: 8)
                if carril.id == destinoId {
                    Image(systemName: "checkmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(NxColors.brandText)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(enviando)
        .accessibilityAddTraits(carril.id == destinoId ? .isSelected : [])
        .accessibilityIdentifier("chat-pasar-\(carril.id)")
    }

    @ViewBuilder
    private func detalle(_ p: ChatPropuestaPase) -> some View {
        if !p.esCopia {
            nota("Se mueve con sus respuestas. En el carril de antes deja de verse.")
        } else {
            if p.via == "interno" {
                Text("Parece un mensaje solo del equipo. Si quieres decirle algo al cliente, escríbelo aquí.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(destino?.externa == true ? "Lo que verá el cliente" : "Lo que verá el equipo")
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.muted)
                TextField("Escribe el mensaje", text: $texto, axis: .vertical)
                    .lineLimit(3...8)
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .padding(12)
                    .background(NxColors.surface, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.borderStrong, lineWidth: 1)
                    )
                    .disabled(enviando)
                    .onChange(of: texto) { _, nuevo in
                        // Con otro texto, lo que encontró el guardia ya no vale: se vuelve a revisar al enviar.
                        if nuevo != p.texto { motivos = [] }
                        if nuevo.count > 4000 { texto = String(nuevo.prefix(4000)) }
                    }
                    .accessibilityIdentifier("chat-pasar-texto")
                nota(ChatPaseRules.nota(via: p.via))
            }
            if p.via != "original" && texto != p.original {
                Button("Usar el texto original") { texto = p.original }
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: NxMetrics.minTap)
                    .disabled(enviando)
            }
            if let nombre = p.adjunto {
                Toggle("Enviar también «\(nombre)»", isOn: $conAdjunto)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .frame(minHeight: NxMetrics.minTap)
                    .disabled(enviando)
            }
        }
    }

    @ViewBuilder
    private var avisos: some View {
        ForEach(Array(motivos.enumerated()), id: \.offset) { _, m in
            peligro(m.fragmento.isEmpty ? m.texto : "\(m.texto) («\(m.fragmento)»)")
        }
        if let error {
            peligro(error)
            if propuesta == nil, let destinoId {
                Button("Reintentar") { elegir(destinoId) }
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: NxMetrics.minTap)
            }
        }
    }

    private func nota(_ texto: String) -> some View {
        Text(texto).font(NxV2Type.nota).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
    }

    private func peligro(_ texto: String) -> some View {
        Text(texto).font(NxV2Type.secundario).foregroundStyle(NxColors.dangerText).fixedSize(horizontal: false, vertical: true)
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

    private func elegir(_ id: Int64) {
        if enviando || (cargando && destinoId == id) { return }
        destinoId = id
        propuesta = nil
        texto = ""
        conAdjunto = false
        motivos = []
        error = nil
        cargando = true
        Task {
            do {
                let p = try await ChatRepository.shared.proponerPase(messageId: mensaje.id, carrilId: id)
                // Una respuesta tardía de otro carril no pisa la elección actual.
                guard destinoId == id else { return }
                texto = p.texto
                motivos = p.motivos
                propuesta = p
            } catch {
                guard destinoId == id else { return }
                self.error = error.toUserMessage(fallback: "No se pudo preparar el mensaje.")
            }
            cargando = false
        }
    }

    private func pasar() {
        guard !enviando, let destino, let p = propuesta else { return }
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        let confirmado = !motivos.isEmpty
        enviando = true
        error = nil
        Task {
            do {
                if p.esCopia, destino.externa, !confirmado, !limpio.isEmpty {
                    let encontrados = try await ChatRepository.shared.guardiaCliente(texto: limpio)
                    if !encontrados.isEmpty {
                        motivos = encontrados
                        enviando = false
                        NxHaptics.rechazo()
                        return
                    }
                }
                let modo = try await store.pasarDeCarril(
                    mensaje, a: destino.id,
                    texto: p.esCopia ? limpio : nil,
                    conAdjunto: p.esCopia ? conAdjunto : nil,
                    confirmarGuardia: confirmado
                )
                enviando = false
                listo = ChatPaseRules.hecho(modo: modo, destino: destino.nombre)
                try? await Task.sleep(nanoseconds: 1_200_000_000)
                onCerrar()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo pasar el mensaje.")
                NxHaptics.rechazo()
            }
        }
    }
}
